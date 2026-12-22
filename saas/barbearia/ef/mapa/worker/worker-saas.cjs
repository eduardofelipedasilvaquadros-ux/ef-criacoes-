#!/usr/bin/env node
// Fenrir Digital · Worker do Mapa da Empresa (roda NO PC, junto com o painel local).
// 1) lê os pedidos pendentes em mapa_fila (Supabase), 2) executa no painel local (localhost:4000),
// 3) grava o resultado de volta, 4) publica a foto do painel em mapa_pc_estado para a tela do SaaS.
// Configuração: worker-saas.env (ao lado deste arquivo, NÃO vai para o repositório):
//   SUPABASE_URL=https://tjvotfcozlxdnaathxfd.supabase.co
//   SUPABASE_SERVICE_KEY=...   (chave service_role, só no PC)
//   PAINEL_URL=http://localhost:4000   (opcional)
const fs = require("fs");
const path = require("path");

const DIR = __dirname;

// registro em arquivo (worker-saas.log) para diagnosticar sem a janela
const LOG = path.join(DIR, "worker-saas.log");
const _log = console.log.bind(console), _err = console.error.bind(console);
const gravarLog = (...a) => { try { fs.appendFileSync(LOG, new Date().toISOString() + " " + a.join(" ") + "\n"); } catch (_) {} };
console.log = (...a) => { _log(...a); gravarLog(...a); };
console.error = (...a) => { _err(...a); gravarLog("ERRO", ...a); };

// só um worker por vez: se já houver outro vivo, este encerra (evita dois processos pegarem o mesmo pedido)
const TRAVA = path.join(DIR, "worker-saas.lock");
function travar() {
  try {
    const antes = Number(fs.readFileSync(TRAVA, "utf8"));
    if (antes && antes !== process.pid) { try { process.kill(antes, 0); return false; } catch (_) { /* processo morto */ } }
  } catch (_) { /* sem trava */ }
  fs.writeFileSync(TRAVA, String(process.pid));
  return true;
}
function lerEnv(arq) {
  const o = {};
  if (!fs.existsSync(arq)) return o;
  // aceita BOM, CRLF, aspas, espaços e valor na linha de baixo (quebra ao colar)
  const linhas = fs.readFileSync(arq, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim().replace(/^["']+|["']+$/g, "");
    if (!v && linhas[i + 1] && !linhas[i + 1].includes("=")) v = linhas[i + 1].replace(/^["']+|["']+$/g, "").trim();
    o[m[1]] = v;
  }
  return o;
}
const env = lerEnv(path.join(DIR, "worker-saas.env"));
const SB = (env.SUPABASE_URL || "").replace(/\/+$/, ""), KEY = env.SUPABASE_SERVICE_KEY || "";
const PAINEL = env.PAINEL_URL || "http://localhost:4000";
const faltam = [!SB && "SUPABASE_URL", !KEY && "SUPABASE_SERVICE_KEY"].filter(Boolean);
if (faltam.length) { console.error("No worker-saas.env falta: " + faltam.join(", ") + ". Arquivo esperado em: " + path.join(DIR, "worker-saas.env")); process.exit(1); }
const SENHA = JSON.parse(fs.readFileSync(path.join(DIR, "config.json"), "utf8")).senha;

const H = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
async function sb(rota, opts = {}) {
  const r = await fetch(SB + "/rest/v1/" + rota, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(r.status + " " + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}
async function painel(metodo, rota, corpo) {
  const r = await fetch(PAINEL + rota, { method: metodo, headers: { "x-senha": SENHA, "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { texto: t }; }
  if (!r.ok) throw new Error(String(j.erro || r.status));
  return j;
}

// cada ação da tela do SaaS vira uma chamada ao painel local, que já tem a lógica pronta
const ACOES = {
  pedir:           (p) => painel("POST", "/api/pedir", { texto: p.texto }),
  rodar_rotina:    (p) => painel("POST", "/api/rodar", { rotina: p.rotina }),
  envio_iniciar:   ()  => painel("POST", "/api/envio/iniciar"),
  envio_pausar:    ()  => painel("POST", "/api/envio/parar"),
  envio_reiniciar: ()  => painel("POST", "/api/envio/reiniciar"),
  envio_conectar:  (p) => painel("POST", "/api/envio/conectar", { modo: p.modo }),
  envio_verificar: ()  => painel("POST", "/api/envio/verificar-fila"),
  leads_preparar:  ()  => painel("POST", "/api/leads/preparar"),
  motor:           (p) => painel("POST", "/api/motor", { motor: p.motor }),
  pedido_cancelar: (p) => painel("POST", "/api/pedidos/cancelar", { id: p.id }),
  tarefa_ok:       (p) => painel("POST", "/api/tarefas/ok", { id: p.id }),
};

async function atualizar(id, corpo) {
  await sb("mapa_fila?id=eq." + id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...corpo, atualizado_em: new Date().toISOString() }) });
}

async function rodarFila() {
  const lote = await sb("mapa_fila?status=eq.pendente&order=criado_em.asc&limit=5");
  for (const it of lote || []) {
    await atualizar(it.id, { status: "rodando" });
    try {
      const f = ACOES[it.acao];
      if (!f) throw new Error("ação desconhecida: " + it.acao);
      const resposta = await f(it.payload || {});
      await atualizar(it.id, { status: "ok", resposta });
      console.log(new Date().toLocaleString("pt-BR"), "ok", it.acao);
    } catch (e) {
      await atualizar(it.id, { status: "erro", resposta: { erro: e.message } });
      console.error(new Date().toLocaleString("pt-BR"), "erro", it.acao, e.message);
    }
  }
}

async function publicarEstado() {
  try {
    const e = await painel("GET", "/api/estado");
    // a lista completa de leads fica no banco (Mapa); aqui vai só o que a tela mostra
    const { leads, ...resto } = e;
    // formato de lista (upsert em lote) e sem query string: o PostgREST aceita e não reclama de JSON
    const corpo = JSON.stringify([{ id: "estado", dados: resto, atualizado_em: new Date().toISOString() }]);
    await sb("mapa_pc_estado", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: corpo,
    });
  } catch (e) {
    console.error("estado:", e.message);
  }
}

let ocupado = false;
async function ciclo() {
  if (ocupado) return;
  ocupado = true;
  try { await rodarFila(); } catch (e) { console.error("fila:", e.message); }
  finally { ocupado = false; }
}
if (!travar()) { console.error("Já existe outro worker do Mapa rodando. Este encerra."); process.exit(0); }
console.log("Worker do Mapa ligado. Painel:", PAINEL);
setInterval(ciclo, 3000);
setInterval(publicarEstado, 20000);
publicarEstado();
ciclo();
