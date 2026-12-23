/* =========================================================
   Céu: estrelas e Via Láctea desenhadas na nitidez da própria tela, uma vez só.
   Sem download de imagem. Só volta a desenhar se a tela mudar de tamanho ou de tema.
   No escuro é noite; no claro é o amanhecer, com as últimas estrelas em cima.
   Uma estrela cadente passa quando a pessoa troca de tela (nunca com "reduzir movimento").
   ========================================================= */
(function () {
  "use strict";
  const raiz = document.documentElement, quieto = matchMedia("(prefers-reduced-motion: reduce)");
  let cv, risco, chave = "", ultimo = 0;
  const sorte = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  function nuvem(w, h, semente) {   // ruído suave em baixa resolução: o brilho da Via Láctea
    const r = sorte(semente), s = new Float32Array(w * h); let amp = 1, tot = 0;
    for (let o = 0, n = 4; o < 5; o++, n *= 2) { const m = Math.ceil(n * h / w) + 2, g = Array.from({ length: (n + 2) * m }, r);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w * n, v = y / w * n, i = u | 0, j = v | 0, a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), k = j * (n + 2) + i;
        s[y * w + x] += amp * ((g[k] * (1 - p) + g[k + 1] * p) * (1 - q) + (g[k + n + 2] * (1 - p) + g[k + n + 3] * p) * q); } tot += amp; amp *= .55; }
    return s.map(v => v / tot);
  }
  function desenha() {
    if (raiz.dataset.fundo !== "ceu" || !cv || innerWidth < 2) return; const W = innerWidth, H = Math.max(innerHeight, screen.height && W < 900 ? Math.min(screen.height, 1000) : innerHeight), d = Math.min(devicePixelRatio || 1, 2.5), claro = raiz.dataset.modo === "claro", k = [W, H, d, claro].join(); if (k === chave) return; chave = k;
    cv.width = W * d; cv.height = H * d; cv.style.height = H + "px"; const x = cv.getContext("2d"), r = sorte(77), ang = -.62, L = Math.hypot(W, H);
    const faixa = (px, py) => { const a = px - W * .62, b = py - H * .42; return (a * Math.sin(-ang) + b * Math.cos(ang)) / L; };   // distância até o eixo da Via Láctea
    const nw = 220, nh = Math.max(90, Math.round(nw * H / W)), n1 = nuvem(nw, nh, 5), n2 = nuvem(nw, nh, 9), c = document.createElement("canvas"); c.width = nw; c.height = nh; const cx = c.getContext("2d"), im = cx.createImageData(nw, nh);
    for (let y = 0; y < nh; y++) for (let q = 0; q < nw; q++) { const i = y * nw + q, f = faixa(q / nw * W, y / nh * H) + (n2[i] - .5) * .16, g = Math.exp(-f * f / .011), po = Math.exp(-f * f / .0011) * Math.max(0, n1[i] * 2.6 - .95), v = Math.max(0, g * (.25 + n1[i] * 1.15) - po * .75);
      im.data[i * 4] = 178 + 60 * n2[i]; im.data[i * 4 + 1] = 200; im.data[i * 4 + 2] = 255 - 26 * n2[i]; im.data[i * 4 + 3] = v * (claro ? 58 : 70); }
    cx.putImageData(im, 0, 0); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, cv.width, cv.height); x.scale(d, d);
    const tons = ["255,255,255", "202,220,255", "255,232,205", "226,236,255"], alto = y => claro ? Math.pow(Math.max(0, 1 - y / (H * .72)), 1.4) : 1;
    const N = Math.round(W * H / 520);
    for (let i = 0; i < N; i++) { const px = r() * W, py = r() * H, f = faixa(px, py), dens = .34 + .66 * Math.exp(-f * f / .014), m = r(), t = tons[r() * 4 | 0], gr = Math.pow(m, 9); if (r() > dens) continue;
      const raio = .32 + m * .38 + gr * .75, a = (.16 + m * .42 + gr * .42) * alto(py); if (a < .03) continue; x.fillStyle = `rgba(${t},${a})`; x.beginPath(); x.arc(px, py, raio, 0, 7); x.fill();
      if (gr > .62) { const g = x.createRadialGradient(px, py, 0, px, py, raio * 7); g.addColorStop(0, `rgba(${t},${a * .5})`); g.addColorStop(.25, `rgba(${t},${a * .13})`); g.addColorStop(1, `rgba(${t},0)`); x.fillStyle = g; x.fillRect(px - 12, py - 12, 24, 24); } }
  }
  function cadente() {
    if (quieto.matches || raiz.dataset.fundo !== "ceu" || !risco || !risco.animate || performance.now() - ultimo < 6000) return; ultimo = performance.now();
    const x = innerWidth * (.35 + Math.random() * .5), y = innerHeight * (.04 + Math.random() * .2), v = Math.min(innerWidth * .4, 420);
    risco.style.left = x + "px"; risco.style.top = y + "px";
    risco.animate([{ transform: "rotate(152deg) translateX(0) scaleX(.1)", opacity: 0 }, { opacity: 1, offset: .25 }, { transform: `rotate(152deg) translateX(${v}px) scaleX(1)`, opacity: 0 }], { duration: 900, delay: 350, easing: "cubic-bezier(.3,.1,.5,1)" });
  }
  function monta() {
    const app = document.getElementById("telaApp"); if (!app) return;
    const caixa = document.createElement("div"); caixa.className = "ceu"; caixa.setAttribute("aria-hidden", "true"); cv = document.createElement("canvas"); risco = document.createElement("i"); caixa.append(cv, risco); app.insertBefore(caixa, app.firstChild);
    let tm = 0; const de = () => { clearTimeout(tm); tm = setTimeout(desenha, 120); }; desenha(); addEventListener("resize", de);
    new MutationObserver(de).observe(raiz, { attributes: true, attributeFilter: ["data-fundo", "data-modo"] });
    document.addEventListener("click", e => { if (e.target.closest && e.target.closest("aside .nav,nav.tabs button,.barra-cel button")) cadente(); });
  }
  const vai = () => (window.requestIdleCallback || setTimeout)(monta); document.readyState === "complete" ? vai() : addEventListener("load", vai);
})();
