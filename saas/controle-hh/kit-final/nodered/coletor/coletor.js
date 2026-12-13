'use strict';
/*
 * Coletor do Controle de HH (Vertech SIL)
 * Lê os .xlsx que o extrator do SIL deixa na pasta de entrada, valida e grava no PostgreSQL.
 * Usado pelo Node-RED (fluxo "Coletor"), mas também roda sozinho para teste:
 *   node coletor.js <pasta_base>      (pasta_base é a pasta do PRÓPRIO kit, ./dados: entrada/, processados/, erros/ das planilhas
 *                                      enviadas pela página. A pasta do SIL é lida à parte, só de leitura, sem mover nada.)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const { Pool } = require('pg');
// A pasta do SIL é só de leitura: este processo não consegue criar, mover nem apagar nada nela.
require('./trava-sil').travar(process.env.COLETOR_PASTA_SO_LEITURA);

const FUSO = process.env.TZ_FABRICA || 'America/Sao_Paulo';

// ---------- normalização ----------
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object' && v.result !== undefined) return numero(v.result);
  let s = String(v).trim().replace('%', '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function texto(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('').trim();
    if (v.text !== undefined) return String(v.text).trim();
    if (v.result !== undefined) return String(v.result).trim();
  }
  return String(v).trim();
}

const pad = n => String(n).padStart(2, '0');
// Converte um instante UTC para a hora local da fábrica (texto AAAA-MM-DD HH:MM:SS)
function utcParaLocal(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// Data e hora: aceita texto ISO, dd/mm/aaaa hh:mm, número de série do Excel e Date do Excel.
function dataHora(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    // O Excel guarda hora "de parede"; o leitor entrega como UTC. Mantemos os números como estão.
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`;
  }
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400000);
    return dataHora(new Date(ms));
  }
  const s = texto(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
  if (m) {
    if (m[7]) return utcParaLocal(new Date(s.replace(' ', 'T'))); // com fuso: converte para a hora local
    return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] || '00'}`;
  }
  m = /^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}:${m[6] || '00'}`;
  return NaN;
}

function simNao(v) {
  const s = norm(texto(v));
  if (['sim', 's', 'x', 'true', '1', 'yes'].includes(s)) return true;
  if (['nao', 'n', '', 'false', '0', 'no'].includes(s)) return false;
  return NaN;
}

// ---------- esquema das abas (arquivo abas.js) ----------
const { ABAS } = require('./abas');
const ABAS_NORM = Object.fromEntries(Object.keys(ABAS).map(n => [norm(n), n]));

// ---------- leitura de uma aba ----------
function lerAba(ws, esquema, msgs, nomeAba) {
  const cab = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => { cab[col] = norm(texto(cell.value)); });
  const idx = {};
  for (const col of esquema.cols) {
    const i = cab.indexOf(norm(col.c));
    if (i < 0 && !col.o) {
      msgs.push({ aba: nomeAba, tipo: 'erro', texto: `falta a coluna obrigatória "${col.c}"` });
      return { linhas: [], rejeitadas: 0, fatal: true };
    }
    idx[col.k] = i;
  }
  const conhecidas = new Set(Object.values(idx).filter(i => i >= 0));
  const linhas = []; let rejeitadas = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vals = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => { vals[col] = cell.value; });
    if (!vals.some(v => texto(v) !== '')) continue;
    const o = { extras: {} }; const errs = [];
    for (const col of esquema.cols) {
      const raw = idx[col.k] >= 0 ? vals[idx[col.k]] : null;
      const vazio = texto(raw) === '';
      if (vazio) { if (!col.o) errs.push(`${col.c} vazio`); o[col.k] = null; continue; }
      let v;
      if (col.t === 'num') v = numero(raw);
      else if (col.t === 'dh') v = dataHora(raw);
      else if (col.t === 'bool') v = simNao(raw);
      else v = texto(raw);
      if (Number.isNaN(v)) { errs.push(`${col.c} inválido ("${texto(raw)}")`); continue; }
      if (col.e) {
        const achado = col.e.find(x => norm(x) === norm(v));
        if (!achado) { errs.push(`${col.c} "${v}" não é um valor aceito`); continue; }
        v = achado;
      }
      o[col.k] = v;
    }
    cab.forEach((h, i) => { if (h && !conhecidas.has(i) && texto(vals[i]) !== '') o.extras[h] = texto(vals[i]); });
    if (errs.length) {
      rejeitadas++;
      if (msgs.filter(m => m.tipo === 'aviso').length < 60) msgs.push({ aba: nomeAba, tipo: 'aviso', texto: `linha ${r}: ${errs.join('; ')}` });
      continue;
    }
    linhas.push(o);
  }
  return { linhas, rejeitadas };
}

// ---------- gravação ----------
async function upsert(cli, tabela, linhas, chave, campos, impId) {
  for (const o of linhas) {
    const cols = [...campos, 'importacao_id'];
    const vals = campos.map(c => c === 'extras' ? JSON.stringify(o.extras || {}) : o[c]);
    vals.push(impId);
    const ph = cols.map((_, i) => `$${i + 1}`).join(',');
    const upd = cols.filter(c => !chave.includes(c)).map(c => `${c}=EXCLUDED.${c}`).join(',');
    await cli.query(`INSERT INTO hh.${tabela} (${cols.join(',')}) VALUES (${ph}) ON CONFLICT (${chave.join(',')}) DO UPDATE SET ${upd}`, vals);
  }
}

const GRAVAR = {
  resumo: (cli, l, id) => upsert(cli, 'resumo', l, ['importacao_id', 'linha'], ['linha', 'cortes', 'volume', 'gly_pct', 'extras'], id),
  producao_hora: (cli, l, id) => upsert(cli, 'producao_hora', l, ['linha', 'data_hora'],
    ['linha', 'data_hora', 'turno', 'dif_inspetores_pct', 'dif_boca_pct', 'gly_pct', 'spoilage_pct', 'bulks', 'volume', 'extras'], id),
  defeito: (cli, l, id) => upsert(cli, 'defeito', l.map(o => ({ ...o, molde: o.molde || '', secao: o.secao || '', cavidade: o.cavidade || '' })),
    ['linha', 'data_hora', 'classificacao', 'defeito', 'molde', 'secao', 'cavidade'],
    ['linha', 'data_hora', 'classificacao', 'defeito', 'molde', 'secao', 'cavidade', 'qtd_rejeitada', 'impacto_pct', 'extras'], id),
  impacto_secao: (cli, l, id) => upsert(cli, 'impacto_secao', l.map(o => ({ ...o, secao: o.secao || '' })),
    ['importacao_id', 'linha', 'secao'], ['linha', 'secao', 'qtd_rejeitada', 'participacao_pct'], id),
  justificativa: (cli, l, id) => upsert(cli, 'justificativa', l.map(o => ({ ...o, perna: o.perna || '' })),
    ['linha', 'data_hora', 'perna', 'causa'], ['linha', 'data_hora', 'perna', 'causa', 'classificacao', 'extras'], id),
  parada_manual: (cli, l, id) => upsert(cli, 'parada_manual', l.map(o => ({ ...o, perna: o.perna || '' })),
    ['linha', 'data_hora', 'perna'], ['linha', 'data_hora', 'perna', 'status'], id),
  apontamento: (cli, l, id) => upsert(cli, 'apontamento', l, ['linha', 'data_hora'],
    ['linha', 'data_hora', 'causa_gly', 'bulks_manual', 'refugo_manual_min', 'extras'], id),
  parada_opc: (cli, l, id) => upsert(cli, 'parada_opc', l.map(o => ({ ...o, equipamento: o.equipamento || '(sem equipamento)' })),
    ['linha', 'inicio', 'equipamento'], ['linha', 'inicio', 'fim', 'duracao_min', 'equipamento', 'causa', 'extras'], id),
  intervencao: async (cli, l, id) => {
    for (const o of l) {
      await cli.query(`INSERT INTO hh.intervencao (os,linha,equipamento,tipo,falha,inicio,fim,tecnicos,especialidade,descricao,importacao_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (COALESCE(os,''), COALESCE(linha,''), COALESCE(equipamento,''), inicio)
        DO UPDATE SET tipo=EXCLUDED.tipo, falha=EXCLUDED.falha, fim=EXCLUDED.fim, tecnicos=EXCLUDED.tecnicos,
          especialidade=EXCLUDED.especialidade, descricao=EXCLUDED.descricao, importacao_id=EXCLUDED.importacao_id`,
      [o.os, o.linha, o.equipamento, o.tipo, o.falha ?? (o.tipo === 'corretiva'), o.inicio, o.fim,
        Math.max(1, Math.round(o.tecnicos || 1)), o.especialidade, o.descricao, id]);
    }
  }
};

// Regras de coerência além do tipo de cada célula
function conferir(tabela, linhas, msgs, aba) {
  const ok = [];
  for (const o of linhas) {
    if (tabela === 'intervencao' && o.fim < o.inicio) { msgs.push({ aba, tipo: 'aviso', texto: `OS ${o.os || ''}: fim antes do início` }); continue; }
    if (tabela === 'parada_opc' && o.fim && o.duracao_min == null) {
      o.duracao_min = (Date.parse(o.fim.replace(' ', 'T')) - Date.parse(o.inicio.replace(' ', 'T'))) / 60000;
    }
    ok.push(o);
  }
  return ok;
}


// ---------- leitura direta (banco do SIL, OPC UA): mesmas regras de tipo do .xlsx ----------
// Converte um objeto vindo de uma consulta ou de um evento para o formato da tabela.
// Aceita o nome interno da coluna (ex.: data_hora) ou o nome da planilha (ex.: "Data/hora").
function converterObjeto(esquema, obj) {
  const porNome = {};
  for (const [k, v] of Object.entries(obj)) porNome[norm(k)] = v;
  const o = { extras: {} }; const errs = [];
  for (const col of esquema.cols) {
    const raw = porNome[norm(col.k)] !== undefined ? porNome[norm(col.k)] : porNome[norm(col.c)];
    if (raw == null || texto(raw) === '') { if (!col.o) errs.push(`${col.c} vazio`); o[col.k] = null; continue; }
    let v;
    if (col.t === 'num') v = typeof raw === 'number' ? raw : numero(raw);
    else if (col.t === 'dh') v = dataHora(raw);
    else if (col.t === 'bool') v = typeof raw === 'boolean' ? raw : simNao(raw);
    else v = texto(raw);
    if (Number.isNaN(v)) { errs.push(`${col.c} inválido`); continue; }
    if (col.e) { const a = col.e.find(x => norm(x) === norm(v)); if (!a) { errs.push(`${col.c} "${v}" não aceito`); continue; } v = a; }
    o[col.k] = v;
  }
  return { o, errs };
}

const TABELA_PARA_ABA = Object.fromEntries(Object.entries(ABAS).map(([aba, e]) => [e.tabela, aba]));

// Grava linhas lidas direto da fonte. Usa um registro de importação por fonte e por dia,
// para a página de configuração mostrar quanto chegou sem criar uma linha a cada minuto.
async function gravarLeitura(pool, fonte, tabela, objetos) {
  const aba = TABELA_PARA_ABA[tabela];
  if (!aba || !GRAVAR[tabela]) throw new Error(`destino desconhecido: ${tabela}`);
  const msgs = []; const linhas = []; let rejeitadas = 0;
  for (const obj of objetos) {
    const { o, errs } = converterObjeto(ABAS[aba], obj);
    if (errs.length) { rejeitadas++; if (msgs.length < 20) msgs.push({ tipo: 'aviso', texto: `${fonte}: ${errs.join('; ')}` }); continue; }
    linhas.push(o);
  }
  const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO }).format(new Date());
  const chave = `leitura:${fonte}:${dia}`;
  const cli = await pool.connect();
  try {
    await cli.query('BEGIN');
    let imp = await cli.query(`SELECT id FROM hh.importacao WHERE hash_sha256=$1`, [chave]);
    if (!imp.rowCount) {
      imp = await cli.query(`INSERT INTO hh.importacao (arquivo,hash_sha256,status,abas_lidas,linhas,rejeitadas,mensagens)
        VALUES ($1,$1,'ok',$2,0,0,'[]') RETURNING id`, [chave, [aba]]);
    }
    const id = imp.rows[0].id;
    const ok = conferir(tabela, linhas, msgs, aba);
    for (const o of ok) if (o.linha) await cli.query(`INSERT INTO hh.linha (codigo) VALUES ($1) ON CONFLICT DO NOTHING`, [o.linha]);
    await GRAVAR[tabela](cli, ok, id);
    await cli.query(`UPDATE hh.importacao SET linhas=linhas+$2, rejeitadas=rejeitadas+$3, recebido_em=now(),
      status=CASE WHEN rejeitadas+$3>0 THEN 'com_avisos' ELSE 'ok' END,
      mensagens=(SELECT COALESCE(jsonb_agg(m),'[]') FROM (SELECT m FROM jsonb_array_elements(mensagens || $4::jsonb) m LIMIT 60) x)
      WHERE id=$1`, [id, ok.length, rejeitadas, JSON.stringify(msgs)]);
    await cli.query('COMMIT');
    descobrirLogo(pool);
    return { gravadas: ok.length, rejeitadas };
  } catch (e) { await cli.query('ROLLBACK'); throw e; } finally { cli.release(); }
}

async function importarArquivo(pool, caminho) {
  const nome = path.basename(caminho);
  const buf = fs.readFileSync(caminho);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const dup = await pool.query(`SELECT id FROM hh.importacao WHERE hash_sha256=$1 AND status<>'erro' LIMIT 1`, [hash]);
  if (dup.rowCount) return { nome, status: 'duplicado', id: dup.rows[0].id };

  const msgs = [];
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch (e) {
    const r = await pool.query(`INSERT INTO hh.importacao (arquivo,hash_sha256,status,mensagens) VALUES ($1,$2,'erro',$3) RETURNING id`,
      [nome, hash, JSON.stringify([{ tipo: 'erro', texto: 'não é um .xlsx válido: ' + e.message }])]);
    return { nome, status: 'erro', id: r.rows[0].id };
  }
  const lidas = [];
  for (const ws of wb.worksheets) {
    const canon = ABAS_NORM[norm(ws.name)];
    if (!canon) { msgs.push({ aba: ws.name, tipo: 'info', texto: 'aba ignorada (não faz parte do modelo)' }); continue; }
    const res = lerAba(ws, ABAS[canon], msgs, canon);
    lidas.push({ aba: canon, tabela: ABAS[canon].tabela, ...res });
  }
  const totalLinhas = lidas.reduce((s, a) => s + a.linhas.length, 0);
  const totalRej = lidas.reduce((s, a) => s + a.rejeitadas, 0);
  const temErro = !lidas.length || lidas.every(a => a.fatal) || totalLinhas === 0;
  if (!lidas.length) msgs.push({ tipo: 'erro', texto: 'nenhuma aba conhecida no arquivo' });

  const cli = await pool.connect();
  try {
    await cli.query('BEGIN');
    const status = temErro ? 'erro' : (totalRej || lidas.some(a => a.fatal) ? 'com_avisos' : 'ok');
    const imp = await cli.query(`INSERT INTO hh.importacao (arquivo,hash_sha256,status,abas_lidas,linhas,rejeitadas,mensagens)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [nome, hash, status, lidas.filter(a => !a.fatal).map(a => a.aba), totalLinhas, totalRej, JSON.stringify(msgs)]);
    const id = imp.rows[0].id;
    if (!temErro) {
      for (const a of lidas) {
        if (a.fatal) continue;
        const linhasOk = conferir(a.tabela, a.linhas, msgs, a.aba);
        for (const o of linhasOk) if (o.linha) await cli.query(`INSERT INTO hh.linha (codigo) VALUES ($1) ON CONFLICT DO NOTHING`, [o.linha]);
        await GRAVAR[a.tabela](cli, linhasOk, id);
      }
      await cli.query(`UPDATE hh.importacao SET mensagens=$2 WHERE id=$1`, [id, JSON.stringify(msgs)]);
    }
    await cli.query('COMMIT');
    const equipamentos = temErro ? null : await descobrirEquipamentos(pool);
    return { nome, status, id, linhas: totalLinhas, rejeitadas: totalRej, abas: lidas.map(a => a.aba), equipamentos };
  } catch (e) {
    await cli.query('ROLLBACK');
    const r = await pool.query(`INSERT INTO hh.importacao (arquivo,hash_sha256,status,mensagens) VALUES ($1,$2,'erro',$3) RETURNING id`,
      [nome, hash, JSON.stringify([...msgs, { tipo: 'erro', texto: 'falha ao gravar: ' + e.message }])]);
    return { nome, status: 'erro', id: r.rows[0].id, erro: e.message };
  } finally { cli.release(); }
}

// ---------- cadastro automático de equipamentos ----------
// Depois de cada importação, registra sozinho as linhas, seções e equipamentos que apareceram nos dados do SIL.
// Leituras quase em tempo real chegam a cada minuto: ali a descoberta roda no máximo uma vez por minuto.
async function descobrirEquipamentos(pool) {
  try {
    const r = await pool.query('SELECT * FROM hh.descobrir_equipamentos()');
    return r.rows[0];
  } catch (e) { console.warn('[coletor] descoberta de equipamentos: ' + e.message); return { erro: e.message }; }
}
let descobertaMarcada = null;
function descobrirLogo(pool) {
  if (descobertaMarcada) return;
  descobertaMarcada = setTimeout(() => { descobertaMarcada = null; descobrirEquipamentos(pool); }, 60000);
  descobertaMarcada.unref?.();
}
async function listarEquipamentos(pool) {
  const r = await pool.query(`SELECT * FROM (SELECT id, tipo, tipo_nome, linha, codigo, nome, origem, ativo, situacao, descoberto_em, ultimo_dado,
      gly_pct, rejeitadas, paradas, min_parado, falhas, hh FROM hh.v_equipamento_visao
    UNION ALL
    SELECT e.id, e.tipo, 'Oculto', e.linha, e.codigo, e.nome, e.origem, e.ativo, 'Oculto', e.descoberto_em, e.ultimo_dado,
      NULL, NULL, NULL, NULL, NULL, NULL FROM hh.equipamento e WHERE e.oculto
    ) x ORDER BY linha, CASE tipo WHEN 'linha' THEN 0 WHEN 'equipamento' THEN 1 ELSE 2 END, NULLIF(regexp_replace(codigo, '\\D', '', 'g'), '')::int NULLS FIRST, nome`);
  const ev = await pool.query(`SELECT v.quando, v.evento, v.detalhe, e.tipo, e.linha, e.nome FROM hh.equipamento_evento v
    JOIN hh.equipamento e ON e.id = v.equipamento_id ORDER BY v.quando DESC, v.id DESC LIMIT 30`);
  return { equipamentos: r.rows, eventos: ev.rows };
}
async function editarEquipamento(pool, b) {
  const id = Number(b && b.id), quem = String(b && b.quem || '').trim().slice(0, 80);
  if (!Number.isInteger(id)) return { ok: false, erros: ['equipamento inválido'] };
  if (!quem) return { ok: false, erros: ['informe quem está alterando'] };
  if (b.nome != null) {
    const nome = String(b.nome).trim();
    if (!nome || nome.length > 80) return { ok: false, erros: ['o nome deve ter de 1 a 80 caracteres'] };
    await pool.query('SELECT hh.renomear_equipamento($1,$2,$3)', [id, nome, quem]);
  }
  if (typeof b.oculto === 'boolean') {
    const r = await pool.query('UPDATE hh.equipamento SET oculto=$2 WHERE id=$1 AND oculto<>$2 RETURNING id', [id, b.oculto]);
    if (r.rowCount) await pool.query(`INSERT INTO hh.equipamento_evento (equipamento_id, evento, detalhe) VALUES ($1,$2,$3)`,
      [id, b.oculto ? 'ocultado' : 'mostrado', 'por ' + quem]);
  }
  return { ok: true };
}

function mover(origem, pastaDestino) {
  const mes = new Date().toISOString().slice(0, 7);
  const dir = path.join(pastaDestino, mes);
  fs.mkdirSync(dir, { recursive: true });
  let alvo = path.join(dir, path.basename(origem));
  if (fs.existsSync(alvo)) alvo = alvo.replace(/(\.xlsx)$/i, `_${Date.now()}$1`);
  try { fs.renameSync(origem, alvo); } catch { fs.copyFileSync(origem, alvo); fs.unlinkSync(origem); }
  return alvo;
}

// Um ciclo: processa todos os .xlsx parados na pasta de entrada
async function processarPasta(pool, base) {
  const entrada = path.join(base, 'entrada');
  fs.mkdirSync(entrada, { recursive: true });
  const agora = Date.now();
  const arquivos = fs.readdirSync(entrada)
    .filter(f => /\.xlsx$/i.test(f) && !f.startsWith('~$'))
    .map(f => path.join(entrada, f))
    // espera o arquivo ficar 30 s sem mudar, para não ler um arquivo ainda sendo copiado
    .filter(f => agora - fs.statSync(f).mtimeMs > (Number(process.env.ESPERA_ARQUIVO_MS) || 10000))
    .sort();
  const resultados = [];
  for (const f of arquivos) {
    const r = await importarArquivo(pool, f);
    r.movido_para = mover(f, path.join(base, r.status === 'erro' ? 'erros' : 'processados'));
    resultados.push(r);
  }
  // Pasta do SIL só de leitura (quando a TI não libera escrita): lê sem mover nada.
  // Cada arquivo é lido uma vez; um arquivo igual já importado é reconhecido pelo conteúdo (sha256).
  const soLeitura = process.env.COLETOR_PASTA_SO_LEITURA;
  if (soLeitura && fs.existsSync(soLeitura)) {
    for (const f of listarSoLeitura(soLeitura, agora)) {
      const st = fs.statSync(f);
      const marca = `${f}|${st.size}|${st.mtimeMs}`;
      if (JA_VISTOS.has(marca)) continue;
      const r = await importarArquivo(pool, f);
      JA_VISTOS.add(marca);
      if (r.status !== 'duplicado') resultados.push({ ...r, movido_para: '(pasta só de leitura, arquivo não movido)' });
    }
  }
  return resultados;
}

const JA_VISTOS = new Set();
// Lista .xlsx da pasta só de leitura e de uma subpasta abaixo (ex.: uma pasta por mês).
function listarSoLeitura(dir, agora) {
  const espera = Number(process.env.ESPERA_ARQUIVO_MS) || 10000;
  const profundidade = Number(process.env.COLETOR_PROFUNDIDADE) || 3;   // subpastas por ano/mês do extrator
  const dias = Number(process.env.COLETOR_DIAS) || 45;                  // arquivos mais antigos ficam de fora
  const out = [];
  const ver = (d, nivel) => {
    let itens = [];
    try { itens = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const it of itens) {
      const p = path.join(d, it.name);
      if (it.isDirectory() && nivel < profundidade && !it.name.startsWith('.')) ver(p, nivel + 1);
      else if (it.isFile() && /\.xlsx$/i.test(it.name) && !it.name.startsWith('~$')) {
        try { const idade = agora - fs.statSync(p).mtimeMs; if (idade > espera && idade < dias * 86400000) out.push(p); } catch { /* arquivo sumiu */ }
      }
    }
  };
  ver(dir, 0);
  return out.sort();
}

