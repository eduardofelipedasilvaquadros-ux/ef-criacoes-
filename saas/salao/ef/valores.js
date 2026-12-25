/* =========================================================
   Área da EF: valores de venda de UM cliente (mensalidade, adesão,
   desconto, adicionais, vencimento, observações) + histórico.
   Dados em ef_valores (só admin EF). Fala com ef_ver_valores e ef_salvar_valores.
   ========================================================= */
(function () {
"use strict";
const sb = BB.sb, U = BB.util, esc = U.esc, $ = s => document.querySelector(s);
const brl = v => U.brl(+v || 0);
const toast = t => { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4000); };
const num = s => { const n = parseFloat(String(s == null ? "" : s).replace(/\./g, "").replace(",", ".")); return isFinite(n) && n >= 0 ? n : 0; };
const idCliente = new URLSearchParams(location.search).get("id");
let cliente = null, adicionais = [], historico = [];

const mostrarErro = t => { $("#telaCarregando").hidden = true; $("#telaValores").hidden = true; $("#erroMsg").textContent = t; $("#telaErro").hidden = false; };
if (BB.configErro) { mostrarErro(BB.configErro); return; }
if (!idCliente) { mostrarErro("Abra pela lista de clientes."); return; }

const SIT = { lead: "Lead", demo: "Demo", teste: "Teste grátis", pagante: "Pagante", suspenso: "Suspenso", cancelado: "Cancelado" };

/* ---------- contas ---------- */
function somaAdic() { return adicionais.reduce((s, a) => s + (num(a.valor)), 0); }
function totais() {
  const base = num($("#vMens").value), desc = Math.min(num($("#vDesc").value), base), adic = somaAdic(), adesao = num($("#vAdesao").value);
  return { base, desc, adic, adesao, mes: base + adic - desc, prim: base + adic - desc + adesao };
}
function mostrarTotais() {
  const t = totais();
  $("#tBase").textContent = brl(t.base);
  $("#tAdic").textContent = brl(t.adic) + (adicionais.length ? " (" + adicionais.length + ")" : "");
  $("#tDesc").textContent = t.desc ? "− " + brl(t.desc) : brl(0);
  $("#tMes").textContent = brl(t.mes) + " /mês";
  $("#tPrim").textContent = brl(t.prim);
}
function desenharAdic() {
  $("#vAdic").innerHTML = adicionais.map((a, i) => `<div class="val-adic-linha">
      <input data-k="nome" data-i="${i}" value="${esc(a.nome)}" placeholder="Nome do adicional" aria-label="Nome do adicional">
      <input data-k="valor" data-i="${i}" value="${a.valor ? String(a.valor).replace(".", ",") : ""}" inputmode="decimal" placeholder="0,00" aria-label="Valor por mês">
      <button class="btn mini ghost" data-rm="${i}" title="Remover">✕</button></div>`).join("")
    || `<p class="muted val-ajuda" style="margin:0">Nenhum adicional. Cliente só com a mensalidade base.</p>`;
  mostrarTotais();
}
$("#vAdic").addEventListener("input", e => { const i = +e.target.dataset.i; if (!(i >= 0) || !e.target.dataset.k) return;
  adicionais[i][e.target.dataset.k] = e.target.dataset.k === "valor" ? num(e.target.value) : e.target.value; mostrarTotais(); });
$("#vAdic").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; adicionais.splice(+b.dataset.rm, 1); desenharAdic(); });
document.querySelectorAll("[data-add]").forEach(b => b.onclick = () => {
  adicionais.push({ nome: b.dataset.add, valor: +b.dataset.valor || 0, obs: "" }); desenharAdic();
  const campos = document.querySelectorAll("#vAdic input[data-k=nome]"); const ult = campos[campos.length - 1];
  if (ult && !ult.value) ult.focus();
});
["#vMens", "#vDesc", "#vAdesao"].forEach(s => $(s).addEventListener("input", mostrarTotais));

