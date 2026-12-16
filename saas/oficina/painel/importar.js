/* =========================================================
   Importar planilha (painel da oficina)
   A oficina exporta os próprios dados do sistema antigo (UP Tecnologias
   ou qualquer outro) em Excel/CSV e traz para cá. Nada vai ao banco antes
   da prévia; cada importação pode ser desfeita.
   Lê .xlsx, .csv e o ".xls" em HTML que muitos sistemas web exportam,
   sem biblioteca de fora.
   ========================================================= */
(function (G) {
"use strict";

/* ---------- textos e números ---------- */
const semAcento = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = s => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const entidades = s => s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? (() => { const c = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m; })() : (ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m));
const txt = (v, max) => { const t = entidades(String(v == null ? "" : v)).replace(/\s+/g, " ").trim(); return /^[-–—_.]+$/.test(t) ? "" : t.slice(0, max || 200); };
const digitos = v => String(v == null ? "" : v).replace(/\D/g, "");

function numero(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  let s = String(v).replace(/[R$\s ]/g, "").replace(/[^\d,.\-]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const neg = s.startsWith("-"); s = s.replace(/-/g, "");
  const ultV = s.lastIndexOf(","), ultP = s.lastIndexOf(".");
  if (ultV >= 0 && ultP >= 0) {
    // o separador que vem por último é o decimal
    s = ultV > ultP ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (ultV >= 0) {
    s = (s.match(/,/g).length > 1) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (ultP >= 0) {
    // "1.234" e "1.234.567" no Brasil são milhar; "45.5" é decimal
    if (s.match(/\./g).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  }
  const n = parseFloat(s);
  return isFinite(n) ? (neg ? -n : n) : null;
}
const r2 = v => Math.round(v * 100) / 100;

function serialParaData(n) {
  if (!(n > 0 && n < 2958466)) return "";
  const ms = Math.round((n - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}
const dataOk = (a, m, d) => { const x = new Date(Date.UTC(a, m - 1, d)); return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
function data(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number") return v > 20000 && v < 80000 ? serialParaData(v) : "";
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return dataOk(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/);
  if (m) {
    let a = +m[3]; if (m[3].length === 2) a += a > 60 ? 1900 : 2000;
    return dataOk(a, +m[2], +m[1]) ? `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) return data(+s);
  return "";
}
function telefone(v) {
  let d = digitos(v);
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return txt(v, 25);
}
// "(44) 3252-3296 / (0000) 0000-0000" -> só os números de verdade, sem repetir
function telefones(v) {
  const out = [], vistos = new Set();
  String(v == null ? "" : v).replace(/-\s*\(/g, "/(").split(/[\/;|,]|\s{2,}|\s+e\s+|\s+ou\s+/i).forEach(p => {
    const d = digitos(p);
    if (d.length < 8 || /^0+$/.test(d.replace(/^0*\d{0,2}/, "")) || /^(\d)\1+$/.test(d.slice(-8))) return;
    const f = telefone(d), k = d.slice(-8);
    if (!vistos.has(k)) { vistos.add(k); out.push(f); }
  });
  return out;
}
const fone8 = v => { const d = digitos(v); return d.length >= 8 ? d.slice(-8) : ""; };
function documento(v) {
  let d = typeof v === "number" ? String(Math.round(v)) : digitos(v);
  if (d.length === 9 || d.length === 10) d = d.padStart(11, "0");
  if (d.length === 12 || d.length === 13) d = d.padStart(14, "0");
  return d.length === 11 || d.length === 14 ? d : "";
}
const placa = v => String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, "");
const placaOk = p => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p);
// placa escrita no nome do cliente ("JOÃO /ABC1D23", "PLACA:ABC1234", "ada 7h80").
// O no lugar de zero (ELEOG36) é corrigido; precisa ter pelo menos um algarismo.
const RX_PLACA = /(^|[^A-Za-z0-9])(?:placa\s*[:.\-\/]?\s*)?([A-Za-z]{3})[\s\-]?([0-9Oo][A-Za-z0-9][0-9Oo]{2})(?![A-Za-z0-9])/g;
function placasNoNome(nome) {
  const achadas = [];
  let resto = String(nome || "").replace(RX_PLACA, (m, antes, l, n) => {
    if (!/[0-9]/.test(n)) return m;
    const p = (l + n[0].replace(/o/i, "0") + n[1] + n.slice(2).replace(/o/gi, "0")).toUpperCase();
    if (!placaOk(p)) return m;
    if (!achadas.includes(p)) achadas.push(p);
    return antes + " ";
  });
  if (!achadas.length) return { nome: String(nome || ""), placas: [] };
  resto = resto.replace(/\bplaca\b\s*[:.]?/gi, " ").replace(/[´`'"]{2,}/g, " ").replace(/\s*[\/,;:\-]+\s*/g, " / ").replace(/\s+/g, " ")
    .replace(/^[\s\/]+|[\s\/]+$/g, "").replace(/(\s\/)+\s*$/g, "").trim();
  return { nome: resto, placas: achadas };
}
// nomes que não são de cliente: orçamento, peças compradas, "sem nome", um motor…
const RX_SEM_NOME = /^(sem nome|sem dados|sem cadastro|nao informado|nao identificado|desconhecido|n a|na|nenhum|x+|teste|cliente|consumidor|consumidor final|cliente balcao|balcao|venda balcao|avulso|diversos|varios)( \d+)?$/;
const RX_NAO_CLIENTE = /^(orc|orcamento|pecas?|peca|motor|motores|diferencial|cambio|caixa|cabecote|embreagem|radiador|turbina|bomba|injetor|estoque|uso interno|garantia|compra|compras)\b/;
function naoCliente(nome) {
  const n = norm(nome);
  if (!n) return "";
  if (RX_SEM_NOME.test(n)) return "sem nome de cliente";
  if (RX_NAO_CLIENTE.test(n)) return "parece orçamento, peça ou motor, não um cliente";
  if (!/[a-z]{2}/.test(n)) return "nome sem letras";
  return "";
}
// nome que é só a marca do carro ("VOLKSWAGEN ABC1D23"): vira a marca do veículo
const MARCAS = { volkswagen: "Volkswagen", vw: "Volkswagen", volvo: "Volvo", scania: "Scania", mercedes: "Mercedes-Benz", "mercedes benz": "Mercedes-Benz", mb: "Mercedes-Benz", iveco: "Iveco", ford: "Ford", fiat: "Fiat", gm: "Chevrolet", chevrolet: "Chevrolet", daf: "DAF", man: "MAN", toyota: "Toyota", honda: "Honda", hyundai: "Hyundai", renault: "Renault", nissan: "Nissan", peugeot: "Peugeot", citroen: "Citroën", jeep: "Jeep", mitsubishi: "Mitsubishi", kia: "Kia", agrale: "Agrale", international: "International" };
const UFS = { acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF", "espirito santo": "ES", goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI", "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO", roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO" };
const uf = v => { const n = norm(v); if (/^[a-z]{2}$/.test(n)) return n.toUpperCase(); return UFS[n] || ""; };
function situacao(v) {
  const s = norm(v);
  if (!s) return "entregue";
  if (/cancel|excluid|estorn/.test(s)) return "cancelada";
  if (/recus|reprov|nao aprov/.test(s)) return "recusada";
  if (/finaliz|entreg|conclu|fechad|faturad|pago|encerr|baixad/.test(s)) return "entregue";
  if (/pront|aguardando retirada/.test(s)) return "pronto";
  if (/aguardando peca|falta peca|peca/.test(s)) return "aguardando_peca";
  if (/andamento|execu|servico|oficina/.test(s)) return "em_servico";
  if (/aprov/.test(s)) return "aprovada";
  if (/aguard/.test(s)) return "aguardando";
  if (/orc|abert|pendent|cotac/.test(s)) return "orcamento";
  return "entregue";
}

/* ---------- arquivos ---------- */
const ent = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, e) => {
  const l = e.toLowerCase();
  if (l[0] === "#") return String.fromCodePoint(l[1] === "x" ? parseInt(l.slice(2), 16) : +l.slice(1));
  return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[l];
});
function decodificar(bytes) {
  let b = bytes;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
  catch (e) { return new TextDecoder("windows-1252").decode(b); }
}

function lerCsv(texto) {
  texto = texto.replace(/^﻿/, "");
  const amostra = texto.split(/\r?\n/).slice(0, 10);
  let sep = ";", melhor = -1;
  for (const c of [";", ",", "\t", "|"]) {
    const qt = amostra.map(l => l.split(c).length - 1).filter(n => n > 0);
    const pontos = qt.length ? Math.min(...qt) * qt.length : 0;
    if (pontos > melhor) { melhor = pontos; sep = c; }
  }
  const linhas = []; let lin = [], cel = "", aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else aspas = false; }
      else cel += ch;
    } else if (ch === '"' && cel === "") aspas = true;
    else if (ch === sep) { lin.push(cel); cel = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      lin.push(cel); linhas.push(lin); lin = []; cel = "";
    } else cel += ch;
  }
  if (cel !== "" || lin.length) { lin.push(cel); linhas.push(lin); }
  linhas.forEach((l, i) => { l.n = i + 1; });
  return [{ nome: "Planilha", linhas: linhas.filter(l => l.some(c => String(c).trim() !== "")) }];
}

function lerHtml(texto) {
  const abas = [];
  (texto.match(/<table[\s\S]*?<\/table>/gi) || []).forEach((tab, n) => {
    const linhas = [];
    (tab.match(/<tr[\s\S]*?<\/tr>/gi) || []).forEach((tr, ti) => {
      const l = []; l.n = ti + 1;
      (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).forEach(td => {
        const span = +((td.match(/colspan\s*=\s*["']?(\d+)/i) || [])[1] || 1);
        l.push(ent(td.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim());
        for (let i = 1; i < Math.min(span, 50); i++) l.push("");
      });
      if (l.some(c => c !== "")) linhas.push(l);
    });
    if (linhas.length) abas.push({ nome: "Tabela " + (n + 1), linhas });
  });
  return abas;
}

async function inflar(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function abrirZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error("ARQUIVO_ESTRAGADO");
  const total = dv.getUint16(fim + 10, true); let p = dv.getUint32(fim + 16, true);
  const arqs = {};
  for (let k = 0; k < total; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("ARQUIVO_ESTRAGADO");
    const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl));
    arqs[nome] = { metodo, tam, off };
    p += 46 + nl + el + cl;
  }
  return async nome => {
    const a = arqs[nome] || arqs[Object.keys(arqs).find(k => k.toLowerCase() === nome.toLowerCase())];
    if (!a) return null;
    const ini = a.off + 30 + dv.getUint16(a.off + 26, true) + dv.getUint16(a.off + 28, true);
    const dados = bytes.subarray(ini, ini + a.tam);
    const u = a.metodo === 0 ? dados : a.metodo === 8 ? await inflar(dados) : null;
    if (!u) throw new Error("ARQUIVO_ESTRAGADO");
    return new TextDecoder().decode(u);
  };
}
const col = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const textosT = x => (x.match(/<(?:\w+:)?t(?:\s[^>]*)?>[\s\S]*?<\/(?:\w+:)?t>|<(?:\w+:)?t\s*\/>/g) || []).map(t => ent(t.replace(/<[^>]+>/g, ""))).join("");
const FMT_DATA = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

async function lerXlsx(bytes) {
  const ler = await abrirZip(bytes);
  const wb = await ler("xl/workbook.xml");
  if (!wb) throw new Error("ARQUIVO_ESTRAGADO");
  const rels = (await ler("xl/_rels/workbook.xml.rels")) || "";
  const alvo = {};
  (rels.match(/<Relationship\b[^>]*>/g) || []).forEach(r => {
    const id = (r.match(/\bId="([^"]+)"/) || [])[1], t = (r.match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && t) alvo[id] = t.replace(/^\/?xl\//, "").replace(/^\//, "");
  });
  const d1904 = /date1904="(1|true)"/.test(wb);
  const ss = ((await ler("xl/sharedStrings.xml")) || "").match(/<si>[\s\S]*?<\/si>|<si\/>/g) || [];
  const comp = ss.map(textosT);
  const st = (await ler("xl/styles.xml")) || "";
  const fmts = {};
  (st.match(/<numFmt\b[^>]*>/g) || []).forEach(f => { fmts[(f.match(/numFmtId="(\d+)"/) || [])[1]] = ent((f.match(/formatCode="([^"]*)"/) || [])[1] || ""); });
  const xfs = ((st.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [""])[0].match(/<xf\b[^>]*>/g) || []).map(x => {
    const id = +((x.match(/numFmtId="(\d+)"/) || [])[1] || 0);
    if (FMT_DATA.has(id)) return true;
    const f = fmts[id]; if (!f) return false;
    const limpo = f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    return /[dy]/i.test(limpo) || /m.*[dy]|[dy].*m/i.test(limpo);
  });
  const abas = [];
  for (const sh of wb.match(/<sheet\b[^>]*>/g) || []) {
    const nome = ent((sh.match(/\bname="([^"]*)"/) || [])[1] || "Planilha");
    const rid = (sh.match(/\br:id="([^"]+)"/) || sh.match(/\bid="([^"]+)"/) || [])[1];
    const xml = await ler("xl/" + (alvo[rid] || ""));
    if (!xml) continue;
    const linhas = [];
    for (const row of xml.match(/<row\b[\s\S]*?<\/row>|<row\b[^>]*\/>/g) || []) {
      const ri = +((row.match(/\br="(\d+)"/) || [])[1] || linhas.length + 1) - 1;
      if (ri > 100000) break;
      const l = [];
      for (const c of row.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []) {
        const ref = (c.match(/\br="([A-Z]+)\d*"/) || [])[1];
        const i = ref ? col(ref) : l.length;
        if (i > 300) continue;
        const t = (c.match(/\bt="(\w+)"/) || [])[1], s = +((c.match(/\bs="(\d+)"/) || [])[1] || 0);
        const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = "";
        if (t === "s") val = comp[+v] || "";
        else if (t === "inlineStr") val = textosT(c);
        else if (t === "str" || t === "e") val = v == null ? "" : ent(v);
        else if (t === "b") val = v === "1" ? "SIM" : "NÃO";
        else if (v != null && v !== "") {
          const n = +v;
          val = isFinite(n) ? (xfs[s] ? serialParaData(n + (d1904 ? 1462 : 0)) : n) : ent(v);
        }
        l[i] = val;
      }
      for (let i = 0; i < l.length; i++) if (l[i] === undefined) l[i] = "";
      l.n = ri + 1; linhas[ri] = l;
    }
    const cheias = [];
    for (const l of linhas) if (l && l.some(c => String(c).trim() !== "")) cheias.push(l);
    abas.push({ nome, linhas: cheias });
  }
  return abas;
}

async function lerArquivo(nome, bytes) {
  if (bytes.length > 25 * 1024 * 1024) throw new Error("ARQUIVO_GRANDE");
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return lerXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error("XLS_ANTIGO");
  const t = decodificar(bytes);
  if (/<table/i.test(t.slice(0, 300000))) return lerHtml(t);
  if (/^\s*## Sheet:/.test(t)) return lerTextoAbas(t);
  if (/^\s*<\?xml/.test(t) && /urn:schemas-microsoft-com:office:spreadsheet/.test(t)) return lerXml2003(t);
  return lerCsv(t);
}
// planilha que veio como texto: "## Sheet: Nome", linha em branco, colunas separadas por tabulação
function lerTextoAbas(t) {
  const abas = [];
  t.replace(/\r\n?/g, "\n").split(/^## Sheet:[ \t]*/m).slice(1).forEach(bloco => {
    const ls = bloco.split("\n"), nome = txt(ls.shift(), 60) || "Planilha " + (abas.length + 1);
    const linhas = [];
    ls.forEach((l, i) => { if (!l.trim()) return; const c = l.split("\t"); c.n = i + 2; linhas.push(c); });
    abas.push({ nome, linhas });
  });
  return abas;
}
// "Planilha XML 2003", outro formato que alguns sistemas chamam de .xls
function lerXml2003(t) {
  const abas = [];
  (t.match(/<(?:ss:)?Worksheet\b[\s\S]*?<\/(?:ss:)?Worksheet>/g) || []).forEach((ws, n) => {
    const nome = ent((ws.match(/ss:Name="([^"]*)"/) || [])[1] || "Planilha " + (n + 1));
    const linhas = [];
    (ws.match(/<(?:ss:)?Row\b[\s\S]*?<\/(?:ss:)?Row>/g) || []).forEach((r, ri) => {
      const l = []; l.n = ri + 1;
      (r.match(/<(?:ss:)?Cell\b[\s\S]*?<\/(?:ss:)?Cell>|<(?:ss:)?Cell\b[^>]*\/>/g) || []).forEach(c => {
        const idx = +((c.match(/ss:Index="(\d+)"/) || [])[1] || 0); if (idx) while (l.length < idx - 1) l.push("");
        const d = c.match(/<(?:ss:)?Data\b[^>]*ss:Type="(\w+)"[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/);
        let v = d ? ent(d[2].replace(/<[^>]+>/g, "")) : "";
        if (d && d[1] === "Number" && isFinite(+v)) v = +v;
        if (d && d[1] === "DateTime") v = v.slice(0, 10);
        l.push(v);
      });
      if (l.some(c => String(c).trim() !== "")) linhas.push(l);
    });
    abas.push({ nome, linhas });
  });
  return abas;
}

/* ---------- o que cada tipo de importação entende ---------- */
// cada campo: [chave, rótulo, sinônimos (sem acento, minúsculos)]
const CAMPOS = {
  cadastro: [
    ["nome", "Nome do cliente", ["nome", "cliente", "nome cliente", "nome do cliente", "nome nome fantasia", "nome fantasia", "razao social", "nome razao social", "proprietario"]],
    ["razao", "Razão social", ["razao social", "nome razao social"]],
    ["apelido", "Apelido / contato", ["nome social", "apelido", "contato", "responsavel"]],
    ["telefone", "Celular / WhatsApp", ["celular", "whatsapp", "whats", "fone celular", "telefone celular", "cel", "telefone 2"]],
    ["telefone2", "Telefone", ["telefone", "fone", "tel", "telefone 1", "telefone fixo", "fone residencial", "telefone residencial", "fones", "telefones"]],
    ["documento", "CPF / CNPJ", ["cpf", "cpf cnpj", "cpf/cnpj", "documento", "doc", "cnpj cpf"]],
    ["documento2", "CNPJ (coluna separada)", ["cnpj"]],
    ["email", "E-mail", ["email", "e mail", "correio eletronico"]],
    ["cep", "CEP", ["cep"]],
    ["rua", "Endereço", ["endereco", "logradouro", "rua", "endereco completo"]],
    ["numero", "Número", ["numero", "nro", "n", "num"]],
    ["complemento", "Complemento", ["complemento", "compl"]],
    ["bairro", "Bairro", ["bairro"]],
    ["cidade", "Cidade", ["cidade", "municipio"]],
    ["uf", "UF", ["uf", "estado"]],
    ["obs", "Observações", ["obs", "observacao", "observacoes", "anotacoes"]],
    ["ativo", "Ativo (sim/não)", ["ativo", "situacao", "status"]],
    ["placa", "Placa", ["placa", "placa veiculo", "placa do veiculo"]],
    ["marca", "Marca", ["marca", "montadora", "fabricante"]],
    ["modelo", "Modelo", ["modelo", "veiculo", "carro", "descricao veiculo", "modelo veiculo"]],
    ["ano", "Ano", ["ano", "ano modelo", "ano fabricacao", "ano fab mod", "ano/modelo"]],
    ["cor", "Cor", ["cor"]],
    ["km", "KM", ["km", "quilometragem", "km atual", "odometro"]],
    ["combustivel", "Combustível", ["combustivel"]],
    ["chassi", "Chassi", ["chassi", "chassis"]]
  ],
  pecas: [
    ["nome", "Nome da peça", ["descricao", "produto", "nome", "peca", "descricao produto", "nome produto", "item", "descricao do produto"]],
    ["preco", "Preço de venda", ["preco venda", "preco de venda", "valor venda", "valor de venda", "preco", "valor", "pv", "venda", "preco unitario", "valor unitario"]],
    ["codigo", "Código", ["codigo", "cod", "codigo interno", "referencia", "ref", "codigo produto", "cod produto", "codigo fabricante"]],
    ["barras", "Código de barras", ["codigo de barra", "codigo de barras", "codigo barras", "ean", "gtin", "cod barras"]],
    ["custo", "Custo", ["valor de custo", "custo", "preco de custo", "preco custo", "valor custo", "custo unitario"]],
    ["estoque", "Estoque", ["estoque", "saldo", "estoque atual", "qtd estoque", "qtde", "quantidade", "saldo estoque"]],
    ["ncm", "NCM", ["ncm", "codigo ncm"]]
  ],
  fornecedores: [
    ["nome", "Nome do fornecedor", ["nome", "fornecedor", "nome nome fantasia", "nome fantasia", "razao social", "nome razao social", "empresa"]],
    ["razao_social", "Razão social", ["razao social", "nome razao social"]],
    ["documento", "CNPJ / CPF", ["cnpj", "cpf", "cpf cnpj", "cnpj cpf", "documento"]],
    ["documento2", "CPF (coluna separada)", ["cpf"]],
    ["ie", "Inscrição estadual", ["i e", "ie", "inscricao estadual", "insc estadual"]],
    ["telefone", "Telefone", ["telefone", "fone", "tel", "telefones"]],
    ["telefone2", "Celular", ["celular", "whatsapp", "cel"]],
    ["email", "E-mail", ["email", "e mail"]],
    ["contato", "Contato / vendedor", ["contato", "vendedor", "nome social", "representante"]],
    ["obs", "Observações", ["obs", "observacao", "observacoes"]]
  ],
  servicos: [
    ["nome", "Nome do serviço", ["descricao", "servico", "nome", "descricao servico", "nome servico", "mao de obra", "descricao do servico"]],
    ["preco", "Valor", ["valor", "preco", "valor servico", "preco servico", "valor venda", "valor de venda", "preco venda"]],
    ["codigo", "Código", ["codigo", "cod", "referencia", "codigo servico"]],
    ["custo", "Custo", ["valor custo", "valor de custo", "custo", "preco de custo", "preco custo"]]
  ],
  os: [
    ["ref", "Número da OS", ["os", "n", "no", "nro", "n os", "numero os", "numero da os", "nro os", "num os", "ordem", "ordem de servico", "codigo os", "cod os", "numero", "codigo"]],
    ["data", "Data de abertura", ["data", "data abertura", "abertura", "data de abertura", "data entrada", "entrada", "dt abertura", "emissao", "data emissao", "data os"]],
    ["entregue", "Data de entrega", ["data entrega", "entrega", "data fechamento", "fechamento", "data saida", "saida", "data conclusao", "conclusao", "dt entrega", "data finalizacao", "finalizacao"]],
    ["previsao", "Previsão de entrega", ["previsao de entrega", "previsao entrega", "previsao", "data prevista"]],
    ["status", "Situação", ["situacao", "status", "estado", "fase"]],
    ["nome", "Cliente", ["cliente", "nome cliente", "nome do cliente", "nome", "razao social"]],
    ["telefone", "Telefone", ["celular", "whatsapp", "telefone", "fone", "tel", "contato"]],
    ["documento", "CPF / CNPJ", ["cpf", "cnpj", "cpf cnpj", "documento"]],
    ["placa", "Placa", ["placa", "placa veiculo"]],
    ["veiculo", "Veículo", ["veiculo", "carro", "modelo", "descricao veiculo", "marca modelo"]],
    ["marca", "Marca", ["marca"]],
    ["ano", "Ano", ["ano", "ano modelo"]],
    ["km", "KM", ["km", "quilometragem", "km entrada", "odometro"]],
    ["defeito", "Defeito / reclamação", ["defeito", "reclamacao", "problema", "defeito relatado", "queixa", "solicitacao"]],
    ["diagnostico", "Serviços feitos / laudo", ["diagnostico", "laudo", "servicos executados", "servicos realizados", "solucao", "descricao servicos"]],
    ["obs", "Observações", ["obs", "observacao", "observacoes"]],
    ["mecanico", "Mecânico", ["mecanico", "tecnico", "responsavel", "funcionario", "vendedor"]],
    ["total", "Total da OS", ["total", "valor total", "total os", "valor", "total geral", "valor liquido", "total liquido"]],
    ["total_servicos", "Total de serviços", ["total servicos", "valor servicos", "servicos", "mao de obra", "total mao de obra", "valor mao de obra"]],
    ["total_pecas", "Total de peças", ["total pecas", "valor pecas", "pecas", "produtos", "total produtos", "valor produtos"]],
    ["desconto", "Desconto", ["desconto", "valor desconto", "desc"]],
    ["item", "Item (peça ou serviço)", ["item", "descricao item", "produto servico", "descricao do item", "produto", "descricao produto"]],
    ["item_tipo", "Tipo do item", ["tipo", "tipo item", "tipo do item"]],
    ["item_qtd", "Quantidade", ["quantidade", "qtd", "qtde", "quant"]],
    ["item_valor", "Valor unitário", ["valor unitario", "preco unitario", "vl unitario", "unitario", "vlr unit"]],
    ["item_total", "Total do item", ["total item", "valor item", "subtotal", "vl total item"]]
  ]
};
const TIPOS = {
  cadastro: { rot: "Clientes e veículos", dica: "Relatório de clientes (com os carros, se tiver). Um carro por linha também serve." },
  pecas: { rot: "Peças e produtos", dica: "Lista de produtos ou estoque, com o preço de venda." },
  servicos: { rot: "Serviços", dica: "Lista de serviços (mão de obra) com o valor." },
  fornecedores: { rot: "Fornecedores", dica: "Lista de fornecedores com CNPJ, telefone e e-mail." },
  os: { rot: "Ordens de serviço antigas", dica: "Relatório de OS com número, data, cliente, placa e valores. Se vier um item por linha, melhor ainda." }
};

function pontuar(cab, sin) {
  const h = norm(cab); if (!h) return 0;
  let melhor = 0;
  for (const s of sin) {
    if (h === s) return 10 + s.length;
    if (s.length >= 3 && (" " + h + " ").includes(" " + s + " ")) melhor = Math.max(melhor, 2 + s.length / 10);
  }
  return melhor;
}
function acharCabecalho(linhas, tipo) {
  let melhor = 0, idx = 0;
  linhas.slice(0, 20).forEach((l, i) => {
    let p = 0;
    l.forEach(c => { if (typeof c === "string" && CAMPOS[tipo].some(([, , s]) => pontuar(c, s) >= 10)) p++; });
    if (p > melhor) { melhor = p; idx = i; }
  });
  return idx;
}
function mapear(cab, tipo) {
  const pares = [];
  CAMPOS[tipo].forEach(([k, , sin], ordem) => cab.forEach((c, i) => { const p = pontuar(c, sin); if (p > 0) pares.push([p, -ordem, k, i]); }));
  pares.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const mapa = {}, usado = new Set();
  for (const [, , k, i] of pares) if (!(k in mapa) && !usado.has(i)) { mapa[k] = i; usado.add(i); }
  return mapa;
}

/* ---------- monta as linhas que vão para o banco ---------- */
function montar(tipo, linhas, ini, mapa, linhaBase) {
  const v = (l, k) => mapa[k] == null ? "" : l[mapa[k]];
  const out = [];
  const corpo = linhas.slice(ini + 1);
  const nLinha = i => (corpo[i] && corpo[i].n) || ini + i + 2 + (linhaBase || 0);
  if (tipo === "pecas" || tipo === "servicos") {
    corpo.forEach((l, i) => {
      const nomeT = txt(v(l, "nome"), 200), nome = nomeT.slice(0, 160), p = numero(v(l, "preco"));
      const prob = [], avisos = [];
      if (!nome) prob.push("sem nome");
      if (p != null && (p < 0 || p > 1000000)) prob.push("preço inválido");
      const d = { linha: nLinha(i), nome, preco: p == null ? 0 : r2(p) };
      if (nomeT.length > 160) avisos.push("nome cortado em 160 letras");
      if (tipo === "servicos") {
        const cod = txt(v(l, "codigo"), 40), cu = numero(v(l, "custo"));
        if (cod) d.codigo = cod;
        if (cu != null && cu >= 0 && cu <= 1000000) d.custo = r2(cu);
        if (d.custo > 0 && d.preco > 0 && d.preco < d.custo) avisos.push(`valor menor que o custo (custo R$ ${d.custo.toFixed(2).replace(".", ",")})`);
      }
      if (tipo === "pecas") {
        const cod = txt(v(l, "codigo"), 40), bar = digitos(v(l, "barras")), cu = numero(v(l, "custo")), es = numero(v(l, "estoque")), ncm = digitos(v(l, "ncm"));
        if (cod) d.codigo = cod;
        if (/^\d{8,14}$/.test(bar)) d.barras = bar;
        if (ncm.length === 8) d.ncm = ncm;
        if (cu != null && cu >= 0 && cu <= 1000000) d.custo = r2(cu);
        if (es != null && es >= -1000000 && es <= 1000000) d.estoque = Math.round(es * 1000) / 1000;
        if (mapa.estoque != null && es != null && es < 0) avisos.push(`estoque negativo (${String(d.estoque).replace(".", ",")})`);
        if (d.custo > 0 && d.preco > 0 && d.preco < d.custo) avisos.push(`venda menor que o custo (custo R$ ${d.custo.toFixed(2).replace(".", ",")})`);
      }
      if (nome && !prob.length && d.preco === 0) avisos.push(tipo === "servicos" ? "valor 0" : "preço de venda 0");
      out.push({ linha: nLinha(i), dados: d, problema: prob.join(", "), avisos });
    });
    return out;
  }
  if (tipo === "fornecedores") {
    corpo.forEach((l, i) => {
      const nome = txt(v(l, "nome"), 100), razao = txt(v(l, "razao_social"), 120), avisos = [];
      const b1 = v(l, "documento"), b2 = v(l, "documento2"), doc = documento(b1) || documento(b2);
      if (!doc && (String(b1).trim() || String(b2).trim())) avisos.push("CNPJ/CPF não reconhecido, fica em branco");
      const fs = [];
      [v(l, "telefone"), v(l, "telefone2")].forEach(x => telefones(x).forEach(f => { if (!fs.some(y => fone8(y) === fone8(f))) fs.push(f); }));
      const n = nome || razao.slice(0, 100);
      if (!n) { if (l.some(c => String(c).trim())) out.push({ linha: nLinha(i), dados: null, problema: "sem nome", avisos }); return; }
      const ie = txt(v(l, "ie"), 30);
      out.push({ linha: nLinha(i), problema: "", avisos, dados: { linha: nLinha(i), nome: n, razao_social: razao && norm(razao) !== norm(n) ? razao : "", documento: doc,
        ie: /^isent/i.test(ie) ? "ISENTO" : ie, telefone: fs[0] || "", email: txt(v(l, "email"), 120), contato: txt(v(l, "contato"), 60),
        obs: [fs.length > 1 ? "Outro telefone: " + fs.slice(1, 3).join(", ") : "", txt(v(l, "obs"), 400)].filter(Boolean).join(" · ").slice(0, 500) } });
    });
    return out;
  }
  if (tipo === "cadastro") {
    corpo.forEach((l, i) => {
      const linha = nLinha(i), avisos = [];
      // nome: tira a placa que o sistema antigo deixou escrita no nome
      let nomeBruto = txt(v(l, "nome"), 160), razao = txt(v(l, "razao"), 120);
      const pn = placasNoNome(nomeBruto);
      let nome = txt(pn.nome, 100), modeloDoNome = "", marcaDoNome = "";
      const plCol = placa(v(l, "placa"));
      const placas = [];
      if (plCol) {
        if (placaOk(plCol)) placas.push(plCol);
        else avisos.push(`placa “${txt(v(l, "placa"), 12)}” não é válida, o carro fica de fora`);
      }
      pn.placas.forEach(p => { if (!placas.includes(p)) placas.push(p); });
      if (pn.placas.length) {
        avisos.push(`placa ${pn.placas.join(", ")} tirada do nome`);
        // sobrou só um código de modelo ("R420") ou "sem nome": é só o carro
        nome = nome.replace(/(\s*\/\s*)+/g, " / ").replace(/(^|\s)\/\s?[A-Z0-9]{1,3}$/i, "").replace(/^[\s\/]+|[\s\/]+$/g, "").trim(); // sobra tipo "/FH"
        if (/^[A-Za-z0-9\-]{1,8}$/.test(nome) && /\d/.test(nome)) { modeloDoNome = nome; nome = ""; }
        else if (MARCAS[norm(nome)]) { marcaDoNome = MARCAS[norm(nome)]; nome = ""; }
        else if (naoCliente(nome)) nome = "";
      }
      if (!nome && razao && !naoCliente(razao)) nome = txt(razao, 100);
      let marcado = nome && !pn.placas.length ? naoCliente(nome) : "";
      // telefones: celular primeiro, depois o fixo; números de zeros saem
      const apel = txt(v(l, "apelido"), 60);
      const fs = [];
      [v(l, "telefone"), v(l, "telefone2"), /[a-z]{2}/i.test(apel) ? "" : apel].forEach(x => telefones(x).forEach(f => { if (!fs.some(y => fone8(y) === fone8(f))) fs.push(f); }));
      const fone = fs[0] || "";
      // CPF ou CNPJ (o sistema antigo pode ter as duas colunas)
      const b1 = v(l, "documento"), b2 = v(l, "documento2");
      const doc = documento(b1) || documento(b2);
      if (!doc && (String(b1).trim() || String(b2).trim())) avisos.push("CPF/CNPJ não reconhecido, fica em branco");
      const end = {};
      [["cep", "cep", 9], ["rua", "logradouro", 120], ["numero", "numero", 20], ["complemento", "complemento", 60], ["bairro", "bairro", 60], ["cidade", "cidade", 60]].forEach(([k, d, m]) => { const x = txt(v(l, k), m); if (x) end[d] = x; });
      const u = uf(v(l, "uf")); if (u) end.uf = u;
      const ativo = norm(v(l, "ativo")), inativo = /^(nao|n|inativo|inativa|bloqueado|false|0)$/.test(ativo);
      if (inativo) avisos.push("estava inativo no sistema antigo");
      const obsCli = [
        inativo ? "Inativo" : "",
        razao && norm(razao) !== norm(nome) ? "Razão social: " + razao : "",
        apel && /[a-z]{2}/i.test(apel) && norm(apel) !== norm(nome) ? "Apelido/contato: " + apel : "",
        fs.length > 1 ? "Outro telefone: " + fs.slice(1, 3).join(", ") : "",
        pn.placas.length && norm(nomeBruto) !== norm(nome) ? "Nome completo: " + nomeBruto : "",
        txt(v(l, "obs"), 300)
      ].filter(Boolean).join(" · ").slice(0, 500);
      if (marcado === "sem nome de cliente" && !fone && !doc) { marcado = ""; nome = ""; }
      const cliente = nome ? { nome, telefone: fone, documento: doc, email: txt(v(l, "email"), 120), endereco: end, obs: obsCli } : null;
      if (!cliente && placas.length) avisos.push("carro sem nome do dono no sistema antigo");
      const km = numero(v(l, "km"));
      const veic = p => ({ placa: p, marca: txt(v(l, "marca"), 40) || marcaDoNome, modelo: txt(v(l, "modelo"), 60) || modeloDoNome, ano: txt(v(l, "ano"), 9), cor: txt(v(l, "cor"), 30),
        km: km != null && km >= 0 && km <= 3000000 ? Math.round(km) : null, combustivel: txt(v(l, "combustivel"), 30),
        obs: txt(v(l, "chassi"), 30) ? "Chassi " + txt(v(l, "chassi"), 30) : "" });
      if (!cliente && !placas.length) {
        out.push({ linha, dados: null, problema: nomeBruto ? "sem nome de cliente e sem placa" : "sem nome e sem placa", avisos, marcado: "" });
        return;
      }
      // um carro por item; o mesmo cliente é achado de novo no banco pelo documento, telefone ou nome
      (placas.length ? placas : [""]).forEach((p, j) => {
        const d = { linha };
        if (cliente) d.cliente = cliente;
        if (p) d.veiculo = veic(p);
        out.push({ linha, dados: d, problema: "", avisos: j ? [] : avisos, marcado });
      });
    });
    return out;
  }
  // ordens de serviço: uma OS pode ocupar várias linhas (um item por linha)
  const grupos = new Map(); let ultimo = "";
  corpo.forEach((l, i) => {
    let ref = txt(typeof v(l, "ref") === "number" ? String(v(l, "ref")) : v(l, "ref"), 40);
    if (!ref && mapa.item != null && ultimo && txt(v(l, "item"))) ref = ultimo; // linha de item sem repetir o número
    if (!ref) { if (l.some(c => String(c).trim())) out.push({ linha: nLinha(i), dados: null, problema: "sem número da OS", avisos: [] }); return; }
    ultimo = ref;
    if (!grupos.has(ref)) grupos.set(ref, { linha: nLinha(i), ls: [] });
    grupos.get(ref).ls.push(l);
  });
  for (const [ref, g] of grupos) {
    const l0 = g.ls[0], avisos = [];
    const dt = data(v(l0, "data")), de = data(v(l0, "entregue"));
    let problema = "";
    if (!dt) problema = v(l0, "data") === "" ? "sem data" : "data não reconhecida";
    const st = situacao(v(l0, "status"));
    const itens = [];
    if (mapa.item != null) {
      g.ls.forEach(l => {
        const d = txt(v(l, "item"), 200); if (!d) return;
        const q0 = numero(v(l, "item_qtd")), q = q0 > 0 && q0 <= 100000 ? q0 : 1;
        let un = numero(v(l, "item_valor"));
        if (un == null) { const t = numero(v(l, "item_total")); un = t == null ? 0 : t / q; }
        const tp = norm(v(l, "item_tipo"));
        itens.push({ tipo: /pec|prod|mat|merc/.test(tp) ? "peca" : /serv|mao/.test(tp) ? "servico" : (mapa.item_tipo == null && /oleo|filtro|pastilha|vela|correia|pneu|bateria|lampada|amortecedor|disco|fluido|aditivo/.test(norm(d)) ? "peca" : "servico"), descricao: d, qtd: q, valor: r2(Math.max(un, 0)) });
      });
    }
    const desconto = Math.max(numero(v(l0, "desconto")) || 0, 0);
    if (!itens.length) {
      const ts = numero(v(l0, "total_servicos")), tp = numero(v(l0, "total_pecas")), tt = numero(v(l0, "total"));
      if (ts > 0) itens.push({ tipo: "servico", descricao: "Serviços (valor importado)", qtd: 1, valor: r2(ts) });
      if (tp > 0) itens.push({ tipo: "peca", descricao: "Peças (valor importado)", qtd: 1, valor: r2(tp) });
      if (!itens.length && tt > 0) itens.push({ tipo: "servico", descricao: txt(v(l0, "diagnostico"), 200) || "Serviços da OS nº " + ref, qtd: 1, valor: r2(tt + desconto) });
      if (!itens.length) avisos.push("sem valores");
    }
    if (itens.length > 200) { problema = problema || "mais de 200 itens"; }
    if (itens.some(it => it.valor > 1000000)) problema = problema || "valor de item fora do normal";
    const tt = numero(v(l0, "total")), soma = r2(itens.reduce((s, it) => s + it.qtd * it.valor, 0) - desconto);
    if (tt != null && tt > 0 && mapa.item != null && Math.abs(tt - soma) > 0.05) avisos.push(`total da planilha ${tt.toFixed(2)} e soma dos itens ${soma.toFixed(2)} não batem`);
    let pl = placa(v(l0, "placa")), vtxt = txt(v(l0, "veiculo"), 120), vmarca = txt(v(l0, "marca"), 40);
    if (!pl && vtxt) {
      // "OFICINA - SCANIA - R440 - MHA2D84" (tipo - marca - modelo - placa), como a UP exporta
      const pn = placasNoNome(vtxt);
      if (pn.placas.length === 1) {
        pl = pn.placas[0];
        const partes = vtxt.split(/\s+-\s+/).map(x => x.trim()).filter(Boolean);
        if (partes.length >= 3 && placa(partes[partes.length - 1]) === pl) { if (!vmarca) vmarca = partes[partes.length - 3].slice(0, 40); vtxt = partes[partes.length - 2]; }
        else vtxt = pn.nome.replace(/^[\s\/-]+|[\s\/-]+$/g, "");
      }
    }
    if (pl && !placaOk(pl)) avisos.push("placa não reconhecida, fica só no texto da OS");
    const prev = data(v(l0, "previsao"));
    const nome = txt(v(l0, "nome"), 100), docB = v(l0, "documento");
    const d = { linha: g.linha, ref, data: dt, entregue: de, status: st, placa: placaOk(pl) ? pl : "",
      veiculo_desc: txt([vmarca, vtxt, v(l0, "ano")].map(x => txt(x)).filter(Boolean).join(" ") + (pl && !placaOk(pl) ? " (placa " + txt(v(l0, "placa"), 12) + ")" : ""), 120),
      km: (() => { const k = numero(v(l0, "km")); return k != null && k >= 0 && k <= 3000000 ? Math.round(k) : null; })(),
      defeito: txt(v(l0, "defeito"), 1000), diagnostico: txt(v(l0, "diagnostico"), 2000),
      obs: [txt(v(l0, "obs"), 860), prev && st !== "entregue" ? "Previsão de entrega: " + prev.split("-").reverse().join("/") : ""].filter(Boolean).join(" · "),
      mecanico: txt(v(l0, "mecanico"), 60), itens, desconto: r2(desconto) };
    if (placaOk(pl)) d.veiculo = { marca: vmarca, modelo: txt(vtxt, 60), ano: txt(v(l0, "ano"), 9) };
    // "N/A", "sem nome", "consumidor"…: não vira cliente; a OS fica com o dono do carro, se houver
    if (nome && naoCliente(nome) === "sem nome de cliente") avisos.push(d.placa ? "sem nome de cliente, fica com o dono do carro" : "sem nome de cliente");
    else if (nome) d.cliente = { nome, telefone: telefone(v(l0, "telefone")), documento: documento(docB) };
    out.push({ linha: g.linha, dados: problema ? null : d, problema, avisos, ref });
  }
  return out.sort((a, b) => a.linha - b.linha);
}

/* ---------- peças que podem ser a mesma: um código dentro do código de outra ---------- */
const tokensCod = c => String(c || "").toUpperCase().split(/[\/;,]|\s+/).map(t => t.replace(/[^0-9A-Z]/g, "")).filter(t => t.length >= 4 && /\d/.test(t));
function parecidas(itens, catalogo) {
  const mapa = new Map();
  const add = (t, x) => { if (!mapa.has(t)) mapa.set(t, []); mapa.get(t).push(x); };
  itens.forEach(it => { if (it.dados && it.dados.codigo && (it.sit === "novo" || it.sit === "existe")) tokensCod(it.dados.codigo).forEach(t => add(t, { it, nome: it.dados.nome, linha: it.linha })); });
  (catalogo || []).forEach(c => tokensCod(c.codigo).forEach(t => add(t, { nome: c.nome, noApp: true })));
  const nomes = new Map();
  itens.forEach(it => { if (it.dados && (it.sit === "novo" || it.sit === "existe")) { const k = norm(it.dados.nome); if (!nomes.has(k)) nomes.set(k, []); nomes.get(k).push(it); } });
  itens.forEach(it => {
    if (!it.dados || !(it.sit === "novo" || it.sit === "existe")) return;
    const outras = new Set();
    tokensCod(it.dados.codigo).forEach(t => (mapa.get(t) || []).forEach(o => { if (o.it !== it) outras.add((o.noApp ? "já no app: " : "linha " + o.linha + ": ") + o.nome); }));
    (nomes.get(norm(it.dados.nome)) || []).forEach(o => { if (o !== it) outras.add("linha " + o.linha + " (mesmo nome, código " + (o.dados.codigo || "sem código") + ")"); });
    if (outras.size) {
      it.parecida = [...outras].slice(0, 3); it.avisos = (it.avisos || []).concat("pode ser a mesma peça que " + it.parecida.join("; "));
      // fica gravado na peça, para revisar depois na página Peças
      const quem = new Set();
      tokensCod(it.dados.codigo).forEach(t => (mapa.get(t) || []).forEach(o => { if (o.it !== it) quem.add(o.nome + (o.it && o.it.dados.codigo ? " (cód. " + o.it.dados.codigo + ")" : "")); }));
      (nomes.get(norm(it.dados.nome)) || []).forEach(o => { if (o !== it) quem.add(o.dados.nome + " (cód. " + (o.dados.codigo || "sem código") + ")"); });
      it.dados.revisar = ("Pode ser a mesma peça que " + [...quem].slice(0, 3).join("; ")).slice(0, 200);
    }
  });
}

/* ---------- vários arquivos com as mesmas colunas viram uma lista só ---------- */
function juntarArquivos(lidos, tipo) {
  let base = null, chave = "";
  const linhas = [];
  for (const l of lidos) {
    let melhor = -1, aba = null, ini = 0;
    l.abas.forEach(a => { const i = acharCabecalho(a.linhas, tipo), m = Object.keys(mapear(a.linhas[i] || [], tipo)).length; if (m > melhor) { melhor = m; aba = a; ini = i; } });
    if (!aba) continue;
    const k = (aba.linhas[ini] || []).map(c => norm(c)).join("|");
    if (base === null) { base = aba; chave = k; linhas.push(...aba.linhas.slice(0, ini + 1)); }
    else if (k !== chave) throw new Error(`O arquivo ${l.nome} tem colunas diferentes dos outros. Importe ele separado.`);
    linhas.push(...aba.linhas.slice(ini + 1).filter(r => r.some(c => String(c).trim())));
  }
  if (linhas.length > 20001) throw new Error("São mais de 20 mil linhas juntas. Importe em partes.");
  return base ? [{ nome: `${lidos.length} arquivos juntos`, linhas }] : [];
}

/* ---------- compara com o que a oficina já tem (para a prévia) ---------- */
const primeiro = s => norm(s).split(" ")[0] || "";
function acharCliente(lista, c) {
  if (!c) return null;
  if (c.documento) { const x = lista.find(y => y.documento === c.documento); if (x) return x; }
  const f = fone8(c.telefone);
  if (f) { const x = lista.find(y => fone8(y.telefone) === f && primeiro(y.nome) === primeiro(c.nome)); if (x) return x; }
  const n = norm(c.nome);
  return lista.find(y => norm(y.nome) === n && (!c.documento || !y.documento || y.documento === c.documento) && (!f || !fone8(y.telefone) || fone8(y.telefone) === f)) || null;
}
function classificar(tipo, itens, base) {
  // base: {clientes, veiculos, catalogo, refs:Set}
  const cli = base.clientes.slice(), veic = new Set(base.veiculos.map(v => v.placa)), cat = new Map(base.catalogo.map(i => [norm(i.nome), i])), refs = new Set(base.refs);
  const catCod = new Map(base.catalogo.filter(i => i.codigo).map(i => ["#" + String(i.codigo).trim().toUpperCase(), i]));
  const vistos = new Set();
  for (const it of itens) {
    if (it.problema || !it.dados) { it.sit = "problema"; continue; }
    if (it.marcado) { it.sit = "marcado"; continue; }
    const d = it.dados;
    if (tipo === "pecas" || tipo === "servicos") {
      // peça com código: o código decide; sem código, o nome
      const kc = d.codigo ? "#" + String(d.codigo).trim().toUpperCase() : "", k = kc || norm(d.nome);
      const porNome = cat.get(norm(d.nome)), ja = (kc && catCod.get(kc)) || (porNome && (!d.codigo || !porNome.codigo || "#" + String(porNome.codigo).trim().toUpperCase() === kc) ? porNome : null);
      if (vistos.has(k)) { it.sit = "repetido"; continue; }
      vistos.add(k);
      it.sit = ja ? "existe" : "novo"; if (ja) it.precoAntes = ja.preco;
      continue;
    }
    if (tipo === "fornecedores") {
      const k = d.documento || norm(d.nome);
      if (vistos.has(k)) { it.sit = "repetido"; continue; }
      vistos.add(k);
      const ja = (base.fornecedores || []).find(f => (d.documento && f.documento === d.documento) || (norm(f.nome) === norm(d.nome) && (!f.documento || !d.documento || f.documento === d.documento)));
      it.sit = ja ? "existe" : "novo";
      continue;
    }
    if (tipo === "os") {
      // a OS da UP traz a razão social; no cadastro ela ficou nas observações ("Razão social: ...")
      if (d.cliente && !acharCliente(cli, d.cliente)) {
        const k = norm(d.cliente.nome), c = k && cli.find(x => { const m = /Razão social: ([^·]+)/.exec(x.obs || ""); return m && norm(m[1]) === k; });
        if (c) { it.avisos = (it.avisos || []).concat(`cliente achado pela razão social: ${c.nome}`); d.cliente = { nome: c.nome, telefone: c.telefone || "", documento: c.documento || "" }; }
      }
      if (refs.has(d.ref)) { it.sit = "existe"; continue; }
      refs.add(d.ref); it.sit = "novo"; continue;
    }
    const k = (d.cliente ? norm(d.cliente.nome) + "|" + (d.cliente.documento || fone8(d.cliente.telefone)) : "") + "|" + (d.veiculo ? d.veiculo.placa : "");
    if (vistos.has(k)) { it.sit = "repetido"; continue; }
    vistos.add(k);
    const c = d.cliente ? acharCliente(cli, d.cliente) : null;
    const vNovo = d.veiculo && !veic.has(d.veiculo.placa);
    if (d.cliente && !c) cli.push({ nome: d.cliente.nome, telefone: d.cliente.telefone, documento: d.cliente.documento, doArquivo: true });
    if (d.veiculo) veic.add(d.veiculo.placa);
    // achou um cliente que veio deste mesmo arquivo (mesmo CPF/CNPJ ou telefone) e não traz carro novo: é repetição
    it.sit = (d.cliente && !c) || vNovo ? "novo" : (c && c.doArquivo ? "repetido" : "existe");
  }
  if (tipo === "pecas") parecidas(itens, base.catalogo);
  const cont = { novo: 0, existe: 0, repetido: 0, problema: 0, marcado: 0 };
  itens.forEach(i => cont[i.sit]++);
  return cont;
}

const ERROS = {
  PLACA_INVALIDA: "placa inválida", SEM_NOME: "sem nome", PRECO_INVALIDO: "preço inválido", SEM_NUMERO: "sem número da OS",
  DATA_INVALIDA: "data inválida", MUITOS_ITENS: "mais de 200 itens", ITEM_INVALIDO: "item com valor inválido",
  MUITAS_IMPORTACOES: "Muitas importações hoje. Tente amanhã.", IMPORTACAO_DESFEITA: "Essa importação já foi desfeita.",
  IMPORTACAO_ANTIGA: "Essa importação começou há mais de um dia. Comece de novo.", CATALOGO_CHEIO: "O catálogo passaria de 3.000 itens.",
  SEM_PERMISSAO: "Só o dono da oficina pode importar.", LOTE_GRANDE: "Lote grande demais.",
  XLS_ANTIGO: "Esse é o .xls antigo do Excel. Abra no Excel e salve como .xlsx (Pasta de Trabalho do Excel) ou CSV, e envie de novo.",
  ARQUIVO_ESTRAGADO: "Não consegui abrir esse arquivo. Salve de novo como .xlsx ou CSV.", ARQUIVO_GRANDE: "Arquivo maior que 25 MB. Exporte por período.",
  TIPO_INVALIDO: "Tipo de planilha desconhecido. Recomece a importação.", IMPORTACAO_NAO_ENCONTRADA: "Essa importação não existe mais. Recomece.",
  LINHAS_INVALIDAS: "A planilha veio vazia ou num formato que não entendi."
};
// erros do banco que não têm código nosso: traduz para o que a oficina entende
const ERROS_BANCO = [
  ["not-null", "falta uma informação obrigatória nesta linha"], ["duplicate key", "já existe no app"], ["unique", "já existe no app"],
  ["foreign key", "cliente ou carro desta linha não foi encontrado"], ["value too long", "algum texto desta linha é longo demais"],
  ["invalid input syntax", "algum valor desta linha está num formato errado (data, número ou valor)"], ["out of range", "algum número desta linha é grande demais"],
  ["overflow", "algum número desta linha é grande demais"], ["check constraint", "algum valor desta linha não é aceito"]
];
const erroTexto = e => { const m = String((e && (e.message || e.msg)) || e || ""); const k = Object.keys(ERROS).find(x => m.includes(x)); if (k) return ERROS[k]; const b = ERROS_BANCO.find(([x]) => m.toLowerCase().includes(x)); if (b) return b[1]; console.warn("importar:", m); return "não consegui gravar esta linha. Confira os dados dela na planilha."; };

/* =========================================================
   Tela
   ========================================================= */
let S = null; // estado da importação em andamento
const novoEstado = () => ({ passo: "tipo", tipo: "", arquivo: "", abas: [], aba: 0, ini: 0, mapa: {}, itens: [], cont: null, opc: { completar: true, atualizar_preco: false, pagas: true, revisao: false, incluir_marcados: false }, enviando: false, resultado: null, historico: null });

function tela(ctx) {
  if (!S) S = novoEstado();
  const { esc, el } = ctx;
  if (!ctx.ehDono()) { el.innerHTML = ctx.topo("Importar planilha") + `<div class="card"><p class="muted" style="margin:0">Só o dono da oficina pode importar dados.</p></div>`; return; }
  const voltar = `<button class="btn ghost" id="impVoltar">← Voltar</button>`;
  let h = ctx.topo("Importar planilha", S.passo !== "tipo" && !S.enviando ? `<button class="btn ghost" id="impRecomecar">Recomeçar</button>` : "");

  if (S.passo === "tipo") {
    h += `<div class="card imp-intro"><h3 style="margin-top:0">Trazer os dados do sistema antigo</h3>
      <p class="muted">No sistema antigo, exporte cada relatório em Excel ou CSV e envie aqui, um de cada vez. Você vê tudo antes de gravar, e pode desfazer depois.</p>
      <p class="muted" style="margin-bottom:0">A ordem que dá menos trabalho: 1. clientes e veículos, 2. peças, 3. serviços, 4. ordens de serviço antigas.</p></div>
      <div class="imp-tipos">${Object.entries(TIPOS).map(([k, t], i) => `<button class="card imp-tipo" data-tipo="${k}"><b>${i + 1}. ${t.rot}</b><span class="muted">${t.dica}</span></button>`).join("")}</div>
      <div class="card" id="impHist"><h3 style="margin-top:0">Importações feitas</h3><p class="muted" style="margin:0">Carregando…</p></div>`;
  } else if (S.passo === "arquivo") {
    h += `<div class="card"><h3 style="margin-top:0">${TIPOS[S.tipo].rot}</h3><p class="muted">${TIPOS[S.tipo].dica}</p>
      <label class="imp-drop" id="impDrop"><input type="file" id="impArq" accept=".xlsx,.xls,.csv,.txt,.htm,.html,.xml" multiple hidden>
        <b>Escolher arquivo</b><span class="muted">Excel (.xlsx), CSV ou o .xls que o sistema baixou. Se o sistema dividiu a lista em vários arquivos com as mesmas colunas, escolha todos de uma vez.</span></label>
      <p class="neg" id="impErro" hidden></p><div style="margin-top:12px">${voltar}</div></div>`;
  } else if (S.passo === "previa") {
    h += previa(esc);
  } else if (S.passo === "fim") {
    h += fim(esc);
  }
  el.innerHTML = h;
  ligar(ctx);
}

// OS que já está aqui não vai de novo; cliente, carro e catálogo que já existem vão para completar ou atualizar o preço
const vaiGravar = i => i.sit === "novo" || (i.sit === "existe" && S.tipo !== "os") || (i.sit === "marcado" && S.opc.incluir_marcados);
function previa(esc) {
  const aba = S.abas[S.aba], linhas = aba.linhas, cab = linhas[S.ini] || [];
  const campos = CAMPOS[S.tipo], c = S.cont;
  const usados = new Set(Object.values(S.mapa));
  const amostra = i => linhas.slice(S.ini + 1, S.ini + 4).map(l => txt(l[i], 30)).filter(Boolean).join(" · ");
  const ROT = { novo: ["Novo", "aprovada"], existe: ["Já existe", "orcamento"], repetido: ["Repetido", "aguardando"], problema: ["Problema", "recusada"], marcado: ["Não parece cliente", "aguardando"] };
  const resumo = it => {
    const d = it.dados; if (!d) return "";
    const rs = v => "R$ " + (+v).toFixed(2).replace(".", ",");
    if (S.tipo === "fornecedores") return `<b>${esc(d.nome)}</b>${d.documento ? " · " + esc(d.documento) : ""}${d.telefone ? " · " + esc(d.telefone) : ""}${d.email ? " · " + esc(d.email) : ""}`;
    if (S.tipo === "pecas" || S.tipo === "servicos") return `${d.codigo ? `<span class="muted">${esc(d.codigo)}</span> ` : ""}<b>${esc(d.nome)}</b> · ${d.custo != null ? "custo " + rs(d.custo) + " · venda " : ""}${rs(d.preco)}${d.estoque != null ? ` · estoque <span class="${d.estoque < 0 ? "neg" : ""}">${String(d.estoque).replace(".", ",")}</span>` : ""}${it.precoAntes != null && +it.precoAntes !== d.preco ? ` <span class="muted">(hoje R$ ${(+it.precoAntes).toFixed(2).replace(".", ",")})</span>` : ""}`;
    if (S.tipo === "os") return `<b>OS ${esc(d.ref)}</b> · ${d.data.split("-").reverse().join("/")} · ${esc(d.cliente ? d.cliente.nome : "sem cliente")} ${d.placa ? `<span class="chip">${esc(d.placa)}</span>` : ""} · ${d.itens.length} ite${d.itens.length === 1 ? "m" : "ns"} · R$ ${(d.itens.reduce((s, i) => s + i.qtd * i.valor, 0) - d.desconto).toFixed(2).replace(".", ",")}`;
    return `${d.cliente ? `<b>${esc(d.cliente.nome)}</b> ${esc(d.cliente.telefone)}${d.cliente.documento ? " · " + esc(d.cliente.documento) : ""}` : `<span class="muted">sem cliente</span>`} ${d.veiculo ? `<span class="chip">${esc(d.veiculo.placa)}</span> ${esc([d.veiculo.marca, d.veiculo.modelo, d.veiculo.ano].filter(Boolean).join(" "))}` : ""}`;
  };
  const vale = S.itens.filter(vaiGravar).length;
  const falta = S.tipo === "cadastro" ? (S.mapa.nome == null && S.mapa.placa == null) : S.tipo === "os" ? (S.mapa.ref == null || S.mapa.data == null) : S.mapa.nome == null;
  const opc = (k, rot, dica) => `<label class="imp-opc"><input type="checkbox" data-opc="${k}" ${S.opc[k] ? "checked" : ""}><span><b>${rot}</b><small class="muted">${dica}</small></span></label>`;
  return `<div class="card"><h3 style="margin-top:0">${TIPOS[S.tipo].rot} · ${esc(S.arquivo)}</h3>
    <div class="imp-linha">${S.abas.length > 1 ? `<div><label>Aba</label><select id="impAba">${S.abas.map((a, i) => `<option value="${i}" ${i === S.aba ? "selected" : ""}>${esc(a.nome)} (${a.linhas.length} linhas)</option>`).join("")}</select></div>` : ""}
      <div><label>Linha dos títulos</label><select id="impIni">${linhas.slice(0, 20).map((l, i) => `<option value="${i}" ${i === S.ini ? "selected" : ""}>Linha ${i + 1}: ${esc(l.map(x => txt(x, 18)).filter(Boolean).slice(0, 4).join(" | "))}</option>`).join("")}</select></div></div></div>
    <div class="card"><h3 style="margin-top:0">Qual coluna é cada informação</h3><p class="muted" style="margin-top:0">Já liguei o que reconheci. Confira e troque o que estiver errado.</p>
    <div class="scroll-x"><table class="t imp-mapa"><thead><tr><th>No app</th><th>Coluna da planilha</th><th>Exemplo</th></tr></thead><tbody>
    ${campos.map(([k, rot]) => { const i = S.mapa[k]; return `<tr><td>${rot}</td><td><select data-mapa="${k}"><option value="">(não usar)</option>${cab.map((x, j) => `<option value="${j}" ${i === j ? "selected" : ""}>${esc(txt(x, 40) || "Coluna " + (j + 1))}${usados.has(j) && i !== j ? " ·" : ""}</option>`).join("")}</select></td><td class="muted">${i == null ? "" : esc(amostra(i))}</td></tr>`; }).join("")}
    </tbody></table></div></div>
    ${falta ? `<div class="card"><p class="neg" style="margin:0">${S.tipo === "os" ? "Escolha pelo menos a coluna do número da OS e a da data." : S.tipo === "cadastro" ? "Escolha pelo menos a coluna do nome do cliente ou da placa." : "Escolha a coluna do nome."}</p></div>` : `
    <div class="card"><h3 style="margin-top:0">Prévia</h3>
      <div class="imp-cont"><div><b>${c.novo}</b><span>novos</span></div><div><b>${c.existe}</b><span>já existem${S.tipo === "os" ? " (pulam)" : S.tipo === "cadastro" ? " (completo o que falta)" : ""}</span></div><div><b>${c.repetido}</b><span>repetidos no arquivo</span></div><div class="${c.problema ? "neg" : ""}"><b>${c.problema}</b><span>com problema (ficam de fora)</span></div>${c.marcado ? `<div><b>${c.marcado}</b><span>não parece${c.marcado === 1 ? "" : "m"} cliente (${S.opc.incluir_marcados ? "entra" + (c.marcado === 1 ? "" : "m") : "fica" + (c.marcado === 1 ? "" : "m") + " de fora"})</span></div>` : ""}</div>
      <div class="scroll-x"><table class="t imp-prev"><thead><tr><th>Linha</th><th>Situação</th><th>O que entra</th></tr></thead><tbody>
      ${S.itens.slice(0, 60).map(it => `<tr><td class="muted">${it.linha}</td><td><span class="st ${ROT[it.sit][1]}">${ROT[it.sit][0]}</span></td><td>${it.dados ? resumo(it) : ""}${it.problema ? `<div class="neg" style="font-size:12.5px">${esc(it.problema)}</div>` : ""}${it.sit === "marcado" ? `<div class="muted" style="font-size:12.5px">${esc(it.marcado)}</div>` : ""}${(it.avisos || []).map(a => `<div class="muted" style="font-size:12.5px">${esc(a)}</div>`).join("")}</td></tr>`).join("")}
      </tbody></table></div>${S.itens.length > 60 ? `<p class="muted">Mostrando 60 de ${S.itens.length}.</p>` : ""}
      ${S.itens.some(i => i.sit === "problema" || i.sit === "marcado") ? `<button class="btn mini ghost" id="impVerProb">Ver linhas com problema ou que não parecem cliente</button>` : ""}
      ${(() => { const g = gruposAviso(); return g.length ? `<p class="muted" style="margin:12px 0 6px">Avisos (entram assim mesmo, sem correção; toque para ver as linhas):</p><div style="display:flex;gap:6px;flex-wrap:wrap">${g.map(([k, n]) => `<button class="btn mini ghost" data-veraviso="${esc(k)}">${esc(k)}: ${n}</button>`).join("")}</div>` : ""; })()}</div>
    <div class="card"><h3 style="margin-top:0">Como gravar</h3>
      ${S.tipo === "cadastro" ? opc("completar", "Completar quem já existe", "Se o cliente ou o carro já está no app, preencho só os campos vazios. Nada que já está preenchido muda.") : ""}
      ${c.marcado ? opc("incluir_marcados", "Importar também os que não parecem cliente", "Nomes como orçamento, peças compradas ou um motor. Desmarcado, ficam de fora.") : ""}
      ${S.tipo === "pecas" || S.tipo === "servicos" ? opc("atualizar_preco", "Atualizar o preço dos que já existem", "Se desmarcar, os que já existem ficam com o preço de hoje.") : ""}
      ${S.tipo === "os" ? opc("pagas", "OS entregues entram como pagas", "Não lança nada no caixa de hoje. Só evita que OS antigas apareçam como “a receber”.") + opc("revisao", "Mostrar lembrete de revisão das OS antigas", "Desligado: as OS importadas não entram na lista de revisão de hoje.") : ""}
      <div class="imp-acoes"><button class="btn prim" id="impGravar" ${vale ? "" : "disabled"}>Importar ${vale} linha${vale === 1 ? "" : "s"}</button><span class="muted">Dá para desfazer depois.</span></div>
      <div class="imp-barra" id="impBarra" hidden><i></i></div><p class="muted" id="impProg"></p></div>`}`;
}

// avisos agrupados pelo tipo ("estoque negativo", "preço de venda 0", ...) para a prévia
const tipoAviso = a => String(a).replace(/\s*\(.*$/, "").replace(/^(pode ser a mesma peça) que .*$/, "$1").replace(/:.*$/, "").trim();
function gruposAviso() {
  const n = new Map();
  S.itens.forEach(i => { if (!(i.sit === "novo" || i.sit === "existe")) return; new Set((i.avisos || []).map(tipoAviso)).forEach(k => n.set(k, (n.get(k) || 0) + 1)); });
  const rep = S.itens.filter(i => i.sit === "repetido").length; if (rep) n.set("repetido no arquivo", rep);
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

function fim(esc) {
  const r = S.resultado || {};
  const nomes = { clientes_novos: ["cliente novo", "clientes novos"], clientes_completados: ["cliente completado", "clientes completados"], clientes_iguais: ["cliente que já existia", "clientes que já existiam"], veiculos_novos: ["veículo novo", "veículos novos"], veiculos_completados: ["veículo completado", "veículos completados"], veiculos_iguais: ["veículo que já existia", "veículos que já existiam"], itens_novos: ["item novo no catálogo", "itens novos no catálogo"], itens_atualizados: ["preço atualizado", "preços atualizados"], itens_iguais: ["item que já existia", "itens que já existiam"], os_novas: ["OS importada", "OS importadas"], os_iguais: ["OS que já estava aqui", "OS que já estavam aqui"], fornecedores_novos: ["fornecedor novo", "fornecedores novos"], fornecedores_iguais: ["fornecedor que já existia", "fornecedores que já existiam"] };
  const linhas = Object.keys(nomes).filter(k => r[k]).map(k => `<li><b>${r[k]}</b> ${nomes[k][r[k] === 1 ? 0 : 1]}</li>`).join("");
  const erros = (r.erros || []);
  return `<div class="card"><h3 style="margin-top:0">${r.parou ? "A importação parou no meio" : "Importação concluída"}</h3>
    ${r.parou ? `<p class="neg">${esc(r.parou)}</p>` : ""}
    <ul class="imp-res">${linhas || "<li>Nada novo para gravar.</li>"}</ul>
    ${erros.length ? `<p class="neg" style="margin-bottom:4px">${erros.length} linha${erros.length === 1 ? "" : "s"} não entra${erros.length === 1 ? "" : "ram"}:</p><ul class="imp-res muted">${erros.slice(0, 40).map(e => `<li>Linha ${esc(e.linha)}: ${esc(erroTexto(e.erro))}</li>`).join("")}</ul>` : ""}
    <div class="imp-acoes"><button class="btn prim" id="impOutro">Importar outro arquivo</button>${r.lote ? `<button class="btn bad" data-desfazer="${r.lote}">Desfazer esta importação</button>` : ""}</div></div>`;
}

async function historico(ctx) {
  const el = ctx.el.querySelector("#impHist"); if (!el) return;
  if (G.EF_DEMO) { el.innerHTML = `<h3 style="margin-top:0">Importações feitas</h3><p class="muted" style="margin:0">Na demonstração dá para ver a prévia com qualquer planilha, mas nada é gravado.</p>`; return; }
  const { data, error } = await ctx.sb.from("ofi_importacoes").select("id,tipo,arquivo,resumo,criado_em,desfeita_em").eq("barbearia_id", ctx.lojaId).order("criado_em", { ascending: false }).limit(15);
  if (!ctx.el.querySelector("#impHist")) return;
  if (error) { el.innerHTML = `<h3 style="margin-top:0">Importações feitas</h3><p class="muted" style="margin:0">Não consegui carregar a lista.</p>`; return; }
  const esc = ctx.esc;
  const res = r => { const n = r.resumo || {}; return [["clientes_novos", "clientes"], ["veiculos_novos", "veículos"], ["itens_novos", "itens"], ["os_novas", "OS"], ["fornecedores_novos", "fornecedores"]].filter(([k]) => n[k]).map(([k, t]) => `${n[k]} ${t}`).join(", ") || "nada novo"; };
  el.innerHTML = `<h3 style="margin-top:0">Importações feitas</h3>${(data || []).length ? `<div class="scroll-x"><table class="t"><tbody>${data.map(r => `<tr><td>${new Date(r.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</td><td><b>${esc((TIPOS[r.tipo] || {}).rot || r.tipo)}</b><div class="muted" style="font-size:12.5px">${esc(r.arquivo)}</div></td><td>${r.desfeita_em ? `<span class="muted">Desfeita</span>` : esc(res(r))}</td><td class="num">${r.desfeita_em ? "" : `<button class="btn mini ghost" data-desfazer="${r.id}">Desfazer</button>`}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted" style="margin:0">Nenhuma ainda.</p>`}`;
  ligarDesfazer(ctx, el);
}

function ligarDesfazer(ctx, raiz) {
  raiz.querySelectorAll("[data-desfazer]").forEach(b => b.onclick = async () => {
    if (!confirm("Desfazer esta importação? Apago o que ela criou e que ainda não foi usado (OS com pagamento, nota ou garantia ficam). Campos que ela completou em cadastros antigos continuam preenchidos.")) return;
    b.disabled = true;
    const { data, error } = await ctx.sb.rpc("ofi_importar_desfazer", { p_lote: b.dataset.desfazer });
    if (error) { b.disabled = false; ctx.toast(erroTexto(error)); return; }
    const d = data || {}, p = [];
    if (d.clientes_apagados) p.push(d.clientes_apagados + " clientes"); if (d.veiculos_apagados) p.push(d.veiculos_apagados + " veículos");
    if (d.itens_apagados) p.push(d.itens_apagados + " itens"); if (d.os_apagadas) p.push(d.os_apagadas + " OS"); if (d.fornecedores_apagados) p.push(d.fornecedores_apagados + " fornecedores");
    ctx.toast("Importação desfeita" + (p.length ? ": " + p.join(", ") + " apagados" : "") + (d.os_mantidas ? `. ${d.os_mantidas} OS ficaram por já terem pagamento, nota ou garantia.` : "."));
    await ctx.recarregar();
    if (S.resultado && S.resultado.lote === b.dataset.desfazer) S = novoEstado();
    tela(ctx);
  });
}

async function refsExistentes(ctx, refs) {
  const achou = new Set();
  if (G.EF_DEMO) return achou;
  for (let i = 0; i < refs.length; i += 150) {
    const { data, error } = await ctx.sb.from("ofi_os").select("origem_ref").eq("barbearia_id", ctx.lojaId).in("origem_ref", refs.slice(i, i + 150));
    if (error) throw error;
    (data || []).forEach(r => achou.add(r.origem_ref));
  }
  return achou;
}

async function recalcular(ctx) {
  const linhas = S.abas[S.aba].linhas;
  S.itens = montar(S.tipo, linhas, S.ini, S.mapa, 0);
  let refs = new Set();
  if (S.tipo === "os") { try { refs = await refsExistentes(ctx, S.itens.filter(i => i.dados).map(i => i.dados.ref)); } catch (e) { console.error(e); } }
  const D = ctx.dados();
  let fornecedores = [];
  if (S.tipo === "fornecedores") { try { const { data, error } = await ctx.sb.from("ofi_fornecedores").select("nome,documento").eq("barbearia_id", ctx.lojaId).limit(5000); if (error) throw error; fornecedores = data || []; } catch (e) { console.error(e); } }
  S.cont = classificar(S.tipo, S.itens, { clientes: D.clientes, veiculos: D.veiculos, catalogo: S.tipo === "pecas" ? D.produtos : S.tipo === "servicos" ? D.servicos : [], refs, fornecedores });
}

function ligar(ctx) {
  const $ = s => ctx.el.querySelector(s);
  const re = () => tela(ctx);
  const rc = $("#impRecomecar"); if (rc) rc.onclick = () => { S = novoEstado(); re(); };
  const vt = $("#impVoltar"); if (vt) vt.onclick = () => { S = novoEstado(); re(); };
  ctx.el.querySelectorAll("[data-tipo]").forEach(b => b.onclick = () => { S.tipo = b.dataset.tipo; S.passo = "arquivo"; re(); });
  if (S.passo === "tipo") historico(ctx);
  const arq = $("#impArq");
  if (arq) {
    const usar = async fs => {
      const er = $("#impErro"); er.hidden = true;
      try {
        fs = [...fs].slice(0, 50);
        const lidos = [];
        for (const f of fs) lidos.push({ nome: f.name, abas: (await lerArquivo(f.name, new Uint8Array(await f.arrayBuffer()))).filter(a => a.linhas.length) });
        const abas = lidos.length === 1 ? lidos[0].abas : juntarArquivos(lidos, S.tipo);
        if (!abas.length) throw new Error("Não encontrei linhas nesse arquivo.");
        S.arquivo = (lidos.length === 1 ? lidos[0].nome : `${lidos.length} arquivos (${lidos.map(l => l.nome).join(", ")})`).slice(0, 200); S.abas = abas;
        // escolhe a aba com o melhor cabeçalho
        let melhor = -1;
        abas.forEach((a, i) => { const ini = acharCabecalho(a.linhas, S.tipo), m = Object.keys(mapear(a.linhas[ini] || [], S.tipo)).length; if (m > melhor) { melhor = m; S.aba = i; S.ini = ini; } });
        S.mapa = mapear(S.abas[S.aba].linhas[S.ini] || [], S.tipo);
        await recalcular(ctx); S.passo = "previa"; re();
      } catch (e) { console.error(e); er.textContent = erroTexto(e); er.hidden = false; }
    };
    arq.onchange = () => arq.files.length && usar(arq.files);
    const dz = $("#impDrop");
    dz.ondragover = e => { e.preventDefault(); dz.classList.add("on"); };
    dz.ondragleave = () => dz.classList.remove("on");
    dz.ondrop = e => { e.preventDefault(); dz.classList.remove("on"); if (e.dataTransfer.files.length) usar(e.dataTransfer.files); };
  }
  const sa = $("#impAba"); if (sa) sa.onchange = async () => { S.aba = +sa.value; const l = S.abas[S.aba].linhas; S.ini = acharCabecalho(l, S.tipo); S.mapa = mapear(l[S.ini] || [], S.tipo); await recalcular(ctx); re(); };
  const si = $("#impIni"); if (si) si.onchange = async () => { S.ini = +si.value; S.mapa = mapear(S.abas[S.aba].linhas[S.ini] || [], S.tipo); await recalcular(ctx); re(); };
  ctx.el.querySelectorAll("[data-mapa]").forEach(s => s.onchange = async () => {
    const k = s.dataset.mapa, v = s.value === "" ? null : +s.value;
    if (v == null) delete S.mapa[k]; else { Object.keys(S.mapa).forEach(x => { if (S.mapa[x] === v) delete S.mapa[x]; }); S.mapa[k] = v; }
    await recalcular(ctx); re();
  });
  ctx.el.querySelectorAll("[data-opc]").forEach(c => c.onchange = () => { S.opc[c.dataset.opc] = c.checked; if (c.dataset.opc === "incluir_marcados") re(); });
  ctx.el.querySelectorAll("[data-veraviso]").forEach(b => b.onclick = () => { const k = b.dataset.veraviso;
    const ls = S.itens.filter(i => k === "repetido no arquivo" ? i.sit === "repetido" : (i.avisos || []).some(a => tipoAviso(a) === k));
    ctx.modal(`<h2>${ctx.esc(k)} (${ls.length})</h2><div style="max-height:60vh;overflow:auto"><table class="t"><tbody>${ls.slice(0, 2000).map(i => `<tr><td class="muted">Linha ${i.linha}</td><td><b>${ctx.esc(i.dados ? i.dados.nome || (i.dados.cliente || {}).nome || "" : "")}</b>${i.dados && i.dados.codigo ? ` <span class="muted">${ctx.esc(i.dados.codigo)}</span>` : ""}<div class="muted" style="font-size:12.5px">${ctx.esc(k === "repetido no arquivo" ? "já veio antes no arquivo" : (i.avisos || []).filter(a => tipoAviso(a) === k).join("; "))}</div></td></tr>`).join("")}</tbody></table></div><div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`); });
  const vp = $("#impVerProb"); if (vp) vp.onclick = () => ctx.modal(`<h2>Linhas que ficam de fora</h2><div style="max-height:60vh;overflow:auto"><table class="t"><tbody>${S.itens.filter(i => i.sit === "problema" || i.sit === "marcado").map(i => `<tr><td class="muted">Linha ${i.linha}</td><td>${i.sit === "marcado" ? ctx.esc((i.dados && i.dados.cliente ? i.dados.cliente.nome + ": " : "") + i.marcado) : ctx.esc(i.problema)}</td></tr>`).join("")}</tbody></table></div><div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`);
  const g = $("#impGravar"); if (g) g.onclick = () => gravar(ctx);
  const ou = $("#impOutro"); if (ou) ou.onclick = () => { S = novoEstado(); re(); };
  if (S.passo === "fim") ligarDesfazer(ctx, ctx.el);
}

async function gravar(ctx) {
  if (S.enviando) return;
  if (G.EF_DEMO) { ctx.toast("Isto é uma demonstração: a prévia funciona, mas a gravação fica desligada."); return; }
  const enviar = S.itens.filter(vaiGravar).map(i => i.dados);
  if (!enviar.length) return;
  S.enviando = true;
  const bt = ctx.el.querySelector("#impGravar"), barra = ctx.el.querySelector("#impBarra"), prog = ctx.el.querySelector("#impProg");
  bt.disabled = true; barra.hidden = false; ctx.el.querySelectorAll("select,input").forEach(x => x.disabled = true);
  const total = {}, erros = []; let lote = null, parou = "";
  try {
    const r = await ctx.sb.rpc("ofi_importar_inicio", { p_loja: ctx.lojaId, p_tipo: S.tipo, p_origem: "planilha", p_arquivo: S.arquivo });
    if (r.error) throw r.error;
    lote = r.data;
    const PASSO = S.tipo === "os" ? 100 : 200;
    for (let i = 0; i < enviar.length; i += PASSO) {
      prog.textContent = `Gravando ${Math.min(i + PASSO, enviar.length)} de ${enviar.length}…`;
      const { data, error } = await ctx.sb.rpc("ofi_importar_lote", { p_lote: lote, p_linhas: enviar.slice(i, i + PASSO), p_opcoes: S.opc });
      if (error) throw error;
      Object.entries(data || {}).forEach(([k, v]) => { if (k === "erros") erros.push(...v); else total[k] = (total[k] || 0) + v; });
      barra.firstElementChild.style.width = Math.round(100 * Math.min(i + PASSO, enviar.length) / enviar.length) + "%";
    }
  } catch (e) { console.error(e); parou = erroTexto(e) + (lote ? " O que já tinha sido gravado ficou; dá para desfazer abaixo." : ""); }
  S.enviando = false;
  S.resultado = Object.assign(total, { erros, lote, parou });
  S.passo = "fim";
  await ctx.recarregar();
  tela(ctx);
}

G.OFIMP = { tela, juntarArquivos, lerArquivo, lerCsv, lerHtml, lerXlsx, acharCabecalho, mapear, montar, classificar, numero, data, telefone, documento, situacao, acharCliente, CAMPOS, erroTexto };
})(typeof window !== "undefined" ? window : globalThis);
