#!/usr/bin/env node
'use strict';
/*
 * Guardião do Controle de HH: mantém a instalação funcionando sozinha.
 * Roda a cada 5 minutos (tarefa agendada criada na instalação) e, a cada rodada:
 *   1. confere os arquivos de configuração e restaura os que foram alterados ou apagados fora do processo;
 *   2. confere banco, coletor e painéis e reinicia o que parou (até 3 vezes por hora; depois avisa a TI);
 *   3. confere a pasta do SIL; se ela sumir ou parar de receber relatórios, procura a nova
 *      SÓ dentro das pastas que a TI liberou e troca sozinha quando houver uma única pasta certa;
 *   4. confere se os dados continuam chegando e se há espaço em disco;
 *   5. faz o backup diário do banco e das configurações (guarda 14 dias);
 *   6. grava a situação no banco (painel "Saúde do sistema") e em status.html.
 * Comandos:
 *   node guardiao.js verificar          uma rodada (é o que a tarefa agendada chama)
 *   node guardiao.js backup             backup agora
 *   node guardiao.js aceitar "Nome"     a TI aceita uma mudança feita de propósito nos arquivos protegidos
 *   node guardiao.js restaurar ARQUIVO  volta o banco para um backup (pede para digitar RESTAURAR)
 *   node guardiao.js status             mostra a última situação
 * O guardião nunca grava no SIL, nunca procura fora das pastas liberadas e nunca apaga dados do Controle de HH.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const licenca = require('./licenca');

const AQUI = __dirname;
const DEST = path.resolve(AQUI, '..');
const WIN = process.platform === 'win32';
const CFG_ARQ = path.join(AQUI, 'guardiao.json');
const ESTADO_ARQ = path.join(AQUI, 'estado.json');
const MANIF_ARQ = path.join(AQUI, 'manifesto.json');
const COPIAS = path.join(AQUI, 'copias');
const REG = path.join(DEST, 'registros');
const agora = () => new Date();
const iso = d => (d || agora()).toISOString();
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const ler = (f, p) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return p; } };
const gravarJson = (f, v) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); };

// ---------- registro ----------
fs.mkdirSync(REG, { recursive: true });
const SEGREDO = /(senha|password|pwd|token|secret)/i;
function log(tipo, dados = {}) {
  const limpo = JSON.parse(JSON.stringify(dados, (k, v) => (SEGREDO.test(k) ? '***' : v)));
  const d = agora(); const dia = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  fs.appendFileSync(path.join(REG, `guardiao-${dia}.log`), JSON.stringify({ quando: iso(), tipo, ...limpo }) + '\n');
}

function rodar(cmd, args, op = {}) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { cwd: op.cwd || DEST, env: op.env || process.env, windowsHide: true });
    let out = [], err = '';
    const t = setTimeout(() => { p.kill(); err += ' (tempo esgotado)'; }, op.timeout || 60000);
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(t); resolve({ ok: false, saida: '', erro: e.message }); });
    p.on('close', c => { clearTimeout(t); const buf = Buffer.concat(out); resolve({ ok: c === 0, codigo: c, saida: op.binario ? buf : buf.toString(), erro: err }); });
    if (op.entrada != null) p.stdin.end(op.entrada); else p.stdin.end();
  });
}

// ---------- .env ----------
function lerEnv() {
  const env = {};
  try { for (const l of fs.readFileSync(path.join(DEST, '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/); if (m) env[m[1]] = m[2]; } } catch { /* sem .env */ }
  return env;
}
function trocarNoEnv(chave, valor) {
  const arq = path.join(DEST, '.env');
  const linhas = fs.readFileSync(arq, 'utf8').split(/\r?\n/);
  let achou = false;
  const novas = linhas.map(l => (l.startsWith(chave + '=') ? (achou = true, `${chave}=${valor}`) : l));
  if (!achou) novas.splice(novas.length - 1, 0, `${chave}=${valor}`);
  fs.writeFileSync(arq, novas.join('\n'));
}

// ---------- 1. arquivos protegidos ----------
function listaProtegidos(cfg) {
  const fixos = cfg.modo === 'docker'
    ? ['.env', 'docker-compose.yml', 'grafana/preparar-paineis.sh', 'grafana/provisioning/datasources/postgres.yml', 'grafana/provisioning/dashboards/painel.yml']
    : ['.env', WIN ? 'iniciar.cmd' : 'iniciar.sh', WIN ? 'parar.cmd' : 'parar.sh', 'nodered-dados/settings.js', 'grafana-nativo/custom.ini'];
  const pastas = cfg.modo === 'docker' ? ['dados/config', 'grafana/dashboards', 'postgres/init'] : ['dados/config', 'grafana-nativo/dashboards', 'grafana-nativo/provisioning/datasources', 'postgres/init'];
  const lista = [...fixos, 'guardiao/guardiao.json'];
  for (const p of pastas) { try { for (const n of fs.readdirSync(path.join(DEST, p))) if (/\.(json|sql|yml|sh)$/.test(n)) lista.push(`${p}/${n}`); } catch { /* não existe */ } }
  return [...new Set(lista)].filter(f => fs.existsSync(path.join(DEST, f)) || ler(MANIF_ARQ, {})[f]);
}

