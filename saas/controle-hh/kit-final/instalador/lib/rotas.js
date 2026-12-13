'use strict';
// Etapa 3: testar as rotas até os dados, só com o que a TI informou.
// Uma tentativa por rota, com tempo limite. Nada de adivinhar senha, varrer rede ou portas.
// No banco: conexão de leitura, confere que o usuário NÃO pode alterar dados e lista só nomes de tabelas e colunas.
const { evento } = require('./registro');

const PALAVRAS = { linha: /\blinha|line\b|^lin/, data: /data|date|hora|time|dt_|_dt|periodo/, volume: /volume|qtd|quant|garraf|bottle|pecas|count/,
  gly: /gly|rend|yield|eficien/, turno: /turno|shift/, parada: /parad|stop|down|navio/, corte: /corte|cut|gob/, atualizado: /atualiz|modif|update|alter|timestamp|ts_/ };

function pontuar(colunas) {
  const n = colunas.map(c => c.toLowerCase());
  const tem = k => n.some(c => PALAVRAS[k].test(c));
  const achou = Object.keys(PALAVRAS).filter(tem);
  return { pontos: achou.length + (tem('linha') && tem('data') ? 2 : 0), achou };
}

function candidatas(linhas) { // linhas: [{esquema, tabela, coluna}]
  const t = {};
  for (const l of linhas) (t[`${l.esquema}.${l.tabela}`] ||= []).push(l.coluna);
  return Object.entries(t).map(([nome, cols]) => ({ nome, colunas: cols.length, ...pontuar(cols), marca_sugerida: cols.find(c => PALAVRAS.atualizado.test(c.toLowerCase())) || null }))
    .filter(x => x.pontos >= 3).sort((a, b) => b.pontos - a.pontos).slice(0, 15);
}

async function testarPostgres(b, senha) {
  const { Client } = require('pg');
  const c = new Client({ host: b.host, port: Number(b.porta) || 5432, database: b.base, user: b.usuario, password: senha,
    connectionTimeoutMillis: 8000, statement_timeout: 15000, application_name: 'ControleHH-assistente', options: '-c default_transaction_read_only=on' });
  await c.connect();
  try {
    const q = async s => (await c.query(s)).rows;
    const [info] = await q(`SELECT current_user AS usuario, split_part(version(), ',', 1) AS versao, pg_is_in_recovery() AS replica,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superusuario,
      has_database_privilege(current_user, current_database(), 'CREATE') AS cria_objetos`);
    const [esc] = await q(`SELECT count(*)::int AS n FROM information_schema.table_privileges
      WHERE grantee=current_user AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE')`);
    const cols = await q(`SELECT table_schema AS esquema, table_name AS tabela, column_name AS coluna FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,ordinal_position LIMIT 5000`);
    return { motor: 'postgres', ...info, pode_alterar_dados: info.superusuario || esc.n > 0, cria_objetos: info.cria_objetos, tabelas: candidatas(cols) };
  } finally { await c.end().catch(() => {}); }
}

async function testarSqlServer(b, senha) {
  const mssql = require('mssql');
  const pool = new mssql.ConnectionPool({ server: b.host, port: Number(b.porta) || 1433, database: b.base, user: b.usuario, password: senha,
    connectionTimeout: 8000, requestTimeout: 15000, pool: { max: 1, min: 0 },
    options: { appName: 'ControleHH-assistente', readOnlyIntent: true, encrypt: b.tls !== 'nao', trustServerCertificate: b.confiar_certificado === 'sim' } });
  await pool.connect();
  try {
    const q = async s => (await pool.request().query(s)).recordset;
    const [info] = await q(`SELECT SUSER_SNAME() AS usuario, CAST(SERVERPROPERTY('ProductVersion') AS varchar(40)) AS versao,
      CAST(DATABASEPROPERTYEX(DB_NAME(),'Updateability') AS varchar(20)) AS atualizacao,
      IS_SRVROLEMEMBER('sysadmin') AS sysadmin, IS_ROLEMEMBER('db_owner') AS dono, IS_ROLEMEMBER('db_datawriter') AS escritor`);
    const [esc] = await q(`SELECT COUNT(*) AS n FROM fn_my_permissions(NULL,'DATABASE')
      WHERE permission_name IN ('INSERT','UPDATE','DELETE','ALTER','CONTROL','CREATE TABLE','EXECUTE')`);
    const cols = await q(`SELECT TOP 5000 TABLE_SCHEMA AS esquema, TABLE_NAME AS tabela, COLUMN_NAME AS coluna FROM INFORMATION_SCHEMA.COLUMNS ORDER BY 1,2,ORDINAL_POSITION`);
    return { motor: 'sqlserver', usuario: info.usuario, versao: info.versao, replica: info.atualizacao === 'READ_ONLY',
      pode_alterar_dados: !!(info.sysadmin || info.dono || info.escritor || esc.n > 0), tabelas: candidatas(cols) };
  } finally { await pool.close().catch(() => {}); }
}

