/* =========================================================
   Painel › Assinaturas (clube mensal) · SaaS Fenrir Digital
   Regras e status vêm do BANCO (sql/025_assinaturas.sql):
   esta tela só mostra e chama as funções.
   Entra no menu pelo PainelExtra (registrado em painel.js).
   ========================================================= */
(function () {
"use strict";
const BB = window.BB; if (!BB || !BB.sb) return;
const sb = BB.sb, U = BB.util, esc = U.esc, $ = s => document.querySelector(s);
const FORMAS = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito" };
const ST = { apto: ["Em dia", "ok"], aviso: ["Vence em breve", "warn"], tolerancia: ["Em tolerância", "warn"], inapto: ["Vencida", "bad"], pausada: ["Pausada", "mut"], cancelada: ["Cancelada", "mut"] };
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const CFG_PADRAO = { tolerancia_dias: 3, aviso_dias: 3, lembrete: true, vencido_bloqueia: false, um_futuro_ilimitado: true,
  formas: ["pix", "dinheiro", "debito", "credito"], cliente_informa_pix: true,
  msg_lembrete: "Olá, {cliente}! Sua assinatura {plano} na {loja} vence {vencimento} ({valor}). {pix}Qualquer dúvida é só chamar.",
  msg_cobranca: "Olá, {cliente}! Sua assinatura {plano} na {loja} venceu {vencimento}. Para continuar agendando pelo plano, é só pagar {valor}. {pix}" };
const SUGERIDOS = [
  { nome: "Starter", descricao: "2 cortes por mês", preco: 69.9, usos_por_ciclo: 2, so: ["corte"] },
  { nome: "Silver", descricao: "4 cortes por mês", preco: 109.9, usos_por_ciclo: 4, so: ["corte"] },
  { nome: "Gold", descricao: "Corte e barba à vontade", preco: 159.9, usos_por_ciclo: null, so: ["corte", "barba"] }
];

let aba = "hoje", busca = "", carregado = false, carregando = null, canal = null;
const D = { lista: [], planos: [], clientes: [], pags: [] };
const X = () => window.PainelExtra || {};
const toast = t => (X().toast ? X().toast(t) : alert(t));
const loja = () => BB.loja;
const cfg = () => Object.assign({}, CFG_PADRAO, (loja() && loja().assinaturas) || {});
const ligado = () => !loja() || !loja().modulos || loja().modulos.assinaturas !== false;
const nomePlano = id => (D.planos.find(p => p.id === id) || {}).nome || "";
const dataBR = d => d ? U.dataCurta(String(d).slice(0, 10)) + "/" + String(d).slice(2, 4) : "";
const dias = (a, b) => Math.round((U.parse(b) - U.parse(a)) / 864e5);
const quando = v => { const n = dias(U.hoje(), v); return n === 0 ? "hoje" : n === 1 ? "amanhã" : n === -1 ? "ontem" : n > 0 ? "em " + n + " dias" : "há " + (-n) + " dias"; };
const pill = s => `<span class="as-pill ${(ST[s] || ["", "mut"])[1]}">${(ST[s] || [s])[0]}</span>`;
const apto = s => ["apto", "aviso", "tolerancia"].includes(s);
const conta = s => s !== "cancelada";            // conta como assinante (inclui pausada e cancelada ainda no período)
const ativos = () => D.lista.filter(a => a.situacao !== "cancelada");

/* ---------- estilo próprio (usa as variáveis do tema do painel) ---------- */
const css = document.createElement("style");
css.textContent = `
.as-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px}
.as-pill{display:inline-block;font-size:14.5px;font-weight:700;border-radius:99px;padding:2px 9px;white-space:nowrap}
.as-pill.ok{background:rgba(76,195,138,.16);color:var(--ok)}.as-pill.warn{background:rgba(232,176,75,.16);color:var(--warn)}
.as-pill.bad{background:rgba(229,103,95,.16);color:var(--bad)}.as-pill.mut{background:var(--line);color:var(--muted)}
.as-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
.as-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.as-row:last-child{border-bottom:0}.as-row .tx{flex:1;min-width:0}.as-row .tx small{display:block;color:var(--muted);font-size:14.5px}
.as-row .ac{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.as-planos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:14px}
.as-plano{border:1px solid var(--line);border-radius:14px;padding:16px;background:var(--card)}
.as-plano b.preco{display:block;font-size:24px;margin:6px 0}
.as-plano.off{opacity:.55}
.as-meter{height:7px;background:var(--line);border-radius:99px;overflow:hidden;margin-top:6px}.as-meter i{display:block;height:100%;background:var(--accent)}
.as-hist td,.as-hist th{font-size:14.5px}
.as-bars .l{display:grid;grid-template-columns:5.5em 1fr 6.5em;gap:8px;align-items:center;font-size:14.5px;margin:6px 0}
.as-bars .b{height:12px;border-radius:4px;background:var(--accent)}
.as-bars .v{text-align:right;white-space:nowrap}
.as-sk{height:64px;border-radius:12px;background:linear-gradient(90deg,var(--line),var(--card),var(--line));background-size:200% 100%;animation:asSk 1.2s infinite;margin-bottom:10px}
@keyframes asSk{to{background-position:-200% 0}}@media(prefers-reduced-motion:reduce){.as-sk{animation:none}}
.as-dias{display:flex;gap:6px;flex-wrap:wrap}.as-dias label{display:flex;gap:4px;align-items:center;font-size:14.5px;border:1px solid var(--line);border-radius:8px;padding:6px 8px}
.as-busca{max-width:320px}
`;
document.head.appendChild(css);

/* ---------- dados ---------- */
async function rpc(nome, args) { const { data, error } = await sb.rpc(nome, args); if (error) throw error; return data; }
async function carregar() {
  if (!loja()) return;
  if (carregando) return carregando;
  carregando = (async () => {
    const id = loja().id, desde = U.addDias(U.hoje(), -400);
    const [lista, planos, pags] = await Promise.all([
      rpc("assinaturas_painel", { p_barbearia: id }),
      sb.from("planos").select("*").eq("barbearia_id", id).order("ordem").order("preco").then(r => { if (r.error) throw r.error; return r.data; }),
      sb.from("assinatura_pagamentos").select("*").eq("barbearia_id", id).gte("criado_em", desde).order("criado_em", { ascending: false }).limit(2000).then(r => { if (r.error) throw r.error; return r.data; })
    ]);
    D.lista = lista || []; D.planos = planos || []; D.pags = pags || [];
    D.lista.forEach(a => { a.preco = +a.preco; });
    D.planos.forEach(p => { p.preco = +p.preco; });
    carregado = true; ligarTempoReal();
  })();
  try { await carregando; } finally { carregando = null; }
}
let tReload = 0;
function recarregarDepois() { clearTimeout(tReload); tReload = setTimeout(async () => { try { await carregar(); atualizar(); } catch (e) { console.error(e); } }, 350); }
function ligarTempoReal() {
  if (canal || !loja()) return;
  const f = "barbearia_id=eq." + loja().id;
  canal = sb.channel("assin-" + loja().id + "-" + U.uid());
  ["planos", "assinaturas", "assinatura_pagamentos"].forEach(t => {
    canal.on("postgres_changes", { event: "*", schema: "public", table: t, filter: f }, p => {
      if (t === "assinatura_pagamentos" && p.eventType === "INSERT" && p.new && p.new.situacao === "informado")
        toast("Pix informado por um assinante: confira e confirme.");
      recarregarDepois();
    });
  });
  // apagados chegam sem filtro: só recarrega se for desta loja
  canal.on("postgres_changes", { event: "DELETE", schema: "public", table: "assinatura_pagamentos" }, p => { if (D.pags.some(x => x.id === p.old.id)) recarregarDepois(); });
  canal.on("postgres_changes", { event: "DELETE", schema: "public", table: "planos" }, p => { if (D.planos.some(x => x.id === p.old.id)) recarregarDepois(); });
  canal.subscribe();
  // agendamento novo/concluído muda a contagem de cortes
  BB.on("agendamento", e => { if (e && e.ag && e.ag.assinaturaId) recarregarDepois(); });
}
// o status depende do dia: ao virar a data, busca de novo
let diaVisto = U.hoje();
setInterval(() => { if (carregado && U.hoje() !== diaVisto) { diaVisto = U.hoje(); recarregarDepois(); } }, 60000);

function atualizar() {
  const b = document.getElementById("bdgAssin"); if (b) { const n = pendencias(); b.textContent = n || ""; b.hidden = !n; }
  const P = X();
  if (P.view === "assinaturas" && !document.getElementById("modal") && !(P.digitando && P.digitando())) render();
  else if (P.view === "inicio" && P.render && !document.getElementById("modal") && !(P.digitando && P.digitando())) P.render();
}

/* ---------- WhatsApp ---------- */
function textoPix() {
  const s = loja() && loja().sinal; if (!s || !s.chave) return "";
  return "Pix: " + s.chave + (s.titular ? " (" + s.titular + ")" : "") + ". ";
}
function msg(modelo, a) {
  const v = { cliente: String(a.cliente || "").split(" ")[0], loja: loja().nome, plano: a.plano,
    vencimento: U.dataLonga(a.proximo_vencimento).toLowerCase(), valor: U.brl(a.preco), pix: textoPix() };
  return String(modelo || "").replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m).replace(/\s+/g, " ").trim();
}
function zap(a, tipo) {
  if (!a.telefone) { toast("Esse cliente não tem WhatsApp cadastrado."); return; }
  const c = cfg();
  window.open(BB.linkZap(a.telefone, msg(tipo === "cobrar" ? c.msg_cobranca : c.msg_lembrete, a)), "_blank", "noopener");
  if (tipo === "lembrete") rpc("assinatura_acao", { p_assinatura: a.id, p_acao: "lembrete", p_dados: {} }).then(recarregarDepois).catch(() => {});
}

/* ---------- listas do dia ---------- */
function grupos() {
  const c = cfg(), hj = U.hoje(), lim = U.addDias(hj, Math.max(+c.aviso_dias || 3, 1));
  const at = D.lista.filter(a => a.situacao === "ativa");
  return {
    informados: D.lista.filter(a => a.informado && a.situacao !== "cancelada"),
    lembrar: c.lembrete ? at.filter(a => a.proximo_vencimento >= hj && a.proximo_vencimento <= lim && a.lembrete_ciclo !== a.proximo_vencimento && !a.informado) : [],
    breve: at.filter(a => a.proximo_vencimento >= hj && a.proximo_vencimento <= U.addDias(hj, 7)),
    vencidos: at.filter(a => a.proximo_vencimento < hj && !a.informado).sort((x, y) => x.proximo_vencimento.localeCompare(y.proximo_vencimento))
  };
}
// o que entra nas pendências do Início e no número do menu
function pendencias() {
  if (!carregado || !ligado()) return 0;
  const g = grupos(); return g.informados.length + g.lembrar.length + g.vencidos.filter(a => a.status === "inapto").length;
}

/* ---------- telas ---------- */
function render() {
  const main = $("#main"); if (!main) return;
  const topo = X().topo ? X().topo("Assinaturas", `<button class="btn prim" id="asNova">+ Nova assinatura</button>`) : `<h1>Assinaturas</h1>`;
  const tabs = [["hoje", "Hoje"], ["assinantes", "Assinantes"], ["planos", "Planos"], ["relatorios", "Relatórios"], ["config", "Configuração"]];
  let html = topo + `<div class="as-tabs seg">${tabs.map(([k, v]) => `<button data-as-aba="${k}" class="${aba === k ? "on" : ""}">${v}</button>`).join("")}</div>`;
  if (!carregado) {
    main.innerHTML = html + `<div class="as-sk"></div><div class="as-sk"></div><div class="as-sk" style="width:70%"></div>`;
    ligar(main);
    carregar().then(render).catch(e => { console.error(e); main.innerHTML = html + `<div class="card"><p class="neg">${esc(erro(e))}</p></div>`; ligar(main); });
    return;
  }
  html += ({ hoje: telaHoje, assinantes: telaAssinantes, planos: telaPlanos, relatorios: telaRelatorios, config: telaConfig })[aba]();
  main.innerHTML = html;
  ligar(main);
}
function ligar(m) {
  m.querySelectorAll("[data-as-aba]").forEach(b => b.onclick = () => { aba = b.dataset.asAba; render(); });
  const n = m.querySelector("#asNova"); if (n) n.onclick = () => modalNova();
  m.querySelectorAll("[data-as]").forEach(b => b.onclick = e => { e.stopPropagation(); acao(b.dataset.as, b.dataset.id, b.dataset.x); });
  m.querySelectorAll("[data-ficha]").forEach(r => r.onclick = () => abrirFicha(r.dataset.ficha));
  const bu = m.querySelector("#asBusca"); if (bu) bu.oninput = () => { busca = bu.value; const p = bu.selectionStart; render(); const nb = $("#asBusca"); if (nb) { nb.focus(); nb.setSelectionRange(p, p); } };
  const fc = m.querySelector("#asCfg"); if (fc) fc.onsubmit = salvarConfig;
}
function kpis() {
  const at = ativos(), hj = U.hoje(), g = grupos();
  const mrr = at.filter(a => a.situacao === "ativa").reduce((s, a) => s + a.preco, 0);
  const rec7 = g.breve.reduce((s, a) => s + a.preco, 0);
  const venc = at.filter(a => a.status === "inapto");
  const novos = D.lista.filter(a => String(a.criado_em).slice(0, 7) === hj.slice(0, 7)).length;
  return `<div class="kpis">
    <div class="kpi"><small>Assinantes ativos</small><b>${at.filter(a => a.situacao === "ativa").length}</b><span>${novos ? "+" + novos + " neste mês" : "nenhum novo neste mês"}${at.some(a => a.situacao === "pausada") ? " · " + at.filter(a => a.situacao === "pausada").length + " pausados" : ""}</span></div>
    <div class="kpi"><small>Receita mensal fixa</small><b>${U.brl(mrr)}</b><span>soma dos planos ativos</span></div>
    <div class="kpi"><small>A receber em 7 dias</small><b>${U.brl(rec7)}</b><span>${g.breve.length} vencimento${g.breve.length === 1 ? "" : "s"}</span></div>
    <div class="kpi"><small>Vencidas</small><b>${venc.length}</b><span>${U.brl(venc.reduce((s, a) => s + a.preco, 0))} em aberto</span></div></div>`;
}
function linha(a, acoes, sub) {
  return `<div class="as-row click" data-ficha="${a.id}"><div class="av">${esc((a.cliente || "?").charAt(0).toUpperCase())}</div>
    <div class="tx"><b>${esc(a.cliente)}</b> ${pill(a.status)}<small>${sub || esc(a.plano) + " · " + U.brl(a.preco) + " · vence " + dataBR(a.proximo_vencimento)}</small></div>
    <div class="ac">${acoes || ""}</div></div>`;
}
function telaHoje() {
  if (!D.planos.length) return `<div class="card"><h3>Comece pelos planos</h3><p class="muted">Crie os planos que a barbearia vende (ex.: Starter, Silver, Gold). Depois é só cadastrar os assinantes.</p>
    <button class="btn prim" data-as="sugeridos">Criar Starter, Silver e Gold para eu editar</button> <button class="btn" data-as-aba="planos">Criar do zero</button></div>`;
  const g = grupos(), c = cfg();
  const col = (tit, dica, itens, f, vazio) => `<div class="card"><h3>${tit} <span class="tag">${itens.length}</span></h3><p class="muted" style="font-size:14.5px;margin:-4px 0 6px">${dica}</p>
    ${itens.length ? itens.slice(0, 40).map(f).join("") : `<div class="livre">${vazio}</div>`}</div>`;
  return kpis() + `<div class="as-cols">` +
    col("Pix informado para confirmar", "o cliente tocou “Já paguei” no app", g.informados,
      a => linha(a, `<button class="btn mini ok" data-as="confirmar" data-id="${a.id}">Confirmar</button><button class="btn mini ghost" data-as="recusar" data-id="${a.id}">Não chegou</button>`,
        esc(a.plano) + " · " + U.brl(a.informado.valor) + " · " + quandoHora(a.informado.em)), "Nenhum aviso de pagamento agora.") +
    col(c.lembrete ? "Lembrar do vencimento" : "Vencem em breve", c.lembrete ? "um toque e a mensagem sai pronta no WhatsApp" : "lembrete desligado na Configuração", c.lembrete ? g.lembrar : g.breve,
      a => linha(a, c.lembrete ? `<button class="btn mini zap" data-as="lembrete" data-id="${a.id}">Lembrar no WhatsApp</button>` : `<button class="btn mini" data-as="pagar" data-id="${a.id}">Registrar pagamento</button>`,
        esc(a.plano) + " · " + U.brl(a.preco) + " · vence " + quando(a.proximo_vencimento)), "Ninguém vencendo nos próximos dias.") +
    col("Vencidas", "tolerância de " + (+c.tolerancia_dias || 0) + " dia(s) depois do vencimento", g.vencidos,
      a => linha(a, `<button class="btn mini zap" data-as="cobrar" data-id="${a.id}">Cobrar</button><button class="btn mini prim" data-as="pagar" data-id="${a.id}">Registrar pagamento</button>`,
        esc(a.plano) + " · " + U.brl(a.preco) + " · venceu " + quando(a.proximo_vencimento)), "Nenhuma assinatura vencida.") + `</div>`;
}
function quandoHora(ts) { const d = new Date(ts), min = Math.round((Date.now() - d) / 6e4); return min < 1 ? "agora" : min < 60 ? "há " + min + " min" : min < 1440 ? "há " + Math.round(min / 60) + " h" : U.dataCurta(U.iso(d)); }
function telaAssinantes() {
  const q = busca.trim().toLowerCase(), qd = q.replace(/\D/g, "");
  const ordem = { inapto: 0, tolerancia: 1, aviso: 2, apto: 3, pausada: 4, cancelada: 5 };
  const l = D.lista.filter(a => !q || String(a.cliente).toLowerCase().includes(q) || (qd && String(a.telefone).includes(qd)) || String(a.plano).toLowerCase().includes(q))
    .sort((x, y) => (ordem[x.status] - ordem[y.status]) || x.proximo_vencimento.localeCompare(y.proximo_vencimento));
  return `<div class="barra"><input id="asBusca" class="as-busca" placeholder="Buscar por nome, celular ou plano" value="${esc(busca)}" inputmode="search"></div>
  <div class="card scroll-x">${l.length ? `<table class="t tl t-ass"><thead><tr><th>Cliente</th><th>Plano</th><th>Status</th><th class="num">Cortes no ciclo</th><th>Vencimento</th><th>Último corte</th></tr></thead><tbody>
  ${l.map(a => `<tr class="click" data-ficha="${a.id}"><td><b>${esc(a.cliente)}</b><div class="muted" style="font-size:14.5px">${esc(fmtFone(a.telefone))}</div></td><td>${esc(a.plano)}<div class="muted" style="font-size:14.5px">${U.brl(a.preco)} · ${FORMAS[a.forma] || ""}</div></td>
    <td>${pill(a.status)}${a.informado ? ` <span class="as-pill warn">Pix informado</span>` : ""}</td><td class="num">${a.usos}${a.limite ? " de " + a.limite : ""}</td>
    <td>${dataBR(a.proximo_vencimento)}<div class="muted" style="font-size:14.5px">dia ${a.dia_vencimento}</div></td><td>${a.ultimo_corte ? dataBR(a.ultimo_corte) : "—"}</td></tr>`).join("")}</tbody></table>`
    : `<div class="livre">${D.lista.length ? "Ninguém encontrado." : "Nenhum assinante ainda. Toque em “+ Nova assinatura”."}</div>`}</div>`;
}
const fmtFone = t => { const d = String(t || "").replace(/\D/g, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
function telaPlanos() {
  const servs = BB.cfg.servicos(), nomeS = id => (servs.find(s => s.id === id) || {}).nome || id;
  const qtd = id => D.lista.filter(a => a.plano_id === id && a.situacao !== "cancelada").length;
  return `<div class="barra"><button class="btn prim" data-as="plano" data-id="">+ Novo plano</button>${D.planos.length ? "" : ` <button class="btn" data-as="sugeridos">Criar Starter, Silver e Gold para eu editar</button>`}</div>
  ${D.planos.length ? `<div class="as-planos">${D.planos.map(p => `<div class="as-plano ${p.ativo ? "" : "off"}"><div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:18px">${esc(p.nome)}</b>${p.ativo ? "" : `<span class="as-pill mut">Não vende mais</span>`}</div>
    <b class="preco">${U.brl(p.preco)}<small class="muted" style="font-size:14.5px;font-weight:500"> /mês</small></b>
    <div class="muted" style="font-size:14.5px">${esc(p.descricao || "")}</div>
    <ul style="padding-left:18px;margin:10px 0;font-size:14px"><li>${p.usos_por_ciclo ? p.usos_por_ciclo + " por mês" : "À vontade (1 horário marcado por vez)"}</li>
    <li>${p.servicos.length ? p.servicos.map(nomeS).map(esc).join(", ") : "nenhum serviço marcado"}</li>
    <li>${p.dias_semana.length === 7 ? "Todos os dias" : p.dias_semana.map(d => DIAS[d]).join(", ")}</li></ul>
    <div class="muted" style="font-size:14.5px">${qtd(p.id)} assinante(s)</div>
    <div style="display:flex;gap:6px;margin-top:10px"><button class="btn mini" data-as="plano" data-id="${p.id}">Editar</button></div></div>`).join("")}</div>`
    : `<div class="card"><div class="livre">Nenhum plano ainda.</div></div>`}`;
}
function telaRelatorios() {
  const at = ativos(), hj = U.hoje(), mes = hj.slice(0, 7);
  const ativ = at.filter(a => a.situacao === "ativa"), venc = ativ.filter(a => a.status === "inapto");
  const inad = ativ.length ? venc.length / ativ.length : 0;
  const ini = mes + "-01";
  const cancMes = D.lista.filter(a => a.cancelada_em && String(a.cancelada_em).slice(0, 7) === mes).length;
  const base = D.lista.filter(a => a.inicio < ini && (!a.cancelada_em || String(a.cancelada_em).slice(0, 10) >= ini)).length;
  // receita confirmada por mês (últimos 6)
  const meses = []; for (let i = 5; i >= 0; i--) { const d = U.parse(ini); d.setMonth(d.getMonth() - i); meses.push(U.iso(d).slice(0, 7)); }
  const rec = meses.map(m => [m, D.pags.filter(p => p.situacao === "confirmado" && String(p.confirmado_em || p.criado_em).slice(0, 7) === m).reduce((s, p) => s + +p.valor, 0)]);
  const max = Math.max(1, ...rec.map(r => r[1]));
  const porCorte = ativ.filter(a => a.usos > 0).map(a => [a, a.preco / a.usos]).sort((x, y) => x[1] - y[1]);
  const MES = U.MESES.map(m => m.slice(0, 3));
  return `<div class="kpis">
    <div class="kpi"><small>Receita mensal fixa</small><b>${U.brl(ativ.reduce((s, a) => s + a.preco, 0))}</b><span>${ativ.length} assinantes ativos</span></div>
    <div class="kpi"><small>Inadimplência</small><b>${Math.round(inad * 100)}%</b><span>${venc.length} vencida(s) · ${U.brl(venc.reduce((s, a) => s + a.preco, 0))}</span></div>
    <div class="kpi"><small>Cancelamentos no mês</small><b>${base ? Math.round(cancMes / base * 100) + "%" : cancMes}</b><span>${cancMes} de ${base} no início do mês</span></div>
    <div class="kpi"><small>Ticket médio</small><b>${U.brl(ativ.length ? ativ.reduce((s, a) => s + a.preco, 0) / ativ.length : 0)}</b><span>por assinante</span></div></div>
  <div class="as-cols"><div class="card"><h3>Recebido de assinaturas</h3><div class="as-bars">${rec.map(([m, v]) => `<div class="l"><span>${MES[+m.slice(5) - 1]}/${m.slice(2, 4)}</span><div><div class="b" style="width:${Math.max(v ? 2 : 0, v / max * 100)}%"></div></div><span class="v">${U.brl(v)}</span></div>`).join("")}</div>
    <p class="muted" style="font-size:14.5px;margin-top:8px">Pagamentos confirmados no painel. Também aparecem no Caixa e no Financeiro na categoria Assinatura.</p></div>
  <div class="card"><h3>Valor por corte no ciclo atual</h3><p class="muted" style="font-size:14.5px;margin:-4px 0 6px">preço do plano ÷ cortes feitos. Os primeiros da lista são os que mais usam.</p>
    ${porCorte.length ? porCorte.slice(0, 12).map(([a, v]) => `<div class="as-row click" data-ficha="${a.id}"><div class="tx"><b>${esc(a.cliente)}</b><small>${esc(a.plano)} · ${a.usos} corte(s)</small></div><b style="white-space:nowrap">${U.brl(v)}</b></div>`).join("") : `<div class="livre">Ninguém usou o plano neste ciclo ainda.</div>`}</div></div>`;
}
function telaConfig() {
  const c = cfg(), dono = true;   // a equipe vê; o banco só deixa o dono salvar
  const s = loja().sinal || {};
  const chk = (k, t) => `<label class="chk"><input type="checkbox" id="c_${k}" ${c[k] ? "checked" : ""}> ${t}</label>`;
  return `<form class="card" id="asCfg" style="max-width:760px"><h3>Regras das assinaturas</h3><div class="campos">
    <div class="grid2"><div><label for="c_tol">Tolerância depois do vencimento (dias)</label><input id="c_tol" type="number" min="0" max="30" value="${+c.tolerancia_dias}"></div>
    <div><label for="c_avi">Avisar quantos dias antes</label><input id="c_avi" type="number" min="0" max="15" value="${+c.aviso_dias}"></div></div>
    ${chk("lembrete", "Mostrar lembrete de vencimento para eu mandar no WhatsApp")}
    ${chk("vencido_bloqueia", "Assinatura vencida bloqueia o agendamento no app (desmarcado: ele agenda pagando avulso)")}
    ${chk("um_futuro_ilimitado", "Plano à vontade: só 1 horário marcado por vez")}
    ${chk("cliente_informa_pix", "Cliente pode tocar “Já paguei” no app (eu confirmo depois)")}
    <label>Formas de pagamento que aceito na assinatura</label><div class="campo-linha">${Object.entries(FORMAS).map(([k, v]) => `<label class="chk"><input type="checkbox" data-forma="${k}" ${c.formas.includes(k) ? "checked" : ""}> ${v}</label>`).join("")}
      <label class="chk" title="Em breve"><input type="checkbox" disabled> Pix automático (em breve)</label></div>
    <div><label for="c_ml">Mensagem do lembrete</label><textarea id="c_ml" rows="3" maxlength="500">${esc(c.msg_lembrete)}</textarea></div>
    <div><label for="c_mc">Mensagem de cobrança (vencida)</label><textarea id="c_mc" rows="3" maxlength="500">${esc(c.msg_cobranca)}</textarea></div>
    <p class="muted" style="font-size:14.5px;margin:0">Use {cliente}, {plano}, {vencimento}, {valor}, {loja} e {pix}.</p>
    <p class="muted" style="font-size:14.5px;margin:0">Chave Pix: ${s.chave ? "<b>" + esc(s.chave) + "</b> (a mesma do sinal, em Configurações)" : `<span class="neg">nenhuma cadastrada</span>. Cadastre em Configurações › Pix/sinal para o cliente pagar pelo app.`}</p>
  </div><div class="fim" style="margin-top:12px"><button class="btn prim" ${dono ? "" : "disabled title='Só o dono altera'"}>Salvar</button></div></form>`;
}
async function salvarConfig(e) {
  e.preventDefault();
  const n = (id, a, b) => Math.min(b, Math.max(a, parseInt($(id).value, 10) || 0));
  const novo = Object.assign({}, cfg(), {
    tolerancia_dias: n("#c_tol", 0, 30), aviso_dias: n("#c_avi", 0, 15),
    lembrete: $("#c_lembrete").checked, vencido_bloqueia: $("#c_vencido_bloqueia").checked,
    um_futuro_ilimitado: $("#c_um_futuro_ilimitado").checked, cliente_informa_pix: $("#c_cliente_informa_pix").checked,
    formas: [...document.querySelectorAll("[data-forma]")].filter(x => x.checked).map(x => x.dataset.forma),
    msg_lembrete: $("#c_ml").value.trim() || CFG_PADRAO.msg_lembrete, msg_cobranca: $("#c_mc").value.trim() || CFG_PADRAO.msg_cobranca
  });
  if (!novo.formas.length) { toast("Marque pelo menos uma forma de pagamento."); return; }
  try { await BB.salvarLoja({ assinaturas: novo }); toast("Regras salvas."); await carregar(); render(); }
  catch (er) { console.error(er); toast(erro(er)); }
}

/* ---------- ações ---------- */
const achar = id => D.lista.find(a => a.id === id);
async function acao(tipo, id, x) {
  const a = achar(id);
  try {
    if (tipo === "sugeridos") return criarSugeridos();
    if (tipo === "plano") return modalPlano(id);
    if (tipo === "lembrete" || tipo === "cobrar") return zap(a, tipo);
    if (tipo === "pagar") return modalPagar(a);
    if (tipo === "confirmar") return modalPagar(a, a.informado);
    if (tipo === "recusar") {
      await rpc("assinatura_recusar_pagamento", { p_pagamento: a.informado.id });
      toast("Aviso recusado. Se quiser, chame o cliente no WhatsApp."); await carregar(); render(); return;
    }
    if (["pausar", "retomar", "cancelar", "reativar"].includes(tipo)) {
      let dados = {};
      if (tipo === "cancelar") { const m = $("#fMotivo"); dados = { motivo: m ? m.value.trim() : "" }; }
      await rpc("assinatura_acao", { p_assinatura: id, p_acao: tipo, p_dados: dados });
      toast({ pausar: "Assinatura pausada. Ao retomar, os dias parados vão para o vencimento.", retomar: "Assinatura retomada.", cancelar: "Cancelada. Ele segue em dia até o fim do que já pagou.", reativar: "Assinatura reativada." }[tipo]);
      await carregar(); fechar(); render(); return;
    }
  } catch (e) { console.error(e); toast(erro(e)); }
}
function erro(e) {
  const m = String((e && (e.message || e.msg)) || e || "");
  const T = { JA_ASSINANTE: "Esse cliente já tem uma assinatura ativa.", PLANO_INVALIDO: "Escolha um plano válido.", PAGAMENTO_JA_TRATADO: "Esse pagamento já foi tratado.",
    TELEFONE_INVALIDO: "Confira o celular (com DDD).", NOME_INVALIDO: "Digite o nome do cliente.", SEM_PERMISSAO: "Sua conta não tem permissão para isso.",
    FORMA_INVALIDA: "Escolha a forma de pagamento.", VALOR_INVALIDO: "Confira o valor.", "violates foreign key": "Esse plano tem assinantes: desmarque “Vender este plano” em vez de excluir." };
  for (const k in T) if (m.includes(k)) return T[k];
  if (e && e.code === "42501") return "Só o dono da barbearia pode mudar isso.";
  return BB.erroAmigavel ? BB.erroAmigavel(e) : "Não deu certo. Tente de novo.";
}
const modal = (h, f) => X().modal ? X().modal(h, f) : null;
const fechar = () => X().fecharModal && X().fecharModal();

async function criarSugeridos() {
  const servs = BB.cfg.servicos();
  const pega = palavras => servs.filter(s => palavras.some(p => (s.id + " " + s.nome).toLowerCase().includes(p))).map(s => s.id);
  const linhas = SUGERIDOS.map((p, i) => ({ barbearia_id: loja().id, nome: p.nome, descricao: p.descricao, preco: p.preco, usos_por_ciclo: p.usos_por_ciclo,
    servicos: pega(p.so).length ? pega(p.so) : servs.slice(0, 1).map(s => s.id), dias_semana: [0, 1, 2, 3, 4, 5, 6], ordem: i }));
  const { error } = await sb.from("planos").insert(linhas);
  if (error) throw error;
  toast("Planos criados. Toque em Editar para ajustar preço, cortes e serviços.");
  aba = "planos"; await carregar(); render();
}
function modalPlano(id) {
  const p = D.planos.find(x => x.id === id) || { nome: "", descricao: "", preco: "", servicos: [], usos_por_ciclo: 4, dias_semana: [0, 1, 2, 3, 4, 5, 6], ativo: true };
  const servs = BB.cfg.servicos();
  modal(`<h2>${id ? "Editar plano" : "Novo plano"}</h2><div class="campos">
    <div class="grid2"><div><label for="pNome">Nome</label><input id="pNome" maxlength="40" value="${esc(p.nome)}" placeholder="Ex.: Silver"></div>
    <div><label for="pPreco">Preço por mês (R$)</label><input id="pPreco" inputmode="decimal" value="${p.preco !== "" ? String(p.preco).replace(".", ",") : ""}" placeholder="99,90"></div></div>
    <div><label for="pDesc">Descrição curta (opcional)</label><input id="pDesc" maxlength="200" value="${esc(p.descricao)}" placeholder="Ex.: 4 cortes por mês"></div>
    <div class="grid2"><div><label for="pUsos">Cortes por mês</label><input id="pUsos" type="number" min="1" max="99" value="${p.usos_por_ciclo || ""}" ${p.usos_por_ciclo ? "" : "disabled"}></div>
    <div style="align-self:end"><label class="chk"><input type="checkbox" id="pIlim" ${p.usos_por_ciclo ? "" : "checked"}> À vontade (sem limite)</label></div></div>
    <label>Serviços inclusos</label><div class="campo-linha">${servs.map(s => `<label class="chk"><input type="checkbox" data-ps="${esc(s.id)}" ${p.servicos.includes(s.id) ? "checked" : ""}> ${esc(s.nome)} <span class="muted">${U.brl(s.preco)}</span></label>`).join("")}</div>
    <label>Dias da semana que valem</label><div class="as-dias">${DIAS.map((d, i) => `<label><input type="checkbox" data-pd="${i}" ${p.dias_semana.includes(i) ? "checked" : ""}> ${d}</label>`).join("")}</div>
    <label class="chk"><input type="checkbox" id="pAtivo" ${p.ativo ? "checked" : ""}> Vender este plano (desmarque para parar de oferecer; quem já assina continua)</label>
    <p class="muted" style="font-size:14.5px;margin:0">Mudar o preço aqui vale para assinaturas novas. Quem já assina mantém o valor combinado (dá para mudar na ficha do assinante).</p>
  </div><div class="fim">${id ? `<button class="btn bad" id="pDel" style="margin-right:auto">Excluir</button>` : ""}<button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="pOk">Salvar</button></div>`, () => {
    $("#pIlim").onchange = () => { $("#pUsos").disabled = $("#pIlim").checked; if (!$("#pIlim").checked && !$("#pUsos").value) $("#pUsos").value = 4; };
    $("#pOk").onclick = async () => {
      const preco = parseFloat(String($("#pPreco").value).replace(/\./g, "").replace(",", "."));
      const row = { barbearia_id: loja().id, nome: $("#pNome").value.trim(), descricao: $("#pDesc").value.trim(), preco,
        usos_por_ciclo: $("#pIlim").checked ? null : Math.min(99, Math.max(1, parseInt($("#pUsos").value, 10) || 1)),
        servicos: [...document.querySelectorAll("[data-ps]")].filter(x => x.checked).map(x => x.dataset.ps),
        dias_semana: [...document.querySelectorAll("[data-pd]")].filter(x => x.checked).map(x => +x.dataset.pd), ativo: $("#pAtivo").checked };
      if (!row.nome) return toast("Dê um nome ao plano.");
      if (!(preco >= 0)) return toast("Confira o preço.");
      if (!row.servicos.length) return toast("Marque pelo menos um serviço incluso.");
      if (!row.dias_semana.length) return toast("Marque pelo menos um dia da semana.");
      $("#pOk").disabled = true;
      const r = id ? await sb.from("planos").update(row).eq("id", id) : await sb.from("planos").insert(Object.assign(row, { ordem: D.planos.length }));
      if (r.error) { $("#pOk").disabled = false; return toast(erro(r.error)); }
      fechar(); toast("Plano salvo."); await carregar(); render();
    };
    const del = $("#pDel"); if (del) del.onclick = async () => {
      if (!del.dataset.ok) { del.dataset.ok = 1; del.textContent = "Toque de novo para excluir"; return; }
      const r = await sb.from("planos").delete().eq("id", id);
      if (r.error) return toast(erro(r.error));
      fechar(); toast("Plano excluído."); await carregar(); render();
    };
  });
}

/* ---------- nova assinatura ---------- */
async function carregarClientes() {
  const { data, error } = await sb.from("clientes").select("id,nome,telefone").eq("barbearia_id", loja().id).order("nome").limit(5000);
  if (error) throw error; D.clientes = data || [];
}
async function modalNova(clienteId) {
  if (!D.planos.filter(p => p.ativo).length) { aba = "planos"; render(); return toast("Crie um plano antes de cadastrar assinantes."); }
  try { await carregarClientes(); } catch (e) { console.error(e); }
  const c = cfg(), pl = D.planos.filter(p => p.ativo), hj = U.hoje();
  const ja = new Set(D.lista.filter(a => a.situacao !== "cancelada").map(a => a.cliente_id));
  let escolhido = D.clientes.find(k => k.id === clienteId) || null;
  modal(`<h2>Nova assinatura</h2><div class="campos">
    <div id="nCliBox"></div>
    <div class="grid2"><div><label for="nPlano">Plano</label><select id="nPlano">${pl.map(p => `<option value="${p.id}">${esc(p.nome)} · ${U.brl(p.preco)}</option>`).join("")}</select></div>
    <div><label for="nPreco">Valor combinado (R$)</label><input id="nPreco" inputmode="decimal"></div></div>
    <div class="grid2"><div><label for="nForma">Forma de pagamento</label><select id="nForma">${c.formas.map(f => `<option value="${f}">${FORMAS[f]}</option>`).join("")}</select></div>
    <div><label for="nIni">Data da adesão</label><input id="nIni" type="date" value="${hj}"></div></div>
    <div class="grid2"><div><label for="nDia">Dia do vencimento</label><input id="nDia" type="number" min="1" max="31" value="${+hj.slice(8)}"></div>
    <div style="align-self:end"><label class="chk"><input type="checkbox" id="nPago" checked> Recebi a 1ª mensalidade agora (entra no caixa)</label></div></div>
    <div><label for="nObs">Observação (opcional)</label><input id="nObs" maxlength="300"></div>
  </div><div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="nOk">Cadastrar assinatura</button></div>`, () => {
    const box = $("#nCliBox");
    const desenhar = () => {
      if (escolhido) { box.innerHTML = `<label>Cliente</label><div class="as-row"><div class="av">${esc(escolhido.nome.charAt(0).toUpperCase())}</div><div class="tx"><b>${esc(escolhido.nome)}</b><small>${esc(fmtFone(escolhido.telefone))}</small></div><button class="btn mini ghost" id="nTroca">Trocar</button></div>`; $("#nTroca").onclick = () => { escolhido = null; desenhar(); }; return; }
      box.innerHTML = `<label for="nBusca">Cliente (já cadastrado pelo link ou novo)</label><input id="nBusca" placeholder="Digite o nome ou o celular" autocomplete="off"><div id="nRes"></div>`;
      const b = $("#nBusca"), res = $("#nRes");
      const filtra = () => {
        const q = b.value.trim().toLowerCase(), qd = q.replace(/\D/g, "");
        const l = q ? D.clientes.filter(k => k.nome.toLowerCase().includes(q) || (qd.length >= 3 && k.telefone.includes(qd))).slice(0, 6) : [];
        const novo = q && !l.length;
        res.innerHTML = l.map(k => `<div class="as-row click" data-k="${k.id}"><div class="tx"><b>${esc(k.nome)}</b><small>${esc(fmtFone(k.telefone))}${ja.has(k.id) ? " · já é assinante" : ""}</small></div></div>`).join("") +
          (novo ? `<div class="grid2" style="margin-top:8px"><div><label for="nNome">Nome</label><input id="nNome" value="${/\d/.test(q) ? "" : esc(b.value.trim())}"></div><div><label for="nFone">Celular com DDD</label><input id="nFone" inputmode="tel" value="${qd.length >= 8 ? esc(qd) : ""}"></div></div><p class="muted" style="font-size:14.5px;margin:4px 0 0">Cliente novo: fica cadastrado com esse celular.</p>` : "");
        res.querySelectorAll("[data-k]").forEach(r => r.onclick = () => { escolhido = D.clientes.find(k => k.id === r.dataset.k); desenhar(); });
      };
      b.oninput = filtra; b.focus();
    };
    desenhar();
    const prec = () => { const p = pl.find(x => x.id === $("#nPlano").value); $("#nPreco").value = p ? String(p.preco.toFixed(2)).replace(".", ",") : ""; };
    $("#nPlano").onchange = prec; prec();
    $("#nIni").onchange = () => { if ($("#nIni").value) $("#nDia").value = +$("#nIni").value.slice(8); };
    $("#nOk").onclick = async () => {
      const nome = $("#nNome") ? $("#nNome").value.trim() : "", fone = $("#nFone") ? $("#nFone").value : "";
      if (!escolhido && !nome) return toast("Escolha o cliente ou digite nome e celular.");
      if (escolhido && ja.has(escolhido.id)) return toast("Esse cliente já tem uma assinatura ativa.");
      const preco = parseFloat(String($("#nPreco").value).replace(/\./g, "").replace(",", "."));
      $("#nOk").disabled = true;
      try {
        await rpc("assinatura_criar", { p_barbearia: loja().id, p_cliente: escolhido ? escolhido.id : null, p_nome: nome, p_telefone: fone,
          p_plano: $("#nPlano").value, p_forma: $("#nForma").value, p_inicio: $("#nIni").value || U.hoje(),
          p_dia: Math.min(31, Math.max(1, parseInt($("#nDia").value, 10) || 1)), p_preco: preco >= 0 ? preco : null,
          p_pago: $("#nPago").checked, p_obs: $("#nObs").value.trim() });
        fechar(); toast("Assinatura cadastrada."); aba = "assinantes"; await carregar(); render();
      } catch (e) { console.error(e); $("#nOk").disabled = false; toast(erro(e)); }
    };
  });
}

/* ---------- pagamento ---------- */
function modalPagar(a, inf) {
  if (!a) return;
  const c = cfg(), formas = c.formas.length ? c.formas : Object.keys(FORMAS);
  modal(`<h2>${inf ? "Confirmar Pix" : "Registrar pagamento"}</h2>
    <p class="muted" style="margin-top:-6px">${esc(a.cliente)} · ${esc(a.plano)} · vence ${dataBR(a.proximo_vencimento)}</p>
    ${inf ? `<p style="font-size:14px">O cliente avisou ${quandoHora(inf.em)} que pagou. Confira no app do banco antes de confirmar.</p>` : ""}
    <div class="campos"><div class="grid2"><div><label for="gVal">Valor recebido (R$)</label><input id="gVal" inputmode="decimal" value="${String((inf ? +inf.valor : a.preco).toFixed(2)).replace(".", ",")}"></div>
    <div><label for="gForma">Forma</label><select id="gForma">${formas.map(f => `<option value="${f}" ${f === (inf ? "pix" : a.forma) ? "selected" : ""}>${FORMAS[f]}</option>`).join("")}</select></div></div>
    <p class="muted" style="font-size:14.5px;margin:0">Entra no caixa de hoje (categoria Assinatura) e o próximo vencimento passa para o mês seguinte.</p></div>
    <div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="gOk">${inf ? "Confirmar recebimento" : "Registrar"}</button></div>`, () => {
    $("#gOk").onclick = async () => {
      const v = parseFloat(String($("#gVal").value).replace(/\./g, "").replace(",", "."));
      if (!(v >= 0)) return toast("Confira o valor.");
      $("#gOk").disabled = true;
      try {
        const r = await rpc("assinatura_pagar", { p_assinatura: a.id, p_valor: v, p_forma: $("#gForma").value, p_pagamento: inf ? inf.id : null });
        fechar(); toast("Pagamento registrado. Próximo vencimento: " + dataBR(r.proximo_vencimento) + "."); await carregar(); render();
        if (BB.recarregar) BB.recarregar();     // caixa e financeiro mostram a entrada
      } catch (e) { console.error(e); $("#gOk").disabled = false; toast(erro(e)); }
    };
  });
}

/* ---------- ficha do assinante ---------- */
async function abrirFicha(id) {
  const a = achar(id); if (!a) return;
  modal(`<h2>${esc(a.cliente)}</h2><div class="as-sk"></div><div class="as-sk"></div>`);
  let pags = [], ags = [];
  try {
    const [p, g] = await Promise.all([
      sb.from("assinatura_pagamentos").select("*").eq("assinatura_id", a.id).order("criado_em", { ascending: false }).limit(60),
      sb.from("agendamentos").select("data,hora,servico_nome,status,assinatura_id,preco").eq("barbearia_id", loja().id).eq("cliente_id", a.cliente_id).gte("data", U.addDias(U.hoje(), -370)).order("data", { ascending: false }).limit(400)
    ]);
    pags = p.data || []; ags = (g.data || []).filter(x => x.status === "concluido" || x.status === "agendado");
  } catch (e) { console.error(e); }
  const c = cfg(), planosAtivos = D.planos.filter(p => p.ativo || p.id === a.plano_id);
  // cortes por mês (últimos 6)
  const meses = []; for (let i = 5; i >= 0; i--) { const d = U.parse(U.hoje().slice(0, 7) + "-01"); d.setMonth(d.getMonth() - i); meses.push(U.iso(d).slice(0, 7)); }
  const porMes = meses.map(m => [m, ags.filter(x => x.status === "concluido" && x.data.slice(0, 7) === m).length]);
  const conc = ags.filter(x => x.status === "concluido").map(x => x.data).sort();
  const interv = conc.length > 1 ? Math.round(dias(conc[0], conc[conc.length - 1]) / (conc.length - 1)) : null;
  const MES = U.MESES.map(m => m.slice(0, 3));
  modal(`<h2>${esc(a.cliente)} ${pill(a.status)}</h2>
    <p class="muted" style="margin-top:-6px">${esc(fmtFone(a.telefone))} · assinante desde ${dataBR(a.inicio)}</p>
    <div class="kpis" style="margin:10px 0">
      <div class="kpi"><small>Plano</small><b style="font-size:18px">${esc(a.plano)}</b><span>${U.brl(a.preco)} · ${FORMAS[a.forma]}</span></div>
      <div class="kpi"><small>Próximo vencimento</small><b style="font-size:18px">${dataBR(a.proximo_vencimento)}</b><span>${quando(a.proximo_vencimento)} · todo dia ${a.dia_vencimento}</span></div>
      <div class="kpi"><small>Cortes no ciclo</small><b style="font-size:18px">${a.usos}${a.limite ? " de " + a.limite : ""}</b><span>${interv ? "volta a cada " + interv + " dias" : "último: " + (a.ultimo_corte ? dataBR(a.ultimo_corte) : "—")}</span></div></div>
    ${a.situacao === "cancelada" ? `<p class="neg" style="font-size:14px">Cancelada em ${dataBR(String(a.cancelada_em).slice(0, 10))}${a.motivo ? ": " + esc(a.motivo) : ""}.</p>` : ""}
    ${a.situacao === "pausada" ? `<p style="font-size:14px">Pausada desde ${dataBR(a.pausada_em)}. Ao retomar, ${dias(a.pausada_em, U.hoje())} dia(s) vão para o vencimento.</p>` : ""}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
      ${a.situacao !== "cancelada" ? `<button class="btn prim" data-as="pagar" data-id="${a.id}">Registrar pagamento</button>` : ""}
      ${a.informado ? `<button class="btn ok" data-as="confirmar" data-id="${a.id}">Confirmar Pix informado</button>` : ""}
      ${a.telefone ? `<button class="btn zap" data-as="${a.status === "inapto" ? "cobrar" : "lembrete"}" data-id="${a.id}">WhatsApp</button>` : ""}
      ${a.situacao === "ativa" ? `<button class="btn" data-as="pausar" data-id="${a.id}">Pausar</button>` : ""}
      ${a.situacao === "pausada" ? `<button class="btn" data-as="retomar" data-id="${a.id}">Retomar</button>` : ""}
      ${a.situacao === "cancelada" ? `<button class="btn" data-as="reativar" data-id="${a.id}">Reativar</button>` : ""}
    </div>
    <div class="as-cols"><div><h3 style="font-size:15px">Cortes por mês</h3><div class="as-bars">${porMes.map(([m, v]) => `<div class="l"><span>${MES[+m.slice(5) - 1]}/${m.slice(2, 4)}</span><div><div class="b" style="width:${v ? Math.max(4, v / Math.max(1, ...porMes.map(x => x[1])) * 100) : 0}%"></div></div><span class="v">${v} corte${v === 1 ? "" : "s"}</span></div>`).join("")}</div></div>
    <div><h3 style="font-size:15px">Pagamentos</h3>${pags.length ? `<table class="t as-hist"><tbody>${pags.slice(0, 12).map(p => `<tr><td>${dataBR(String(p.confirmado_em || p.criado_em).slice(0, 10))}</td><td>${U.brl(+p.valor)}</td><td>${FORMAS[p.forma]}</td><td>${p.situacao === "confirmado" ? "ref. " + dataBR(p.referente) : p.situacao === "informado" ? `<span class="as-pill warn">informado</span>` : `<span class="as-pill mut">recusado</span>`}</td></tr>`).join("")}</tbody></table>` : `<div class="livre">Nenhum pagamento ainda.</div>`}</div></div>
    <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Editar assinatura</summary><div class="campos" style="margin-top:10px">
      <div class="grid2"><div><label for="fPlano">Plano</label><select id="fPlano">${planosAtivos.map(p => `<option value="${p.id}" ${p.id === a.plano_id ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></div>
      <div><label for="fPreco">Valor (R$)</label><input id="fPreco" inputmode="decimal" value="${String(a.preco.toFixed(2)).replace(".", ",")}"></div></div>
      <div class="grid3"><div><label for="fForma">Forma</label><select id="fForma">${Object.entries(FORMAS).map(([k, v]) => `<option value="${k}" ${k === a.forma ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div><label for="fDia">Dia do vencimento</label><input id="fDia" type="number" min="1" max="31" value="${a.dia_vencimento}"></div>
      <div><label for="fVenc">Próximo vencimento</label><input id="fVenc" type="date" value="${a.proximo_vencimento}"></div></div>
      <div><label for="fObs">Observação</label><input id="fObs" maxlength="300" value="${esc(a.obs || "")}"></div>
      <div class="fim"><button class="btn prim" id="fSalvar">Salvar alterações</button></div>
      ${a.situacao !== "cancelada" ? `<div style="border-top:1px solid var(--line);padding-top:12px;margin-top:6px"><label for="fMotivo">Cancelar assinatura</label><input id="fMotivo" maxlength="200" placeholder="Motivo (opcional)"><button class="btn bad" style="margin-top:8px" data-as="cancelar" data-id="${a.id}">Cancelar assinatura</button>
        <p class="muted" style="font-size:14.5px;margin:6px 0 0">Ele segue em dia até ${dataBR(a.proximo_vencimento)} e depois volta a agendar como avulso.</p></div>` : ""}
    </div></details>
    <div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`, () => {
    const m = $("#modal"); if (!m) return;
    m.querySelectorAll("[data-as]").forEach(b => b.onclick = () => { if (b.dataset.as !== "cancelar" && !["pausar", "retomar", "reativar"].includes(b.dataset.as)) fechar(); acao(b.dataset.as, b.dataset.id); });
    $("#fSalvar").onclick = async () => {
      const v = parseFloat(String($("#fPreco").value).replace(/\./g, "").replace(",", "."));
      if (!(v >= 0)) return toast("Confira o valor.");
      try {
        await rpc("assinatura_acao", { p_assinatura: a.id, p_acao: "editar", p_dados: { plano_id: $("#fPlano").value, preco: v, forma: $("#fForma").value,
          dia_vencimento: Math.min(31, Math.max(1, parseInt($("#fDia").value, 10) || a.dia_vencimento)), proximo_vencimento: $("#fVenc").value || a.proximo_vencimento, obs: $("#fObs").value.trim() } });
        fechar(); toast("Assinatura atualizada."); await carregar(); render();
      } catch (e) { console.error(e); toast(erro(e)); }
    };
  });
}

/* ---------- ficha vinda da tela Clientes ---------- */
async function abrirCliente(clienteId) {
  if (!carregado) { try { await carregar(); } catch (e) { return toast(erro(e)); } }
  const a = D.lista.filter(x => x.cliente_id === clienteId).sort((x, y) => (x.situacao === "cancelada") - (y.situacao === "cancelada"))[0];
  if (a && a.situacao !== "cancelada") return abrirFicha(a.id);
  return modalNova(clienteId);
}

/* ---------- menu ---------- */
const ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/><path d="M16 14.5l1.5 1.5 3-3"/></svg>`;
function registrar() {
  if (!window.PainelExtra || !window.PainelExtra.registrar) return false;
  window.PainelExtra.registrar("assinaturas", { rotulo: "Assinaturas", icone: ICONE, antesDe: "equipe", render, badge: "bdgAssin" });
  return true;
}
if (!registrar()) document.addEventListener("DOMContentLoaded", registrar);
// carrega cedo (depois que a loja abre) para o número do menu e as pendências do Início
BB.on("loja", () => { if (!carregado && !carregando && BB.loja && document.querySelector("#telaApp") && !document.querySelector("#telaApp").hidden) carregar().then(atualizar).catch(() => {}); });
setTimeout(function tentar() { if (BB.loja && !carregado && !carregando) carregar().then(atualizar).catch(() => {}); else if (!BB.loja) setTimeout(tentar, 1500); }, 1500);

// bloco "O que precisa de você" no Início (painel.js chama se existir)
function blocoInicio() {
  if (!carregado || !ligado()) return "";
  const g = grupos(), venc = g.vencidos.filter(a => a.status === "inapto");
  const itens = [].concat(
    g.informados.map(a => linha(a, `<button class="btn mini ok" data-as="confirmar" data-id="${a.id}">Confirmar Pix</button>`, "avisou que pagou " + U.brl(a.informado.valor) + " · " + quandoHora(a.informado.em))),
    g.lembrar.map(a => linha(a, `<button class="btn mini zap" data-as="lembrete" data-id="${a.id}">Lembrar no WhatsApp</button>`, esc(a.plano) + " · vence " + quando(a.proximo_vencimento))),
    venc.map(a => linha(a, `<button class="btn mini zap" data-as="cobrar" data-id="${a.id}">Cobrar</button>`, esc(a.plano) + " · venceu " + quando(a.proximo_vencimento))));
  if (!itens.length) return "";
  return `<div class="pend-g" id="asInicio"><h3>Assinaturas <span class="n">${itens.length}</span><small>Pix para confirmar, lembretes e vencidas</small></h3>${itens.slice(0, 20).join("")}</div>`;
}
function ligarInicio(raiz) { const b = (raiz || document).querySelector("#asInicio"); if (b) ligar(b); }

window.EFAssin = { blocoInicio, ligarInicio, abrirCliente, render, pendencias, recarregar: () => carregar().then(atualizar), grupos: () => carregado ? grupos() : null };
})();
