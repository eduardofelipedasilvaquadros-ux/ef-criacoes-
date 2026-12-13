'use strict';
// Etapa 1: olhar o servidor. Só leitura: não instala, não grava fora da pasta do assistente,
// não muda firewall, antivírus, serviços nem permissões.
const os = require('os');
const fs = require('fs');
const path = require('path');
const net = require('net');
const https = require('https');
const { evento, rodar } = require('./registro');

const SIM = new Set(String(process.env.ASSISTENTE_SIMULAR || '').split(',').map(s => s.trim()).filter(Boolean));
const WIN = process.platform === 'win32';

function gb(bytes) { return Math.round(bytes / 1024 ** 3 * 10) / 10; }

async function discoLivre(pasta) {
  let p = path.resolve(pasta);
  while (!fs.existsSync(p) && path.dirname(p) !== p) p = path.dirname(p);
  try { const s = fs.statfsSync(p); return { pasta: p, livre_gb: gb(s.bavail * s.bsize), total_gb: gb(s.blocks * s.bsize) }; }
  catch (e) { return { pasta: p, erro: e.message }; }
}

function podeEscrever(pasta) {
  let p = path.resolve(pasta);
  while (!fs.existsSync(p) && path.dirname(p) !== p) p = path.dirname(p);
  try { fs.accessSync(p, fs.constants.W_OK); return true; } catch { return false; }
}

async function administrador() {
  if (!WIN) return typeof process.getuid === 'function' && process.getuid() === 0;
  const r = await rodar('net', ['session']); // só consulta; termina com erro quando não é administrador
  return r.ok;
}

async function docker() {
  if (SIM.has('sem_docker')) return { instalado: false, rodando: false, simulado: true };
  const v = await rodar('docker', ['version', '--format', '{{.Client.Version}}|{{.Server.Version}}'], { timeout: 20000 });
  if (!v.ok && /ENOENT|not recognized|não é reconhecido/i.test(v.erro)) return { instalado: false, rodando: false };
  const [cli, srv] = v.saida.trim().split('|');
  const d = { instalado: true, cliente: cli || null, rodando: v.ok && !!srv, servidor: srv || null };
  if (!d.rodando) d.motivo = v.erro.split('\n')[0].slice(0, 200);
  const c = await rodar('docker', ['compose', 'version', '--short']);
  d.compose = c.ok ? c.saida.trim() : null;
  if (d.rodando) {
    const imgs = {};
    for (const img of ['postgres:16-alpine', 'grafana/grafana-oss:11.2.0', 'controle-hh/coletor:1.3']) {
      imgs[img] = (await rodar('docker', ['image', 'inspect', '--format', '{{.Id}}', img])).ok;
    }
    d.imagens_locais = imgs;
    // volumes de uma instalação anterior (o assistente nunca apaga dados existentes)
    const v = await rodar('docker', ['volume', 'ls', '--format', '{{.Name}}']);
    d.volumes_existentes = v.ok ? v.saida.split('\n').filter(n => /_(banco-dados|coletor-dados|paineis-dados)$/.test(n)) : [];
  }
  return d;
}

async function versao(cmd, args) {
  if (SIM.has('sem_' + cmd)) return null;
  const r = await rodar(cmd, args);
  return r.ok ? (r.saida || r.erro).trim().split('\n')[0] : null;
}

async function driversOdbc() {
  if (WIN) {
    const r = await rodar('reg', ['query', 'HKLM\\SOFTWARE\\ODBC\\ODBCINST.INI\\ODBC Drivers']);
    if (!r.ok) return [];
    return r.saida.split(/\r?\n/).map(l => l.trim()).filter(l => /REG_SZ/.test(l)).map(l => l.split(/\s{2,}REG_SZ/)[0].trim());
  }
  const r = await rodar('odbcinst', ['-q', '-d']);
  return r.ok ? r.saida.split('\n').map(l => l.replace(/[[\]]/g, '').trim()).filter(Boolean) : [];
}