async function rotaBanco(cfg, segredos) {
  const b = cfg.banco_sil;
  if (!b || !b.host) return { rota: 'banco', disponivel: false, motivo: 'a TI ainda não informou servidor e usuário só de leitura do SIL' };
  if (!['postgres', 'sqlserver'].includes(b.motor)) return { rota: 'banco', disponivel: false, motivo: `motor "${b.motor || '?'}" ainda sem leitor no Controle de HH` };
  const senha = segredos.sil_banco_senha ?? process.env.ASSISTENTE_SIL_SENHA ?? '';
  evento('rota', { rota: 'banco', motor: b.motor, host: b.host, base: b.base, usuario: b.usuario });
  try {
    const r = b.motor === 'postgres' ? await testarPostgres(b, senha) : await testarSqlServer(b, senha);
    if (r.pode_alterar_dados) {
      evento('rota_recusada', { rota: 'banco', motivo: 'usuário pode alterar dados' });
      return { rota: 'banco', disponivel: false, recusada: true, detalhes: { ...r, tabelas: undefined },
        motivo: 'o usuário informado pode alterar dados no SIL. Por segurança, o assistente não usa esse acesso: peça à TI um usuário só de leitura.' };
    }
    evento('rota_ok', { rota: 'banco', replica: r.replica, tabelas_candidatas: r.tabelas.length });
    return { rota: 'banco', disponivel: true, detalhes: r,
      motivo: r.tabelas.length ? `acesso só de leitura ok; ${r.tabelas.length} tabela(s) parecem ter produção por hora` : 'acesso só de leitura ok, mas nenhuma tabela parecida com produção por hora' };
  } catch (e) {
    evento('rota_falhou', { rota: 'banco', erro: e.message });
    return { rota: 'banco', disponivel: false, motivo: 'não conectou: ' + e.message.slice(0, 200) };
  }
}

async function rotaOpc(cfg, segredos) {
  const o = cfg.opc;
  if (!o || !o.endpoint) return { rota: 'opc', disponivel: false, motivo: 'sem endereço OPC UA informado' };
  const { OPCUAClient, MessageSecurityMode, SecurityPolicy, AttributeIds, UserTokenType } = require('node-opcua-client');
  const modo = MessageSecurityMode[o.seguranca || 'None'] || MessageSecurityMode.None;
  const client = OPCUAClient.create({ applicationName: 'ControleHH-assistente', endpointMustExist: false, securityMode: modo,
    securityPolicy: modo === MessageSecurityMode.None ? SecurityPolicy.None : SecurityPolicy.Basic256Sha256, connectionStrategy: { maxRetry: 0, initialDelay: 500 } });
  evento('rota', { rota: 'opc', endpoint: o.endpoint });
  try {
    await Promise.race([client.connect(o.endpoint), new Promise((_, r) => setTimeout(() => r(new Error('sem resposta em 10 s')), 10000))]);
    const s = await client.createSession(o.usuario ? { type: UserTokenType.UserName, userName: o.usuario, password: segredos.opc_senha ?? process.env.ASSISTENTE_OPC_SENHA ?? '' } : undefined);
    const prod = await s.read({ nodeId: 'ns=0;i=2261', attributeId: AttributeIds.Value });
    const tags = [];
    for (const t of (o.tags || []).slice(0, 50)) {
      const v = await s.read({ nodeId: t.tag, attributeId: AttributeIds.Value });
      tags.push({ tag: t.tag, existe: v.statusCode.isGood(), tipo: v.value?.dataType != null ? String(v.value.dataType) : null });
    }
    await s.close(); await client.disconnect();
    const ok = tags.filter(t => t.existe).length;
    evento('rota_ok', { rota: 'opc', tags_ok: ok, tags: tags.length });
    return { rota: 'opc', disponivel: ok > 0, detalhes: { servidor: prod.value?.value || null, tags },
      motivo: tags.length ? `${ok} de ${tags.length} tag(s) de parada encontradas` : 'servidor respondeu, mas nenhuma tag de parada foi informada' };
  } catch (e) {
    try { await client.disconnect(); } catch { /* ok */ }
    evento('rota_falhou', { rota: 'opc', erro: e.message });
    return { rota: 'opc', disponivel: false, motivo: 'não conectou: ' + e.message.slice(0, 200) };
  }
}

async function rotaApi(cfg) {
  const a = cfg.api_sil;
  if (!a || !a.url) return { rota: 'api', disponivel: false, motivo: 'a Vertech ainda não informou uma API' };
  evento('rota', { rota: 'api', url: a.url });
  try {
    const r = await fetch(a.url, { method: 'GET', signal: AbortSignal.timeout(8000), headers: a.cabecalho_token ? { Authorization: 'Bearer ' + (process.env.ASSISTENTE_API_TOKEN || '') } : {} });
    return { rota: 'api', disponivel: r.ok, detalhes: { status: r.status, tipo: r.headers.get('content-type') }, motivo: r.ok ? 'respondeu' : `respondeu ${r.status}` };
  } catch (e) { return { rota: 'api', disponivel: false, motivo: 'não respondeu: ' + e.message.slice(0, 150) }; }
}

async function testarRotas(cfg, procura, segredos = {}) {
  evento('etapa', { etapa: 'testar rotas' });
  const pasta = procura.melhor
    ? { rota: 'pasta', disponivel: true, detalhes: procura.melhor,
        motivo: `${procura.melhor.relatorios} relatório(s) do SIL em ${procura.melhor.pasta}` + ' (entra só de leitura: o coletor lê sem mover nem apagar nada)' }
    : { rota: 'pasta', disponivel: false, motivo: 'nenhum relatório do SIL nas pastas indicadas' };
  return { pasta, banco: await rotaBanco(cfg, segredos), opc: await rotaOpc(cfg, segredos), api: await rotaApi(cfg),
    manual: { rota: 'manual', disponivel: true, motivo: 'envio pela página de configuração, sempre disponível' } };
}

module.exports = { testarRotas, candidatas };
