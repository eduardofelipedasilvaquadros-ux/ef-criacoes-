'use strict';
// Leitores "quase em tempo real" do Controle de HH, sem pesar no SIL:
//  1. Pasta: lê o arquivo assim que ele chega (evento do sistema de arquivos) e confere a pasta de tempos em tempos.
//  2. Banco do SIL: leitura incremental (só o que mudou desde a última marca), uma consulta por vez, uma conexão só,
//     com limite de linhas e de tempo. Se o SIL demora ou dá erro, o intervalo dobra sozinho; quando melhora, volta.
//  3. OPC UA: assinatura das tags de parada. O servidor avisa a mudança; nada é consultado em ciclo.
// Os painéis nunca consultam o SIL: leem só o banco do Controle de HH.
const fs = require('fs');
const path = require('path');
const coletor = require('./coletor');

const ESQUEMA = fs.existsSync(path.join(__dirname, 'leituras.sql'))
  ? fs.readFileSync(path.join(__dirname, 'leituras.sql'), 'utf8') : null;

const estado = { iniciado: false, pasta: {}, banco: {}, opc: {}, registro: [] };
let timers = new Set();
let vigias = [];
// agenda uma tarefa e esquece o temporizador quando ele dispara (não acumula memória)
function agenda(fn, ms) {
  const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
  timers.add(t);
  return t;
}

function anotar(texto) {
  estado.registro.unshift({ quando: new Date().toISOString(), texto });
  estado.registro.length = Math.min(estado.registro.length, 50);
}

async function cfg(pool) {
  const r = await pool.query('SELECT chave, valor FROM hh.config');
  return Object.fromEntries(r.rows.map(x => [x.chave, x.valor]));
}

async function salvarEstado(pool, fonte, tipo, e) {
  await pool.query(`INSERT INTO hh.leitura_estado (fonte,tipo,marca,ultima_execucao,ultima_duracao_ms,linhas_ultima,ultimo_erro,erros_seguidos,intervalo_atual_s,proxima_execucao,atualizado)
    VALUES ($1,$2,$3,now(),$4,$5,$6,$7,$8::int,now()+$8::int*interval '1 second',now())
    ON CONFLICT (fonte) DO UPDATE SET tipo=EXCLUDED.tipo, marca=COALESCE(EXCLUDED.marca, hh.leitura_estado.marca), ultima_execucao=now(),
      ultima_duracao_ms=EXCLUDED.ultima_duracao_ms, linhas_ultima=EXCLUDED.linhas_ultima, ultimo_erro=EXCLUDED.ultimo_erro,
      erros_seguidos=EXCLUDED.erros_seguidos, intervalo_atual_s=EXCLUDED.intervalo_atual_s, proxima_execucao=EXCLUDED.proxima_execucao, atualizado=now()`,
  [fonte, tipo, e.marca ?? null, e.duracao_ms ?? null, e.linhas ?? null, e.erro ?? null, e.erros_seguidos || 0, Math.round(e.intervalo_s || 0)]);
}

function lerJson(arquivo, padrao) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return padrao; }
}

// ---------------- 1. Pasta vigiada ----------------
function vigiarPasta(pool, base, aoLer) {
  const pastas = [path.join(base, 'entrada')];
  if (process.env.COLETOR_PASTA_SO_LEITURA && fs.existsSync(process.env.COLETOR_PASTA_SO_LEITURA)) pastas.push(process.env.COLETOR_PASTA_SO_LEITURA);
  const espera = (Number(process.env.ESPERA_ARQUIVO_MS) || 10000) + 1500;
  let agendado = null; let rodando = false; let denovo = false;
  const processar = async () => {
    if (rodando) { denovo = true; return; }
    rodando = true;
    try {
      const r = await coletor.processarPasta(pool, base);
      estado.pasta.ultima = new Date().toISOString();
      if (r.length) { estado.pasta.lidos = (estado.pasta.lidos || 0) + r.length; aoLer && aoLer(r); }
    } catch (e) { estado.pasta.erro = e.message; } finally {
      rodando = false;
      if (denovo) { denovo = false; agendar(); }
    }
  };
  const agendar = () => { clearTimeout(agendado); agendado = setTimeout(processar, espera); };
  for (const p of pastas) {
    try {
      if (p === pastas[0]) fs.mkdirSync(p, { recursive: true }); // só a pasta do próprio kit; a do SIL nunca é criada nem alterada
      // na pasta do SIL, vigia também as subpastas (ano/mês); se o sistema não suportar, a conferência periódica cobre
      let w;
      const aoMudar = (tipo, nome) => {
        if (nome && /\.xlsx$/i.test(String(nome)) && !path.basename(String(nome)).startsWith('~$')) { estado.pasta.ultimo_evento = new Date().toISOString(); agendar(); }
      };
      try { w = fs.watch(p, { persistent: false, recursive: p !== pastas[0] }, aoMudar); }
      catch { w = fs.watch(p, { persistent: false }, aoMudar); }
      w.on('error', e => { estado.pasta.vigia_erro = e.message; });
      vigias.push(w);
    } catch (e) {
      // Em algumas pastas de rede o sistema não avisa mudanças. A conferência periódica cobre esse caso.
      estado.pasta.vigia_erro = `${p}: ${e.message}`;
    }
  }
  estado.pasta.vigiando = pastas;
  return { processar };
}