async function lerConfig(pool) {
  const r = await pool.query('SELECT chave, valor, descricao, atualizado FROM hh.config ORDER BY chave');
  return r.rows;
}

const CHAVES_EDITAVEIS = new Set(['sistema', 'sistema_versao', 'modulos', 'metodo', 'pasta_entrada', 'pasta_vigiar', 'pasta_intervalo_s',
  'banco_ativo', 'banco_motor', 'banco_host', 'banco_porta', 'banco_base', 'banco_usuario', 'banco_intervalo_s', 'banco_intervalo_max_s',
  'banco_lento_ms', 'banco_limite_linhas', 'banco_tempo_max_ms', 'banco_intencao_leitura',
  'opc_ativo', 'opc_endpoint', 'opc_seguranca', 'opc_usuario', 'opc_amostragem_ms',
  'portal_url', 'meta_dif_inspetores', 'meta_media_inspetores',
  'meta_dif_boca', 'garrafas_por_palete', 'mtbf_base', 'falha_min_minutos', 'fonte_mtbf']);
const inteiro = (min, max) => v => /^\d+$/.test(v) && +v >= min && +v <= max;
const decimal = v => /^\d+([.,]\d+)?$/.test(v);
const simnao = v => ['sim', 'nao'].includes(v);
const VALIDAR = {
  metodo: v => ['pasta_xlsx', 'upload', 'banco_leitura', 'portal_silx'].includes(v),
  mtbf_base: v => ['operacao', 'calendario'].includes(v),
  fonte_mtbf: v => ['opc', 'intervencoes'].includes(v),
  pasta_vigiar: simnao, banco_ativo: simnao, opc_ativo: simnao, banco_intencao_leitura: simnao,
  pasta_intervalo_s: inteiro(10, 86400),
  banco_motor: v => ['', 'sqlserver', 'postgres', 'oracle'].includes(v),
  banco_porta: v => v === '' || inteiro(1, 65535)(v),
  banco_intervalo_s: inteiro(15, 86400), banco_intervalo_max_s: inteiro(60, 86400),
  banco_lento_ms: inteiro(200, 600000), banco_limite_linhas: inteiro(100, 100000), banco_tempo_max_ms: inteiro(1000, 600000),
  opc_endpoint: v => v === '' || /^opc\.tcp:\/\/[^\s]+$/.test(v),
  opc_seguranca: v => ['None', 'Sign', 'SignAndEncrypt'].includes(v),
  opc_amostragem_ms: inteiro(100, 600000),
  meta_dif_inspetores: decimal, meta_media_inspetores: decimal, meta_dif_boca: decimal,
  garrafas_por_palete: v => /^\d+$/.test(v) && +v > 0,
  falha_min_minutos: decimal
};
async function salvarConfig(pool, novos) {
  const erros = [];
  const cli = await pool.connect();
  try {
    await cli.query('BEGIN');
    for (const [k, v0] of Object.entries(novos || {})) {
      if (!CHAVES_EDITAVEIS.has(k)) { erros.push(`${k}: não pode ser alterado aqui`); continue; }
      const v = String(v0 ?? '').trim().slice(0, 300);
      if (VALIDAR[k] && !VALIDAR[k](v)) { erros.push(`${k}: valor inválido`); continue; }
      await cli.query(`UPDATE hh.config SET valor=$2, atualizado=now() WHERE chave=$1`, [k, k.startsWith('meta_') || k === 'falha_min_minutos' ? v.replace(',', '.') : v]);
    }
    if (erros.length) { await cli.query('ROLLBACK'); return { ok: false, erros }; }
    await cli.query('COMMIT');
    return { ok: true };
  } catch (e) { await cli.query('ROLLBACK'); throw e; } finally { cli.release(); }
}

