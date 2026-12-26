/* =========================================================
   Área da Fenrir Digital: apps de corridas (TR Oliveira Corridas)
   O app de corridas fica em outro banco (app-corridas-teste). Esta tela
   chama a função de servidor "ef" de lá com o login da EF; a função confere
   no ef-saas se é administrador da EF antes de fazer qualquer coisa.
   Nada aqui mexe nas barbearias e oficinas.
   ========================================================= */
(function () {
"use strict";
if (!window.BB || !BB.sb || BB.demo) return;
const sb = BB.sb, esc = BB.util.esc;
const FN = "https://cnmkzgetfsvnpzfqkivb.supabase.co/functions/v1/ef";
const CHAVE = "sb_publishable_AkVi3nRKbVFRp79UxNZcpQ_VlcCANRy"; // chave pública do app de corridas
const LOGO = new URL("../../../demos/app-corridas/comum/icon-192.png", location.href).href;
const SIT = { teste: "Teste grátis", pagante: "Pagante", suspenso: "Bloqueado", cancelado: "Cancelado" };
const brl = v => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const $ = s => document.querySelector(s);
let C = null, L = {}, ocupado = false;

const toast = t => { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4000); };
const copiar = (t, m) => navigator.clipboard.writeText(t).then(() => toast(m || "Copiado."), () => prompt("Copie:", t));
const dataBr = d => d ? new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "—";
const diasAte = d => d ? Math.round((new Date(d + "T12:00:00") - new Date(new Date().toDateString() + " 12:00")) / 864e5) : null;
const quando = iso => { if (!iso) return "nunca"; const m = Math.round((Date.now() - Date.parse(iso)) / 6e4);
  if (m < 2) return "agora"; if (m < 60) return "há " + m + " min"; const h = Math.round(m / 60); if (h < 24) return "há " + h + " h"; const d = Math.round(h / 24); return d === 1 ? "ontem" : "há " + d + " dias"; };

async function chamar(acao, corpo) {
  const { data } = await sb.auth.getSession(); const s = data && data.session;
  if (!s) throw new Error("SEM_LOGIN");
  const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: CHAVE, Authorization: "Bearer " + s.access_token }, body: JSON.stringify(Object.assign({ acao }, corpo || {})) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok || j.erro) { const e = new Error(j.erro || "Erro " + r.status); e.status = r.status; throw e; }
  if (j.cliente) C = j.cliente; if (j.links) L = j.links;
  return j;
}

function caixa() {
  let el = $("#efCorridas");
  if (!el) { const ref = $("#pends"); if (!ref) return null; el = document.createElement("section"); el.id = "efCorridas"; ref.insertAdjacentElement("afterend", el); }
  return el;
}