// Porta livre nesta máquina: tenta ouvir só em 127.0.0.1 (não aciona aviso de firewall)
// e tenta conectar nela. Não olha nenhuma outra máquina.
function portaLivre(porta) {
  return new Promise(resolve => {
    const c = net.connect({ host: '127.0.0.1', port: porta });
    c.setTimeout(800);
    const livreSeOuvir = () => {
      const s = net.createServer();
      s.once('error', () => resolve(false));
      s.listen(porta, '127.0.0.1', () => s.close(() => resolve(true)));
    };
    c.once('connect', () => { c.destroy(); resolve(false); });
    c.once('timeout', () => { c.destroy(); livreSeOuvir(); });
    c.once('error', () => livreSeOuvir());
  });
}

async function firewall() {
  if (WIN) {
    const r = await rodar('netsh', ['advfirewall', 'show', 'allprofiles', 'state']);
    if (!r.ok) return { situacao: 'não consegui ler' };
    const ligados = (r.saida.match(/(ON|LIGADO|ATIVADO)\s*$/gim) || []).length;
    return { situacao: ligados ? 'ligado' : 'desligado ou sem permissão para ler' };
  }
  for (const [cmd, args] of [['ufw', ['status']], ['firewall-cmd', ['--state']]]) {
    const r = await rodar(cmd, args);
    if (r.ok) return { situacao: /inactive|not running/i.test(r.saida) ? 'desligado' : 'ligado', ferramenta: cmd };
  }
  return { situacao: 'não identificado' };
}