function preencher(d) {
  const v = d.valores || {};
  cliente = d.cliente;
  $("#tit").textContent = cliente.nome;
  $("#vMens").value = v.mensalidade ? String(v.mensalidade).replace(".", ",") : "";
  $("#vAdesao").value = v.adesao ? String(v.adesao).replace(".", ",") : "";
  $("#vDesc").value = v.desconto ? String(v.desconto).replace(".", ",") : "";
  $("#vDescMot").value = v.desconto_motivo || "";
  $("#vDia").value = v.dia_vencimento || "";
  $("#vObs").value = v.obs || "";
  adicionais = Array.isArray(v.adicionais) ? v.adicionais.map(a => ({ nome: a.nome || "", valor: +a.valor || 0, obs: a.obs || "" })) : [];
  historico = d.historico || [];
  desenharAdic();
  $("#tTeste").textContent = (cliente.vencimento ? (cliente.situacao === "teste" ? "Teste grátis até " : "Vence em ") + U.dataCurta(cliente.vencimento) + " · " : "") + (SIT[cliente.situacao] || cliente.situacao);
  $("#vStatus").textContent = v.atualizado_em ? "Último ajuste: " + U.dataCurta(v.atualizado_em.slice(0, 10)) + (v.atualizado_por ? " por " + v.atualizado_por : "") : "Ainda sem valores cadastrados.";
  desenharHistorico();
}
const campoTexto = (c, k) => c && c[k] != null && c[k] !== "" ? String(c[k]) : "—";
function desenharHistorico() {
  $("#vHist").innerHTML = historico.map(h => {
    const a = h.antes || {}, d = h.depois || {}, linhas = [];
    if (+a.mensalidade !== +d.mensalidade) linhas.push(`mensalidade ${brl(a.mensalidade)} → <b>${brl(d.mensalidade)}</b>`);
    if (+a.adesao !== +d.adesao) linhas.push(`adesão ${brl(a.adesao)} → <b>${brl(d.adesao)}</b>`);
    if (+a.desconto !== +d.desconto) linhas.push(`desconto ${brl(a.desconto)} → <b>${brl(d.desconto)}</b>`);
    if (JSON.stringify(a.adicionais || []) !== JSON.stringify(d.adicionais || [])) linhas.push(`adicionais: ${(d.adicionais || []).length} item(ns)`);
    if (a.dia_vencimento !== d.dia_vencimento) linhas.push(`dia de vencimento ${campoTexto(a, "dia_vencimento")} → <b>${campoTexto(d, "dia_vencimento")}</b>`);
    if ((a.obs || "") !== (d.obs || "")) linhas.push("observações");
    if ((a.desconto_motivo || "") !== (d.desconto_motivo || "")) linhas.push("motivo do desconto");
    const quando = new Date(h.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
    return `<tr><td style="white-space:nowrap">${esc(quando)}</td><td>${esc(h.por || "—")}</td><td style="font-size:13.5px">${linhas.join("<br>") || "—"}</td></tr>`;
  }).join("") || `<tr><td colspan="3" class="livre">Nenhuma alteração ainda.</td></tr>`;
}

/* ---------- entrada e salvar ---------- */
async function abrir() {
  const { data: s } = await sb.auth.getSession();
  if (!s || !s.session) { location.replace("index.html"); return; }
  const { data, error } = await sb.rpc("ef_ver_valores", { p_id: idCliente });
  if (error || !data) { mostrarErro(/SEM_PERMISSAO/.test(error && error.message || "") ? "Esta conta não é administradora da EF." : "Não achei este cliente. " + (error ? BB.erroAmigavel(error) : "")); return; }
  $("#quem").textContent = s.session.user.email;
  preencher(data);
  $("#telaCarregando").hidden = true; $("#telaValores").hidden = false;
}
$("#vSalvar").onclick = async () => {
  const bt = $("#vSalvar"), dia = parseInt($("#vDia").value, 10);
  if ($("#vDia").value && !(dia >= 1 && dia <= 28)) { toast("Dia de vencimento: escolha entre 1 e 28."); return; }
  const adic = adicionais.filter(a => (a.nome || "").trim() || a.valor).map(a => ({ nome: (a.nome || "Adicional").trim(), valor: num(a.valor), obs: a.obs || "" }));
  const t = totais();
  if (t.desc > t.base) { toast("O desconto não pode ser maior que a mensalidade."); return; }
  bt.disabled = true;
  const { data, error } = await sb.rpc("ef_salvar_valores", { p_id: idCliente, p: {
    mensalidade: t.base, adesao: t.adesao, desconto: t.desc, desconto_motivo: $("#vDescMot").value.trim(),
    adicionais: adic, dia_vencimento: $("#vDia").value ? dia : "", obs: $("#vObs").value.trim() } });
  bt.disabled = false;
  if (error) { toast(/DESCONTO_MAIOR/.test(error.message || "") ? "O desconto não pode ser maior que a mensalidade." : BB.erroAmigavel(error)); return; }
  const { data: d2 } = await sb.rpc("ef_ver_valores", { p_id: idCliente });
  if (d2) preencher(d2);
  toast("Valores salvos. Total: " + brl(t.mes) + " por mês.");
};
abrir().catch(e => { console.error(e); mostrarErro("Algo deu errado ao abrir. Tente de novo."); });
})();
