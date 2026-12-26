/* =========================================================
   Painel do salão · artes da Divulgação (carregar ANTES do divulgacao.js)

   Três modelos desenhados em <canvas>, a 1080 px de largura, nos dois
   formatos (Stories 1080x1920 e feed 1080x1350; cada formato tem o seu
   desenho, nenhum é o outro encolhido):
     capa      a foto inteira, com o título por cima
     pagina    papel branco e a foto recortada na quina
     brilho    sem foto: o metal da cor do salão e o primeiro horário gigante

   Canvas em vez de SVG porque o Safari não embute fonte e foto de SVG
   com segurança na hora de virar PNG. A prévia da tela é o próprio
   desenho que vira arquivo.

   Nada de texto importante nos 230 px de cima e nos 250 px de baixo do
   Stories: ali o Instagram põe o nome da conta e a caixa de resposta.
   ========================================================= */
window.DivArtes = (function () {
  "use strict";
  const W = 1080;
  const HK = "'ArteTexto',Arial,sans-serif", BO = "'ArteTitulo',Didot,Georgia,serif";
  const PASTA = "../visual/";
  const MODELOS = [["capa", "Capa"], ["pagina", "Página"], ["brilho", "Brilho"]];
  const COM_FOTO = { capa: 1, pagina: 1 };

  /* ---------- cor ---------- */
  const rgb = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return [0, 0, 0]; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const hex = a => "#" + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mist = (c, d, t) => { const a = rgb(c), b = rgb(d); return hex(a.map((v, i) => v + (b[i] - v) * t)); };
  const alfa = (c, a) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; };
  const lumA = a => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
  const contr = (a, b) => { const x = lumA(a), y = lumA(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const ler = (c, fundo, rumo, min) => { for (let i = 0; i < 24 && contr(rgb(c), rgb(fundo)) < min; i++) c = mist(c, rumo, .08); return c; };
  // as cores de cada salão: a pura, o metal dos botões, a noite atrás da foto e a que se lê no papel
  function paleta(cor, brilho) {
    const tinta = contr(rgb(cor), [255, 255, 255]) >= 3.4 ? "#ffffff" : "#14100d";
    const met = /^#[0-9a-f]{6}$/i.test(brilho || "") ? brilho : mist(cor, "#ffffff", .3);
    return { cor, tinta, metal: met, noite: mist(cor, "#0a0204", .86), escura: mist(cor, "#0c0306", .8), rosa: mist(cor, "#ffffff", .84), funda: ler(cor, "#ffffff", "#000000", 5) };
  }

  /* ---------- fontes e fotos ---------- */
  let fontes = null;
  function carregarFontes() {
    if (!fontes) fontes = Promise.all([["ArteTexto", "instrument.woff2", "400 700"], ["ArteTitulo", "bodoni.woff2", "400 900"]].map(async ([n, f, w]) => {
      try { const ff = new FontFace(n, `url(${PASTA}${f}) format("woff2")`, { weight: w }); await ff.load(); document.fonts.add(ff); } catch (e) { console.warn("fonte da arte", n, e); }
    }));
    return fontes;
  }
  const imagem = src => new Promise((ok, ruim) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ruim(new Error("imagem")); if (/^https?:/.test(src)) i.crossOrigin = "anonymous"; i.src = src; });
  const fotos = {};
  const carregarFoto = k => fotos[k] || (fotos[k] = imagem(/[/:]/.test(k) ? k : `${PASTA}capa-${k}.webp`).catch(() => { delete fotos[k]; return null; }));

  /* ---------- logo: tira o fundo e aprende como ela é ----------
     mono    = uma cor só (dá para trocar a cor sem estragar)
     cheia   = foto ou fundo que não é liso: vira selo redondo
     fundo   = cor que estava atrás da logo */
  function lerLogo(img) {
    const k = Math.min(1, 900 / Math.max(img.naturalWidth || 512, img.naturalHeight || 512));
    const w = Math.max(1, Math.round((img.naturalWidth || 512) * k)), h = Math.max(1, Math.round((img.naturalHeight || 512) * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h);
    const im = cx.getImageData(0, 0, w, h), px = im.data, N = w * h;
    const cont = {}; let borda = 0, transp = 0;
    const olha = p => { const i = p * 4; borda++; if (px[i + 3] < 20) { transp++; return; } const c = (px[i] >> 4) + "," + (px[i + 1] >> 4) + "," + (px[i + 2] >> 4); const o = cont[c] || (cont[c] = [0, 0, 0, 0]); o[0]++; o[1] += px[i]; o[2] += px[i + 1]; o[3] += px[i + 2]; };
    for (let x = 0; x < w; x++) { olha(x); olha((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { olha(y * w); olha(y * w + w - 1); }
    const jaTransp = transp > borda * .4;
    const top = Object.values(cont).sort((a, b) => b[0] - a[0])[0];
    const fundo = jaTransp || !top ? null : [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
    const dist = i => Math.hypot(px[i] - fundo[0], px[i + 1] - fundo[1], px[i + 2] - fundo[2]);
    if (fundo) {
      let perto = 0; for (let x = 0; x < w; x++) { if (dist(x * 4) < 60) perto++; if (dist(((h - 1) * w + x) * 4) < 60) perto++; }
      for (let y = 0; y < h; y++) { if (dist(y * w * 4) < 60) perto++; if (dist((y * w + w - 1) * 4) < 60) perto++; }
      if (perto < borda * .8) return { cv, w, h, cheia: true, fundo: null };   // borda não é lisa: não dá para recortar
    }
    // distância até a linha fundo-cor: o serrilhado suave da borda é mistura dos dois, não é outra cor
    function longe(i) {
      const v = [0, 1, 2].map(c => px[i + c] - (fundo || med)[c]), e = [0, 1, 2].map(c => fundo ? med[c] - fundo[c] : 0), ee = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
      const t = ee ? Math.max(0, Math.min(1, (v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) / ee)) : 0; return Math.hypot(v[0] - t * e[0], v[1] - t * e[1], v[2] - t * e[2]);
    }
    // emblema fechado (disco, escudo) com detalhe da cor do fundo por dentro: trocar a cor apagaria o desenho
    function temMiolo() { let c = 0, q = 0; for (let y = Math.floor(h * .3); y < h * .7; y += 3) for (let x = Math.floor(w * .3); x < w * .7; x += 3) { const i = (y * w + x) * 4; q++; if (px[i + 3] > 200 && (!fundo || dist(i) > 110)) c++; } return c > q * .62; }
    // é de uma cor só? (olha só o que é bem diferente do fundo)
    let n = 0; const s = [0, 0, 0], q = [0, 0, 0];
    for (let p = 0; p < N; p += 3) { const i = p * 4; if (px[i + 3] < 200 || (fundo && dist(i) < 110)) continue; n++; for (let c = 0; c < 3; c++) { s[c] += px[i + c]; q[c] += px[i + c] * px[i + c]; } }
    if (!n) return { cv, w, h, cheia: true, fundo: null };
    const med = s.map(v => v / n), desv = Math.max(...q.map((v, c) => Math.sqrt(Math.max(0, v / n - med[c] * med[c]))));
    let fora = 0, tot = 0;
    for (let p = 0; p < N; p += 3) { const i = p * 4; if (px[i + 3] < 200 || (fundo && dist(i) < 110)) continue; tot++; if (longe(i) > 46) fora++; }
    // desenho por dentro na cor do próprio fundo (emblema) também conta: não é uma cor só
    const mono = desv < 60 && fora < tot * .03 && !temMiolo();
    if (fundo) {
      const D = Math.max(60, Math.hypot(med[0] - fundo[0], med[1] - fundo[1], med[2] - fundo[2]));
      if (mono) for (let p = 0; p < N; p++) { const i = p * 4; px[i + 3] = Math.round(px[i + 3] * Math.min(1, Math.max(0, (dist(i) / D - .08) / .84))); px[i] = med[0]; px[i + 1] = med[1]; px[i + 2] = med[2]; }
      else {
        const f = new Uint8Array(N), fila = [], marca = p => { if (!f[p] && dist(p * 4) < 48) { f[p] = 1; fila.push(p); } };
        for (let x = 0; x < w; x++) { marca(x); marca((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { marca(y * w); marca(y * w + w - 1); }
        while (fila.length) { const p = fila.pop(), x = p % w; if (x > 0) marca(p - 1); if (x < w - 1) marca(p + 1); if (p >= w) marca(p - w); if (p < N - w) marca(p + w); }
        // contorno: desfaz a mistura com o fundo antigo, senão sobra um fio claro em volta
        const beira = []; for (let p = 0; p < N; p++) { if (f[p]) continue; const x = p % w; if ((x > 0 && f[p - 1]) || (x < w - 1 && f[p + 1]) || (p >= w && f[p - w]) || (p < N - w && f[p + w])) beira.push(p); }
        beira.forEach(p => { const i = p * 4, a = Math.min(1, Math.max(.05, dist(i) / 190)); for (let c = 0; c < 3; c++) px[i + c] = (px[i + c] - (1 - a) * fundo[c]) / a; px[i + 3] = Math.round(255 * a); });
        for (let p = 0; p < N; p++) if (f[p]) px[p * 4 + 3] = 0;
      }
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1; const am = [];
    for (let p = 0; p < N; p++) if (px[p * 4 + 3] > 24) { const x = p % w, y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (p % 7 === 0) am.push([px[p * 4], px[p * 4 + 1], px[p * 4 + 2]]); }
    if (x1 < 0) return { cv, w, h, cheia: true, fundo: null };
    cx.putImageData(im, 0, 0);
    const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext("2d").drawImage(cv, -x0, -y0);
    return { cv: out, w: out.width, h: out.height, mono, med, fundo, am, cheia: false, disco: am.length * 7 / (out.width * out.height) > .7 };
  }
  const logos = new Map();
  function carregarLogo(url) {
    if (!url) return Promise.resolve(null);
    if (!logos.has(url)) logos.set(url, (async () => {
      const r = await fetch(url, { mode: "cors" }); if (!r.ok) throw new Error("logo");
      const u = URL.createObjectURL(await r.blob());
      try { return lerLogo(await imagem(u)); } finally { URL.revokeObjectURL(u); }
    })().catch(() => { logos.delete(url); return null; }));
    return logos.get(url);
  }

  /* ---------- pincel ---------- */
  const F = (peso, tam, fam) => `${peso} ${tam}px ${fam || HK}`;
  // texto com espaço entre letras em fração do corpo (Safari antigo não tem letterSpacing)
  function larg(g, s, o) { g.font = F(o.p || 500, o.t, o.f); return o.e ? [...s].reduce((a, c) => a + g.measureText(c).width + o.e * o.t, 0) - o.e * o.t : g.measureText(s).width; }
  function tx(g, s, x, y, o) {
    s = String(s); g.font = F(o.p || 500, o.t, o.f); g.fillStyle = o.c; g.textBaseline = "alphabetic"; g.textAlign = "left";
    const l = larg(g, s, o); let X = o.a === "m" ? x - l / 2 : o.a === "f" ? x - l : x;
    if (!o.e) { g.fillText(s, X, y); return l; }
    for (const c of s) { g.fillText(c, X, y); X += g.measureText(c).width + o.e * o.t; }
    return l;
  }
  const cabe = (g, s, o, max) => { const l = larg(g, s, o); return l > max ? Object.assign({}, o, { t: o.t * max / l }) : o; };
  function rr(g, x, y, w, h, r) { r = Array.isArray(r) ? r : [r, r, r, r]; g.beginPath(); g.moveTo(x + r[0], y); g.arcTo(x + w, y, x + w, y + h, r[1]); g.arcTo(x + w, y + h, x, y + h, r[2]); g.arcTo(x, y + h, x, y, r[3]); g.arcTo(x, y, x + w, y, r[0]); g.closePath(); }
  const grad = (g, x0, y0, x1, y1, ps) => { const d = g.createLinearGradient(x0, y0, x1, y1); ps.forEach(([p, c]) => d.addColorStop(p, c)); return d; };
  const luz = (g, x, y, r, ps) => { const d = g.createRadialGradient(x, y, 0, x, y, r); ps.forEach(([p, c]) => d.addColorStop(p, c)); return d; };
  const enche = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // foto cobrindo a caixa; fx/fy = ponto que fica no centro
  function foto(g, im, x, y, w, h, fx, fy, zoom) {
    if (!im) return; const k = Math.max(w / im.naturalWidth, h / im.naturalHeight) * (zoom || 1), sw = w / k, sh = h / k;
    const sx = Math.max(0, Math.min(im.naturalWidth - sw, im.naturalWidth * fx - sw / 2)), sy = Math.max(0, Math.min(im.naturalHeight - sh, im.naturalHeight * fy - sh / 2));
    g.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  }
  // melhor grade para n horários numa caixa: a que deixa o número maior
  function grade(n, w, h, o) {
    let m = null;
    for (let c = 1; c <= Math.min(n, o.cols || 6); c++) {
      const l = Math.ceil(n / c), cw = (w - (c - 1) * o.gx) / c, ch = Math.min((h - (l - 1) * o.gy) / l, 1e4);
      const t = Math.min(cw / o.lx, ch / o.ly, o.max || 1e4);
      if (!m || t > m.t + .5) m = { t, c, l, cw, ch };
    }
    if (o.ly * m.t < m.ch) m.ch = o.ly * m.t;   // linhas não se espalham além do que o número pede
    m.h = m.l * m.ch + (m.l - 1) * o.gy; return m;
  }
  const WPP = "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z";
  function wpp(g, x, y, t, c) { g.save(); g.translate(x, y); g.scale(t / 24, t / 24); g.fillStyle = c; g.fill(new Path2D(WPP)); g.restore(); }

  /* ---------- logo na arte ----------
     Escolhe sozinha: usa como é, troca a cor (se for de uma cor só) ou põe
     num selo redondo com o fundo original. Sem logo, escreve o nome. */
  function logo(g, L, M, x, y, w, h, fundo, al, tinta) {
    const bg = rgb(fundo), px = (lw) => al === "m" ? x + (w - lw) / 2 : al === "f" ? x + w - lw : x;
    if (!L) {
      const o = cabe(g, M.nome, Object.assign({ t: h * .62, c: tinta }, BD), w);
      const l = larg(g, M.nome, o); tx(g, M.nome, px(l), y + h / 2 + o.t * .34, o); return;
    }
    let cv = L.cv, selo = L.cheia;
    if (!selo) {
      if (L.mono) {
        if (contr(L.med, bg) < 3) {
          cv = document.createElement("canvas"); cv.width = L.w; cv.height = L.h; const c = cv.getContext("2d");
          c.drawImage(L.cv, 0, 0); c.globalCompositeOperation = "source-in"; c.fillStyle = tinta; c.fillRect(0, 0, L.w, L.h);
        }
      } else selo = L.am.filter(a => contr(a, bg) >= 2.4).length < L.am.length * .42;
    }
    if (selo) {
      const d = Math.min(h * 1.18, w), X = px(d), Y = y + (h - d) / 2;
      const base = L.fundo ? hex(L.fundo) : lumA(L.med || [0, 0, 0]) > .35 ? "#141312" : "#ffffff";
      g.save(); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 30; g.shadowOffsetY = 10; g.beginPath(); g.arc(X + d / 2, Y + d / 2, d / 2, 0, 7); g.fillStyle = base; g.fill(); g.restore();
      g.save(); g.beginPath(); g.arc(X + d / 2, Y + d / 2, d / 2, 0, 7); g.clip();
      // logo que já é um disco enche o selo; as outras cabem dentro da roda com folga
      const roda = !L.cheia && !L.mono && Math.abs(L.w / L.h - 1) < .12 && L.disco;
      const k = L.cheia ? d / Math.min(L.w, L.h) : roda ? d * .95 / Math.max(L.w, L.h) : d * .9 / Math.hypot(L.w, L.h);
      g.imageSmoothingQuality = "high"; g.drawImage(cv, X + (d - L.w * k) / 2, Y + (d - L.h * k) / 2, L.w * k, L.h * k); g.restore();
      return;
    }
    const k = Math.min(w / L.w, h / L.h), lw = L.w * k, lh = L.h * k;
    g.imageSmoothingQuality = "high"; g.drawImage(cv, px(lw), y + (h - lh) / 2, lw, lh);
  }

  /* ---------- textos comuns ---------- */
  const semHora = M => !M.horas.length;
  // chamada do WhatsApp em duas linhas, com o ícone: número grande para ser lido
  function contato(g, M, x, y, o) {
    const t = o.t || 62;
    if (!M.tel) return tx(g, "Chame a gente e garanta o seu", x, y + t * .95, { t: t * .72, p: 600, c: o.c, a: o.a, e: -.02 });
    const n = { t, p: 600, c: o.c, e: -.02, f: o.f }, l = larg(g, M.tel, n), ic = t * 1.42, tot = ic + t * .4 + l;
    const X = o.a === "m" ? x - tot / 2 : x;
    wpp(g, X, y, ic, o.i || o.c);
    tx(g, "Agende pelo WhatsApp", X + ic + t * .4, y + t * .44, { t: t * .58, p: 560, c: o.s || o.c, e: -.01 });
    tx(g, M.tel, X + ic + t * .4, y + t * 1.42, n); return tot;
  }
  const dataCurta = M => `${M.diaSem}, ${M.diaNum} de ${M.mes}`;
  // [título, apoio] conforme a situação do dia
  function chamada(M) {
    if (!M.vazio) return [M.horas.length === 1 ? `Resta um horário ${M.quando}` : `Tem horário ${M.quando}`, M.barb ? `${dataCurta(M)}, com ${M.barb}` : dataCurta(M)];
    if (M.fim) return [`Por ${M.quando} é só`, M.prox ? `Tem vaga ${M.prox}` : "Chame e combine o seu"];
    if (M.fechado) return [`${M.Quando} não abrimos`, M.prox ? `Tem vaga ${M.prox}` : "Chame e combine o seu"];
    return [`${M.Quando} já lotou`, M.prox ? `Tem vaga ${M.prox}` : "Chame: às vezes sobra um encaixe"];
  }

  // metal da cor do salão: o mesmo brilho dos botões do app
  const metal = (g, P, x0, y0, x1, y1) => grad(g, x0, y0, x1, y1, [[0, mist(P.metal, "#ffffff", .12)], [.38, mist(P.metal, "#ffffff", .66)], [.72, P.metal], [1, mist(P.metal, "#ffffff", .32)]]);
  // título em até duas linhas, na maior letra que couber
  function titulo(g, s, x, y, max, t, cor, o) {
    const ps = s.split(" "); let l = [s];
    if (larg(g, s, Object.assign({ t }, o)) > max && ps.length > 1) { let m = null; for (let k = 1; k < ps.length; k++) { const a = [ps.slice(0, k).join(" "), ps.slice(k).join(" ")], w = Math.max(...a.map(v => larg(g, v, Object.assign({ t }, o)))); if (!m || w < m.w) m = { w, a }; } l = m.a; t = Math.min(t, t * max / m.w); }
    l.forEach((v, k) => tx(g, v, x, y + k * t * .95, Object.assign({ t, c: cor }, o))); return y + (l.length - 1) * t * .95;
  }
  const alturaTit = (g, s, max, t, o) => { const c = document.createElement("canvas").getContext("2d"); return titulo(c, s, 0, 0, max, t, "#000", o); };
  const BD = { f: BO, p: 500, e: -.025 };
  // horários soltos, em letra de revista, alinhados numa grade
  function horarios(g, hs, X, y, L, H, cor, max) {
    if (!hs.length) return;
    const gd = grade(hs.length, L, H, { lx: 2.35, ly: 1.2, gx: 30, gy: 0, max, cols: 5 });
    hs.forEach((h, k) => tx(g, h, X + (k % gd.c) * (gd.cw + 30), y + Math.floor(k / gd.c) * gd.ch + gd.t * .82, Object.assign({ t: gd.t, c: cor }, BD, { e: -.02 })));
  }
  const alturaHoras = (n, L, H, max) => n ? grade(n, L, H, { lx: 2.35, ly: 1.2, gx: 30, gy: 0, max, cols: 5 }).h : 0;

  /* ========== 1. Capa: a foto inteira, como a capa de uma revista ========== */
  function capa(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 60, B = st ? 1670 : 1290, X = 70, L = W - 140;
    enche(g, P.noite, 0, 0, W, H); foto(g, A.foto, 0, 0, W, H, .5, .36);
    enche(g, grad(g, 0, 0, 0, H * .34, [[0, alfa(P.noite, .78)], [1, alfa(P.noite, 0)]]), 0, 0, W, H * .34);
    const [tit, apoio] = chamada(M), hs = M.horas, tT = st ? 168 : 132, yC = B - (st ? 92 : 84);
    const hH = alturaHoras(hs.length, L, st ? 330 : 220, st ? 118 : 96), yH = yC - (st ? 62 : 40) - hH, yA = yH - (hs.length ? (st ? 44 : 30) : 20), dT = alturaTit(g, tit, L, tT, BD), yT = yA - (st ? 76 : 62) - dT;
    enche(g, grad(g, 0, yT - tT * 1.7, 0, B, [[0, alfa(P.noite, 0)], [.34, alfa(P.noite, .72)], [.7, alfa(P.noite, .92)], [1, alfa(P.noite, .97)]]), 0, yT - tT * 1.7, W, H);
    logo(g, A.logoEsc, M, X, T, L, st ? 170 : 120, P.noite, "m", "#ffffff");
    titulo(g, tit, X - 6, yT, L, tT, "#ffffff", BD);
    tx(g, apoio, X, yA, cabe(g, apoio, { t: st ? 44 : 38, p: 500, c: "rgba(255,255,255,.9)" }, L));
    horarios(g, hs, X, yH, L, st ? 330 : 220, "#ffffff", st ? 118 : 96);
    contato(g, M, X, yC, { t: st ? 62 : 56, c: "#ffffff", s: "rgba(255,255,255,.84)" });
  }

  /* ========== 2. Página: papel branco, a foto recortada na quina ========== */
  function pagina(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 56, B = st ? 1670 : 1290, X = 70, L = W - 140, tinta = P.escura;
    enche(g, "#ffffff", 0, 0, W, H);
    const [tit, apoio] = chamada(M), hs = M.horas, tT = st ? 150 : 116, yC = B - (st ? 96 : 86);
    const hH = alturaHoras(hs.length, L, st ? 300 : 200, st ? 112 : 90), yH = yC - (st ? 60 : 40) - hH, yA = yH - (hs.length ? (st ? 42 : 28) : 20), dT = alturaTit(g, tit, L, tT, BD), yT = yA - (st ? 74 : 60) - dT;
    const lh = st ? 150 : 104, yF = T + lh + (st ? 40 : 28), hF = yT - tT * .86 - (st ? 34 : 24) - yF;
    logo(g, A.logoClaro, M, X, T, L, lh, "#ffffff", "i", tinta);
    g.save(); rr(g, X, yF, W - X, hF, [0, 0, 0, 90]); g.clip(); enche(g, P.rosa, X, yF, W, hF); foto(g, A.foto, X, yF, W - X, hF, .5, .32); g.restore();
    titulo(g, tit, X - 5, yT, L, tT, tinta, BD);
    tx(g, apoio, X, yA, cabe(g, apoio, { t: st ? 44 : 38, p: 500, c: mist(tinta, "#ffffff", .3) }, L));
    horarios(g, hs, X, yH, L, st ? 300 : 200, P.funda, st ? 112 : 90);
    contato(g, M, X, yC, { t: st ? 62 : 56, c: tinta, s: mist(tinta, "#ffffff", .3), i: P.funda });
  }

  /* ========== 3. Metal: sem foto, o primeiro horário ocupa a página ========== */
  function brilho(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 60, B = st ? 1670 : 1290, X = 70, L = W - 140, tinta = P.escura;
    enche(g, metal(g, P, -W * .1, 0, W * 1.1, H * .62), 0, 0, W, H);
    const [tit, apoio] = chamada(M), hs = M.horas, resto = hs.slice(1), lh = st ? 170 : 120, yC = B - (st ? 96 : 86);
    logo(g, A.logoClaro, M, X, T, L, lh, mist(P.metal, "#ffffff", .5), "i", tinta);
    const tT = st ? 132 : 104, yT = T + lh + (st ? 150 : 104), y2 = titulo(g, tit, X - 4, yT, L, tT, tinta, BD), yA = y2 + (st ? 74 : 58);
    tx(g, apoio, X, yA, cabe(g, apoio, { t: st ? 44 : 38, p: 550, c: tinta }, L));
    const hR = alturaHoras(resto.length, L, st ? 300 : 190, st ? 118 : 92), yR = yC - (st ? 66 : 44) - hR;
    if (hs.length) { const o = Object.assign({ t: 300, c: tinta }, BD, { e: -.05 }), vao = yR - yA - (st ? 60 : 40), t = Math.min(300 * L * 1.03 / larg(g, hs[0], o), vao / .8); tx(g, hs[0], X - t * .04, yA + (st ? 30 : 20) + (vao + t * .72) / 2, Object.assign(o, { t })); }
    horarios(g, resto, X, yR, L, st ? 300 : 190, tinta, st ? 118 : 92);
    contato(g, M, X, yC, { t: st ? 62 : 56, c: tinta });
  }

  const DES = { capa, pagina, brilho };
  /* M: dados do dia; A: { pal, foto, fotoChave, logoEsc, logoClaro }; larguraPx: tamanho de saída */
  function desenhar(chave, M, alt, A, larguraPx, cv) {
    cv = cv || document.createElement("canvas"); const k = (larguraPx || W) / W;
    cv.width = Math.round(W * k); cv.height = Math.round(alt * k);
    const g = cv.getContext("2d"); g.scale(k, k); g.save(); DES[chave](g, M, alt, A); g.restore();
    return cv;
  }
  return { MODELOS, COM_FOTO, paleta, carregarFontes, carregarFoto, carregarLogo, desenhar };
})();