// ---------------- 2. Banco do SIL (incremental) ----------------
const PROIBIDO = /\b(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|exec|execute|into|call|copy|lock)\b/i;
function consultaSegura(sql) {
  const s = String(sql || '').trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(s)) return 'a consulta precisa começar com SELECT ou WITH';
  if (s.includes(';')) return 'só uma consulta por vez';
  if (PROIBIDO.test(s.replace(/'[^']*'/g, "''"))) return 'a consulta tem um comando que altera dados';
  return null;
}

function conexaoSil(c) {
  const senha = process.env.SIL_BANCO_SENHA || '';
  const tempo = Number(c.banco_tempo_max_ms) || 15000;
  if (c.banco_motor === 'postgres') {
    const { Pool, types } = require('pg');
    // timestamp sem fuso: mantém a hora de parede como texto (só nesta conexão com o SIL)
    const tipos = { getTypeParser: (oid, fmt) => oid === 1114 ? (v => v) : types.getTypeParser(oid, fmt) };
    const p = new Pool({ host: c.banco_host, port: Number(c.banco_porta) || 5432, database: c.banco_base, user: c.banco_usuario, password: senha,
      max: 1, idleTimeoutMillis: 60000, connectionTimeoutMillis: 8000, types: tipos, statement_timeout: tempo, application_name: 'ControleHH-coletor',
      options: '-c default_transaction_read_only=on' });
    return {
      motor: 'postgres',
      consultar: async (sql, marca, limite) => (await p.query(sql.replace(/:marca\b/g, '$1').replace(/:limite\b/g, '$2'), [marca, limite])).rows,
      // O usuário do SIL não pode ter nenhum direito de alterar dados. Se tiver, o coletor se recusa a ler.
      permissoes: async () => {
        const r = (await p.query(`SELECT (SELECT rolsuper OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname = current_user) AS admin,
          count(*) FILTER (WHERE has_table_privilege(c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')) AS tabelas_com_escrita,
          count(*) FILTER (WHERE pg_has_role(c.relowner, 'USAGE')) AS tabelas_proprias
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'`)).rows[0];
        const motivos = [];
        if (r.admin) motivos.push('o usuário é administrador do banco');
        if (Number(r.tabelas_com_escrita)) motivos.push(`pode alterar ${r.tabelas_com_escrita} tabela(s)`);
        if (Number(r.tabelas_proprias)) motivos.push(`é dono de ${r.tabelas_proprias} tabela(s)`);
        return motivos;
      },
      fechar: () => p.end().catch(() => {})
    };
  }
  if (c.banco_motor === 'sqlserver') {
    const mssql = require('mssql');
    const pool = new mssql.ConnectionPool({ server: c.banco_host, port: Number(c.banco_porta) || 1433, database: c.banco_base, user: c.banco_usuario, password: senha,
      requestTimeout: tempo, connectionTimeout: 8000, pool: { max: 1, min: 0, idleTimeoutMillis: 60000 },
      options: { appName: 'ControleHH-coletor', readOnlyIntent: c.banco_intencao_leitura !== 'nao', useUTC: true,
        encrypt: process.env.SIL_BANCO_TLS !== 'nao', trustServerCertificate: process.env.SIL_BANCO_CONFIAR_CERTIFICADO === 'sim' } });
    const pronto = pool.connect();
    return {
      motor: 'sqlserver',
      consultar: async (sql, marca, limite) => {
        await pronto;
        const r = pool.request();
        r.input('marca', marca); r.input('limite', mssql.Int, limite);
        return (await r.query(sql.replace(/:marca\b/g, '@marca').replace(/:limite\b/g, '@limite'))).recordset;
      },
      // O usuário do SIL não pode ter nenhum direito de alterar dados. Se tiver, o coletor se recusa a ler.
      permissoes: async () => {
        await pronto;
        const r = (await pool.request().query(`SELECT
          IS_SRVROLEMEMBER('sysadmin') AS sysadmin, IS_ROLEMEMBER('db_owner') AS dono, IS_ROLEMEMBER('db_datawriter') AS gravador, IS_ROLEMEMBER('db_ddladmin') AS ddl,
          (SELECT COUNT(*) FROM fn_my_permissions(NULL, 'DATABASE') WHERE permission_name IN
            ('INSERT','UPDATE','DELETE','ALTER','CONTROL','EXECUTE','CREATE TABLE','CREATE PROCEDURE','CREATE FUNCTION','CREATE VIEW','TAKE OWNERSHIP','ALTER ANY SCHEMA')) AS direitos`)).recordset[0];
        const motivos = [];
        if (r.sysadmin === 1) motivos.push('o usuário é sysadmin do servidor');
        if (r.dono === 1) motivos.push('o usuário é db_owner');
        if (r.gravador === 1) motivos.push('o usuário está em db_datawriter');
        if (r.ddl === 1) motivos.push('o usuário está em db_ddladmin');
        if (Number(r.direitos)) motivos.push(`o usuário tem ${r.direitos} direito(s) de alterar ou executar no banco`);
        return motivos;
      },
      fechar: () => pool.close().catch(() => {})
    };
  }
  throw new Error(`motor de banco não suportado nesta versão: ${c.banco_motor || '(vazio)'}`);
}

function valorMarca(tipo, texto) {
  if (texto == null || texto === '') return null;
  if (tipo === 'numero') return Number(texto);
  if (tipo === 'data') return new Date(texto.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(texto) ? '' : 'Z'));
  return texto;
}
function marcaParaTexto(v) {
  if (v instanceof Date) return v.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
  return v == null ? null : String(v);
}
function maiorMarca(linhas, col) {
  let m = null;
  for (const l of linhas) {
    const v = l[col]; if (v == null) continue;
    if (m == null || (v instanceof Date ? v.getTime() > m.getTime() : v > m)) m = v;
  }
  return m;
}

