/* =========================================================
   Painel da barbearia · artes da Divulgação (carregar ANTES do divulgacao.js)

   Três modelos desenhados em <canvas>, a 1080 px de largura, nos dois
   formatos (Stories 1080x1920 e feed 1080x1350; cada formato tem o seu
   desenho, nenhum é o outro encolhido):
     cinema    foto em tela cheia, o primeiro horário gigante
     vitrine   claro, foto em cima e os horários em fichas grandes
     neon      letreiro de neon aceso numa parede de azulejo

   Canvas em vez de SVG porque o Safari não embute fonte e foto de SVG
   com segurança na hora de virar PNG. A prévia da tela é o próprio
   desenho que vira arquivo.

   Nada de texto importante nos 230 px de cima e nos 250 px de baixo do
   Stories: ali o Instagram põe o nome da conta e a caixa de resposta.
   ========================================================= */
window.DivArtes = (function () {
  "use strict";
  const W = 1080;
  const HK = "'ArteHanken',Arial,sans-serif", NE = "'ArteNeon',Arial,sans-serif";
  const PASTA = "../visual/";
  const MODELOS = [["cinema", "Cinema"], ["vitrine", "Vitrine"], ["neon", "Neon"]];
  const COM_FOTO = { cinema: 1, vitrine: 1 };

  /* ---------- cor ---------- */
  const rgb = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return [0, 0, 0]; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const hex = a => "#" + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mist = (c, d, t) => { const a = rgb(c), b = rgb(d); return hex(a.map((v, i) => v + (b[i] - v) * t)); };
  const alfa = (c, a) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; };
  const lumA = a => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
  const contr = (a, b) => { const x = lumA(a), y = lumA(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const ler = (c, fundo, rumo, min) => { for (let i = 0; i < 24 && contr(rgb(c), rgb(fundo)) < min; i++) c = mist(c, rumo, .08); return c; };
  // clareia sem lavar: sobe a luz no próprio tom, em vez de misturar com branco
  function acende(c, fundo, min) {
    let [r, g, b] = rgb(c).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let l = (mx + mn) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; if (s > .22) s = h > 1.2 && h < 2.9 ? Math.min(Math.max(s, .5), .62) : Math.max(s, .8);   // verde muito puro vira marca-texto
    const de = () => { const C = (1 - Math.abs(2 * l - 1)) * s, x = C * (1 - Math.abs(h % 2 - 1)), m = l - C / 2, t = [[C, x, 0], [x, C, 0], [0, C, x], [0, x, C], [x, 0, C], [C, 0, x]][Math.floor(h) % 6]; return hex(t.map(v => (v + m) * 255)); };
    l = Math.max(l, .5); let o = de(); while (contr(rgb(o), rgb(fundo)) < min && l < .96) { l += .02; o = de(); } return o;
  }
  // as cores de cada barbearia: a pura, a que acende no escuro e a que se lê no claro
  function paleta(cor) {
    const tinta = contr(rgb(cor), [255, 255, 255]) >= 3.4 ? "#ffffff" : "#14100d";
    return { cor, tinta, viva: acende(cor, "#0c0c0e", 6.4), funda: ler(cor, "#f4f2ef", "#000000", 5) };
  }

  /* ---------- fontes e fotos ---------- */
  let fontes = null;
  function carregarFontes() {
    if (!fontes) fontes = Promise.all([["ArteHanken", "hanken.woff2", "100 900"], ["ArteNeon", "artes/tilt-neon.woff2", "400"]].map(async ([n, f, w]) => {
      try { const ff = new FontFace(n, `url(${PASTA}${f}) format("woff2")`, { weight: w }); await ff.load(); document.fonts.add(ff); } catch (e) { console.warn("fonte da arte", n, e); }
    }));
    return fontes;
  }
  const imagem = src => new Promise((ok, ruim) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ruim(new Error("imagem")); i.src = src; });
  const fotos = {};
  const carregarFoto = k => fotos[k] || (fotos[k] = imagem(`${PASTA}artes/${k}.webp`).catch(() => { delete fotos[k]; return null; }));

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
      const o = cabe(g, M.nome, { t: h * .46, p: 650, e: -.03, c: tinta }, w);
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
    const n = { t, p: 650, c: o.c, e: -.03, f: o.f }, l = larg(g, M.tel, n), ic = t * 1.42, tot = ic + t * .4 + l;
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

  /* ========== 1. Cinema ========== */
  // onde cada foto fica no Stories [x, y, largura, altura]: o assunto em cima e à direita, livre do texto
  const FOCO = { poste: [-105, -425, 1440, 2120], navalha: [-95, -96, 1562, 1640], degrade: [-38, -161, 1550, 1292], caramelo: [0, -370, 1600, 1488] };
  function cinema(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 64, B = st ? 1670 : 1286, X = 72, L = W - 144;
    enche(g, "#0b0a0a", 0, 0, W, H);
    if (A.foto) {
      const q = st ? 1 : .86, [fx, fy, fw, fh] = (FOCO[A.fotoChave] || [0, 0, W, W * A.foto.naturalHeight / A.foto.naturalWidth]).map(v => v * q);
      const y = st ? fy : fy - 40, base = y + fh; g.drawImage(A.foto, st ? fx : Math.max(W - fw, fx + W * (1 - q)*.5 > 0 ? 0 : fx + W * (1 - q) * .5), y, fw, fh);
      if (base < H) { const f = fh * .34; enche(g, grad(g, 0, base - f, 0, base, [[0, "rgba(11,10,10,0)"], [.6, "rgba(11,10,10,.72)"], [1, "#0b0a0a"]]), 0, base - f, W, f + 2); }   // a foto apaga embaixo
    }
    // a luz da cena: cai de cima, a cor da barbearia entra por baixo
    enche(g, grad(g, 0, 0, 0, st ? 560 : 330, [[0, "rgba(8,7,7,.78)"], [.55, "rgba(8,7,7,.34)"], [1, "rgba(8,7,7,0)"]]), 0, 0, W, H);
    const [tit, apoio] = chamada(M), n = M.horas.length, resto = M.horas.slice(1);
    const hGr = resto.length ? (st ? [0, 104, 104, 104, 104, 190, 190, 190, 190][resto.length] || 330 : [0, 88, 88, 88, 88][resto.length] || (resto.length < 11 ? 160 : 230)) : 0;
    const gd = resto.length ? grade(resto.length, L, hGr, { lx: 2.45, ly: 1.24, gx: 26, gy: 6, max: st ? 84 : 72, cols: 6 }) : { h: 0 };
    const tG = semHora(M) ? 0 : Math.min(larg(g, "00:00", { t: 100, p: 330, e: -.055 }) ? L / larg(g, "00:00", { t: 100, p: 330, e: -.055 }) * 100 : 380, st ? (n > 1 ? 372 : 430) : (n > 5 ? 264 : 330));
    const yC = B - (st ? 92 : 84), yG = yC - (st ? 74 : 50) - gd.h, yH = resto.length ? yG - (st ? 50 : 34) : yC - (st ? 96 : 70), yT = yH - tG * .72 - (st ? 118 : 96);
    const s0 = yT - (st ? 330 : 260);
    enche(g, grad(g, 0, s0, 0, B, [[0, "rgba(9,8,8,0)"], [.3, "rgba(9,8,8,.66)"], [.62, "rgba(9,8,8,.92)"], [1, "rgba(9,8,8,.98)"]]), 0, s0, W, H - s0);
    g.save(); g.globalCompositeOperation = "lighter"; enche(g, luz(g, W * .86, yH - tG * .3, 760, [[0, alfa(P.viva, .3)], [.5, alfa(P.viva, .09)], [1, alfa(P.viva, 0)]]), 0, 0, W, H); g.restore();
    enche(g, luz(g, X + 170, T + (st ? 75 : 58), 460, [[0, "rgba(8,7,7,.72)"], [.5, "rgba(8,7,7,.4)"], [1, "rgba(8,7,7,0)"]]), 0, 0, W, H * .5);
    logo(g, A.logoEsc, M, X, T, 420, st ? 150 : 116, "#1a1817", "i", "#ffffff");
    g.save(); g.shadowColor = "rgba(0,0,0,.75)"; g.shadowBlur = 26;
    tx(g, tit, X, yT, cabe(g, tit, { t: st ? 78 : 66, p: 600, c: "#ffffff", e: -.035 }, L));
    tx(g, apoio, X, yT + (st ? 58 : 50), cabe(g, apoio, { t: st ? 45 : 39, p: 500, c: "rgba(255,255,255,.88)", e: -.01 }, L)); g.restore();
    if (n) { g.save(); g.shadowColor = alfa(P.viva, .55); g.shadowBlur = 90; tx(g, M.horas[0], X - tG * .035, yH, { t: tG, p: 330, c: mist(P.viva, "#ffffff", .22), e: -.055 }); g.restore(); }
    resto.forEach((h, i) => { const c = i % gd.c, l = Math.floor(i / gd.c); tx(g, h, X + c * (gd.cw + 26), yG + l * (gd.ch + 6) + gd.ch * .5 + gd.t * .35, { t: gd.t, p: 450, c: "#ffffff", e: -.035 }); });
    contato(g, M, X, yC, { t: st ? 62 : 56, c: "#ffffff", s: "rgba(255,255,255,.78)", i: P.viva });
  }

  /* ========== 2. Vitrine ========== */
  // ponto da foto que fica no meio da faixa de cima
  const FAIXA = { poste: [.58, .34, 1], navalha: [.5, .4, 1], degrade: [.46, .42, 1], caramelo: [.5, .5, 1] };
  function vitrine(g, M, H, A) {
    const st = H > 1500, P = A.pal, papel = mist(P.cor, "#ffffff", .88), ink = mist(P.cor, "#0d0b0a", .88), T = st ? 230 : 48, X = 56, L = W - X * 2;
    enche(g, papel, 0, 0, W, H);
    const [tit, apoio] = chamada(M), n = M.horas.length, yB = st ? 1482 : 1170, gap = 16;
    // fichas: quanto menos horários, maiores
    const cols = n <= 2 ? 1 : n <= 4 ? 2 : n <= 12 ? 3 : n <= 20 ? 4 : 5, lin = Math.ceil(n / cols), cw = (L - gap * (cols - 1)) / cols;
    const teto = st ? 690 : 500, alt = n ? Math.min((teto - gap * (lin - 1)) / lin, n === 1 ? 300 : cw * (cols < 3 ? .42 : .5)) : 0, hF = n ? lin * alt + (lin - 1) * gap : 0;
    const oT = cabe(g, tit, { t: 200, p: 680, e: -.055 }, L), tT = Math.min(oT.t, st ? 146 : 124), cab = tT * .86 + (st ? 128 : 104);
    const yF = yB - (st ? 48 : 34) - hF, yP = yF - cab - (st ? 26 : 14);
    // foto em cima, com a quina de baixo arredondada, e a folha de papel subindo por ela
    foto(g, A.foto, 0, 0, W, yP + 90, ...(FAIXA[A.fotoChave] || [.5, .4, 1]));
    enche(g, grad(g, 0, 0, 0, yP + 90, [[0, "rgba(12,10,9,.3)"], [.4, "rgba(12,10,9,0)"], [.7, "rgba(12,10,9,0)"], [1, "rgba(12,10,9,.4)"]]), 0, 0, W, yP + 90);
    g.save(); g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 60; rr(g, 0, yP, W, H - yP + 80, [84, 84, 0, 0]); g.fillStyle = papel; g.fill(); g.restore();
    // logo numa plaqueta do mesmo papel: lê bem em cima de qualquer foto
    const lh = st ? 150 : 112, LA = A.logoClaro, lw = LA ? Math.min(380, LA.w * Math.min(380 / LA.w, lh / LA.h)) : Math.min(420, larg(g, M.nome, { t: lh * .4, p: 650, e: -.03 }));
    const pw = LA && LA.cheia ? lh * 1.18 : Math.max(lw, LA && !LA.mono ? lh : 0);
    g.save(); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 40; g.shadowOffsetY = 12; rr(g, X, T, pw + 56, lh + 48, 40); g.fillStyle = papel; g.fill(); g.restore();
    logo(g, LA, M, X + 28, T + 24, pw, lh, papel, "m", ink);
    // título: a última palavra na cor da barbearia
    const o = { t: tT, p: 680, e: -.055 }, i = tit.lastIndexOf(" ") + 1, a = tit.slice(0, i), y = yP + (st ? 44 : 26) + tT * .86;
    const la = tx(g, a, X - tT * .04, y, Object.assign({ c: ink }, o)); tx(g, tit.slice(i), X - tT * .04 + la + o.e * tT, y, Object.assign({ c: P.funda }, o));
    tx(g, apoio, X, y + (st ? 70 : 58), cabe(g, apoio, { t: st ? 46 : 40, p: 540, c: mist(ink, papel, .22), e: -.015 }, L));
    M.horas.forEach((h, k) => {
      const l = Math.floor(k / cols), q = Math.min(cols, n - l * cols), w = l === lin - 1 && q < cols ? (L - gap * (q - 1)) / q : cw;   // a última linha ocupa a largura toda
      const x = X + (k % cols) * (w + gap), yy = yF + l * (alt + gap), t = Math.min(cw / 2.72, alt * .66);
      g.save(); g.shadowColor = alfa(ink, .16); g.shadowBlur = 26; g.shadowOffsetY = 8; rr(g, x, yy, w, alt, Math.min(36, alt * .3)); g.fillStyle = "#ffffff"; g.fill(); g.restore();
      tx(g, h, x + w / 2, yy + alt / 2 + t * .355, { t, p: 660, c: ink, a: "m", e: -.05 });
    });
    enche(g, P.cor, 0, yB, W, H - yB);
    contato(g, M, X, yB + (st ? 44 : 42), { t: st ? 74 : 66, c: P.tinta });
  }

  /* ========== 3. Neon ========== */
  function neon(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 52, B = st ? 1670 : 1292, cor = P.viva, X = 80, L = W - 160;
    enche(g, "#101013", 0, 0, W, H);
    // parede de azulejo: cada peça com um tom, chanfro em cima e rejunte escuro
    const tw = 180, th = 90; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let l = 0, y = -20; y < H; y += th, l++) for (let x = -(l % 2) * tw / 2 - 10; x < W; x += tw) {
      const v = 25 + r() * 11; enche(g, `rgb(${v},${v},${v + 3})`, x + 3, y + 3, tw - 6, th - 6);
      enche(g, "rgba(255,255,255,.07)", x + 3, y + 3, tw - 6, 3); enche(g, "rgba(0,0,0,.35)", x + 3, y + th - 7, tw - 6, 4);
      enche(g, grad(g, x, y, x + tw, y + th, [[0, "rgba(255,255,255,.05)"], [.45, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,.015)"]]), x + 3, y + 3, tw - 6, th - 6);
    }
    const [tit, apoio] = chamada(M), n = M.horas.length;
    const lh = st ? 170 : 120, yT0 = T + lh + (st ? 70 : 44), yC = B - (st ? 92 : 86);
    const ps = tit.split(" "), a = ps.slice(0, -1).join(" "), b = ps[ps.length - 1];
    const oa = cabe(g, a, { t: st ? 124 : 96, p: 400, f: NE }, L - 90), ob = cabe(g, b, { t: st ? 210 : 158, p: 400, f: NE }, L - 120);
    const y1 = yT0 + oa.t * .84, y2 = y1 + ob.t * .86, yA = y2 + (st ? 92 : 72), yH0 = yA + (st ? 58 : 38), hD = yC - (st ? 80 : 50) - yH0;
    // clarão na parede, atrás de cada letreiro
    g.save(); g.globalCompositeOperation = "lighter";
    [[W / 2, (y1 + y2) / 2 - 30, 720, .42], [W / 2, yH0 + hD / 2, 820, n ? .26 : 0]].forEach(([x, y, R, k]) => enche(g, luz(g, x, y, R, [[0, alfa(cor, k)], [.45, alfa(cor, k * .42)], [1, alfa(cor, 0)]]), 0, 0, W, H));
    g.restore();
    enche(g, luz(g, W / 2, H * .46, H * .66, [[0, "rgba(0,0,0,0)"], [.6, "rgba(0,0,0,.18)"], [1, "rgba(0,0,0,.72)"]]), 0, 0, W, H);
    logo(g, A.logoEsc, M, X, T, L, lh, "#17171b", "m", "#ffffff");
    aceso(g, a, W / 2, y1, oa, "#fff3e2", 1); aceso(g, b, W / 2, y2, ob, cor, 1.2);
    tx(g, apoio, W / 2, yA, cabe(g, apoio, { t: st ? 43 : 37, p: 540, c: "#e9e6ea", a: "m", e: -.01 }, L));
    if (n) {
      const gd = grade(n, L, hD, { lx: 2.62, ly: 1.24, gx: 34, gy: 0, cols: 5, max: n < 3 ? 250 : 150 }), alt = Math.min(hD / gd.l, gd.t * 1.5), y0 = yH0 + (hD - alt * gd.l) / 2;
      M.horas.forEach((h, i) => { const l = Math.floor(i / gd.c), c = i % gd.c, q = Math.min(gd.c, n - l * gd.c), tot = q * gd.cw + (q - 1) * 34; aceso(g, h, W / 2 - tot / 2 + c * (gd.cw + 34) + gd.cw / 2, y0 + l * alt + alt / 2 + gd.t * .35, { t: gd.t, p: 400, f: NE }, cor, gd.t / 150); });
    }
    contato(g, M, W / 2, yC, { t: st ? 62 : 56, c: "#ffffff", s: "#d9d6dc", i: cor, a: "m" });
  }
  // tubo de neon: clarão largo, clarão curto, vidro colorido e o miolo quase branco
  function aceso(g, s, x, y, o, cor, k) {
    const q = Object.assign({}, o, { a: "m" });
    g.save(); g.shadowColor = alfa(cor, .95);
    g.shadowBlur = 70 * k; tx(g, s, x, y, Object.assign(q, { c: alfa(cor, .9) }));
    g.shadowBlur = 24 * k; tx(g, s, x, y, Object.assign(q, { c: cor }));
    g.shadowBlur = 0; tx(g, s, x, y, Object.assign(q, { c: mist(cor, "#ffffff", .5) })); g.restore();
  }

  const DES = { cinema, vitrine, neon };
  /* M: dados do dia; A: { pal, foto, fotoChave, logoEsc, logoClaro }; larguraPx: tamanho de saída */
  function desenhar(chave, M, alt, A, larguraPx, cv) {
    cv = cv || document.createElement("canvas"); const k = (larguraPx || W) / W;
    cv.width = Math.round(W * k); cv.height = Math.round(alt * k);
    const g = cv.getContext("2d"); g.scale(k, k); g.save(); DES[chave](g, M, alt, A); g.restore();
    return cv;
  }
  return { MODELOS, COM_FOTO, paleta, carregarFontes, carregarFoto, carregarLogo, desenhar };
})();