// Programas do SIL nesta máquina (Windows): só lista nomes de pastas, processos e tarefas agendadas.
async function programasSil() {
  if (!WIN) return { observacao: 'Procura de programas do SIL só existe no Windows.' };
  const achados = { pastas: [], processos: [], tarefas: [] };
  const re = /\b(sil|silx|vertech)/i;
  for (const raiz of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
    try { for (const n of fs.readdirSync(raiz)) if (re.test(n)) achados.pastas.push(path.join(raiz, n)); } catch { /* sem acesso */ }
  }
  const t = await rodar('tasklist', ['/fo', 'csv', '/nh']);
  if (t.ok) achados.processos = [...new Set(t.saida.split(/\r?\n/).map(l => l.split('","')[0].replace(/"/g, '')).filter(n => re.test(n)))];
  const s = await rodar('schtasks', ['/query', '/fo', 'csv', '/nh'], { timeout: 30000 });
  if (s.ok) achados.tarefas = [...new Set(s.saida.split(/\r?\n/).map(l => l.split('","')[0].replace(/"/g, '')).filter(n => re.test(n)))].slice(0, 20);
  return achados;
}

// Acesso direto à internet, só para saber se dá para baixar as imagens. Um pedido HEAD, sem enviar dados.
function internet(host) {
  if (SIM.has('sem_internet')) return Promise.resolve(false);
  return new Promise(resolve => {
    const r = https.request({ host, method: 'HEAD', path: '/', timeout: 5000 }, res => { res.resume(); resolve(true); });
    r.on('timeout', () => { r.destroy(); resolve(false); });
    r.on('error', () => resolve(false));
    r.end();
  });
}


// Máquina virtual: na fábrica o Controle de HH deve rodar numa VM. Detecta o tipo e se o IP é fixo.
async function maquinaVirtual() {
  const sim = (process.env.ASSISTENTE_SIMULAR || '').split(',');
  const simVm = sim.find(x => x.startsWith('vm_'));
  if (simVm) return { virtual: true, tipo: { vm_vmware: 'VMware', vm_hyperv: 'Hyper-V', vm_proxmox: 'Proxmox (KVM)' }[simVm] || simVm.slice(3), simulado: true,
    ip: [{ interface: 'eth0', ip: '10.20.4.37', fixo: !sim.includes('ip_dhcp') }], nome_dns: 'srv-hh01' };
  let tipo = null;
  if (WIN) {
    const r = await rodar('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer,Model | ConvertTo-Json)'], { timeout: 20000 });
    try { const j = JSON.parse(r.saida); const t = `${j.Manufacturer} ${j.Model}`;
      tipo = /vmware/i.test(t) ? 'VMware' : /virtual machine|hyper-v/i.test(t) ? 'Hyper-V' : /qemu|kvm|proxmox/i.test(t) ? 'KVM/Proxmox' : /virtualbox/i.test(t) ? 'VirtualBox' : /xen/i.test(t) ? 'Xen' : null; } catch { /* sem resposta */ }
  } else {
    const r = await rodar('systemd-detect-virt', ['--vm']);
    if (r.ok && r.saida.trim() && r.saida.trim() !== 'none') tipo = { vmware: 'VMware', microsoft: 'Hyper-V', kvm: 'KVM/Proxmox', qemu: 'KVM/Proxmox', oracle: 'VirtualBox', xen: 'Xen' }[r.saida.trim()] || r.saida.trim();
    if (!tipo) { try { const t = fs.readFileSync('/sys/class/dmi/id/product_name', 'utf8') + fs.readFileSync('/sys/class/dmi/id/sys_vendor', 'utf8');
      tipo = /vmware/i.test(t) ? 'VMware' : /virtual machine|microsoft/i.test(t) ? 'Hyper-V' : /qemu|kvm/i.test(t) ? 'KVM/Proxmox' : /virtualbox/i.test(t) ? 'VirtualBox' : null; } catch { /* sem dmi */ } }
  }
  // IPs e se vieram de DHCP (IP pode mudar) ou são fixos
  const ips = [];
  for (const [nome, lista] of Object.entries(os.networkInterfaces())) for (const i of lista || []) if (i.family === 'IPv4' && !i.internal) ips.push({ interface: nome, ip: i.address, fixo: null });
  if (WIN) {
    const r = await rodar('powershell', ['-NoProfile', '-Command', 'Get-NetIPInterface -AddressFamily IPv4 | Select-Object InterfaceAlias,Dhcp | ConvertTo-Json'], { timeout: 20000 });
    try { const j = [].concat(JSON.parse(r.saida)); for (const ip of ips) { const x = j.find(k => k.InterfaceAlias === ip.interface); if (x) ip.fixo = String(x.Dhcp) === '0' || /disabled/i.test(String(x.Dhcp)); } } catch { /* sem resposta */ }
  } else {
    const r = await rodar('ip', ['-4', '-o', 'addr', 'show']);
    for (const ip of ips) { const l = r.saida.split('\n').find(x => x.includes(ip.ip + '/')); if (l) ip.fixo = !/dynamic/.test(l); }
  }
  return { virtual: !!tipo, tipo, ip: ips, nome_dns: os.hostname() };
}

async function verificar(cfg) {
  evento('etapa', { etapa: 'verificar servidor' });
  const s = {
    sistema: { plataforma: process.platform, nome: os.type(), versao: os.release(), descricao: os.version ? os.version() : '', arquitetura: os.arch(), computador: os.hostname() },
    cpu: os.cpus().length,
    memoria_gb: { total: gb(os.totalmem()), livre: gb(os.freemem()) },
    usuario: os.userInfo().username,
    administrador: await administrador(),
    disco: await discoLivre(cfg.pasta_instalacao),
    pode_escrever_na_pasta_de_instalacao: podeEscrever(cfg.pasta_instalacao),
    docker: await docker(),
    node: { assistente: process.version, no_sistema: await versao('node', ['-v']) },
    python: await versao(WIN ? 'python' : 'python3', ['--version']),
    psql: await versao('psql', ['--version']),
    odbc: await driversOdbc(),
    firewall: await firewall(),
    proxy: ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy'].filter(k => process.env[k]).length > 0,
    programas_sil: await programasSil(),
    vm: await maquinaVirtual(),
    portas: {}
  };
  for (const p of [...new Set([...(cfg.portas.paineis || []), ...(cfg.portas.coletor || []), ...(cfg.portas.diagnostico || []), ...(cfg.portas.banco || [])])]) {
    s.portas[p] = (await portaLivre(p)) ? 'livre' : 'ocupada';
  }
  s.internet = cfg.testar_internet === false ? 'não testado (desligado na configuração)'
    : { docker_hub: await internet('registry-1.docker.io'), npm: await internet('registry.npmjs.org') };
  evento('servidor', { resumo: { so: s.sistema.nome, ram: s.memoria_gb.total, docker: s.docker.rodando, admin: s.administrador, vm: s.vm.tipo || 'não' } });
  return s;
}

module.exports = { verificar, portaLivre, SIM };
