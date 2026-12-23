/* =========================================================
   Vidro líquido e movimento da barbearia (painel e link do cliente)
   1 Placa de vidro na abertura do cliente: curva a foto na borda (WebGL).
     Desenha só quando algo muda; sem WebGL fica o vidro simples do CSS.
   2 Lente nas peças que flutuam (barra de baixo, janelas, avisos): curva o
     que passa atrás. Só no Chrome/Edge; no iPhone o CSS usa vidro fosco.
   3 Janela que cresce a partir do que foi tocado.
   4 Telas do painel que se formam ao trocar de item no menu.
   5 Luz que segue o ponteiro nos cartões (computador).
   Quem ligou "reduzir movimento" vê o vidro parado.
   ========================================================= */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), raiz = document.documentElement;
  const mq = matchMedia("(prefers-reduced-motion: reduce)"), quieto = () => mq.matches;
  const fraco = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.connection && navigator.connection.saveData);
  const MOLA = "cubic-bezier(.2,1.12,.32,1)";

  /* ---------- 1 · placa de vidro sobre a foto ---------- */
  const FS = `precision highp float;
uniform sampler2D uF,uB;uniform vec2 uR,uI,uPos,uL;uniform vec4 uQ;uniform vec3 uT;uniform float uD,uRaio,uP,uV,uZ,uTopo;
float cx(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec2 uv(vec2 p){float k=max(uR.x/uI.x,uR.y/uI.y);vec2 t=uI*k;p=(p-uR*vec2(.55,.35))/uZ+uR*vec2(.55,.35);return clamp((p-(uR-t)*uPos)/t,.002,.998);}
void main(){vec2 P=vec2(gl_FragCoord.x/uD,uR.y-gl_FragCoord.y/uD);vec2 b=uQ.zw*.5,c=P-uQ.xy-b;float d=cx(c,b,uRaio);
vec3 f=texture2D(uF,uv(P)).rgb;f*=1.-uTopo*.6*clamp(1.-P.y/(uR.y*.24),0.,1.);
float som=.34*exp(-max(cx(c-vec2(0.,12.),b-4.,uRaio),0.)/22.)*uP;f*=1.-som;
if(d<1.){vec2 e=vec2(.6,0.);vec2 n=vec2(cx(c+e.xy,b,uRaio)-cx(c-e.xy,b,uRaio),cx(c+e.yx,b,uRaio)-cx(c-e.yx,b,uRaio));n/=length(n)+1e-4;
float k=clamp(1.+d/(26.*(.4+.6*uP)),0.,1.),l=1.-sqrt(max(1.-k*k,0.));vec2 s=-n*l*74.*uP;
vec3 q=vec3(texture2D(uF,uv(P+s*.88)).r,texture2D(uF,uv(P+s)).g,texture2D(uF,uv(P+s*1.12)).b);
vec3 m=texture2D(uB,uv(P+s*.5)).rgb;q=mix(q*1.1,m*.92,smoothstep(.97,.35,k)*.86);q=mix(q,uT,mix(.16,.46,smoothstep(1.,.2,k)));
vec2 L=uL-P;float dl=length(L);L/=dl+1.;float a=dot(n,L);float fio=smoothstep(2.,.2,-d),br=pow(max(a,0.),2.)*.95+pow(max(-a,0.),4.)*.5+.2;
q+=vec3(1.,.98,.94)*(fio*br*.85+smoothstep(8.,1.,-d)*(1.-fio)*br*.13);q+=.09*exp(-dl*dl/30000.);
float v=(c.x+c.y*.5)/(b.x+b.y*.5);q+=.2*exp(-pow((v-uV)*4.,2.))*(.35+.65*k);
f=mix(f,q,smoothstep(.8,-.8,d)*uP);}
gl_FragColor=vec4(clamp(f,0.,1.),1.);}`;
  function placa() {
    const lam = $(".lamina"), capa = $(".c-capa"), topo = $(".topo-cine"); if (!lam || !capa || !topo || fraco) return;
    const cv = document.createElement("canvas"); cv.className = "gl-capa"; cv.setAttribute("aria-hidden", "true");
    const gl = cv.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" }); if (!gl) return;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(pr, x); };
    const pr = gl.createProgram(); sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"); sh(gl.FRAGMENT_SHADER, FS); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "a"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "a"), 2, gl.FLOAT, false, 0, 0);
    const onde = {}, u = (n, ...v) => { const l = onde[n] || (onde[n] = gl.getUniformLocation(pr, n)); gl["uniform" + v.length + "f"](l, ...v); };
    gl.uniform1i(gl.getUniformLocation(pr, "uF"), 0); gl.uniform1i(gl.getUniformLocation(pr, "uB"), 1);
    const tex = [gl.createTexture(), gl.createTexture()];
    const sobe = (i, img) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    let pronta = "", dim = [1, 1], cfg = "", pos = [.5, 0], tom = [0, 0, 0], ini = 0, ate = 0, rod = false, lx = 80, ly = 40, ax = 80, ay = 40, clara = false, raio = 34, varre = 0;
    const vendo = () => $("#cena").dataset.c === "inicio" && !document.hidden && scrollY < innerHeight;
    // foto, tema e modo podem trocar a qualquer hora (tempo real e prévia do painel)
    function arruma() {
      const css = getComputedStyle(raiz), k = [raiz.dataset.foto, raiz.dataset.modo, css.getPropertyValue("--n-bg"), innerWidth].join("|"); if (k === cfg) return; cfg = k;
      clara = raiz.dataset.modo === "claro"; const casa = clara ? topo : capa; if (cv.parentNode !== casa) casa.insertBefore(cv, casa.firstChild);
      const h = css.getPropertyValue("--n-bg").trim(); tom = /^#\w{6}$/.test(h) ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) : [.05, .05, .06];
      const cc = getComputedStyle(capa); pos = clara ? [.5, 0] : cc.backgroundPosition.split(",")[0].split(" ").map(v => (parseFloat(v) || 0) / 100);
      raio = parseFloat(getComputedStyle(lam).borderTopLeftRadius) || 34;
      const url = (cc.backgroundImage.match(/url\("?([^")]+)/) || [])[1]; if (!url || url === pronta) return acorda(200);
      const img = new Image(); img.onload = () => {
        const p = document.createElement("canvas"); p.width = 28; p.height = 41; const x = p.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, 28, 41);
        try { sobe(0, img); sobe(1, p); } catch (e) { return; }
        dim = [img.naturalWidth, img.naturalHeight]; if (!pronta) { ini = varre = performance.now(); } pronta = url; raiz.classList.add("vidro-gl"); acorda(2600);
      }; img.src = url;
    }
    function quadro(t) {
      const r = cv.getBoundingClientRect(), w = cv.offsetWidth, h = cv.offsetHeight; if (!w || !h || !pronta) return;
      const d = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const q = lam.getBoundingClientRect(), par = quieto(), es = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
      lx += (ax - lx) * .14; ly += (ay - ly) * .14;
      gl.viewport(0, 0, W, H); u("uR", w, h); u("uD", d); u("uI", ...dim); u("uPos", ...pos); u("uQ", q.left - r.left, q.top - r.top, q.width, q.height); u("uRaio", raio); u("uT", ...tom);
      u("uP", par ? 1 : es((t - ini) / 1100)); u("uZ", par ? 1 : 1.07 - .07 * es((t - ini) / 2400)); u("uTopo", clara ? 1 : 0);
      const v = (t - varre - 250) / 1500; u("uV", !par && v > 0 && v < 1 ? -1.7 + 3.4 * v : -9); u("uL", lx, ly); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const laco = t => { if (!vendo()) { rod = false; return; } quadro(t); if (t < ate || Math.abs(ax - lx) + Math.abs(ay - ly) > 1) requestAnimationFrame(laco); else rod = false; };
    function acorda(ms) { ate = Math.max(ate, performance.now() + ms); if (!rod) { rod = true; requestAnimationFrame(laco); } }
    const luz = e => { if (quieto() || !vendo()) return; const r = cv.getBoundingClientRect(); ax = e.clientX - r.left; ay = e.clientY - r.top; acorda(500); };
    addEventListener("pointermove", e => { if (e.pointerType !== "touch") luz(e); }, { passive: true }); addEventListener("pointerdown", luz, { passive: true });
    addEventListener("scroll", () => acorda(120), { passive: true }); addEventListener("resize", () => { cfg = ""; arruma(); acorda(200); });
    document.addEventListener("visibilitychange", () => acorda(200));
    new MutationObserver(() => { arruma(); acorda(200); }).observe(raiz, { attributes: true, attributeFilter: ["data-foto", "data-modo", "style", "data-tema"] });
    new MutationObserver(() => acorda(900)).observe($("#cena"), { attributes: true, attributeFilter: ["data-c"] });
    if (window.ResizeObserver) new ResizeObserver(() => acorda(200)).observe(lam);
    setInterval(() => { if (vendo() && !quieto() && pronta) { varre = performance.now(); acorda(1900); } }, 9000);   // um brilho de tempos em tempos
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); raiz.classList.remove("vidro-gl"); cv.remove(); pronta = ""; });
    arruma();
  }

  /* ---------- 2 · lente nas peças que flutuam ---------- */
  const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent), lentes = !!chrome && +chrome[1] >= 113 && !fraco && !/iPhone|iPad/.test(navigator.userAgent);
  let defs = null, nl = 0; const feitas = new Map();   // peças do mesmo tamanho dividem a mesma lente
  function desenhaLente(w, h, raio, forca, fosco) {
    const chave = [w, h, raio, forca, fosco].join("x"); if (feitas.has(chave)) return feitas.get(chave);
    if (feitas.size > 70) feitas.forEach((v, k) => { if (!document.querySelector(`[data-lente="${v}"]`)) { const x = document.getElementById(v); if (x) x.remove(); feitas.delete(k); } });
    if (!defs) { defs = document.createElementNS("http://www.w3.org/2000/svg", "svg"); defs.setAttribute("width", 0); defs.setAttribute("height", 0); defs.style.position = "absolute"; defs.setAttribute("aria-hidden", "true"); document.body.appendChild(defs); }
    const id = "lente" + (++nl), e = 2, W = Math.ceil(w / e), H = Math.ceil(h / e), r = Math.min(raio, w / 2, h / 2) / e, B = Math.min(26, h / 2.4) / e;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"), im = x.createImageData(W, H), p = im.data;
    for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 4) {
      const px = i + .5 - W / 2, py = j + .5 - H / 2, qx = Math.abs(px) - W / 2 + r, qy = Math.abs(py) - H / 2 + r, mx = Math.max(qx, 0), my = Math.max(qy, 0), l = Math.hypot(mx, my);
      const d = l + Math.min(Math.max(qx, qy), 0) - r, k = Math.min(1, Math.max(0, 1 + d / B)); let nx = 0, ny = 0;
      if (l > 0) { nx = mx / l * Math.sign(px); ny = my / l * Math.sign(py); } else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const f = (1 - Math.sqrt(1 - k * k)) * 127; p[o] = 128 - nx * f; p[o + 1] = 128 - ny * f; p[o + 2] = 128; p[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    defs.insertAdjacentHTML("beforeend", `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${fosco ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${fosco}" result="b"/>` : ""}<feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="${fosco ? "b" : "SourceGraphic"}" in2="m" scale="${forca}" xChannelSelector="R" yChannelSelector="G"/></filter>`);
    feitas.set(chave, id); return id;
  }
  const veste = (el, id) => { el.dataset.lente = id; el.style.backdropFilter = `url(#${id}) saturate(1.5)`; el.classList.add("com-lente"); };
  function lente(el, forca, fosco) {
    if (!lentes || !el || el._lente) return; el._lente = true; let tam = "", tm = 0;
    const faz = () => {
      if (!el.isConnected || el._leve) { if (ro) ro.disconnect(); return; }
      const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h || tam === w + "x" + h) return; tam = w + "x" + h;
      if (w * h > 620000) { el.style.backdropFilter = ""; return; }   // cartão muito comprido: só o vidro do CSS
      veste(el, desenhaLente(w, h, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 30, forca || 70, fosco == null ? 3.5 : fosco));
    };
    const ro = window.ResizeObserver ? new ResizeObserver(() => { clearTimeout(tm); tm = setTimeout(faz, tam ? 90 : 0); }) : null; if (ro) ro.observe(el); else faz();
  }

  /* ---------- 3 · a janela cresce de onde foi tocada ---------- */
  let toque = null;
  document.addEventListener("pointerdown", e => { const a = e.target.closest && e.target.closest("button,a,.card,tr,.at"); toque = a ? { r: a.getBoundingClientRect(), t: performance.now() } : null; }, { capture: true, passive: true });
  function cresce(j) {
    if (quieto() || !j.animate) return; j.style.animation = "none";
    const r = j.getBoundingClientRect(), o = toque && performance.now() - toque.t < 900 ? toque.r : null; if (!r.width) return;
    const de = o ? `translate(${o.left + o.width / 2 - r.left - r.width / 2}px,${o.top + o.height / 2 - r.top - r.height / 2}px) scale(${Math.max(.12, Math.min(1, o.width / r.width))},${Math.max(.08, Math.min(1, o.height / r.height))})` : "translateY(40px) scale(.94)";
    j.animate([{ transform: de, opacity: 0 }, { opacity: 1, offset: .16 }, { transform: "none", opacity: 1 }], { duration: 640, easing: MOLA });
    Array.from(j.children).forEach((x, i) => x.animate && x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 170 + Math.min(i, 6) * 35, fill: "backwards" }));
  }
  function chegou(n) {
    if (n.nodeType !== 1) return;
    const j = n.matches(".modal-bg") ? n.querySelector(".modal") : null; if (j) { cresce(j); lente(j, 60); }
    if (n.matches(".toast,.efa-feito")) lente(n, 50);
    const f = n.matches(".mais-fundo") ? n.querySelector(".mais-folha") : null; if (f) lente(f, 60);
  }

  /* ---------- caixas de vidro do painel e a gota que vai para a comanda ---------- */
  const CAIXAS = ".item-b,.comanda,.card,.kpi,.pend-g,.prod-i,.gaveta";
  // computador sem placa de vídeo boa: na primeira rolagem lenta, as caixas ficam com o vidro simples do CSS
  let pesado = false, medido = false; try { pesado = sessionStorage.getItem("ef_vidro_leve") === "1"; } catch (e) {}
  function mede() {
    if (medido || pesado || !lentes || !document.querySelector("#main [data-lente]")) return; medido = true; const L = []; let a = performance.now();
    const q = t => { L.push(t - a); a = t; if (L.length < 26) return requestAnimationFrame(q); L.sort((x, y) => x - y); if (L[18] < 24) return;
      pesado = true; try { sessionStorage.setItem("ef_vidro_leve", "1"); } catch (e) {}
      document.querySelectorAll("#main [data-lente]").forEach(x => { x._leve = true; x.style.backdropFilter = ""; delete x.dataset.lente; }); };
    requestAnimationFrame(q);
  }
  addEventListener("scroll", mede, { passive: true });
  const caixas = main => { if (pesado) return; let n = 0; main.querySelectorAll(CAIXAS).forEach(x => { if (n++ < 40 && !x.closest(".modal")) { if (getComputedStyle(x).position !== "fixed") lente(x, 90, 0); } }); };
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-add]"), c = b && $("#comanda"); if (!b || !c || quieto() || !b.animate) return;
    const r = b.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
    b.style.setProperty("--tx", x - r.left + "px"); b.style.setProperty("--ty", y - r.top + "px"); b.classList.remove("tocou"); void b.offsetWidth; b.classList.add("tocou"); setTimeout(() => b.classList.remove("tocou"), 700);
    const t = (c.querySelector(".tt") || c).getBoundingClientRect(); if (!t.width) return;
    const g = document.createElement("i"), dx = t.left + t.width / 2 - x, dy = t.top + t.height / 2 - y; g.className = "gota-v"; g.style.left = x + "px"; g.style.top = y + "px"; document.body.appendChild(g);
    g.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.15,.9)", opacity: 1, offset: .18 }, { transform: `translate(calc(-50% + ${dx * .55}px),calc(-50% + ${dy * .55 - 46}px)) scale(1.1,.8)`, opacity: 1, offset: .62 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.35)`, opacity: .2 }], { duration: 560, easing: "cubic-bezier(.45,.05,.35,1)" }).onfinish = () => {
      g.remove(); const v = c.querySelector(".tt"); if (v) v.animate([{ transform: "scale(1)" }, { transform: "scale(1.12,.94)" }, { transform: "scale(.98,1.02)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
      c.classList.remove("recebeu"); void c.offsetWidth; c.classList.add("recebeu"); setTimeout(() => c.classList.remove("recebeu"), 800); };
  });

  /* ---------- 4 · telas do painel ---------- */
  function telas() {
    const main = $("#telaApp #main") || $("#main"); if (!main) return; let atual = null, tm = 0;
    const olha = () => {
      const on = $("#telaApp aside .nav.on"), v = on && on.dataset.v; if (!v || v === atual || !main.children.length) return; atual = v; if (quieto()) return;
      let k = 0; main.querySelectorAll(":scope>*,.kpi,.cad,.pend-g").forEach(x => x.style.setProperty("--k", Math.min(k++, 14)));
      main.classList.remove("chega"); void main.offsetWidth; main.classList.add("chega"); clearTimeout(tm); tm = setTimeout(() => main.classList.remove("chega"), 1700);
      raiz.style.setProperty("--feixe", (atual.length * 37 % 90 - 45) + "px");
    };
    let q = 0; const veja = () => { olha(); if (lentes) { cancelAnimationFrame(q); q = requestAnimationFrame(() => caixas(main)); } };
    new MutationObserver(veja).observe(main, { childList: true }); veja();
  }

  /* ---------- 5 · luz do ponteiro ---------- */
  function ponteiro() {
    if (!matchMedia("(hover:hover) and (pointer:fine)").matches || quieto()) return; let q = 0, ev = null;
    document.addEventListener("pointermove", e => { ev = e; if (q) return; q = requestAnimationFrame(() => { q = 0; const c = ev.target.closest && ev.target.closest(".card,.kpi,.cad,.pend-g,.item-b,.at,.comanda"); if (!c) return;
      const r = c.getBoundingClientRect(); c.style.setProperty("--mx", (ev.clientX - r.left).toFixed(0) + "px"); c.style.setProperty("--my", (ev.clientY - r.top).toFixed(0) + "px"); }); }, { passive: true });
  }

  function iniciar() {
    telas(); ponteiro(); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(chegou))).observe(document.body, { childList: true });
    const calmo = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(f, 300);
    // depois que a tela já está pronta: o vidro nunca atrasa a abertura
    const depois = () => calmo(() => { placa(); lente($("nav.tabs .in"), 60); const b = $(".barra-cel"); if (b) lente(b, 60); });
    document.readyState === "complete" ? depois() : addEventListener("load", depois);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", iniciar) : iniciar();
})();