function novoPool() {
  return new Pool({
    host: process.env.PGHOST || 'banco', port: +(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'controle_hh', user: process.env.PGUSER || 'hh_app',
    password: process.env.PGPASSWORD, max: 4
  });
}

module.exports = { descobrirEquipamentos, listarEquipamentos, editarEquipamento, ABAS, GRAVAR, converterObjeto, gravarLeitura, importarArquivo, processarPasta, lerConfig, salvarConfig, novoPool, dataHora, numero, norm };

if (require.main === module) {
  (async () => {
    const pool = novoPool();
    const r = await processarPasta(pool, process.argv[2] || '/dados');
    console.log(JSON.stringify(r, null, 2));
    await pool.end();
  })().catch(e => { console.error(e); process.exit(1); });
}

// Recebe um arquivo enviado pela página e importa na hora
async function receberUpload(pool, base, nomeOriginal, buffer) {
  const limpo = path.basename(String(nomeOriginal || 'upload.xlsx')).replace(/[^\w.\- ()À-ú]/g, '_');
  if (!/\.xlsx$/i.test(limpo)) return { nome: limpo, status: 'erro', erro: 'envie um arquivo .xlsx' };
  const dir = path.join(base, 'entrada');
  fs.mkdirSync(dir, { recursive: true });
  const alvo = path.join(dir, `upload_${Date.now()}_${limpo}`);
  fs.writeFileSync(alvo, buffer);
  const r = await importarArquivo(pool, alvo);
  r.movido_para = mover(alvo, path.join(base, r.status === 'erro' ? 'erros' : 'processados'));
  return r;
}
module.exports.receberUpload = receberUpload;
