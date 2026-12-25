/* =========================================================
   App do cliente › cartão do assinante (SaaS Fenrir Digital)
   Quem desenha a tela de entrada chama:
     EFAssinCli.cartao(assinatura, elemento, onde)   onde = "inicio" | "agendar"
   "assinatura" vem pronta do banco (_cliente_assinatura, sql/025).
   O banco é quem decide o preço do plano na hora de confirmar.
   ========================================================= */
(function () {
"use strict";
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = v => (+v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = s => { const [y, m, d] = String(s || "").slice(0, 10).split("-"); return d ? d + "/" + m : ""; };
const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const diasAte = s => Math.round((new Date(String(s).slice(0, 10) + "T12:00") - new Date(hoje() + "T12:00")) / 864e5);
const quando = s => { const n = diasAte(s); return n === 0 ? "hoje" : n === 1 ? "amanhã" : n > 1 ? "em " + n + " dias" : n === -1 ? "ontem" : "há " + (-n) + " dias"; };

const css = document.createElement("style");
css.textContent = `
.ac-card{border-radius:16px;padding:16px;margin:0 0 14px;border:1px solid var(--line);background:var(--card);text-align:left}
.ac-card.ok{background:linear-gradient(135deg,rgba(76,195,138,.16),var(--card) 70%);border-color:rgba(76,195,138,.45)}
.ac-card.warn{background:linear-gradient(135deg,rgba(232,176,75,.16),var(--card) 70%);border-color:rgba(232,176,75,.45)}
.ac-card.bad{background:linear-gradient(135deg,rgba(229,103,95,.16),var(--card) 70%);border-color:rgba(229,103,95,.45)}
.ac-pill{display:inline-block;font-size:12px;font-weight:700;border-radius:99px;padding:2px 10px;margin-bottom:6px}
.ac-card.ok .ac-pill{background:var(--ok);color:#04210f}.ac-card.warn .ac-pill{background:var(--warn);color:#2a1a00}
.ac-card.bad .ac-pill{background:var(--bad);color:#2a0007}.ac-card.mut .ac-pill{background:var(--line);color:var(--muted)}
.ac-tit{font-size:19px;font-weight:700;margin:0 0 2px}
.ac-sub{color:var(--muted);font-size:13.5px;margin:2px 0 0}
.ac-meter{height:8px;background:var(--line);border-radius:99px;overflow:hidden;margin:10px 0 4px}.ac-meter i{display:block;height:100%;background:var(--ok);border-radius:99px}
.ac-row{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--muted)}
.ac-pix{font-family:ui-monospace,Menlo,monospace;font-size:12px;background:var(--bg);border:1px dashed var(--line);border-radius:10px;padding:9px;margin-top:10px;overflow-wrap:anywhere;color:var(--text);max-height:4.6em;overflow:hidden}
.ac-bt{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}.ac-bt .btn{flex:1 1 140px;padding:12px;font-size:14.5px;border-radius:12px}
.ac-qr{display:flex;justify-content:center;margin-top:10px}.ac-qr svg{width:170px;height:170px;background:#fff;padding:8px;border-radius:10px}
.ac-ok{font-size:13.5px;margin-top:10px;color:var(--text)}
`;
document.head.appendChild(css);

function payloadPix(a) {
  if (!a.pix || !a.pix.chave) return "";
  try {
    if (window.EFPix && EFPix.payload)
      return EFPix.payload({ chave: a.pix.chave, tipo: a.pix.tipo, nome: a.pix.titular, cidade: a.pix.cidade, valor: +a.preco, txid: "ASSINATURA" });
  } catch (e) { console.warn(e); }
  return "";
}

function cartao(a, el, onde) {
  if (!el) return;
  if (!a) { el.innerHTML = ""; el.hidden = true; return; }
  el.hidden = false;
  const st = a.status, compacto = onde === "agendar";
  const cls = st === "apto" ? "ok" : st === "aviso" || st === "tolerancia" ? "warn" : st === "inapto" ? "bad" : "mut";
  const usoTxt = a.limite ? `${a.usos} de ${a.limite} cortes usados` : `${a.usos} corte${a.usos === 1 ? "" : "s"} neste mês · à vontade`;
  const meter = a.limite ? `<div class="ac-meter"><i style="width:${Math.min(100, a.usos / a.limite * 100)}%"></i></div>` : "";
  const acabou = a.limite && a.usos >= a.limite;
  let pill, tit, sub;
  if (st === "apto") { pill = a.cancelada ? "Em dia até " + dt(a.vence_em) : "Em dia"; tit = a.plano; sub = acabou ? "Seus cortes do plano acabaram neste mês. Os próximos saem com o preço normal." : a.cancelada ? "Assinatura cancelada: vale até " + dt(a.vence_em) + "." : "Próximo vencimento: " + dt(a.vence_em); }
  else if (st === "aviso") { pill = "Vence " + quando(a.vence_em); tit = a.plano + " · " + brl(a.preco); sub = "Pague até " + dt(a.vence_em) + " para continuar agendando pelo plano."; }
  else if (st === "tolerancia") { pill = "Venceu " + quando(a.vence_em); tit = a.plano + " · " + brl(a.preco); sub = "Você ainda agenda pelo plano até " + dt(a.tolerancia_ate) + ". Pague para não perder."; }
  else if (st === "inapto") { pill = "Assinatura vencida"; tit = a.plano + " · " + brl(a.preco); sub = a.vencido_bloqueia ? "Venceu em " + dt(a.vence_em) + ". Pague para voltar a agendar." : "Venceu em " + dt(a.vence_em) + ". Pague para usar o plano, ou agende pagando avulso."; }
  else { pill = "Assinatura pausada"; tit = a.plano; sub = "Fale com a barbearia para retomar."; }
  const precisaPagar = ["aviso", "tolerancia", "inapto"].includes(st) && !a.cancelada;
  const pix = precisaPagar && a.pix ? payloadPix(a) : "";
  let pagar = "";
  if (precisaPagar) {
    if (a.informado) pagar = `<div class="ac-ok">✓ Pagamento informado. A barbearia confere e libera em seguida.</div>`;
    else if (a.pix && !compacto) pagar = `
      <div class="ac-pix" id="acPixTxt">${esc(pix || a.pix.chave)}</div>
      <div class="ac-qr" id="acQr" hidden></div>
      <div class="ac-bt"><button class="btn prim" data-ac="copiar">${pix ? "Copiar Pix copia e cola" : "Copiar chave Pix"}</button>
      ${a.pode_informar ? `<button class="btn" data-ac="paguei">Já paguei</button>` : ""}</div>
      <div class="ac-sub">${pix ? "Valor " + brl(a.preco) + " para " + esc(a.pix.titular || "") : "Chave " + esc(a.pix.tipo || "") + " de " + esc(a.pix.titular || "") + " · valor " + brl(a.preco)}</div>`;
    else if (a.pix && compacto) pagar = `<div class="ac-bt"><button class="btn prim" data-ac="abrir">Pagar com Pix</button></div>`;
    else pagar = `<div class="ac-sub" style="margin-top:8px">Combine o pagamento com a barbearia.</div>`;
  }
  el.innerHTML = `<div class="ac-card ${cls}"><span class="ac-pill">${esc(pill)}</span>
    <div class="ac-tit">${esc(tit)}</div>
    ${st === "apto" || st === "aviso" || st === "tolerancia" ? meter + `<div class="ac-row"><span>${esc(usoTxt)}</span><span>${a.limite ? "" : ""}</span></div>` : ""}
    <div class="ac-sub">${esc(sub)}</div>${pagar}</div>`;
  const bt = n => el.querySelector(`[data-ac="${n}"]`);
  if (bt("copiar")) bt("copiar").onclick = async () => {
    const t = pix || a.pix.chave;
    try { await navigator.clipboard.writeText(t); bt("copiar").textContent = "Copiado ✓"; }
    catch (e) { const r = document.createRange(); r.selectNodeContents(el.querySelector("#acPixTxt")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); bt("copiar").textContent = "Selecionado: copie"; }
    // QR para pagar de outro aparelho
    const q = el.querySelector("#acQr");
    if (pix && q && q.hidden && window.EFPix && EFPix.qrSvg) { try { const svg = await EFPix.qrSvg(pix); if (svg) { q.innerHTML = svg; q.hidden = false; } } catch (e) {} }
  };
  if (bt("abrir")) bt("abrir").onclick = () => cartao(a, el, "inicio");
  if (bt("paguei")) bt("paguei").onclick = async () => {
    const b = bt("paguei"); b.disabled = true; b.textContent = "Enviando…";
    try {
      const { data, error } = await BB.sb.rpc("assinatura_informar_pix", { p_loja: BB.loja.id, p_telefone: a.telefone || "" });
      if (error) throw error;
      Object.assign(a, data || { informado: true }); cartao(a, el, onde);
    } catch (e) { console.error(e); b.disabled = false; b.textContent = "Já paguei"; alertar(e); }
  };
}
function alertar(e) {
  const m = String((e && e.message) || e || "");
  const t = m.includes("MUITAS") ? "Você já avisou algumas vezes hoje. A barbearia vai conferir." : m.includes("SEM_ASSINATURA") ? "Não achamos sua assinatura. Fale com a barbearia." : (window.BB && BB.erroAmigavel ? BB.erroAmigavel(e) : "Não deu certo. Tente de novo.");
  const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3800);
}
// serviço coberto pelo plano (para a lista de serviços mostrar "no plano")
function cobre(a, servicoId, data) {
  if (!a || !a.apto) return false;
  if (!(a.servicos || []).includes(servicoId)) return false;
  if (a.limite && a.usos >= a.limite) return false;
  if (data) { const dw = new Date(data + "T12:00").getDay(); if (!(a.dias_semana || [0, 1, 2, 3, 4, 5, 6]).includes(dw)) return false; if (data > String(a.tolerancia_ate)) return false; }
  return true;
}
window.EFAssinCli = { cartao, cobre };
})();
