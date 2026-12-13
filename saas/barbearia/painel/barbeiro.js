/* =========================================================
   Tela do barbeiro (login do barbeiro, sql/041)
   Ele entra no mesmo painel com e-mail e senha e vê só:
   a agenda dele (hoje e os próximos 6 dias) e a comissão do dia e do mês.
   Os dados vêm da função painel_barbeiro(); o banco não deixa ele ler
   nenhuma outra tabela da loja.
   ========================================================= */
(function () {
  "use strict";
  const BB = window.BB; if (!BB) return;
  const U = BB.util, esc = U.esc, $ = s => document.querySelector(s);
  const NOME_ST = { aguardando_sinal: "Aguardando sinal", agendado: "Agendado", chegou: "Chegou", atendendo: "Em atendimento", concluido: "Concluído", falta: "Faltou" };
  let dados = null, dia = null, timer = null;

  function primeiro(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }
  function rotuloDia(d, hoje) {
    if (d === hoje) return "Hoje";
    if (d === U.addDias(hoje, 1)) return "Amanhã";
    const x = U.parse(d); return U.DIAS_C[x.getDay()] + " " + x.getDate();
  }
  function fimMin(a) { const [h, m] = a.hora.split(":").map(Number); return h * 60 + m + (a.duracao || 30); }

  function desenhar() {
    const el = $("#telaBarbeiro"); if (!el || !dados) return;
    const L = dados.loja || {}, B = dados.barbeiro || {}, c = dados.comissao || {}, hoje = dados.hoje;
    if (!dia || dia < hoje) dia = hoje;
    const dias = Array.from({ length: 7 }, (_, i) => U.addDias(hoje, i));
    const doDia = (dados.agenda || []).filter(a => a.data === dia);
    const n = d => (dados.agenda || []).filter(a => a.data === d && !["falta"].includes(a.status)).length;
    const agora = U.agoraMin(), logo = BB.urlArq(L.logo_url) || BB.urlArq(L.logo_arte_url);
    const comissaoLigada = B.comissao != null;
    el.innerHTML = `
      <header class="bb-topo">
        ${logo ? `<img src="${esc(logo)}" alt="">` : ""}
        <div><b>${esc(L.nome || "")}</b><small>Oi, ${esc(primeiro(B.nome))}</small></div>
        <button class="btn mini ghost" id="bbSair">Sair</button>
      </header>
      <section class="bb-kpis">
        ${comissaoLigada ? `
        <div class="kpi"><small>Comissão hoje</small><b>${U.brl(c.hoje)}</b><span>${c.atendimentos_hoje || 0} atendimento${c.atendimentos_hoje == 1 ? "" : "s"}</span></div>
        <div class="kpi"><small>Comissão no mês</small><b>${U.brl(c.mes)}</b><span>${c.atendimentos_mes || 0} atendimento${c.atendimentos_mes == 1 ? "" : "s"} · ${B.comissao}%</span></div>`
        : `
        <div class="kpi"><small>Atendimentos hoje</small><b>${c.atendimentos_hoje || 0}</b></div>
        <div class="kpi"><small>Atendimentos no mês</small><b>${c.atendimentos_mes || 0}</b></div>`}
      </section>
      <nav class="bb-dias">${dias.map(d => `<button class="bb-chip ${d === dia ? "on" : ""}" data-dia="${d}">${rotuloDia(d, hoje)}${n(d) ? `<i>${n(d)}</i>` : ""}</button>`).join("")}</nav>
      <h2 class="bb-tit">${esc(U.dataLonga(dia))}</h2>
      <div class="bb-lista">${doDia.length ? doDia.map(a => {
        const passou = dia === hoje && fimMin(a) < agora && !["chegou", "atendendo"].includes(a.status);
        const prods = (a.produtos || []).map(i => i.qtd + "x " + i.nome).join(", ");
        return `<div class="bb-at ${passou ? "passou" : ""} st-${esc(a.status)}"><span class="h">${esc(a.hora)}</span>
          <div class="tx"><b>${esc(primeiro(a.cliente))}</b><span>${esc(a.servico || "")}${prods ? " · " + esc(prods) : ""}</span></div>
          <span class="st">${esc(NOME_ST[a.status] || a.status)}</span></div>`;
      }).join("") : `<div class="livre">Nenhum horário marcado com você neste dia.</div>`}</div>
      <p class="muted bb-pe">Atualiza sozinho a cada minuto. A comissão conta os serviços já fechados no caixa.</p>
      ${window.EFEntrarRosto ? `<div class="card bb-rosto" id="cardRosto" style="margin:16px 0 24px"></div>` : ""}`;
    if (window.EFEntrarRosto) EFEntrarRosto.montar($("#cardRosto"));
    el.querySelectorAll("[data-dia]").forEach(b => b.onclick = () => { dia = b.dataset.dia; desenhar(); });
    $("#bbSair").onclick = () => { parar(); BB.sb.auth.signOut(); };
  }

  async function atualizar() {
    try { const r = await BB.painelBarbeiro(dados && dados.loja && dados.loja.id); if (r) { dados = r; desenhar(); } else { parar(); BB.sb.auth.signOut(); } }
    catch (e) { console.error(e); }
  }
  function parar() { if (timer) clearInterval(timer); timer = null; }

  window.EFBarbeiro = {
    abrir(r) {
      dados = r; dia = r.hoje;
      if (r.loja && r.loja.tema) BB.aplicarTema(r.loja.tema);
      document.title = (r.loja && r.loja.nome ? r.loja.nome + " · " : "") + "Minha agenda";
      desenhar(); parar();
      timer = setInterval(atualizar, 60000);
      document.addEventListener("visibilitychange", () => { if (!document.hidden && timer) atualizar(); });
    }
  };
})();