async function protegerCopia(arq) {
  if (!WIN) { try { fs.chmodSync(arq, 0o600); } catch { /* ok */ } return; }
  await rodar('icacls', [arq, '/inheritance:r', '/grant:r', `${os.userInfo().username}:F`, '*S-1-5-18:F', '*S-1-5-32-544:F']);
}

async function fotografar(cfg, quem, so = null) {
  const manif = so ? ler(MANIF_ARQ, {}) : {};
  fs.mkdirSync(COPIAS, { recursive: true });
  for (const f of so || listaProtegidos(cfg)) {
    const orig = path.join(DEST, f);
    if (!fs.existsSync(orig)) continue;
    const copia = path.join(COPIAS, f.replace(/[\\/]/g, '__'));
    fs.copyFileSync(orig, copia); await protegerCopia(copia);
    manif[f] = { sha256: sha(orig), copia: path.basename(copia), em: iso(), por: quem };
  }
  gravarJson(MANIF_ARQ, manif);
  log('fotografia', { por: quem, arquivos: Object.keys(manif).length, so });
  return manif;
}

async function conferirArquivos(cfg, add) {
  const manif = ler(MANIF_ARQ, null);
  if (!manif) { await fotografar(cfg, 'guardião (primeira rodada)'); return add('arquivos', 'ok', 'Arquivos de configuração registrados pela primeira vez.'); }
  const restaurados = [];
  for (const [f, m] of Object.entries(manif)) {
    const orig = path.join(DEST, f), copia = path.join(COPIAS, m.copia);
    const atual = fs.existsSync(orig) ? sha(orig) : null;
    if (atual === m.sha256) continue;
    if (!fs.existsSync(copia) || sha(copia) !== m.sha256) { add('arquivos', 'critico', `${f} foi alterado e a cópia de segurança também não confere. A TI precisa olhar.`); continue; }
    fs.mkdirSync(path.dirname(orig), { recursive: true });
    if (atual) fs.copyFileSync(orig, path.join(COPIAS, `${m.copia}.alterado-${iso().replace(/[:.]/g, '-')}`));
    fs.copyFileSync(copia, orig);
    restaurados.push({ f, motivo: atual ? 'alterado' : 'apagado' });
  }
  if (!restaurados.length) return add('arquivos', 'ok', `${Object.keys(manif).length} arquivos de configuração conferidos, nenhum alterado.`);
  log('restaurado', { arquivos: restaurados });
  add('arquivos', 'aviso', `Restaurado: ${restaurados.map(r => `${r.f} (${r.motivo})`).join(', ')}. A versão alterada ficou guardada em guardiao/copias. Se a mudança foi de propósito, a TI roda "guardiao aceitar".`,
    'restaurou arquivos');
  return restaurados.some(r => /\.env|compose|iniciar|settings|custom\.ini|provisioning|postgres\.yml|painel\.yml/.test(r.f)) ? 'reiniciar' : null;
}

// ---------- 2. serviços ----------
async function http(url, ms = 6000) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); return { ok: r.ok, corpo: await r.text() }; } catch (e) { return { ok: false, corpo: '', erro: e.message }; }
}
const compose = (cfg, args, op) => rodar('docker', ['compose', '-p', cfg.projeto_docker, ...args], { cwd: DEST, timeout: 300000, ...op });

async function estadoServicos(cfg) {
  const coletor = await http(`http://127.0.0.1:${cfg.portas.coletor}/api/status`);
  const paineis = await http(`http://127.0.0.1:${cfg.portas.paineis}/api/health`);
  let st = {};
  try { st = JSON.parse(coletor.corpo || '{}'); } catch { /* resposta estranha */ }
  return {
    banco: coletor.ok ? st.banco === 'ok' : null,
    coletor: coletor.ok,
    paineis: paineis.ok,
    ultima_importacao: st.ultima_importacao || null
  };
}

function podeReiniciar(estado, svc) {
  const h = (estado.reinicios[svc] || []).filter(t => Date.now() - Date.parse(t) < 3600000);
  estado.reinicios[svc] = h;
  return h.length < (estado.limite_reinicios_hora || 3);
}

async function reiniciar(cfg, svc) {
  if (cfg.modo === 'docker') {
    const r = await compose(cfg, ['up', '-d', '--no-build', ...(svc === 'tudo' ? [] : [svc === 'banco' ? 'banco' : svc])]);
    return r.ok ? null : r.erro.slice(-300);
  }
  // sem Docker: para e inicia de novo pelos scripts que a instalação criou (o banco é o PostgreSQL da TI, não é reiniciado aqui)
  if (svc === 'banco') return 'o banco é o PostgreSQL indicado pela TI; o guardião não reinicia esse serviço';
  const parar = path.join(DEST, WIN ? 'parar.cmd' : 'parar.sh'), iniciar = path.join(DEST, WIN ? 'iniciar.cmd' : 'iniciar.sh');
  await rodar(WIN ? 'cmd.exe' : 'sh', WIN ? ['/c', parar] : [parar], { timeout: 60000 });
  const r = await rodar(WIN ? 'cmd.exe' : 'sh', WIN ? ['/c', iniciar] : [iniciar], { timeout: 120000 });
  if (!r.ok) return (r.erro || 'iniciar falhou').slice(-300);
  return null;
}

