/* =========================================================
   Barra de baixo no celular (painel da oficina)
   O botão grande do meio é sempre o Dar baixa; Início, Balcão e Caixa
   ficam nos lados, sempre no mesmo lugar, e o resto fica no Mais.
   A tela aberta fica marcada (no Mais, quando é uma tela de lá).
   Ela só aperta os mesmos botões do menu lateral (que continua no
   computador), então nada muda na lógica das telas.
   ========================================================= */
(function () {
  "use strict";
  const PRINC = ["inicio", "balcao", "baixa"], DIR = ["caixa", "clientes"], MEIO = "baixa";
  const ICONE_MAIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
  const ICONE_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';
  const ICONE_SAIR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/></svg>';
  const CURTO = { balcao: "Balcão", recusados: "Recusados", clientes: "Clientes", pecas: "Peças", notas: "Notas fiscais", config: "Ajustes" };
  let barra = null, ultimoMeio = "";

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
    // as 4 telas principais (sem o Caixa ligado, entra Clientes)
    const princ = [...PRINC.map(acha).filter(visivel), DIR.map(acha).find(visivel)].filter(Boolean);
    // o botão do meio é sempre o Dar baixa (sem ele, a primeira tela principal)
    const ativo = todos.find(b => visivel(b) && b.classList.contains("on"));
    const meio = visivel(acha(MEIO)) ? acha(MEIO) : princ[0];
    // os lados: as outras telas principais, sempre na mesma ordem (no máximo 3)
    const lados = princ.filter(b => b !== meio).slice(0, 3);
    // na gaveta Mais, a tela principal que ficou sem lugar (o Caixa) vem primeiro
    const sobra = todos.filter(b => b !== meio && !lados.includes(b) && visivel(b));
    const resto = [...sobra.filter(b => princ.includes(b)), ...sobra.filter(b => !princ.includes(b))];
    const pend = resto.some(b => badge(b));
    const naMais = !!ativo && ativo !== meio && !lados.includes(ativo);
    const bt = b => { const n = badge(b), on = b === ativo; return `<button type="button" data-ir="${b.dataset.v}"${on ? ' class="on" aria-current="page"' : ""} aria-label="${rotulo(b)}${n ? ", " + n : ""}">${svg(b)}${n ? `<i>${n}</i>` : ""}<span>${rotulo(b)}</span></button>`; };
    const nM = badge(meio), meioOn = meio === ativo, trocou = meioOn && ultimoMeio && ultimoMeio !== meio.dataset.v; ultimoMeio = ativo ? ativo.dataset.v : "";
    barra.innerHTML = lados.slice(0, 2).map(bt).join("") +
      `<div class="ofi-meio"><button type="button" data-ir="${meio.dataset.v}" class="ofi-fab${meioOn ? " on" : ""}${trocou ? " pop" : ""}" aria-label="${rotulo(meio)}${meioOn ? ", tela aberta" : ""}${nM ? ", " + nM : ""}"${meioOn ? ' aria-current="page"' : ""}>${meio.dataset.v === MEIO ? ICONE_OK : svg(meio)}${nM ? `<i>${nM}</i>` : ""}</button><span>${rotulo(meio)}</span></div>` +
      lados.slice(2).map(bt).join("") +
      `<button type="button" data-mais${naMais ? ' class="on"' : ""} aria-label="Mais telas${naMais ? ", " + rotulo(ativo) + " aberta" : ""}${pend ? ", tem pendência" : ""}">${ICONE_MAIS}${pend ? `<i class="ponto"></i>` : ""}<span>Mais</span></button>`;
    barra.querySelectorAll("[data-ir]").forEach(x => x.onclick = () => { fecharMais(); const b = acha(x.dataset.ir); b && b.click(); });
    barra.querySelector("[data-mais]").onclick = () => (document.getElementById("maisCel") ? fecharMais() : abrirMais(resto));
  }

  function abrirMais(resto) {
    fecharMais();
    const fundo = document.createElement("div"); fundo.className = "mais-fundo ofi-mais"; fundo.id = "maisCel";
    fundo.innerHTML = `<div class="mais-folha" role="dialog" aria-label="Outras telas"><span class="pega"></span><b class="ofi-mt">Outras telas</b>
      <div class="ofi-grade">${resto.map(b => { const n = badge(b);
        return `<button type="button" data-ir="${b.dataset.v}" class="${b.classList.contains("on") ? "on" : ""}">${svg(b)}<span>${rotulo(b)}</span>${n ? `<i>${n}</i>` : ""}</button>`; }).join("")}</div>
      <button type="button" class="fa-guia" data-guia><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.5M12 16.8h.01"/></svg>Guia do sistema</button>
      ${window.efSair ? `<button type="button" class="ofi-sair" data-sair>${ICONE_SAIR}<span>Sair da conta</span></button>` : ""}
    </div>`;
    fundo.onclick = e => {
      const ir = e.target.closest("[data-ir]");
      if (ir) { const b = resto.find(y => y.dataset.v === ir.dataset.ir); fecharMais(); b && b.click(); return; }
      if (e.target.closest("[data-guia]")) { setTimeout(fecharMais); return; } // o painel abre o guia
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
    // no computador, o Mais do topo abre as telas que não couberam na barra
    const mais = document.getElementById("faMais");
    if (mais) {
      const escondidas = () => navs().filter(b => visivel(b) && !b.offsetParent);
      const marcar = () => { const l = escondidas(), on = l.some(b => b.classList.contains("on")), pt = mais.querySelector(".ponto"), tem = l.some(badge);
        if (mais.classList.contains("on") !== on) mais.classList.toggle("on", on); if (pt.hidden === tem) pt.hidden = !tem; };
      mais.onclick = e => { e.stopPropagation(); document.getElementById("maisCel") ? fecharMais() : abrirMais(escondidas()); };
      // a barra do topo mostra o que couber ao lado da logo da loja; o resto fica no Mais
      const caber = () => {
        if (innerWidth <= 760 || !aside.offsetWidth) return;
        const nova = aside.querySelector(".fa-nova"), lim = () => aside.getBoundingClientRect().right - parseFloat(getComputedStyle(aside).paddingRight) + 1;
        const ordem = ["clientes", "pecas", "financeiro", "caixa", "baixa"].map(v => aside.querySelector(`.nav[data-v="${v}"]`)).filter(Boolean);
        ordem.forEach(b => b.classList.remove("fa-fora"));
        for (const b of ordem) { if (nova.getBoundingClientRect().right <= lim()) break; b.classList.add("fa-fora"); }
        marcar();
      };
      let largura = "";
      const medir = new ResizeObserver(() => { const l = [aside, ...aside.querySelectorAll(".marca, .nav .badge")].map(e => Math.round(e.offsetWidth)).join(); if (l !== largura) { largura = l; caber(); } });
      medir.observe(aside); const mc = aside.querySelector(".marca"); if (mc) medir.observe(mc);
      if (document.fonts) document.fonts.ready.then(caber);
      new MutationObserver(marcar).observe(aside, { subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
      addEventListener("resize", marcar); marcar();
    }
    // aba aberta sempre à vista quando a fila de abas rola para o lado
    const main = document.getElementById("main");
    if (main) new MutationObserver(() => main.querySelectorAll(".seg, .pfiltros, .fin-abas").forEach(l => {
      const on = l.querySelector(".on"); if (!on || l.scrollWidth <= l.clientWidth) return;
      const a = l.getBoundingClientRect(), b = on.getBoundingClientRect();
      if (b.right > a.right - 20 || b.left < a.left) l.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
    })).observe(main, { childList: true });
    montar();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
