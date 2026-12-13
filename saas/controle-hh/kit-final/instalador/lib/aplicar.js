'use strict';
// Etapa 5: aplicar o plano. Só roda depois da aprovação registrada de alguém da TI.
// Tudo fica dentro da pasta de instalação; no SIL, nada é gravado.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { evento, rodar } = require('./registro');
const { instalarGuardiao } = require('./guardiao');
const { KIT, PACOTES } = require('./plano');

const WIN = process.platform === 'win32';
const senhaNova = () => crypto.randomBytes(18).toString('base64url');
const espera = ms => new Promise(r => setTimeout(r, ms));

function copiar(origem, destino, pular = []) {
  const st = fs.statSync(origem);
  if (st.isDirectory()) {
    if (pular.includes(path.basename(origem))) return;
    fs.mkdirSync(destino, { recursive: true });
    for (const n of fs.readdirSync(origem)) copiar(path.join(origem, n), path.join(destino, n), pular);
  } else fs.copyFileSync(origem, destino);
}

async function protegerArquivo(arq) {
  if (!WIN) { fs.chmodSync(arq, 0o600); return; }
  // Windows: só a conta que instalou e os administradores leem o arquivo de senhas
  await rodar('icacls', [arq, '/inheritance:r', '/grant:r', `${os.userInfo().username}:F`, '*S-1-5-32-544:F']);
}

function escreverEnv(arq, valores) {
  const linhas = ['# Gerado pelo assistente de instalação do Controle de HH. Contém senhas: não copie nem envie este arquivo.'];
  for (const [k, v] of Object.entries(valores)) linhas.push(`${k}=${v ?? ''}`);
  fs.writeFileSync(arq, linhas.join('\n') + '\n');
}

async function esperarHttp(url, ok, limiteMs) {
  const fim = Date.now() + limiteMs; let ultimo = '';
  while (Date.now() < fim) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(4000) }); const corpo = await r.text(); if (ok(r, corpo)) return true; ultimo = `${r.status}`; }
    catch (e) { ultimo = e.message; }
    await espera(2000);
  }
  throw new Error(`não respondeu a tempo: ${url} (${ultimo})`);
}

// Arquivos de configuração da coleta (consultas do SIL e tags OPC), sempre sem senhas
function escreverConfigColeta(pastaConfig, cfg, plano, rotas) {
  fs.mkdirSync(pastaConfig, { recursive: true });
  let consultas = [];
  if (plano.coleta.banco.usar === 'ligado') consultas = cfg.banco_sil.consultas;
  else if (plano.coleta.banco.usar === 'preparado') {
    // Rascunho para conferir com a Vertech: desligado até alguém revisar
    consultas = (rotas.banco.detalhes?.tabelas || []).slice(0, 3).map((t, i) => ({
      nome: `rascunho_${i + 1}`, ativo: false, destino: 'producao_hora', revisar: `tabela ${t.nome}; colunas parecidas: ${t.achou.join(', ')}`,
      sql: `SELECT ... FROM ${t.nome} WHERE ${t.marca_sugerida || 'COLUNA_DE_ATUALIZACAO'} > :marca ORDER BY ${t.marca_sugerida || 'COLUNA_DE_ATUALIZACAO'}`,
      marca: t.marca_sugerida || '', marca_tipo: 'data', marca_inicial: '' }));
  }
  if (consultas.length) fs.writeFileSync(path.join(pastaConfig, 'consultas-sil.json'), JSON.stringify(consultas, null, 2));
  if (plano.coleta.opc.usar) {
    // só as tags que o servidor OPC UA confirmou que existem
    const ok = new Set((rotas.opc.detalhes?.tags || []).filter(t => t.existe).map(t => t.tag));
    fs.writeFileSync(path.join(pastaConfig, 'opc-tags.json'), JSON.stringify((cfg.opc.tags || []).filter(t => ok.has(t.tag)), null, 2));
  }
}