async function conferirServicos(cfg, estado, add, forcar) {
  let s = await estadoServicos(cfg);
  const parados = forcar ? ['tudo'] : [!s.coletor && 'coletor', !s.paineis && 'paineis', s.coletor && s.banco === false && 'banco'].filter(Boolean);
  if (cfg.modo === 'docker' && !forcar) {
    const ps = await compose(cfg, ['ps', '-a', '--format', 'json']);
    const linhas = ps.saida.trim().startsWith('[') ? JSON.parse(ps.saida) : ps.saida.trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return {}; } });
    for (const c of linhas) if (c.Service && c.State !== 'running' && !parados.includes(c.Service)) parados.push(c.Service);
  }
  for (const svc of parados) {
    if (!podeReiniciar(estado, svc)) { add('servico:' + svc, 'critico', `${nomeSvc(svc)} parou e já foi reiniciado 3 vezes na última hora. O guardião parou de tentar para não esconder o problema: a TI precisa olhar o registro.`); continue; }
    estado.reinicios[svc].push(iso());
    const erro = await reiniciar(cfg, svc);
    log('reinicio', { servico: svc, erro });
    if (erro) add('servico:' + svc, 'critico', `${nomeSvc(svc)} parado e não voltou: ${erro}`, 'tentou reiniciar');
  }
  if (parados.length) { await new Promise(r => setTimeout(r, cfg.espera_reinicio_ms ?? 45000)); s = await estadoServicos(cfg); }
  for (const [svc, ok] of [['banco', s.banco], ['coletor', s.coletor], ['paineis', s.paineis]]) {
    if (ok && forcar) add('servico:' + svc, 'ok', `${nomeSvc(svc)} reiniciado para voltar à configuração protegida e respondendo.`, 'reiniciou');
    else if (ok) add('servico:' + svc, parados.includes(svc) ? 'aviso' : 'ok', parados.includes(svc) ? `${nomeSvc(svc)} tinha parado e foi reiniciado sozinho.` : `${nomeSvc(svc)} respondendo.`, parados.includes(svc) ? 'reiniciou' : '');
    else if (!add.tem('servico:' + svc)) add('servico:' + svc, 'critico', `${nomeSvc(svc)} não responde.`);
  }
  return s;
}
const nomeSvc = s => ({ banco: 'Banco de dados', coletor: 'Coletor', paineis: 'Painéis', tudo: 'Controle de HH' }[s] || s);

// ---------- 3. pasta do SIL ----------
function raizDoSil(pasta, liberadas) {
  let p = pasta;
  while (/^(\d{4}|\d{1,2}|\d{4}-\d{2}|\d{6})$/.test(path.basename(p)) && !liberadas.some(i => path.resolve(i) === path.resolve(p))) p = path.dirname(p);
  return p;
}
function dentroDasLiberadas(p, liberadas) {
  const r = path.resolve(p).toLowerCase();
  return liberadas.some(l => { const b = path.resolve(l).toLowerCase(); return r === b || r.startsWith(b + path.sep); });
}
function maisNovoXlsx(raiz, prof = 3) {
  let novo = null, n = 0; const fila = [[raiz, 0]];
  while (fila.length && n < 20000) {
    const [p, d] = fila.shift(); let itens;
    try { itens = fs.readdirSync(p, { withFileTypes: true }); } catch { continue; }
    for (const it of itens) {
      n++; const c = path.join(p, it.name);
      if (it.isDirectory() && d < prof) fila.push([c, d + 1]);
      else if (it.isFile() && /\.xlsx$/i.test(it.name) && !it.name.startsWith('~$')) { const m = fs.statSync(c).mtime; if (!novo || m > novo) novo = m; }
    }
  }
  return novo;
}

// Situação da pasta do SIL sem mudar nada (usada pelo guardião e pelo Diagnóstico)
async function situacaoPasta(cfg) {
  const env = lerEnv();
  const chave = cfg.modo === 'docker' ? 'PASTA_SIL_LEITURA' : 'COLETOR_PASTA_SO_LEITURA';
  const atual = env[chave];
  if (!atual || /sil-somente-leitura$/.test(atual)) return { emUso: false, chave, atual };
  const liberadas = cfg.pastas_liberadas || [];
  let existe = false; try { fs.accessSync(atual, fs.constants.R_OK); existe = fs.statSync(atual).isDirectory(); } catch { /* sumiu */ }
  const novo = existe ? maisNovoXlsx(atual) : null;
  const horasSem = novo ? (Date.now() - novo.getTime()) / 3600000 : Infinity;
  const limite = cfg.limite_sem_relatorio_h ?? 3;
  const base = { emUso: true, chave, atual, existe, novo, horasSem, limite, liberadas };
  if (existe && horasSem <= limite) return { ...base, ok: true, raizes: [] };
  // pasta sumiu ou parou de receber: procurar só nas liberadas
  const { procurar } = require('./lib/procurar');
  const r = await procurar({ pastas_procurar: liberadas, procura: { dias: 7 } });
  const candidatas = r.pastas.flatMap(p => p.onde || []).filter(o => o.relatorios > 0)
    .map(o => ({ ...o, raiz: raizDoSil(o.pasta, liberadas) }))
    .filter(o => dentroDasLiberadas(o.raiz, liberadas) && path.resolve(o.raiz) !== path.resolve(atual))
    .filter(o => !novo || new Date(o.mais_novo) > novo);
  const raizes = [...new Map(candidatas.map(c => [path.resolve(c.raiz), c])).values()];
  const motivo = existe ? (novo ? `a pasta do SIL está sem relatório novo há ${Math.round(horasSem)} h` : 'a pasta do SIL está vazia, sem nenhum relatório') : `a pasta do SIL (${atual}) sumiu ou ficou sem acesso`;
  return { ...base, ok: false, raizes, motivo };
}

