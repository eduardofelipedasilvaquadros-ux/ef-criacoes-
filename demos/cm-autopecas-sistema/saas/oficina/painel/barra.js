/* =========================================================
   Barra de baixo no celular (painel da oficina, igual à da barbearia)
   Início · Balcão · Venda · Caixa · Mais, com os números vermelhos
   de pendências em cima dos ícones. Ela só aperta os mesmos botões do
   menu lateral (que continua existindo no computador), então nada muda
   na lógica das telas.
   ========================================================= */
(function () {
  "use strict";
  const PRINC = ["inicio", "balcao", "catalogo", "caixa"];
  const CURTO = { balcao: "Balcão", catalogo: "Venda" };
  const ICONE_MAIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
  let barra = null;

  function navs() { return Array.from(document.querySelectorAll("#telaApp aside .nav[data-v]")); }
  function visivel(b) { return b && !b.hidden && b.style.display !== "none"; }
  function rotulo(b) { return Array.from(b.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim(); }
  function badge(b) { const x = b.querySelector(".badge"); return x && !x.hidden && x.textContent.trim() ? x.textContent.trim() : ""; }

  function montar() {
    const app = document.getElementById("telaApp"); if (!app) return;
    if (!barra) {
      barra = document.createElement("nav"); barra.className = "barra-cel"; barra.setAttribute("aria-label", "Menu");
      app.appendChild(barra); document.body.classList.add("tem-barra-cel");
      // animação: um fundo desliza até o botão tocado (anima.js)
      if (window.EFA) window.EFA.marcador(barra, "button.on", { pilula: [54, 31], topo: 2 });
    }
    const todos = navs(), princ = PRINC.map(v => todos.find(b => b.dataset.v === v)).filter(visivel);
    const resto = todos.filter(b => !princ.includes(b) && visivel(b));
    const somaResto = resto.reduce((s, b) => s + (+badge(b) || 0), 0);
    const maisOn = resto.some(b => b.classList.contains("on"));
    barra.innerHTML = princ.map(b => {
      const n = badge(b), svg = b.querySelector("svg");
      return `<button data-ir="${b.dataset.v}" class="${b.classList.contains("on") ? "on" : ""}">${svg ? svg.outerHTML : ""}${n ? `<i>${n}</i>` : ""}<span>${CURTO[b.dataset.v] || rotulo(b)}</span></button>`;
    }).join("") + `<button data-mais class="${maisOn ? "on" : ""}">${ICONE_MAIS}${somaResto ? `<i>${somaResto}</i>` : ""}<span>Mais</span></button>`;
    barra.querySelectorAll("[data-ir]").forEach(x => x.onclick = () => { const b = todos.find(y => y.dataset.v === x.dataset.ir); b && b.click(); });
    barra.querySelector("[data-mais]").onclick = () => abrirMais(resto);
  }

  function abrirMais(resto) {
    fecharMais();
    const fundo = document.createElement("div"); fundo.className = "mais-fundo"; fundo.id = "maisCel";
    const trocar = document.getElementById("btnTrocarLoja"), cli = document.getElementById("lnkCliente");
    fundo.innerHTML = `<div class="mais-folha" role="dialog" aria-label="Mais opções"><span class="pega"></span>
      ${resto.map(b => { const n = badge(b), svg = b.querySelector("svg");
        return `<button data-ir="${b.dataset.v}">${svg ? svg.outerHTML : ""}<span>${rotulo(b)}</span>${n ? `<i>${n}</i>` : ""}</button>`; }).join("")}
      ${trocar && !trocar.hidden ? `<button data-trocar>${trocar.querySelector("svg") ? trocar.querySelector("svg").outerHTML : ""}<span>Trocar loja</span></button>` : ""}
      ${cli ? `<a href="${cli.href}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg><span>Abrir link do cliente</span></a>` : ""}
    </div>`;
    fundo.onclick = e => {
      const ir = e.target.closest("[data-ir]");
      if (ir) { const b = resto.find(y => y.dataset.v === ir.dataset.ir); fecharMais(); b && b.click(); return; }
      if (e.target.closest("[data-trocar]")) { fecharMais(); trocar.click(); return; }
      if (e.target === fundo || e.target.closest("a")) fecharMais();
    };
    document.body.appendChild(fundo);
  }
  function fecharMais() { const m = document.getElementById("maisCel"); m && m.remove(); }

  function iniciar() {
    const aside = document.querySelector("#telaApp aside"); if (!aside) return;
    let agendado = false;
    const refazer = () => { if (agendado) return; agendado = true; requestAnimationFrame(() => { agendado = false; montar(); }); };
    // números, botão ativo e telas extras (Clientes, Assinaturas...) que entram depois
    new MutationObserver(refazer).observe(aside, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
    montar();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