// Novo intervalo depois de uma leitura: dobra quando o SIL está lento ou com erro, volta aos poucos quando melhora.
function proximoIntervalo(atual, base, max, duracaoMs, lentoMs, erro, cheio) {
  if (erro || duracaoMs > lentoMs) return Math.min(max, Math.max(base, atual) * 2);
  if (cheio) return Math.min(base, Math.max(5, Math.round(base / 4))); // ainda há atraso para alcançar
  if (duracaoMs < lentoMs / 2) return Math.max(base, Math.round(atual / 2));
  return atual;
}

function iniciarBanco(pool, c, pastaConfig) {
  const consultas = lerJson(path.join(pastaConfig, 'consultas-sil.json'), []).filter(q => q.ativo !== false);
  if (!consultas.length) { estado.banco = { ativo: false, motivo: `nenhuma consulta em ${path.join(pastaConfig, 'consultas-sil.json')}` }; return; }
  for (const q of consultas) {
    const erro = consultaSegura(q.sql);
    if (erro) { estado.banco = { ativo: false, motivo: `consulta "${q.nome}": ${erro}` }; anotar(estado.banco.motivo); return; }
  }
  const base = Number(c.banco_intervalo_s) || 60, max = Number(c.banco_intervalo_max_s) || 900;
  const lento = Number(c.banco_lento_ms) || 3000, limite = Number(c.banco_limite_linhas) || 5000;
  let sil = null;
  let fila = Promise.resolve(); // uma consulta por vez no SIL
  estado.banco = { ativo: true, motor: c.banco_motor, consultas: {} };
  for (const q of consultas) {
    const fonte = `banco:${q.nome}`;
    const st = estado.banco.consultas[q.nome] = { intervalo_s: base, erros_seguidos: 0 };
    const ciclo = () => { fila = fila.then(() => rodar()).catch(() => {}); };
    const rodar = async () => {
      const t0 = Date.now(); let linhas = [], erro = null, marca = null;
      try {
        if (!sil) sil = conexaoSil(c);
        if (!sil.conferido) {
          const motivos = await sil.permissoes();
          await salvarEstado(pool, 'sil:permissoes', 'banco', { marca: motivos.length ? 'escrita' : 'so_leitura', erro: motivos.length ? motivos.join('; ') : null, intervalo_s: 0 })
            .catch(() => {});
          estado.banco.somente_leitura = !motivos.length;
          if (motivos.length) throw new Error('leitura recusada: o usuário do SIL pode alterar dados (' + motivos.join('; ') + '). Peça à TI um usuário só de leitura.');
          sil.conferido = true;
          anotar('Banco do SIL: usuário conferido, só de leitura.');
        }
        const ant = await pool.query('SELECT marca FROM hh.leitura_estado WHERE fonte=$1', [fonte]);
        let m = valorMarca(q.marca_tipo, ant.rows[0]?.marca ?? q.marca_inicial);
        if (m instanceof Date && q.releitura_min) m = new Date(m.getTime() - q.releitura_min * 60000);
        // datas são "hora de parede": no PostgreSQL vão como texto; no SQL Server como data (useUTC)
        if (m instanceof Date && sil.motor === 'postgres') m = marcaParaTexto(m);
        linhas = await sil.consultar(q.sql, m, limite);
        if (linhas.length) {
          const r = await coletor.gravarLeitura(pool, fonte, q.destino, linhas);
          st.gravadas = (st.gravadas || 0) + r.gravadas;
          marca = marcaParaTexto(maiorMarca(linhas, q.marca));
        }
        st.erros_seguidos = 0;
      } catch (e) {
        erro = e.message; st.erros_seguidos++;
        if (sil && st.erros_seguidos >= 2) { sil.fechar(); sil = null; } // reabre a conexão na próxima
      }
      const dur = Date.now() - t0;
      const novo = proximoIntervalo(st.intervalo_s, base, max, dur, lento, !!erro, linhas.length >= limite);
      if (novo > st.intervalo_s) anotar(`${q.nome}: ${erro ? 'erro' : `resposta lenta (${dur} ms)`}, próxima leitura em ${novo} s`);
      Object.assign(st, { ultima: new Date().toISOString(), duracao_ms: dur, linhas: linhas.length, erro, intervalo_s: novo });
      await salvarEstado(pool, fonte, 'banco', { marca, duracao_ms: dur, linhas: linhas.length, erro, erros_seguidos: st.erros_seguidos, intervalo_s: novo })
        .catch(e => anotar(`${q.nome}: não guardei o estado da leitura (${e.message})`));
      agenda(ciclo, novo * 1000);
    };
    agenda(ciclo, 2000);
  }
  estado.banco.fechar = () => sil && sil.fechar();
}