function configColeta(cfg, plano) {
  const b = cfg.banco_sil || {}, o = cfg.opc || {}, r = cfg.ritmo || {};
  const c = { pasta_vigiar: 'sim', pasta_intervalo_s: String(r.pasta_intervalo_s ?? 60), metodo: plano.coleta.banco.usar === 'ligado' ? 'banco_leitura' : plano.coleta.pasta.usar ? 'pasta_xlsx' : 'upload' };
  if (plano.coleta.banco.usar !== 'nao') Object.assign(c, {
    banco_ativo: plano.coleta.banco.usar === 'ligado' ? 'sim' : 'nao', banco_motor: b.motor, banco_host: b.host, banco_porta: String(b.porta || ''),
    banco_base: b.base || '', banco_usuario: b.usuario || '', banco_intervalo_s: String(r.banco_intervalo_s ?? 60), banco_intervalo_max_s: String(r.banco_intervalo_max_s ?? 900),
    banco_limite_linhas: String(r.banco_limite_linhas ?? 5000) });
  if (plano.coleta.opc.usar) Object.assign(c, { opc_ativo: 'sim', opc_endpoint: o.endpoint, opc_seguranca: o.seguranca || 'None', opc_usuario: o.usuario || '', opc_amostragem_ms: String(o.amostragem_ms ?? 1000) });
  return c;
}

