'use strict';
// Instala o guardião junto com o Controle de HH: copia, configura, registra a primeira versão dos arquivos
// protegidos e cria a tarefa agendada que roda a cada 5 minutos e na partida do servidor.
// Não mexe em firewall nem em permissões de pastas da empresa. A tarefa roda com a conta da instalação.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { rodar, evento } = require('./registro');
const { KIT } = require('./plano');
const WIN = process.platform === 'win32';

function copiar(origem, destino) { fs.cpSync(origem, destino, { recursive: true, force: true }); }

function nodeParaGuardiao(destG) {
  // Se o assistente roda com o Node portátil que veio no kit, copia o Node junto: o kit pode ser apagado depois.
  const exe = process.execPath;
  if (!path.resolve(exe).startsWith(path.resolve(KIT))) return exe;
  const alvo = path.join(destG, WIN ? 'node.exe' : 'node');
  fs.copyFileSync(exe, alvo); if (!WIN) fs.chmodSync(alvo, 0o755);
  return alvo;
}

async function agendar(node, script, quem) {
  const nome = 'ControleHH-Guardiao';
  if (WIN) {
    const cmd = `"${node}" "${script}" verificar`;
    const a = await rodar('schtasks', ['/Create', '/F', '/TN', nome, '/SC', 'MINUTE', '/MO', '5', '/RU', 'SYSTEM', '/RL', 'HIGHEST', '/TR', cmd]);
    const b = await rodar('schtasks', ['/Create', '/F', '/TN', nome + '-Partida', '/SC', 'ONSTART', '/DELAY', '0002:00', '/RU', 'SYSTEM', '/TR', cmd]);
    return a.ok && b.ok ? { ok: true, como: `Agendador de Tarefas do Windows: "${nome}" a cada 5 minutos e "${nome}-Partida" quando o servidor liga` }
      : { ok: false, erro: (a.erro || b.erro).slice(0, 300), comando: `schtasks /Create /TN ${nome} /SC MINUTE /MO 5 /RU SYSTEM /TR "${cmd.replace(/"/g, '\\"')}"` };
  }
  const linha = `*/5 * * * * "${node}" "${script}" verificar >/dev/null 2>&1`;
  const partida = `@reboot sleep 120 && "${node}" "${script}" verificar >/dev/null 2>&1`;
  // systemd quando a instalação roda como root; senão, o cron do próprio usuário
  if (process.getuid && process.getuid() === 0 && fs.existsSync('/run/systemd/system')) {
    fs.writeFileSync('/etc/systemd/system/controle-hh-guardiao.service', `[Unit]\nDescription=Guardião do Controle de HH\n\n[Service]\nType=oneshot\nExecStart="${node}" "${script}" verificar\n`);
    fs.writeFileSync('/etc/systemd/system/controle-hh-guardiao.timer', `[Unit]\nDescription=Guardião do Controle de HH a cada 5 minutos\n\n[Timer]\nOnBootSec=2min\nOnUnitActiveSec=5min\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`);
    const r1 = await rodar('systemctl', ['daemon-reload']); const r2 = await rodar('systemctl', ['enable', '--now', 'controle-hh-guardiao.timer']);
    if (r1.ok && r2.ok) return { ok: true, como: 'systemd: controle-hh-guardiao.timer a cada 5 minutos e 2 minutos depois da partida' };
  }
  const atual = await rodar('crontab', ['-l']);
  if (atual.erro && /not found|ENOENT/i.test(atual.erro)) return { ok: false, erro: 'sem cron neste servidor', comando: linha };
  const resto = (atual.ok ? atual.saida : '').split('\n').filter(l => l.trim() && !l.includes(script));
  const r = await rodar('crontab', ['-'], { entrada: [...resto, linha, partida, ''].join('\n') });
  return r.ok ? { ok: true, como: 'cron do usuário ' + os.userInfo().username + ': a cada 5 minutos e na partida do servidor' } : { ok: false, erro: r.erro.slice(0, 300), comando: linha };
}

