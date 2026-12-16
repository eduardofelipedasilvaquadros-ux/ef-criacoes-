/* =========================================================
   Barra de baixo no celular (painel da oficina)
   Início · Balcão · [Dar baixa, botão laranja do meio] · Caixa · Mais
   Ela só aperta os mesmos botões do menu lateral (que continua no
   computador), então nada muda na lógica das telas.
   ========================================================= */
(function () {
  "use strict";
  const ESQ = ["inicio", "balcao"], DIR = ["caixa", "clientes"], MEIO = "baixa";
  const ICONE_MAIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
  const ICONE_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';
  const ICONE_SAIR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/></svg>';
  const CURTO = { balcao: "Balcão", recusados: "Recusados", clientes: "Clientes", pecas: "Peças", notas: "Notas fiscais", config: "Ajustes" };
  let barra = null;

  function navs() { return Array.from(document.querySelectorAll("#telaApp aside .nav[data-v]")); }
  function visivel(b) { return b && !b.hidden && b.style.display !== "none"; }
  function rotulo(b) { return CURTO[b.dataset.v] || Array.from(b.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim(); }
  function badge(b) { const x = b && b.querySelector(".badge"); return x && !x.hidden && x.textContent.trim() ? x.textContent.trim() : ""; }
  function svg(b) { const s = b.querySelector("svg"); return s ? s.outerHTML : ""; }

  function montar() {
    const app = document.getElementById("telaApp"); if (!app) return;
    if (!barra) {
      barra = document.createElement("nav"); barra.className = "barra-cel ofi-barra"; barra.setAttribute("aria-label", "Menu");
      app.appendChild(barra); document.body.classList.add("tem-barra-cel");
    }
    const todos = navs(), acha = v => todos.find(b => b.dataset.v === v);
    const meio = acha(MEIO);
    const esq = ESQ.map(acha).filter(visivel);
    // à direita: Caixa; se a oficina não tiver o Caixa ligado, entra Clientes
    const dir = [DIR.map(acha).find(visivel)].filter(Boolean);
    const princ = [...esq, meio, ...dir];
    const resto = todos.filter(b => !princ.includes(b) && visivel(b));
    const pend = resto.some(b => badge(b));
    const maisOn = resto.some(b => b.classList.contains("on"));
    const bt = b => { const n = badge(b); return `<button type="button" data-ir="${b.dataset.v}" class="${b.classList.contains("on") ? "on" : ""}" aria-label="${rotulo(b)}${n ? ", " + n : ""}">${svg(b)}${n ? `<i>${n}</i>` : ""}<span>${rotulo(b)}</span></button>`; };
    const nM = badge(meio);
    barra.innerHTML = esq.map(bt).join("") +
      (visivel(meio) ? `<div class="ofi-meio"><button type="button" data-ir="${MEIO}" class="ofi-fab ${meio.classList.contains("on") ? "on" : ""}" aria-label="Dar baixa${nM ? ", " + nM : ""}">${ICONE_OK}${nM ? `<i>${nM}</i>` : ""}</button><span>Dar baixa</span></div>` : "") +
      dir.map(bt).join("") +
      `<button type="button" data-mais class="${maisOn ? "on" : ""}" aria-label="Mais telas${pend ? ", tem pendência" : ""}">${ICONE_MAIS}${pend ? `<i class="ponto"></i>` : ""}<span>Mais</span></button>`;
    barra.querySelectorAll("[data-ir]").forEach(x => x.onclick = () => { fecharMais(); const b = acha(x.dataset.ir); b && b.click(); });
    barra.querySelector("[data-mais]").onclick = () => (document.getElementById("maisCel") ? fecharMais() : abrirMais(resto));
  }

  function abrirMais(resto) {
    fecharMais();
    const fundo = document.createElement("div"); fundo.className = "mais-fundo ofi-mais"; fundo.id = "maisCel";
    fundo.innerHTML = `<div class="mais-folha" role="dialog" aria-label="Outras telas"><span class="pega"></span><b class="ofi-mt">Outras telas</b>
      <div class="ofi-grade">${resto.map(b => { const n = badge(b);
        return `<button type="button" data-ir="${b.dataset.v}" class="${b.classList.contains("on") ? "on" : ""}">${svg(b)}<span>${rotulo(b)}</span>${n ? `<i>${n}</i>` : ""}</button>`; }).join("")}</div>
      ${window.efSair ? `<button type="button" class="ofi-sair" data-sair>${ICONE_SAIR}<span>Sair da conta</span></button>` : ""}
    </div>`;
    fundo.onclick = e => {
      const ir = e.target.closest("[data-ir]");
      if (ir) { const b = resto.find(y => y.dataset.v === ir.dataset.ir); fecharMais(); b && b.click(); return; }
      if (e.target.closest("[data-sair]")) { fecharMais(); if (confirm("Sair da conta?")) window.efSair(); return; }
      if (e.target === fundo) fecharMais();
    };
    document.body.appendChild(fundo);
    const m = barra && barra.querySelector("[data-mais]"); m && m.classList.add("on");
  }
  function fecharMais() { const m = document.getElementById("maisCel"); if (m) { m.remove(); montar(); } }

  function iniciar() {
    const aside = document.querySelector("#telaApp aside"); if (!aside) return;
    let agendado = false;
    const refazer = () => { if (agendado) return; agendado = true; requestAnimationFrame(() => { agendado = false; if (!document.getElementById("maisCel")) montar(); }); };
    new MutationObserver(refazer).observe(aside, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
    document.addEventListener("keydown", e => { if (e.key === "Escape") fecharMais(); });
    montar();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