function pintar() {
  const el = caixa(); if (!el || !C) return;
  const lib = C.liberado, d = diasAte(C.vencimento), donos = C.donos || [], ct = C.contato || {};
  const p = C.plano || {}, extra = Math.max(0, (C.motoristas_aprovados || 0) - (p.incluidos || 10));
  const vence = !C.vencimento || !lib ? "—" : `${dataBr(C.vencimento)} <small class="muted">(${d < 0 ? "vencido há " + -d + " d" : d === 0 ? "hoje" : "em " + d + " d"})</small>`;
  const zap = String(ct.whatsapp || "").replace(/\D/g, "");
  el.innerHTML = `<h2 class="ef-tit">Apps de corridas</h2>
  <div class="card" style="padding:16px;display:grid;gap:12px">
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <img class="logo-mini" src="${esc(LOGO)}" alt="" style="width:44px;height:44px;border-radius:10px">
      <div style="flex:1;min-width:180px"><b style="font-size:16px">${esc(C.nome)}</b>
        <div class="muted" style="font-size:12.5px">Corridas · ${esc(C.cidade || "")}${ct.responsavel ? " · " + esc(ct.responsavel) : ""}</div></div>
      <span class="sit ${esc(C.situacao)}">${SIT[C.situacao] || esc(C.situacao)}</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;font-size:13.5px">
      <div><small class="muted">Vence</small><div>${vence}</div></div>
      <div><small class="muted">Motoristas aprovados</small><div><b>${C.motoristas_aprovados || 0}</b> · ${C.motoristas_online || 0} online${C.motoristas_pendentes ? ` · <span class="neg">${C.motoristas_pendentes} esperando aprovação</span>` : ""}</div></div>
      <div><small class="muted">Corridas</small><div>${C.corridas_hoje || 0} hoje · ${C.corridas_30d || 0} em 30 dias</div></div>
      <div><small class="muted">Mensalidade (referência)</small><div><b>${C.mensalidade_ref != null ? brl(C.mensalidade_ref) : "—"}</b></div>
        <small class="muted">${(() => { const min = +p.minimo || 300, inc = +p.incluidos || 10, ex = +p.por_motorista_extra || 20;
          return `Mínimo ${brl(min)} até ${inc} motoristas. A partir do ${inc + 1}º, + ${brl(ex)} por motorista (${inc + 1} = ${brl(min + ex)}, ${inc + 2} = ${brl(min + 2 * ex)})`
            + (extra ? `. Hoje: ${brl(min)} + ${extra} × ${brl(ex)}` : "") + ". Só referência, sem cobrança."; })()}</small></div>
      <div><small class="muted">Acesso da central</small><div>${donos.length ? donos.map(x => esc(x.email)).join(", ") + ` · ${quando(C.ultimo_login)}` : '<span class="neg">ninguém entra ainda</span>'}</div>
        ${C.convites_abertos ? `<small class="muted">${C.convites_abertos} convite em aberto</small>` : ""}</div>
    </div>
    ${!donos.length && lib ? `<div class="muted" style="font-size:13px">Sem dono com acesso: toque em <b>Gerar convite do dono</b> e mande o link.</div>` : ""}
    ${!lib ? `<div class="neg" style="font-size:13px">Bloqueado: a gestão da central não abre, passageiros não pedem corrida nova e motoristas não ficam online. Corridas em andamento terminam normalmente.</div>` : ""}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn mini prim" data-cr="abrir">Abrir gestão deles</button>
      <button class="btn mini" data-cr="convite">Gerar convite do dono</button>
      ${lib ? `<button class="btn mini ok" data-cr="renovar">Pagou +30 dias</button>${C.situacao === "teste" ? `<button class="btn mini ghost" data-cr="estender_teste">+7 dias de teste</button>` : ""}
               <button class="btn mini ghost" data-cr="suspender">Bloquear acesso</button>`
            : `<button class="btn mini ok" data-cr="reativar">Liberar acesso</button>`}
      <button class="btn mini ghost" data-cr="links">Links</button>
      <button class="btn mini ghost" data-cr="contato">Contato</button>
      ${zap ? `<a class="btn mini zap" target="_blank" rel="noopener" href="https://wa.me/${esc(BB.foneZap(zap))}">WhatsApp</a>` : ""}
    </div>
  </div>`;
}

function modal(html) {
  fechar(); const d = document.createElement("div"); d.className = "modal-bg"; d.id = "crModal";
  d.innerHTML = `<div class="modal">${html}</div>`; d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-fechar]")) fechar(); });
  document.body.appendChild(d); return d;
}
function fechar() { const m = $("#crModal"); if (m) m.remove(); }

function telaConvite() {
  const ct = C.contato || {}, atual = (C.donos || [])[0];
  const m = modal(`<h3 style="margin-top:0">Convite do dono · ${esc(C.nome)}</h3>
    <p class="muted" style="font-size:13.5px">Gera um link para mandar ao dono. Ao abrir, ele cadastra o e-mail e a senha da gestão. Vale 7 dias e uma vez só; um convite novo cancela o anterior.</p>
    <label>Nome do dono ou da empresa</label><input id="crNome" type="text" maxlength="80" value="${esc(ct.responsavel || (atual && atual.nome) || C.nome || "")}" style="width:100%">
    <div id="crFim" style="margin-top:12px"></div>
    <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end"><button class="btn ghost" data-fechar>Fechar</button><button class="btn prim" id="crGerar">Gerar convite</button></div>`);
  m.querySelector("#crGerar").onclick = async ev => {
    const b = ev.currentTarget, nome = m.querySelector("#crNome").value.trim();
    if (!nome) { toast("Informe o nome do dono ou da empresa."); return; }
    b.disabled = true;
    try {
      const j = await chamar("convite", { nome });
      const zap = String(ct.whatsapp || "").replace(/\D/g, "");
      const txt = `Olá, ${nome.split(" ")[0]}! Aqui é o Eduardo, da Fenrir Digital. A gestão da ${C.nome} está liberada para você.\n\n`
        + `1. Abra este link e cadastre seu e-mail e uma senha (vale 7 dias):\n${j.link}\n\n2. Depois, entre sempre por aqui com esse e-mail e a senha:\n${L.gestao}\n\n`
        + `App dos motoristas: ${L.motorista}\nApp dos passageiros: ${L.cliente}`;
      m.querySelector("#crFim").innerHTML = `<label>Link do convite</label><input readonly value="${esc(j.link)}" style="width:100%">
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn mini" id="crCop">Copiar link</button><button class="btn mini" id="crCopMsg">Copiar mensagem</button>
        <a class="btn mini zap" target="_blank" rel="noopener" href="https://wa.me/${zap ? esc(BB.foneZap(zap)) : ""}?text=${encodeURIComponent(txt)}">Enviar no WhatsApp</a></div>`;
      m.querySelector("#crCop").onclick = () => copiar(j.link, "Link do convite copiado.");
      m.querySelector("#crCopMsg").onclick = () => copiar(txt, "Mensagem copiada.");
      b.textContent = "Gerar outro"; await carregar();
    } catch (e) { toast(e.message === "SEM_LOGIN" ? "Entre de novo na área da EF." : e.message); }
    b.disabled = false;
  };
}

