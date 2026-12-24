/* =========================================================
   Fenrir Digital · Animações dos apps (window.EFA)
   Sem biblioteca: só CSS e a Web Animations API do navegador.
   Quem ligou "reduzir movimento" vê tudo no lugar, sem movimento.

   1 EFA.feito(titulo, sub)        check que se desenha (caixa)
     [data-conta] + data-v          número que vai contando até o valor novo
   2 [data-prog] + data-p           barra de progresso que avança (OS)
     .linha.efa-segs + data-n       pedaços que enchem um depois do outro (link do cliente)
   3 EFA.aprovado(titulo, sub)      tela cheia: círculo, check e texto
   4 [data-k] dentro de EFA.observar(main)   itens entram, mudam de lugar e saem animados
     EFA.sair(el)                   item encolhe antes de ser apagado
   5 EFA.marcador(container, sel)   fundo que desliza até a aba ativa
   6 esqueleto de carregamento (no HTML, classe .sk do tema)
   7 botões afundam de leve ao tocar (automático)
   8 EFA.toast(texto, ms)           aviso que sobe de baixo e some suave
   ========================================================= */
(function () {
  "use strict";
  const mq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const reduz = () => mq.matches;
  const brl = v => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  const SVG_CHECK = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="fundo" cx="60" cy="60" r="46"/><circle class="c" cx="60" cy="60" r="48"/><path class="v" d="M39 62l15 15 28-31"/></svg>';

  /* ---------- 8 · avisos ---------- */
  function toast(t, ms) {
    document.querySelectorAll(".toast").forEach(x => x.remove());
    const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = t;
    document.body.appendChild(d);
    setTimeout(() => { d.classList.add("sai"); setTimeout(() => d.remove(), reduz() ? 0 : 240); }, ms || 4000);
    return d;
  }

  /* ---------- 1 · check do caixa ---------- */
  function feito(titulo, sub) {
    document.querySelectorAll(".efa-feito").forEach(x => x.remove());
    const d = document.createElement("div"); d.className = "efa-feito efa-check"; d.setAttribute("role", "status");
    d.innerHTML = SVG_CHECK + '<div class="txt"><b></b><span></span></div>';
    d.querySelector("b").textContent = titulo || "Pronto";
    const s = d.querySelector(".txt span"); if (sub) s.textContent = sub; else s.remove();
    document.body.appendChild(d);
    setTimeout(() => { d.classList.add("sai"); setTimeout(() => d.remove(), 260); }, 1500);
    return d;
  }

  /* ---------- 3 · orçamento aprovado (link do cliente) ---------- */
  function aprovado(titulo, sub) {
    return new Promise(fim => {
      document.querySelectorAll(".efa-aprovado").forEach(x => x.remove());
      const d = document.createElement("div"); d.className = "efa-aprovado efa-check"; d.setAttribute("role", "status");
      d.innerHTML = "<div>" + SVG_CHECK + '<div class="txt"><b></b><span></span></div></div>';
      d.querySelector("b").textContent = titulo || "Orçamento aprovado";
      const s = d.querySelector(".txt span"); if (sub) s.textContent = sub; else s.remove();
      let saiu = false;
      const sair = () => { if (saiu) return; saiu = true; d.classList.add("sai"); setTimeout(() => { d.remove(); fim(); }, reduz() ? 0 : 340); };
      d.onclick = sair;
      document.body.appendChild(d);
      setTimeout(sair, 2400);
    });
  }

  /* ---------- 1 · números que contam ---------- */
  const valores = {};
  function contar(raiz) {
    (raiz || document).querySelectorAll("[data-conta]").forEach(el => {
      const k = el.dataset.conta, v = +el.dataset.v || 0, antes = valores[k] == null ? 0 : valores[k], final = el.textContent;
      valores[k] = v;
      if (Math.abs(antes - v) < 0.005 || reduz()) return;   // na 1ª vez conta a partir do zero
      const fmt = el.dataset.fmt === "n" ? (x => String(Math.round(x))) : brl;
      const pre = el.dataset.pre || "", t0 = performance.now(), dur = 900;
      const passo = agora => {
        if (!el.isConnected) return;
        const p = Math.min(1, (agora - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        if (p < 1) { el.textContent = pre + fmt(antes + (v - antes) * e); requestAnimationFrame(passo); }
        else el.textContent = final;   // termina no texto original, igual ao do app
      };
      el.textContent = pre + fmt(antes);
      requestAnimationFrame(passo);
      el.animate && el.animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 500, delay: dur - 200, easing: EASE });
    });
  }

  /* ---------- 2 · barra de progresso ---------- */
  const progs = {};
  function progresso(raiz) {
    (raiz || document).querySelectorAll("[data-prog]").forEach(el => {
      const k = el.dataset.prog, i = el.querySelector("i"); if (!i) return;
      if (el.classList.contains("efa-segs")) return segmentos(el, k);
      const p = Math.max(0, Math.min(1, +el.dataset.p || 0)), antes = progs[k] == null ? 0 : progs[k];
      progs[k] = p;
      if (reduz() || antes === p) { i.style.width = (p * 100) + "%"; return; }
      i.style.transition = "none"; i.style.width = (antes * 100) + "%";
      void i.offsetWidth;   // aplica a largura antiga antes de animar
      i.style.transition = ""; requestAnimationFrame(() => { i.style.width = (p * 100) + "%"; });
    });
  }
  function segmentos(el, k) {
    const n = +el.dataset.n || 0, antes = progs[k] == null ? 0 : progs[k], segs = el.querySelectorAll("i");
    progs[k] = n;
    segs.forEach((s, idx) => { s.style.setProperty("--d", "0s"); s.classList.toggle("cheio", idx < Math.min(antes, n)); });
    if (reduz()) { segs.forEach((s, idx) => s.classList.toggle("cheio", idx < n)); return; }
    void el.offsetWidth;
    requestAnimationFrame(() => segs.forEach((s, idx) => {
      if (idx >= antes && idx < n) s.style.setProperty("--d", ((idx - antes) * 0.16 + 0.1) + "s");
      s.classList.toggle("cheio", idx < n);
    }));
  }

  /* ---------- 4 · listas que entram, mudam de lugar e saem ---------- */
  function caixaPagina(el) { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }
  function observar(main, chaveTela) {
    if (!main || main._efa) return; main._efa = true;
    let tela = null, mapa = new Map();
    const foto = () => {
      mapa = new Map();
      main.querySelectorAll("[data-k]").forEach(el => { if (el.offsetParent !== null) mapa.set(el.dataset.k, { el, box: caixaPagina(el) }); });
    };
    const depois = removidos => {
      const t = chaveTela ? chaveTela() : "";
      const novaTela = t !== tela || mapa.size === 0; tela = t;
      contar(main); progresso(main);
      const atuais = Array.from(main.querySelectorAll("[data-k]")).filter(el => el.offsetParent !== null);
      if (reduz()) { foto(); return; }
      if (novaTela) {
        atuais.slice(0, 14).forEach((el, n) => el.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }],
          { duration: 260, delay: n * 28, easing: EASE, fill: "backwards" }));
        foto(); return;
      }
      const vistos = new Set();
      atuais.forEach(el => {
        const k = el.dataset.k, velho = mapa.get(k); vistos.add(k);
        if (!velho) { el.classList.add(el.classList.contains("novo") ? "efa-novo" : "efa-entra"); return; }
        const b = caixaPagina(el), dx = velho.box.x - b.x, dy = velho.box.y - b.y;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) el.animate([{ translate: dx + "px " + dy + "px" }, { translate: "0 0" }], { duration: 380, easing: EASE });
      });
      // os que sumiram: uma cópia encolhe no lugar onde estavam
      mapa.forEach((v, k) => {
        if (vistos.has(k) || v.el.tagName === "TR") return;
        const g = v.el.cloneNode(true); g.classList.add("efa-fantasma"); g.removeAttribute("data-k"); g.setAttribute("aria-hidden", "true");
        Object.assign(g.style, { left: v.box.x + "px", top: v.box.y + "px", width: v.box.w + "px", height: v.box.h + "px" });
        document.body.appendChild(g);
        g.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .94 }], { duration: 220, easing: "ease-in", fill: "forwards" }).onfinish = () => g.remove();
      });
      foto();
    };
    new MutationObserver(ms => { if (ms.some(m => m.type === "childList" && m.target === main)) depois(); })
      .observe(main, { childList: true });
    depois();
  }
  // item que vai ser apagado: encolhe e só então a tela redesenha
  function sair(el) {
    if (!el || reduz() || !el.animate) return Promise.resolve();
    const a = el.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "24px 0" }], { duration: 220, easing: "ease-in", fill: "forwards" });
    return new Promise(r => { a.onfinish = r; setTimeout(r, 400); });
  }

  /* ---------- 5 · marcador da aba ativa ---------- */
  function marcador(cont, sel, opts) {
    if (!cont) return;
    opts = opts || {};
    cont.classList.add("efa-com-marca");
    let m = cont._efaMarca;
    if (!m) { m = document.createElement("span"); m.className = "efa-marca"; cont._efaMarca = m; }
    const posicionar = () => {
      if (m.parentNode !== cont) cont.insertBefore(m, cont.firstChild);
      const alvo = cont.querySelector(sel);
      if (!alvo || !alvo.offsetWidth) { if (m.style.opacity !== "0") m.style.opacity = "0"; cont._efaPos = null; return; }
      let l = alvo.offsetLeft, t = alvo.offsetTop, w = alvo.offsetWidth, h = alvo.offsetHeight;
      if (opts.pilula) { const pw = opts.pilula[0], ph = opts.pilula[1]; l = l + (w - pw) / 2; t = t + (opts.topo || 4); w = pw; h = ph; }
      const novo = l + "|" + t + "|" + w + "|" + h;
      if (novo === cont._efaPos) return;
      const primeira = !cont._efaPos; cont._efaPos = novo;
      m.classList.toggle("sem-anim", primeira || reduz());
      Object.assign(m.style, { left: l + "px", top: t + "px", width: w + "px", height: h + "px", opacity: "1" });
    };
    if (!cont._efaObs) {
      let ag = false;
      const pedir = () => { if (ag) return; ag = true; requestAnimationFrame(() => { ag = false; posicionar(); }); };
      cont._efaObs = new MutationObserver(pedir);
      cont._efaObs.observe(cont, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] });
      if (window.ResizeObserver) new ResizeObserver(pedir).observe(cont);
      cont._efaPedir = pedir;
    }
    posicionar();
  }

  /* ---------- 7 · botões afundam ao tocar ---------- */
  const TOCAVEIS = ".btn,aside button.nav,.barra-cel button,.etapas button,.formas button,.seg button,.chip,.mais-folha button";
  function afundar(e) {
    if (reduz()) return;
    const b = e.target.closest && e.target.closest(TOCAVEIS); if (!b || b.disabled || !b.animate) return;
    const a = b.animate([{ scale: 1 }, { scale: .955 }], { duration: 90, easing: "ease-out", fill: "forwards" });
    const soltar = () => {
      ["pointerup", "pointercancel", "pointerleave"].forEach(ev => b.removeEventListener(ev, soltar));
      b.animate([{ scale: .955 }, { scale: 1.015, offset: .6 }, { scale: 1 }], { duration: 220, easing: "ease-out" });
      a.cancel();
    };
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => b.addEventListener(ev, soltar));
  }
  document.addEventListener("pointerdown", afundar, { passive: true });

  /* menu lateral dos painéis: marcador automático */
  function iniciar() { document.querySelectorAll("#telaApp aside").forEach(a => marcador(a, "button.nav.on")); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();

  window.EFA = { reduz, toast, feito, aprovado, contar, progresso, observar, sair, marcador, brl };
})();