async function instalarGuardiao(dest, cfg, plano, servidor, aprovacao, passo) {
  passo('Instalando o guardião (proteções automáticas)');
  const destG = path.join(dest, 'guardiao');
  fs.mkdirSync(path.join(destG, 'lib'), { recursive: true });
  for (const n of ['guardiao.js', 'licenca.js', 'aviso.js', 'licenca-offline.json', 'diagnostico.js', 'diagnostico.html', 'package.json', 'LEIA-ME.md', 'node_modules']) if (fs.existsSync(path.join(KIT, 'guardiao', n))) copiar(path.join(KIT, 'guardiao', n), path.join(destG, n));
  for (const n of ['procurar.js', 'registro.js']) fs.copyFileSync(path.join(__dirname, n), path.join(destG, 'lib', n));
  fs.mkdirSync(path.join(dest, 'nodered', 'coletor'), { recursive: true });
  fs.copyFileSync(path.join(KIT, 'nodered', 'coletor', 'abas.js'), path.join(dest, 'nodered', 'coletor', 'abas.js'));
  const g = cfg.guardiao || {};
  const conf = {
    servidor: cfg.nome_servidor || os.hostname(), modo: plano.modo, projeto_docker: cfg.projeto_docker || 'controle-hh', intervalo_min: 5,
    portas: { coletor: plano.portas.coletor, paineis: plano.portas.paineis, diagnostico: plano.portas.diagnostico },
    pastas_liberadas: (cfg.pastas_procurar || []).filter(Boolean),
    limite_sem_relatorio_h: g.limite_sem_relatorio_h ?? 3, limite_sem_dados_h: g.limite_sem_dados_h ?? 3,
    limite_reinicios_hora: 3,
    backup: { hora: g.backup_hora || '02:30', manter_dias: g.backup_manter_dias ?? 14, pasta: g.backup_pasta || 'backups' },
    vm: servidor.vm && servidor.vm.virtual ? servidor.vm.tipo : null,
    instalado_em: new Date().toISOString(), aprovado_por: aprovacao.nome,
    licenca: (() => { try { const b = JSON.parse(fs.readFileSync(path.join(KIT, 'licenca.json'), 'utf8')); return { url: b.url, chave_publica: b.chave_publica, codigo: String(cfg.codigo_licenca || process.env.HH_CODIGO_LICENCA || '').trim() }; } catch { return null; } })()
  };
  fs.writeFileSync(path.join(destG, 'guardiao.json'), JSON.stringify(conf, null, 2));
  const node = nodeParaGuardiao(destG), script = path.join(destG, 'guardiao.js');
  passo('Registrando a versão aprovada dos arquivos de configuração');
  const f = await rodar(node, [script, 'aceitar', `instalação aprovada por ${aprovacao.nome}`], { cwd: destG, timeout: 120000 });
  if (!f.ok) throw new Error('guardião: não registrou os arquivos: ' + f.erro.slice(0, 300));
  passo('Fazendo o primeiro backup e a primeira conferência');
  const b = await rodar(node, [script, 'backup'], { cwd: destG, timeout: 600000 });
  const v = await rodar(node, [script, 'verificar'], { cwd: destG, timeout: 600000 });
  passo('Agendando o guardião a cada 5 minutos e na partida do servidor');
  const ag = cfg.guardiao?.agendar === false ? { ok: false, erro: 'agendamento desligado na configuração do assistente' } : await agendar(node, script, aprovacao.nome);
  // a primeira conferência já liga a página de Diagnóstico; confirma que respondeu
  const host = cfg.nome_servidor || os.hostname();
  let diagOk = false;
  for (let i = 0; i < 6 && !diagOk; i++) { try { diagOk = (await fetch(`http://127.0.0.1:${plano.portas.diagnostico}/api/ping`, { signal: AbortSignal.timeout(3000) })).ok; } catch { await new Promise(r => setTimeout(r, 2000)); } }
  const diagnostico = { ok: diagOk, url: `http://${host}:${plano.portas.diagnostico}` };
  evento('guardiao', { agendado: ag.ok, como: ag.como || ag.erro, backup: b.ok, primeira_rodada: v.ok, diagnostico });
  return { pasta: destG, agendado: ag, diagnostico, primeiro_backup: b.ok ? b.saida.trim() : 'falhou: ' + b.erro.slice(0, 200), primeira_rodada: v.saida.trim().split('\n'),
    status: path.join(dest, 'status.html') };
}

module.exports = { instalarGuardiao };