function telaLinks() {
  const it = (t, u) => `<div style="margin:8px 0"><label>${t}</label><div style="display:flex;gap:6px"><input readonly value="${esc(u)}" style="flex:1"><button class="btn mini" data-copia="${esc(u)}">Copiar</button></div></div>`;
  const m = modal(`<h3 style="margin-top:0">Links · ${esc(C.nome)}</h3>${it("App do passageiro", L.cliente)}${it("App do motorista", L.motorista)}${it("Gestão da central", L.gestao)}
    <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn ghost" data-fechar>Fechar</button></div>`);
  m.addEventListener("click", e => { const b = e.target.closest("[data-copia]"); if (b) copiar(b.dataset.copia, "Link copiado."); });
}

function telaContato() {
  const ct = C.contato || {};
  const m = modal(`<h3 style="margin-top:0">Contato · ${esc(C.nome)}</h3>
    <label>Responsável</label><input id="crResp" maxlength="80" value="${esc(ct.responsavel || "")}" style="width:100%">
    <label style="margin-top:8px;display:block">WhatsApp (com DDD)</label><input id="crZap" inputmode="tel" maxlength="20" value="${esc(ct.whatsapp || "")}" style="width:100%">
    <label style="margin-top:8px;display:block">Observação</label><textarea id="crObs" maxlength="300" rows="3" style="width:100%">${esc(ct.obs || "")}</textarea>
    <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="crSalvar">Salvar</button></div>`);
  m.querySelector("#crSalvar").onclick = async ev => {
    ev.currentTarget.disabled = true;
    try { await chamar("contato", { responsavel: m.querySelector("#crResp").value, whatsapp: m.querySelector("#crZap").value, obs: m.querySelector("#crObs").value }); fechar(); pintar(); toast("Contato salvo."); }
    catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
  };
}

async function abrirGestao() {
  const w = window.open("about:blank", "_blank");   // abre já (o navegador não bloqueia), o endereço vem em seguida
  try { const j = await chamar("abrir"); if (w) w.location.href = j.link; else location.href = j.link; }
  catch (e) { if (w) w.close(); toast(e.message); }
}

const NOMES = { renovar: "Pagamento registrado: +30 dias.", estender_teste: "Teste estendido: +7 dias.", suspender: "Bloqueado: a gestão, os pedidos novos e os motoristas pararam.", reativar: "Liberado." };
document.addEventListener("click", async e => {
  const b = e.target.closest && e.target.closest("[data-cr]"); if (!b || !C || ocupado) return;
  const a = b.dataset.cr;
  if (a === "abrir") return abrirGestao();
  if (a === "convite") return telaConvite();
  if (a === "links") return telaLinks();
  if (a === "contato") return telaContato();
  if (a === "suspender" && !confirm("Bloquear " + C.nome + "? A gestão da central para, passageiros não pedem corrida nova e motoristas não ficam online até você liberar.")) return;
  ocupado = true; b.disabled = true;
  try { await chamar("situacao", { tipo: a, dias: a === "renovar" ? 30 : a === "estender_teste" ? 7 : undefined }); pintar(); toast(NOMES[a] || "Feito."); }
  catch (err) { toast(err.message); b.disabled = false; }
  ocupado = false;
});

async function carregar() {
  try { await chamar("resumo"); pintar(); }
  catch (e) { const el = $("#efCorridas"); if (e.status === 403 || e.message === "SEM_LOGIN") { if (el) el.remove(); C = null; } else if (el && !C) el.innerHTML = ""; }
}
let iniciou = false;
function talvez() { const app = $("#telaApp"); if (app && !app.hidden && !iniciou) { iniciou = true; carregar(); setInterval(() => { if (document.visibilityState === "visible" && !$("#crModal")) carregar(); }, 60000); } }
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { iniciou = false; const el = $("#efCorridas"); if (el) el.remove(); } else setTimeout(talvez, 800); });
const obs = new MutationObserver(talvez); obs.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["hidden"] });
talvez();
})();