// ---------------- 3. OPC UA (assinatura) ----------------
function parado(tag, valor) {
  const regra = tag.parado_quando ?? true;
  if (Array.isArray(regra)) return regra.some(x => x == valor);
  return valor == regra;
}

async function iniciarOpc(pool, c, pastaConfig) {
  const tags = lerJson(path.join(pastaConfig, 'opc-tags.json'), []).filter(t => t.ativo !== false);
  if (!c.opc_endpoint || !tags.length) { estado.opc = { ativo: false, motivo: !c.opc_endpoint ? 'sem endereço OPC UA' : 'nenhuma tag em opc-tags.json' }; return; }
  const { OPCUAClient, MessageSecurityMode, SecurityPolicy, AttributeIds, TimestampsToReturn, UserTokenType } = require('node-opcua-client');
  const modo = MessageSecurityMode[c.opc_seguranca] || MessageSecurityMode.None;
  const client = OPCUAClient.create({
    applicationName: 'ControleHH-coletor', endpointMustExist: false, securityMode: modo,
    securityPolicy: modo === MessageSecurityMode.None ? SecurityPolicy.None : SecurityPolicy.Basic256Sha256,
    connectionStrategy: { maxRetry: -1, initialDelay: 2000, maxDelay: 60000 }, keepSessionAlive: true
  });
  estado.opc = { ativo: true, endpoint: c.opc_endpoint, conectado: false, tags: tags.length, eventos: 0 };
  client.on('connection_lost', () => { estado.opc.conectado = false; anotar('OPC UA: conexão perdida, tentando de novo'); });
  client.on('connection_reestablished', () => { estado.opc.conectado = true; anotar('OPC UA: conexão restabelecida'); });
  estado.opc.fechar = async () => { await client.disconnect(); }; // vale enquanto ainda tenta conectar
  await client.connect(c.opc_endpoint);
  const ident = c.opc_usuario ? { type: UserTokenType.UserName, userName: c.opc_usuario, password: process.env.OPC_SENHA || '' } : undefined;
  const session = await client.createSession(ident);
  estado.opc.conectado = true;
  const amostra = Number(c.opc_amostragem_ms) || 1000;
  const sub = await session.createSubscription2({ requestedPublishingInterval: amostra, requestedLifetimeCount: 600, requestedMaxKeepAliveCount: 20, publishingEnabled: true });
  const abertas = {};
  const gravar = async (obj) => {
    await coletor.gravarLeitura(pool, 'opc', 'parada_opc', [obj]);
    estado.opc.eventos++; estado.opc.ultimo = new Date().toISOString();
    await salvarEstado(pool, 'opc', 'opc', { linhas: estado.opc.eventos, intervalo_s: Math.max(1, amostra / 1000) }).catch(e => anotar('OPC UA: estado não guardado (' + e.message + ')'));
  };
  estado.opc.tags_com_erro = [];
  for (const t of tags) {
    let mi;
    try { mi = await sub.monitor({ nodeId: t.tag, attributeId: AttributeIds.Value },
      { samplingInterval: amostra, discardOldest: true, queueSize: 20 }, TimestampsToReturn.Both); }
    catch (e) { estado.opc.tags_com_erro.push(t.tag); anotar(`OPC UA: tag ${t.tag} não assinada (${e.message})`); continue; }
    mi.on('err', m => { estado.opc.tags_com_erro.push(t.tag); anotar(`OPC UA: tag ${t.tag}: ${m}`); });
    mi.on('changed', async dv => {
      try {
        const quando = coletor.dataHora((dv.sourceTimestamp || dv.serverTimestamp || new Date()).toISOString());
        const agoraParado = parado(t, dv.value.value);
        const aberta = abertas[t.tag];
        if (agoraParado && !aberta) {
          let causa = t.causa_fixa || null;
          if (t.causa_tag) { try { causa = String((await session.read({ nodeId: t.causa_tag, attributeId: AttributeIds.Value })).value.value ?? '') || causa; } catch { /* sem causa */ } }
          abertas[t.tag] = { linha: t.linha, inicio: quando, equipamento: t.equipamento, causa };
          await gravar({ ...abertas[t.tag] });
        } else if (!agoraParado && aberta) {
          delete abertas[t.tag];
          await gravar({ ...aberta, fim: quando });
        }
      } catch (e) { estado.opc.erro = e.message; }
    });
  }
  estado.opc.fechar = async () => { try { await sub.terminate(); await session.close(); } catch { /* já fechada */ } await client.disconnect(); };
}