async function trocarPasta(cfg, estado, sit, nova, quem) {
  trocarNoEnv(sit.chave, nova.raiz);
  await fotografar(cfg, quem, ['.env']);
  const erro = await reiniciar(cfg, 'coletor');
  estado.pastas_anteriores = [...(estado.pastas_anteriores || []), { de: sit.atual, para: nova.raiz, em: iso(), por: quem }].slice(-10);
  log('pasta_trocada', { de: sit.atual, para: nova.raiz, motivo: sit.motivo, relatorios: nova.relatorios, erro, por: quem });
  return erro;
}

async function conferirPasta(cfg, estado, add) {
  const sit = await situacaoPasta(cfg);
  if (!sit.emUso) return add('pasta_sil', 'ok', 'Coleta pela pasta do SIL não está em uso nesta instalação.');
  if (sit.ok) return add('pasta_sil', 'ok', `Pasta do SIL ok: relatório mais novo de ${quando(sit.novo)}.`);
  const { raizes, motivo, existe, atual } = sit;
  if (raizes.length === 1) {
    const nova = raizes[0];
    await trocarPasta(cfg, estado, sit, nova, 'guardião (pasta do SIL mudou)');
    return add('pasta_sil', 'aviso', `${motivo[0].toUpperCase() + motivo.slice(1)}. Achei os relatórios em ${nova.raiz} (${nova.relatorios} relatório(s), mais novo de ${quando(new Date(nova.mais_novo))}) e passei a ler de lá.`, 'trocou a pasta');
  }
  if (raizes.length > 1) {
    log('pasta_ambigua', { atual, candidatas: raizes.map(c => c.raiz) });
    return add('pasta_sil', 'critico', `${motivo[0].toUpperCase() + motivo.slice(1)}. Há ${raizes.length} pastas com relatórios novos (${raizes.map(c => c.raiz).join('; ')}). Não troquei sozinho: a TI escolhe a certa na página de configuração.`);
  }
  return add('pasta_sil', existe ? 'aviso' : 'critico', `${motivo[0].toUpperCase() + motivo.slice(1)}. Procurei nas pastas liberadas pela TI e não achei relatórios mais novos. Pode ser parada da linha ou do extrator do SIL.`);
}

// ---------- 4. dados chegando e disco ----------
function conferirDados(cfg, s, add) {
  if (!s.coletor) return;
  if (!s.ultima_importacao) return add('dados', 'aviso', 'Ainda não chegou nenhum dado ao Controle de HH.');
  const h = (Date.now() - Date.parse(s.ultima_importacao)) / 3600000;
  const limite = cfg.limite_sem_dados_h ?? 3;
  add('dados', h > limite ? 'aviso' : 'ok', h > limite ? `Último dado recebido em ${quando(new Date(s.ultima_importacao))}, há ${Math.round(h)} h.` : `Dados chegando: último às ${quando(new Date(s.ultima_importacao))}.`);
}
function conferirDisco(cfg, add) {
  try {
    const st = fs.statfsSync(DEST); const livre = st.bavail * st.bsize, total = st.blocks * st.bsize, pct = livre / total * 100;
    const gbL = Math.round(livre / 1024 ** 3 * 10) / 10;
    if (pct < 5) { limparBackups(cfg, 3); add('disco', 'critico', `Disco quase cheio: ${gbL} GB livres (${pct.toFixed(0)}%). Apaguei os backups mais antigos, mantendo os 3 últimos.`, 'limpou backups antigos'); }
    else add('disco', pct < 15 ? 'aviso' : 'ok', `${gbL} GB livres no disco (${pct.toFixed(0)}%).`);
  } catch (e) { add('disco', 'aviso', 'Não consegui ler o espaço em disco: ' + e.message); }
}