async function gravarConfigColeta(porta, senhaConfig, c) {
  const r = await fetch(`http://127.0.0.1:${porta}/api/config`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-senha': senhaConfig }, body: JSON.stringify(c) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error('configuração da coleta recusada: ' + (j.erros || []).join('; '));
}

// ---------------- com Docker ----------------
async function aplicarDocker(cfg, plano, rotas, segredos, passo) {
  const dest = path.resolve(cfg.pasta_instalacao);
  passo('Copiando o kit');
  fs.mkdirSync(dest, { recursive: true });
  for (const n of ['docker-compose.yml', '.env.exemplo', 'postgres', 'grafana', 'nodered', 'modelos', 'painel', 'INSTALAR.md', 'LEIA-ME.md'])
    if (fs.existsSync(path.join(KIT, n))) copiar(path.join(KIT, n), path.join(dest, n), ['node_modules']);
  fs.mkdirSync(path.join(dest, 'dados', 'config'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'sil-somente-leitura'), { recursive: true });
  passo('Criando o arquivo .env com senhas aleatórias');
  const host = cfg.nome_servidor || os.hostname();
  const env = {
    BANCO_SENHA: senhaNova(), GRAFANA_DB_SENHA: senhaNova(), GRAFANA_ADMIN_SENHA: senhaNova(), CONFIG_SENHA: senhaNova(), EDITOR_SENHA: senhaNova(),
    PASTA_SIL: './dados', PASTA_SIL_LEITURA: plano.coleta.pasta.usar ? plano.coleta.pasta.caminho : './sil-somente-leitura',
    PORTA_PAINEIS: plano.portas.paineis, PORTA_CONFIG: plano.portas.coletor,
    PORTA_DEMO: 8080, URL_PAINEIS: `http://${host}:${plano.portas.paineis}`, URL_CONFIG: `http://${host}:${plano.portas.coletor}`, URL_DIAGNOSTICO: `http://${host}:${plano.portas.diagnostico}`,
    SIL_BANCO_SENHA: plano.coleta.banco.usar !== 'nao' ? (segredos.sil_banco_senha ?? '') : '',
    SIL_BANCO_TLS: cfg.banco_sil?.tls || 'sim', SIL_BANCO_CONFIAR_CERTIFICADO: cfg.banco_sil?.confiar_certificado || 'nao',
    OPC_SENHA: plano.coleta.opc.usar ? (segredos.opc_senha ?? '') : ''
  };
  const arqEnv = path.join(dest, '.env');
  if (fs.existsSync(arqEnv)) throw new Error(`já existe ${arqEnv}: o Controle de HH parece instalado nesta pasta. Nada foi alterado.`);
  escreverEnv(arqEnv, env); await protegerArquivo(arqEnv);
  escreverConfigColeta(path.join(dest, 'dados', 'config'), cfg, plano, rotas);
  const projeto = cfg.projeto_docker || 'controle-hh';
  if (plano.docker.usar_pacote) {
    passo('Carregando as imagens do pacote offline');
    const r = await rodar('docker', ['load', '-i', path.join(PACOTES, 'imagens-docker.tar')], { timeout: 900000 });
    if (!r.ok) throw new Error('docker load falhou: ' + r.erro.slice(0, 300));
  }
  passo('Subindo banco, coletor e painéis');
  const temColetor = (await rodar('docker', ['image', 'inspect', 'controle-hh/coletor:1.3'])).ok;
  const r = await rodar('docker', ['compose', '-p', projeto, 'up', '-d', temColetor ? '--no-build' : '--build'], { cwd: dest, timeout: 1200000 });
  if (!r.ok) throw new Error('docker compose falhou: ' + r.erro.slice(-400));
  passo('Conferindo se os serviços respondem');
  await esperarHttp(`http://127.0.0.1:${plano.portas.coletor}/api/status`, (x, c) => x.ok && c.includes('"banco":"ok"'), 180000);
  await esperarHttp(`http://127.0.0.1:${plano.portas.paineis}/api/health`, x => x.ok, 180000);
  passo('Gravando a configuração da coleta');
  await gravarConfigColeta(plano.portas.coletor, env.CONFIG_SENHA, configColeta(cfg, plano));
  return { pasta: dest, projeto_docker: projeto, demo: `http://${host}:${env.PORTA_DEMO}`, paineis: env.URL_PAINEIS, configuracao: env.URL_CONFIG, senhas_em: arqEnv };
}

// ---------------- sem Docker ----------------
async function prepararBancoNativo(cfg, env) {
  const { Client } = require('pg');
  const pe = cfg.postgres_existente;
  const base = { host: pe.host, port: Number(pe.porta) || 5432, connectionTimeoutMillis: 8000 };
  const adm = new Client({ ...base, user: pe.admin_usuario, password: env.__pg_admin, database: pe.admin_base || 'postgres', application_name: 'ControleHH-assistente' });
  await adm.connect();
  try {
    const ja = await adm.query(`SELECT (SELECT count(*) FROM pg_database WHERE datname='controle_hh')::int AS db,
      (SELECT count(*) FROM pg_roles WHERE rolname IN ('hh_app','grafana_leitura'))::int AS papeis`);
    if (ja.rows[0].db || ja.rows[0].papeis) throw new Error('o PostgreSQL indicado já tem o banco controle_hh ou os usuários hh_app/grafana_leitura. Nada foi alterado; confira com a TI.');
    const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
    await adm.query(`CREATE ROLE hh_app LOGIN PASSWORD ${lit(env.BANCO_SENHA)}`);
    await adm.query(`CREATE ROLE grafana_leitura LOGIN PASSWORD ${lit(env.GRAFANA_DB_SENHA)}`);
    await adm.query('CREATE DATABASE controle_hh OWNER hh_app');
    evento('banco_nativo', { criado: 'controle_hh', usuarios: ['hh_app', 'grafana_leitura'] });
  } finally { await adm.end().catch(() => {}); }
  const app = new Client({ ...base, user: 'hh_app', password: env.BANCO_SENHA, database: 'controle_hh' });
  await app.connect();
  try {
    for (const f of fs.readdirSync(path.join(KIT, 'postgres', 'init')).filter(n => n.endsWith('.sql')).sort()) await app.query(fs.readFileSync(path.join(KIT, 'postgres', 'init', f), 'utf8'));
  } finally { await app.end().catch(() => {}); }
}

function iniciarProcesso(nome, cmd, args, env, cwd, pastaLog) {
  const log = fs.openSync(path.join(pastaLog, `${nome}.log`), 'a');
  const p = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  p.unref();
  evento('processo', { nome, pid: p.pid });
  return p.pid;
}

async function aplicarNativo(cfg, plano, rotas, segredos, passo) {
  const dest = path.resolve(cfg.pasta_instalacao);
  const arqEnv = path.join(dest, '.env');
  if (fs.existsSync(arqEnv)) throw new Error(`já existe ${arqEnv}: o Controle de HH parece instalado nesta pasta. Nada foi alterado.`);
  passo('Copiando o kit');
  fs.mkdirSync(dest, { recursive: true });
  for (const n of ['postgres', 'grafana', 'nodered', 'modelos', 'INSTALAR.md', 'LEIA-ME.md'])
    if (fs.existsSync(path.join(KIT, n))) copiar(path.join(KIT, n), path.join(dest, n), ['node_modules']);
  const rt = path.join(dest, 'programas'); fs.mkdirSync(rt, { recursive: true });
  const logs = path.join(dest, 'registros'); fs.mkdirSync(logs, { recursive: true });
  const host = cfg.nome_servidor || os.hostname();
  const pe = cfg.postgres_existente;
  const env = {
    BANCO_SENHA: senhaNova(), GRAFANA_DB_SENHA: senhaNova(), GRAFANA_ADMIN_SENHA: senhaNova(), CONFIG_SENHA: senhaNova(), EDITOR_SENHA: senhaNova(),
    PGHOST: pe.host, PGPORT: String(pe.porta || 5432), PGDATABASE: 'controle_hh', PGUSER: 'hh_app',
    PORTA_COLETOR: plano.portas.coletor, ENDERECO_COLETOR: '0.0.0.0', PORTA_PAINEIS: plano.portas.paineis,
    COLETOR_DIR: path.join(dest, 'nodered', 'coletor'), WEB_DIR: path.join(dest, 'nodered', 'web'), PASTA_DADOS: path.join(dest, 'dados'),
    COLETOR_PASTA_SO_LEITURA: plano.coleta.pasta.usar ? plano.coleta.pasta.caminho : '',
    GRAFANA_URL_PUBLICA: `http://${host}:${plano.portas.paineis}`, URL_CONFIG: `http://${host}:${plano.portas.coletor}`, URL_DIAGNOSTICO: `http://${host}:${plano.portas.diagnostico}`,
    SIL_BANCO_SENHA: plano.coleta.banco.usar !== 'nao' ? (segredos.sil_banco_senha ?? '') : '',
    SIL_BANCO_TLS: cfg.banco_sil?.tls || 'sim', SIL_BANCO_CONFIAR_CERTIFICADO: cfg.banco_sil?.confiar_certificado || 'nao',
    OPC_SENHA: plano.coleta.opc.usar ? (segredos.opc_senha ?? '') : '', TZ: 'America/Sao_Paulo'
  };
  env.PGPASSWORD = env.BANCO_SENHA; env.NODE_RED_CREDENTIAL_SECRET = env.BANCO_SENHA;

  passo('Criando o banco controle_hh no PostgreSQL indicado');
  await prepararBancoNativo(cfg, { ...env, __pg_admin: segredos.pg_admin_senha ?? process.env.ASSISTENTE_PG_ADMIN_SENHA ?? '' });

  passo('Preparando o coletor (Node-RED)');
  const coletorDir = env.COLETOR_DIR;
  if (fs.existsSync(path.join(PACOTES, 'coletor', 'node_modules'))) copiar(path.join(PACOTES, 'coletor', 'node_modules'), path.join(coletorDir, 'node_modules'));
  else if (fs.existsSync(path.join(KIT, 'nodered', 'coletor', 'node_modules'))) copiar(path.join(KIT, 'nodered', 'coletor', 'node_modules'), path.join(coletorDir, 'node_modules'));
  else { const r = await rodar(WIN ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: coletorDir, timeout: 600000 }); if (!r.ok) throw new Error('npm ci do coletor falhou'); }
  const nrBase = path.join(rt, 'node-red');
  if (fs.existsSync(path.join(PACOTES, 'node-red'))) copiar(path.join(PACOTES, 'node-red'), nrBase);
  else { fs.mkdirSync(nrBase, { recursive: true }); const r = await rodar(WIN ? 'npm.cmd' : 'npm', ['install', '--prefix', nrBase, 'node-red@4.0.9', '--no-audit', '--no-fund'], { timeout: 900000 }); if (!r.ok) throw new Error('instalação do Node-RED falhou'); }
  env.NODE_RED_DIR = nrBase;
  const userDir = path.join(dest, 'nodered-dados'); fs.mkdirSync(userDir, { recursive: true });
  fs.copyFileSync(path.join(dest, 'nodered', 'settings.js'), path.join(userDir, 'settings.js'));
  fs.copyFileSync(path.join(dest, 'nodered', 'flows.json'), path.join(userDir, 'flows.json'));
  for (const d of ['entrada', 'processados', 'erros', 'config']) fs.mkdirSync(path.join(env.PASTA_DADOS, d), { recursive: true });
  escreverConfigColeta(path.join(env.PASTA_DADOS, 'config'), cfg, plano, rotas);

  passo('Preparando os painéis (Grafana)');
  const gHome = path.join(rt, 'grafana'); copiar(path.join(PACOTES, 'grafana'), gHome);
  const gCfg = path.join(dest, 'grafana-nativo'); const gDash = path.join(gCfg, 'dashboards');
  fs.mkdirSync(path.join(gCfg, 'provisioning', 'datasources'), { recursive: true }); fs.mkdirSync(path.join(gCfg, 'provisioning', 'dashboards'), { recursive: true });
  fs.mkdirSync(gDash, { recursive: true });
  for (const f of fs.readdirSync(path.join(dest, 'grafana', 'dashboards')))
    fs.writeFileSync(path.join(gDash, f), fs.readFileSync(path.join(dest, 'grafana', 'dashboards', f), 'utf8').split('${URL_CONFIG}').join(env.URL_CONFIG).split('${URL_DIAGNOSTICO}').join(env.URL_DIAGNOSTICO));
  fs.writeFileSync(path.join(gCfg, 'provisioning', 'datasources', 'postgres.yml'),
    fs.readFileSync(path.join(dest, 'grafana', 'provisioning', 'datasources', 'postgres.yml'), 'utf8').replace('url: banco:5432', `url: ${pe.host}:${pe.porta || 5432}`));
  fs.writeFileSync(path.join(gCfg, 'provisioning', 'dashboards', 'painel.yml'),
    fs.readFileSync(path.join(dest, 'grafana', 'provisioning', 'dashboards', 'painel.yml'), 'utf8').replace('/var/lib/grafana/dashboards', gDash.replace(/\\/g, '/')));
  const ini = `[server]\nhttp_port = ${plano.portas.paineis}\n[paths]\ndata = ${path.join(dest, 'grafana-dados')}\nlogs = ${logs}\nprovisioning = ${path.join(gCfg, 'provisioning')}\n` +
    `[security]\nadmin_user = admin\ndisable_gravatar = true\n[auth.anonymous]\nenabled = true\norg_role = Viewer\n[users]\nallow_sign_up = false\ndefault_locale = pt-BR\n` +
    `[analytics]\nreporting_enabled = false\ncheck_for_updates = false\ncheck_for_plugin_updates = false\n[news]\nnews_feed_enabled = false\n[snapshots]\nexternal_enabled = false\n[plugins]\npublic_key_retrieval_disabled = true\n` +
    `[dashboards]\ndefault_home_dashboard_path = ${path.join(gDash, '00-visao-geral.json')}\n`;
  fs.writeFileSync(path.join(gCfg, 'custom.ini'), ini);
  env.GF_SECURITY_ADMIN_PASSWORD = env.GRAFANA_ADMIN_SENHA;

  passo('Criando os scripts iniciar e parar');
  escreverEnv(arqEnv, env); await protegerArquivo(arqEnv);
  const nrJs = path.join(nrBase, 'node_modules', 'node-red', 'red.js');
  const gBin = path.join(gHome, 'bin', WIN ? 'grafana.exe' : 'grafana');
  if (WIN) {
    fs.writeFileSync(path.join(dest, 'iniciar.cmd'), `@echo off\r\ncd /d "%~dp0"\r\nfor /f "usebackq eol=# tokens=1,* delims==" %%a in (".env") do set "%%a=%%b"\r\n` +
      `start "ControleHH-coletor" /min "${process.execPath}" "${nrJs}" --userDir "${userDir}" --settings "${path.join(userDir, 'settings.js')}"\r\n` +
      `start "ControleHH-paineis" /min "${gBin}" server --homepath "${gHome}" --config "${path.join(gCfg, 'custom.ini')}"\r\n`);
    fs.writeFileSync(path.join(dest, 'parar.cmd'), `@echo off\r\ntaskkill /fi "WINDOWTITLE eq ControleHH-coletor*" /t\r\ntaskkill /fi "WINDOWTITLE eq ControleHH-paineis*" /t\r\n`);
  } else {
    fs.writeFileSync(path.join(dest, 'iniciar.sh'), `#!/bin/sh\ncd "$(dirname "$0")"\nset -a; . ./.env; set +a\n` +
      `nohup "${process.execPath}" "${nrJs}" --userDir "${userDir}" --settings "${path.join(userDir, 'settings.js')}" >> registros/coletor.log 2>&1 &\necho $! > registros/coletor.pid\n` +
      `nohup "${gBin}" server --homepath "${gHome}" --config "${path.join(gCfg, 'custom.ini')}" >> registros/paineis.log 2>&1 &\necho $! > registros/paineis.pid\n`);
    fs.writeFileSync(path.join(dest, 'parar.sh'), `#!/bin/sh\ncd "$(dirname "$0")"\nfor p in coletor paineis; do [ -f registros/$p.pid ] && kill "$(cat registros/$p.pid)" 2>/dev/null; rm -f registros/$p.pid; done\n`);
    fs.chmodSync(path.join(dest, 'iniciar.sh'), 0o755); fs.chmodSync(path.join(dest, 'parar.sh'), 0o755);
  }

  passo('Iniciando coletor e painéis');
  const penv = { ...process.env, ...env };
  const pids = {
    coletor: iniciarProcesso('coletor', process.execPath, [nrJs, '--userDir', userDir, '--settings', path.join(userDir, 'settings.js')], penv, dest, logs),
    paineis: iniciarProcesso('paineis', gBin, ['server', '--homepath', gHome, '--config', path.join(gCfg, 'custom.ini')], penv, dest, logs)
  };
  if (!WIN) for (const [n, p] of Object.entries(pids)) fs.writeFileSync(path.join(logs, `${n}.pid`), String(p));
  passo('Conferindo se os serviços respondem');
  await esperarHttp(`http://127.0.0.1:${plano.portas.coletor}/api/status`, (x, c) => x.ok && c.includes('"banco":"ok"'), 120000);
  await esperarHttp(`http://127.0.0.1:${plano.portas.paineis}/api/health`, x => x.ok, 120000);
  passo('Gravando a configuração da coleta');
  await gravarConfigColeta(plano.portas.coletor, env.CONFIG_SENHA, configColeta(cfg, plano));
  return { pasta: dest, paineis: env.GRAFANA_URL_PUBLICA, configuracao: env.URL_CONFIG, senhas_em: arqEnv, pids,
    iniciar_depois: path.join(dest, WIN ? 'iniciar.cmd' : 'iniciar.sh'),
    observacao: 'Sem Docker, quem religa coletor e painéis quando o servidor reinicia ou algo cai é o guardião (a cada 5 minutos). A TI pode também cadastrar o iniciar como serviço.' };
}