// ---------------- início e parada ----------------
async function iniciar(pool, base, op = {}) {
  await parar();
  if (ESQUEMA) await pool.query(ESQUEMA).catch(e => anotar('esquema das leituras: ' + e.message));
  const c = await cfg(pool);
  const pastaConfig = op.pastaConfig || path.join(base, 'config');
  estado.iniciado = new Date().toISOString();
  const pasta = c.pasta_vigiar !== 'nao' ? vigiarPasta(pool, base, op.aoLer) : null;
  // conferência de segurança da pasta (cobre pastas de rede que não avisam mudança)
  const conf = Math.max(10, Number(c.pasta_intervalo_s) || 60);
  const conferir = async () => {
    try { if (pasta) await pasta.processar(); else { const r = await coletor.processarPasta(pool, base); if (r.length && op.aoLer) op.aoLer(r); } } catch (e) { estado.pasta.erro = e.message; }
    agenda(conferir, conf * 1000);
  };
  agenda(conferir, 3000);
  estado.pasta.conferencia_s = conf;
  if (c.banco_ativo === 'sim') { try { iniciarBanco(pool, c, pastaConfig); } catch (e) { estado.banco = { ativo: false, motivo: e.message }; } }
  else estado.banco = { ativo: false, motivo: 'desligado na configuração' };
  if (c.opc_ativo === 'sim') {
    iniciarOpc(pool, c, pastaConfig).catch(e => { estado.opc = { ativo: false, motivo: 'OPC UA: ' + e.message }; anotar(estado.opc.motivo); });
  } else estado.opc = { ativo: false, motivo: 'desligado na configuração' };
  anotar('leitores iniciados');
  return situacao();
}

async function parar() {
  timers.forEach(clearTimeout); timers.clear();
  vigias.forEach(w => { try { w.close(); } catch { /* ok */ } }); vigias = [];
  if (estado.banco && estado.banco.fechar) await estado.banco.fechar();
  if (estado.opc && estado.opc.fechar) await estado.opc.fechar().catch(() => {});
  estado.pasta = {}; estado.banco = {}; estado.opc = {};
}

function situacao() {
  const limpar = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'function' ? undefined : v));
  return limpar({ iniciado: estado.iniciado, pasta: estado.pasta, banco: estado.banco, opc: estado.opc, registro: estado.registro.slice(0, 15) });
}

module.exports = { iniciar, parar, situacao, consultaSegura, proximoIntervalo, conexaoSil };