// ---------- 5. backup ----------
const PASTA_BK = cfg => path.resolve(DEST, cfg.backup?.pasta || 'backups');
function limparBackups(cfg, manter) {
  const p = PASTA_BK(cfg); let arqs = [];
  try { arqs = fs.readdirSync(p).filter(n => /^controle_hh-\d{8}-\d{4}\.(dump|config\.json)$/.test(n)).sort(); } catch { return; }
  const dias = [...new Set(arqs.map(n => n.slice(12, 25)))];
  for (const d of dias.slice(0, Math.max(0, dias.length - manter))) for (const n of arqs.filter(a => a.includes(d))) fs.rmSync(path.join(p, n));
}
async function fazerBackup(cfg) {
  const p = PASTA_BK(cfg); fs.mkdirSync(p, { recursive: true });
  const d = agora(); const marca = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const arq = path.join(p, `controle_hh-${marca}.dump`);
  let r;
  if (cfg.modo === 'docker') r = await compose(cfg, ['exec', '-T', 'banco', 'pg_dump', '-U', 'hh_app', '-Fc', 'controle_hh'], { binario: true, timeout: 1800000 });
  else { const env = lerEnv(); r = await rodar(cfg.pg_dump || 'pg_dump', ['-Fc', '-h', env.PGHOST, '-p', env.PGPORT || '5432', '-U', 'hh_app', 'controle_hh'], { binario: true, timeout: 1800000, env: { ...process.env, PGPASSWORD: env.BANCO_SENHA } }); }
  if (!r.ok || !r.saida.length) { log('backup', { ok: false, erro: String(r.erro).slice(0, 300) }); return { ok: false, erro: String(r.erro).slice(0, 200) || 'backup vazio' }; }
  fs.writeFileSync(arq, r.saida); await protegerCopia(arq);
  fs.writeFileSync(path.join(p, `controle_hh-${marca}.config.json`), JSON.stringify({ criado: iso(), manifesto: ler(MANIF_ARQ, {}) }, null, 2));
  const bytes = r.saida.length;
  // confere se o arquivo abre: o cabeçalho do formato custom do pg_dump começa com PGDMP
  const valido = r.saida.slice(0, 5).toString() === 'PGDMP';
  limparBackups(cfg, cfg.backup?.manter_dias ?? 14);
  log('backup', { ok: valido, arquivo: path.basename(arq), bytes });
  return valido ? { ok: true, arquivo: arq, bytes } : { ok: false, erro: 'arquivo de backup não confere' };
}
async function conferirBackup(cfg, estado, add) {
  const [h, m] = String(cfg.backup?.hora || '02:30').split(':').map(Number);
  const hoje = agora().toLocaleDateString('sv-SE');
  const passou = agora().getHours() * 60 + agora().getMinutes() >= h * 60 + m;
  if (passou && estado.ultimo_backup_dia !== hoje) {
    const b = await fazerBackup(cfg);
    if (b.ok) { estado.ultimo_backup_dia = hoje; estado.ultimo_backup = { em: iso(), arquivo: path.basename(b.arquivo), bytes: b.bytes }; }
    else return add('backup', 'critico', 'O backup de hoje falhou: ' + b.erro, 'tentou backup');
  }
  const u = estado.ultimo_backup;
  if (!u) return add('backup', 'aviso', `Ainda não houve backup. O primeiro sai hoje às ${cfg.backup?.hora || '02:30'}.`);
  const horas = (Date.now() - Date.parse(u.em)) / 3600000;
  add('backup', horas > 30 ? 'aviso' : 'ok', `Último backup em ${quando(new Date(u.em))} (${Math.round(u.bytes / 1024)} KB), guardando ${cfg.backup?.manter_dias ?? 14} dias.${cfg.vm ? ' O snapshot da VM fica com a TI.' : ''}`);
}