// Depois de subir: espera o coletor ler os primeiros relatórios e cadastrar sozinho linhas, seções e equipamentos
async function esperarEquipamentos(porta, passo, limiteMs = 240000) {
  passo('Lendo os primeiros dados do SIL e cadastrando os equipamentos');
  const fim = Date.now() + limiteMs; let ultimo = null;
  while (Date.now() < fim) {
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/equipamentos`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) { ultimo = await r.json(); if ((ultimo.equipamentos || []).some(e => e.tipo === 'linha')) break; }
    } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 5000));
  }
  const eq = (ultimo && ultimo.equipamentos) || [];
  const conta = t => eq.filter(e => e.tipo === t).length;
  const res = { linhas: conta('linha'), secoes: conta('secao'), equipamentos: conta('equipamento'),
    lista: eq.map(e => ({ tipo: e.tipo_nome, linha: e.linha, nome: e.nome, origem: e.origem, gly_pct: e.gly_pct, paradas: e.paradas })) };
  evento('equipamentos', { linhas: res.linhas, secoes: res.secoes, equipamentos: res.equipamentos });
  if (!eq.length) res.aviso = 'Nenhum dado chegou ainda. Os equipamentos entram sozinhos quando o primeiro relatório do SIL for lido.';
  return res;
}

async function aplicar(cfg, plano, rotas, segredos, aprovacao, aoPasso = () => {}) {
  if (!aprovacao || !aprovacao.nome || !aprovacao.confirmado) throw new Error('aplicação sem aprovação registrada da TI');
  if (plano.modo === 'bloqueado') throw new Error('o plano está bloqueado: ' + plano.faltam.join('; '));
  evento('aprovacao', { aprovado_por: aprovacao.nome, cargo: aprovacao.cargo || '', modo: plano.modo, portas: plano.portas });
  const passo = t => { evento('passo', { passo: t }); aoPasso(t); };
  try {
    const r = plano.modo === 'docker' ? await aplicarDocker(cfg, plano, rotas, segredos, passo) : await aplicarNativo(cfg, plano, rotas, segredos, passo);
    r.equipamentos = await esperarEquipamentos(plano.portas.coletor, passo);
    r.guardiao = await instalarGuardiao(r.pasta, cfg, plano, plano.servidor_resumo || {}, aprovacao, passo);
    evento('instalado', { modo: plano.modo, paineis: r.paineis, configuracao: r.configuracao });
    return r;
  } catch (e) { evento('falhou', { erro: e.message }); throw e; }
}

module.exports = { aplicar, esperarEquipamentos };