// ---------- 6. gravar a situação ----------
const quando = d => d ? d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';
const lit = s => s == null ? 'NULL' : "'" + String(s).replace(/'/g, "''") + "'";
const SQL_TABELAS = `CREATE TABLE IF NOT EXISTS hh.saude_atual (item text PRIMARY KEY, nivel text NOT NULL, mensagem text NOT NULL, acao text, desde timestamptz NOT NULL DEFAULT now(), conferido timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS hh.saude_evento (id bigserial PRIMARY KEY, quando timestamptz NOT NULL DEFAULT now(), item text NOT NULL, nivel text NOT NULL, mensagem text NOT NULL, acao text);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='grafana_leitura') THEN GRANT SELECT ON hh.saude_atual, hh.saude_evento TO grafana_leitura; END IF; END $$;`;
async function gravarBanco(cfg, itens) {
  const sql = [SQL_TABELAS, 'BEGIN;'];
  for (const i of itens) {
    sql.push(`INSERT INTO hh.saude_atual (item,nivel,mensagem,acao,desde,conferido) VALUES (${lit(i.item)},${lit(i.nivel)},${lit(i.msg)},${lit(i.acao || null)},now(),now())
      ON CONFLICT (item) DO UPDATE SET desde = CASE WHEN hh.saude_atual.nivel = EXCLUDED.nivel THEN hh.saude_atual.desde ELSE now() END, nivel=EXCLUDED.nivel, mensagem=EXCLUDED.mensagem, acao=EXCLUDED.acao, conferido=now();`);
    if (i.nivel !== 'ok' || i.acao) sql.push(`INSERT INTO hh.saude_evento (item,nivel,mensagem,acao) VALUES (${lit(i.item)},${lit(i.nivel)},${lit(i.msg)},${lit(i.acao || null)});`);
  }
  sql.push(`INSERT INTO hh.saude_atual (item,nivel,mensagem) VALUES ('guardiao','ok','Guardião rodando a cada ${cfg.intervalo_min || 5} min.') ON CONFLICT (item) DO UPDATE SET conferido=now(), nivel='ok';`);
  sql.push(`DELETE FROM hh.saude_evento WHERE quando < now() - interval '180 days';`, 'COMMIT;');
  if (cfg.modo === 'docker') {
    const r = await compose(cfg, ['exec', '-T', 'banco', 'psql', '-U', 'hh_app', '-d', 'controle_hh', '-q', '-v', 'ON_ERROR_STOP=1'], { entrada: sql.join('\n'), timeout: 60000 });
    return r.ok ? null : r.erro.slice(0, 200);
  }
  try {
    const { Client } = require('pg');
    const env = lerEnv(); const c = new Client({ host: env.PGHOST, port: Number(env.PGPORT || 5432), user: 'hh_app', password: env.BANCO_SENHA, database: 'controle_hh', connectionTimeoutMillis: 8000 });
    await c.connect(); try { await c.query(sql.join('\n')); } finally { await c.end(); }
    return null;
  } catch (e) { return e.message; }
}

function statusHtml(itens, cfg) {
  const cor = { ok: '#1f9d6b', aviso: '#d08a12', critico: '#c8372d' }, rot = { ok: 'Tudo certo', aviso: 'Atenção', critico: 'Precisa da TI' };
  const pior = itens.some(i => i.nivel === 'critico') ? 'critico' : itens.some(i => i.nivel === 'aviso') ? 'aviso' : 'ok';
  const nome = i => ({ arquivos: 'Arquivos de configuração', pasta_sil: 'Pasta do SIL', dados: 'Dados chegando', disco: 'Espaço em disco', backup: 'Backup', diagnostico: 'Página de Diagnóstico' }[i] || nomeSvc(i.replace('servico:', '')));
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="refresh" content="60"><title>Controle de HH · Saúde</title><style>body{margin:0;font:15px/1.45 system-ui,"Segoe UI",sans-serif;background:#041525;color:#effaff}
main{max-width:860px;margin:0 auto;padding:26px 18px}h1{font-size:20px;margin:0 0 4px}.sub{color:#a7c5d9;font-size:13px;margin:0 0 18px}.topo{padding:14px 18px;border-radius:12px;font-weight:650;margin-bottom:16px;background:${cor[pior]}22;border:1px solid ${cor[pior]}}
.i{display:grid;grid-template-columns:12px 190px 1fr;gap:12px;padding:12px 4px;border-bottom:1px solid #19405f;align-items:start}.b{width:12px;height:12px;border-radius:50%;margin-top:5px}.n{font-weight:600}.a{color:#a7c5d9;font-size:13px}</style></head>
<body><main><h1>Controle de HH · Saúde do sistema</h1><p class="sub">Conferido em ${quando(agora())}${cfg.vm ? ` · máquina virtual (${cfg.vm})` : ''}. Atualiza sozinho a cada minuto.</p><div class="topo">${rot[pior]}</div>
${itens.map(i => `<div class="i"><span class="b" style="background:${cor[i.nivel]}"></span><span class="n">${nome(i.item)}</span><span>${i.msg.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}${i.acao ? `<br><span class="a">Ação do guardião: ${i.acao}</span>` : ''}</span></div>`).join('')}
</main></body></html>`;
}

// ---------- 7. página de Diagnóstico ----------
// O guardião mantém no ar a página onde a TI pede um diagnóstico e autoriza as correções (diagnostico.js).
async function manterDiagnostico(cfg, add) {
  const porta = cfg.portas?.diagnostico;
  if (!porta || cfg.diagnostico === false) return;
  const url = `http://127.0.0.1:${porta}/api/ping`;
  if ((await http(url, 3000)).ok) return add('diagnostico', 'ok', `Página de Diagnóstico no ar (porta ${porta}).`);
  const p = spawn(process.execPath, [path.join(AQUI, 'diagnostico.js'), 'servir'], { cwd: AQUI, detached: true, stdio: 'ignore', windowsHide: true });
  p.unref();
  await new Promise(r => setTimeout(r, 2500));
  const ok = (await http(url, 3000)).ok;
  log('diagnostico_iniciado', { porta, ok });
  add('diagnostico', ok ? 'ok' : 'aviso', ok ? `Página de Diagnóstico ligada (porta ${porta}).` : `A página de Diagnóstico não subiu na porta ${porta}. Veja o registro do guardião.`, ok ? 'ligou a página' : '');
}

// ---------- rodada ----------
async function verificar() {
  const cfg = ler(CFG_ARQ, null);
  if (!cfg) throw new Error('falta guardiao.json: o guardião é configurado pelo assistente na instalação');
  const trava = path.join(AQUI, '.rodando');
  try { const t = fs.statSync(trava); if (Date.now() - t.mtimeMs < 20 * 60000) return console.log('Outra rodada em andamento.'); } catch { /* livre */ }
  fs.writeFileSync(trava, String(process.pid));
  const estado = ler(ESTADO_ARQ, { reinicios: {} }); estado.reinicios ||= {};
  const itens = []; const add = (item, nivel, msg, acao) => itens.push({ item, nivel, msg, acao }); add.tem = item => itens.some(i => i.item === item);
  let lic = null;
  try {
    const pedido = await conferirArquivos(cfg, add);
    // licença e sinal de vida: antes de consertar serviços, porque suspensa = coleta e painéis parados de propósito
    const monitorados = estado.suspensa ? estado.monitorados : await contarMonitorados(cfg);
    if (monitorados) estado.monitorados = monitorados;
    lic = await licenca.rodada(cfg, { ...(await estadoServicos(cfg)), suspensa: !!estado.suspensa, saude_em: estado.ultima?.em, monitorados }, estado.ultima?.itens);
    if (lic.situacao === 'suspensa') await suspender(cfg, estado, lic, add);
    else {
      if (estado.suspensa) await reativar(cfg, estado, add);
      if (lic.aviso) add('licenca', 'aviso', lic.aviso);
      else if (lic.situacao === 'sem_licenca') add('licenca', 'aviso', 'Instalação sem código de licença: o sinal de vida não é enviado.');
      else add('licenca', 'ok', lic.motivo);
      const s = await conferirServicos(cfg, estado, add, pedido === 'reiniciar');
      await conferirPasta(cfg, estado, add);
      conferirDados(cfg, s, add);
    }
    conferirDisco(cfg, add);
    await conferirBackup(cfg, estado, add);
    await manterDiagnostico(cfg, add);
  } catch (e) { add('guardiao', 'critico', 'Erro na rodada do guardião: ' + e.message); log('erro', { erro: e.message, pilha: e.stack }); }
  finally { fs.rmSync(trava, { force: true }); }
  const erroBanco = await gravarBanco(cfg, itens);
  if (erroBanco) log('erro_gravar_banco', { erro: erroBanco });
  estado.ultima = { em: iso(), itens };
  gravarJson(ESTADO_ARQ, estado);
  fs.writeFileSync(path.join(DEST, 'status.html'), statusHtml(itens, cfg));
  log('rodada', { niveis: itens.map(i => `${i.item}:${i.nivel}`) });
  for (const i of itens) console.log(`${i.nivel.padEnd(7)} ${i.item.padEnd(16)} ${i.msg}${i.acao ? '  [' + i.acao + ']' : ''}`);
  if (lic?.diagnostico_pedido) await responderDiagnostico(cfg, estado, lic.diagnostico_pedido, itens);
  return itens;
}

// ---------- diagnóstico pedido à distância pelo fornecedor ----------
// Só lê: roda o mesmo diagnóstico da página da TI (sem corrigir nada) e manda de volta o nome de cada item e a cor.
// Correção nunca é feita à distância: só pela página do Diagnóstico, aqui dentro, com o nome de quem autoriza.
async function responderDiagnostico(cfg, estado, pedido, itens) {
  let achados;
  try { achados = (await require('./diagnostico').diagnosticar()).achados; }
  catch (e) { achados = [{ id: 'diagnostico', nivel: 'critico' }]; log('erro_diagnostico_remoto', { erro: e.message }); }
  licenca.guardarDiagnostico(pedido, achados);
  log('diagnostico_remoto', { pedido, itens: achados.length });
  try { await licenca.rodada(cfg, { ...(await estadoServicos(cfg)), suspensa: !!estado.suspensa, saude_em: estado.ultima?.em, monitorados: estado.monitorados }, itens); }
  catch (e) { log('erro_sinal', { erro: e.message }); }
}

// ---------- relatório de monitorados: só contagens e estado das fontes, consulta só de leitura ----------
const SQL_MONITORADOS = `SET default_transaction_read_only = on;
SELECT json_build_object(
  'linhas', (SELECT json_build_object('ativos', count(*) FILTER (WHERE ativo), 'inativos', count(*) FILTER (WHERE NOT ativo)) FROM hh.equipamento WHERE tipo = 'linha' AND NOT oculto),
  'secoes', (SELECT json_build_object('ativos', count(*) FILTER (WHERE ativo), 'inativos', count(*) FILTER (WHERE NOT ativo)) FROM hh.equipamento WHERE tipo = 'secao' AND NOT oculto),
  'equipamentos', (SELECT json_build_object('ativos', count(*) FILTER (WHERE ativo), 'inativos', count(*) FILTER (WHERE NOT ativo)) FROM hh.equipamento WHERE tipo = 'equipamento' AND NOT oculto),
  'fontes', (SELECT COALESCE(json_agg(json_build_object('tipo', tipo, 'ok', COALESCE(ultimo_erro, '') = '' AND erros_seguidos = 0, 'ultima_leitura', ultima_execucao, 'erros_seguidos', erros_seguidos)), '[]'::json) FROM hh.leitura_estado));`;
async function contarMonitorados(cfg) {
  try {
    let saida;
    if (cfg.modo === 'docker') {
      const r = await compose(cfg, ['exec', '-T', 'banco', 'psql', '-U', 'hh_app', '-d', 'controle_hh', '-At', '-q', '-v', 'ON_ERROR_STOP=1'], { entrada: SQL_MONITORADOS, timeout: 60000 });
      if (!r.ok) return null; saida = r.saida.trim().split('\n').pop();
    } else {
      const { Client } = require('pg');
      const env = lerEnv(); const c = new Client({ host: env.PGHOST, port: Number(env.PGPORT || 5432), user: 'hh_app', password: env.BANCO_SENHA, database: 'controle_hh', connectionTimeoutMillis: 8000 });
      await c.connect(); try { const r = await c.query(SQL_MONITORADOS); saida = JSON.stringify(r[r.length - 1].rows[0].json_build_object); } finally { await c.end(); }
    }
    return licenca.limparMonitorados(JSON.parse(saida));
  } catch { return null; }
}

// ---------- licença suspensa: para coleta e painéis, mostra o aviso, não apaga nada ----------
const vivo = pid => { try { return pid && process.kill(pid, 0); } catch { return false; } };
async function suspender(cfg, estado, lic, add) {
  if (!estado.suspensa) {
    if (cfg.modo === 'docker') await compose(cfg, ['stop', 'coletor', 'paineis']);
    else await rodar(WIN ? 'cmd.exe' : 'sh', WIN ? ['/c', path.join(DEST, 'parar.cmd')] : [path.join(DEST, 'parar.sh')], { timeout: 60000 });
    estado.suspensa = iso(); log('licenca_suspensa', { motivo: lic.motivo });
  }
  if (!vivo(estado.aviso_pid)) {
    const a = spawn(process.execPath, [path.join(AQUI, 'aviso.js'), String(cfg.portas.paineis), String(cfg.portas.coletor)], { detached: true, stdio: 'ignore', windowsHide: true });
    a.unref(); estado.aviso_pid = a.pid;
  }
  add('licenca', 'critico', `Licença suspensa (${lic.motivo}). Coleta e painéis pausados; nenhum dado foi apagado. Volta sozinho quando a licença for reativada.`, 'pausou');
}
async function reativar(cfg, estado, add) {
  if (vivo(estado.aviso_pid)) { try { process.kill(estado.aviso_pid); } catch { /* já saiu */ } }
  await new Promise(r => setTimeout(r, 1500));
  const erro = await reiniciar(cfg, 'tudo');
  if (!erro) await new Promise(r => setTimeout(r, cfg.espera_reinicio_ms ?? 45000)); // dá tempo de subir antes de conferir
  log('licenca_reativada', { erro });
  delete estado.suspensa; delete estado.aviso_pid;
  add('licenca', erro ? 'critico' : 'ok', erro ? `Licença reativada, mas os serviços não voltaram: ${erro}` : 'Licença reativada: coleta e painéis voltaram.', 'reativou');
}

function perguntar(q) { return new Promise(res => { const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, r => { rl.close(); res(r.trim()); }); }); }

module.exports = { AQUI, DEST, CFG_ARQ, ESTADO_ARQ, MANIF_ARQ, COPIAS, REG, ler, gravarJson, lerEnv, sha, iso, log, rodar, http, compose, estadoServicos,
  reiniciar, nomeSvc, situacaoPasta, trocarPasta, fotografar, fazerBackup, limparBackups, PASTA_BK, quando, lit, SQL_TABELAS, verificar };

if (require.main === module) (async () => {
  const cmd = process.argv[2] || 'verificar';
  const cfg = ler(CFG_ARQ, null);
  if (cmd === 'verificar') await verificar();
  else if (cmd === 'backup') { const b = await fazerBackup(cfg); console.log(b.ok ? `Backup: ${b.arquivo}` : 'Falhou: ' + b.erro); if (b.ok) { const e = ler(ESTADO_ARQ, { reinicios: {} }); e.ultimo_backup = { em: iso(), arquivo: path.basename(b.arquivo), bytes: b.bytes }; e.ultimo_backup_dia = agora().toLocaleDateString('sv-SE'); gravarJson(ESTADO_ARQ, e); } }
  else if (cmd === 'aceitar') {
    const nome = process.argv[3] || await perguntar('Nome de quem aceita a mudança (TI): ');
    if (!nome) throw new Error('precisa do nome de quem aceita');
    await fotografar(cfg, nome); console.log('Mudanças aceitas e registradas. A partir de agora estas versões são as protegidas.');
  } else if (cmd === 'restaurar') {
    const arq = process.argv[3]; if (!arq || !fs.existsSync(arq)) throw new Error('informe o arquivo .dump do backup');
    if (await perguntar(`Isto substitui os dados atuais do Controle de HH pelos de ${path.basename(arq)}. Digite RESTAURAR: `) !== 'RESTAURAR') return console.log('Nada foi feito.');
    const dados = fs.readFileSync(arq);
    const r = cfg.modo === 'docker' ? await compose(cfg, ['exec', '-T', 'banco', 'pg_restore', '-U', 'hh_app', '-d', 'controle_hh', '--clean', '--if-exists'], { entrada: dados, timeout: 1800000 })
      : await rodar(cfg.pg_restore || 'pg_restore', ['-h', lerEnv().PGHOST, '-U', 'hh_app', '-d', 'controle_hh', '--clean', '--if-exists', arq], { env: { ...process.env, PGPASSWORD: lerEnv().BANCO_SENHA }, timeout: 1800000 });
    log('restaurar', { arquivo: path.basename(arq), ok: r.ok }); console.log(r.ok ? 'Restaurado.' : 'Falhou: ' + r.erro.slice(0, 400));
  } else if (cmd === 'status') { const e = ler(ESTADO_ARQ, {}); for (const i of e.ultima?.itens || []) console.log(`${i.nivel.padEnd(7)} ${i.item.padEnd(16)} ${i.msg}`); }
  else { console.log('Comandos: verificar | backup | aceitar "Nome" | restaurar ARQUIVO | status'); process.exitCode = 1; }
})().catch(e => { log('erro', { erro: e.message }); console.error('Erro: ' + e.message); process.exitCode = 1; });
