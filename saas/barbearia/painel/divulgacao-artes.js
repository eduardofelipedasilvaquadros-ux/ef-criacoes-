/* =========================================================
   Painel da barbearia · artes da Divulgação (carregar ANTES do divulgacao.js)

   Cinco modelos desenhados em <canvas>, a 1080 px de largura, nos dois
   formatos (Stories 1080x1920 e feed 1080x1350; cada formato tem o seu
   desenho, nenhum é o outro encolhido):
     cinema    foto em tela cheia, o primeiro horário gigante
     letreiro  a cor da barbearia inteira, letra alta de cartaz
     vitrine   claro, foto de um lado e a lista de horários do outro
     neon      letreiro de neon aceso numa parede de azulejo
     placar    o dia inteiro: livre aceso, ocupado apagado

   Canvas em vez de SVG porque o Safari não embute fonte e foto de SVG
   com segurança na hora de virar PNG. A prévia da tela é o próprio
   desenho que vira arquivo.

   Nada de texto importante nos 230 px de cima e nos 250 px de baixo do
   Stories: ali o Instagram põe o nome da conta e a caixa de resposta.
   ========================================================= */
window.DivArtes = (function () {
  "use strict";
  const W = 1080;
  const HK = "'ArteHanken',Arial,sans-serif", LG = "'ArteLeague','Arial Narrow',Arial,sans-serif", NE = "'ArteNeon',Arial,sans-serif";
  const PASTA = "../visual/";
  const MODELOS = [["cinema", "Cinema"], ["letreiro", "Letreiro"], ["vitrine", "Vitrine"], ["neon", "Neon"], ["placar", "Placar do dia"]];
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
    if (!fontes) fontes = Promise.all([["ArteHanken", "hanken.woff2", "100 900"], ["ArteLeague", "artes/league-gothic.woff2", "400"], ["ArteNeon", "artes/tilt-neon.woff2", "400"]].map(async ([n, f, w]) => {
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
  // por foto: [x do centro, aproximação e começo no Stories, começo no feed] (frações da foto)
  const FOCO = { poste: [.58, 1.24, .17, .2], navalha: [.5, 1.12, .1, .12], degrade: [.45, 1.18, .15, .17], caramelo: [.52, 1.14, .12, .24] };
  function cinema(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 64, B = st ? 1670 : 1286, X = 72, L = W - 144, fc = FOCO[A.fotoChave] || [.5, 1, 0, 0];
    enche(g, "#0b0a0a", 0, 0, W, H);
    { const z = st ? fc[1] : 1.08; foto(g, A.foto, 0, 0, W, H, fc[0], (st ? fc[2] : fc[3]) + H / W * 1080 / 1920 / z / 2, z); }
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

  /* ========== 2. Letreiro ========== */
  function letreiro(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 56, X = 64, L = W - 128, ti = P.tinta, cor = P.cor;
    enche(g, cor, 0, 0, W, H);
    // faixa do poste de barbeiro no pé
    const fY = st ? 1500 : 1138, fH = 46, outra = ti === "#ffffff" ? mist(cor, "#000000", .55) : "#14100d";
    logo(g, ti === "#ffffff" ? A.logoEsc : A.logoClaro, M, X, T, 460, st ? 140 : 108, cor, "i", ti);
    const dt = [M.diaSem, `${M.diaNum} de ${M.mes}`];
    dt.forEach((s, i) => tx(g, s, W - X, T + (st ? 58 : 44) + i * (st ? 54 : 46), { t: st ? 44 : 38, p: 600, c: ti, a: "f", e: -.02 }));
    let [tit, apoio] = chamada(M); tit = tit.toUpperCase();
    const o = { t: 100, p: 400, f: LG, c: ti };
    if (semHora(M)) empilha(g, tit, apoio, X, T + (st ? 200 : 146), L, fY - (st ? 60 : 40), o, ti);
    else { o.t = Math.min(100 * L / larg(g, tit, o), st ? 300 : 236);
    const yT = T + (st ? 140 : 108) + (st ? 64 : 40) + o.t * .73; tx(g, tit, X - 4, yT, o);
    let y0 = yT + (st ? 46 : 32);
    if (M.barb || M.vazio) { const ap = M.vazio ? apoio : `Com ${M.barb}`; tx(g, ap, X, y0 + 40, cabe(g, ap, { t: st ? 48 : 42, p: 600, c: ti, e: -.02 }, L)); y0 += st ? 84 : 70; }
    const hD = fY - (st ? 54 : 34) - y0, n = M.horas.length;
    if (n) {
      const gd = grade(n, L, hD, { lx: 1.78, ly: .92, gx: 34, gy: 0, cols: 5, max: 620 }), alt = Math.min(hD / gd.l, gd.t * 1.02);
      const y = y0 + Math.min((hD - alt * gd.l) / 2, 110);
      for (let l = 0; l <= gd.l; l++) { g.globalAlpha = .9; enche(g, ti, X, y + l * alt - 2, L, 4); g.globalAlpha = 1; }
      M.horas.forEach((h, i) => { const c = i % gd.c, l = Math.floor(i / gd.c), t = gd.t * .93; tx(g, h, X + c * (gd.cw + 34) + (gd.c > 1 ? (c === 0 ? 0 : gd.c > 1 && c === gd.c - 1 ? gd.cw : gd.cw / 2) : -4), y + l * alt + alt / 2 + t * .365, { t, p: 400, f: LG, c: ti, a: c === 0 ? "i" : c === gd.c - 1 ? "f" : "m" }); });
    }
    }
    g.save(); g.beginPath(); g.rect(0, fY, W, fH); g.clip(); enche(g, ti === "#ffffff" ? "#ffffff" : "#fbf7f0", 0, fY, W, fH);
    for (let x = -80, i = 0; x < W + 80; x += 62, i++) { if (i % 2) continue; g.fillStyle = i % 4 ? outra : mist(cor, "#000000", ti === "#ffffff" ? .12 : .0); g.beginPath(); g.moveTo(x, fY + fH); g.lineTo(x + 62, fY + fH); g.lineTo(x + 62 + fH, fY); g.lineTo(x + fH, fY); g.fill(); }
    g.restore();
    enche(g, ti === "#ffffff" ? mist(cor, "#000000", .55) : "#14100d", 0, fY + fH, W, H - fY - fH);
    contato(g, M, X, fY + fH + (st ? 42 : 36), { t: st ? 66 : 60, c: "#ffffff" });
  }

  /* ========== 3. Vitrine ========== */
  const FAIXA = { poste: [.6, .53, 1.42], navalha: [.42, .42, 1.3], degrade: [.33, .4, 1.6], caramelo: [.47, .4, 1.5] };
  function vitrine(g, M, H, A) {
    const st = H > 1500, P = A.pal, papel = mist(P.cor, "#ffffff", .9), ink = mist(P.cor, "#0d0b0a", .88), T = st ? 230 : 60, B = st ? 1670 : 1290, X = 64;
    enche(g, papel, 0, 0, W, H);
    const fx = 590, fb = B - (st ? 178 : 160), f = FAIXA[A.fotoChave] || [.5, .4, 1];
    g.save(); rr(g, fx, -10, W - fx + 10, fb + 10, [0, 0, 0, 250]); g.clip(); foto(g, A.foto, fx, 0, W - fx, fb, f[0], f[1], f[2]);
    enche(g, grad(g, fx, 0, W, 0, [[0, alfa(P.cor, .16)], [1, alfa(P.cor, 0)]]), fx, 0, W - fx, fb); g.restore();
    logo(g, A.logoClaro, M, X, T, 400, st ? 170 : 120, papel, "i", ink);
    const [tit, apoio] = chamada(M), LC = fx - X - 50;
    // título em duas linhas: a última palavra na cor da barbearia
    const ps = tit.split(" "), a = ps.slice(0, -1).join(" "), b = ps[ps.length - 1];
    let y = T + (st ? 170 : 120) + (st ? 130 : 88), o = cabe(g, a, { t: st ? 82 : 70, p: 640, c: ink, e: -.045 }, LC);
    tx(g, a, X, y, o); const ob = cabe(g, b, { t: st ? 150 : 120, p: 640, c: P.funda, e: -.055 }, LC); y += ob.t * .86; tx(g, b, X - 4, y, ob);
    const linhas = M.barb && !M.vazio ? [dataCurta(M), `Com ${M.barb}`] : quebra(g, apoio, { t: st ? 36 : 32, p: 500, e: -.01 }, LC); y += st ? 80 : 68;
    linhas.forEach((s, i) => tx(g, s, X, y + i * (st ? 44 : 39), { t: st ? 36 : 32, p: 500, c: mist(ink, papel, .28), e: -.01 }));
    y += (linhas.length - 1) * 44 + (st ? 56 : 36);
    const n = M.horas.length, hD = fb - y - 6;
    if (n) {
      const gd = grade(n, LC, hD, { lx: 2.5, ly: 1.2, gx: 30, gy: 0, cols: 3, max: 176 }), alt = Math.min(hD / gd.l, gd.t * 1.42);
      M.horas.forEach((h, i) => {
        const l = i % gd.l, c = Math.floor(i / gd.l), xx = X + c * (gd.cw + 30), yy = y + l * alt;   // lê de cima para baixo, como tabela de preço
        enche(g, alfa(ink, .2), xx, yy, gd.cw, 2.5);
        tx(g, h, xx - gd.t * .03, yy + alt / 2 + gd.t * .355, { t: gd.t, p: 560, c: ink, e: -.045 });
      });
    }
    contato(g, M, X, B - 100, { t: st ? 68 : 62, c: ink, s: mist(ink, papel, .25), i: P.funda });
  }
  function quebra(g, s, o, max) { const r = []; let l = ""; s.split(" ").forEach(p => { const n = l ? l + " " + p : p; if (l && larg(g, n, o) > max) { r.push(l); l = p; } else l = n; }); r.push(l); return r; }

  /* ========== 4. Neon ========== */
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

  /* ========== 5. Placar do dia ========== */
  function placar(g, M, H, A) {
    const st = H > 1500, P = A.pal, T = st ? 230 : 52, B = st ? 1670 : 1292, X = 60, L = W - 120, cor = P.viva;
    const fundo = mist(P.cor, "#0b0b0c", .86);
    enche(g, fundo, 0, 0, W, H);
    enche(g, luz(g, W * .5, -60, 1100, [[0, alfa(P.cor, .55)], [1, alfa(P.cor, 0)]]), 0, 0, W, H);
    logo(g, A.logoEsc, M, X, T, 400, st ? 140 : 104, mist(fundo, P.cor, .3), "i", "#ffffff");
    tx(g, M.diaSem, W - X, T + (st ? 60 : 46), { t: st ? 46 : 40, p: 620, c: "#ffffff", a: "f", e: -.03 });
    tx(g, `${M.diaNum} de ${M.mes}`, W - X, T + (st ? 114 : 92), { t: st ? 40 : 35, p: 480, c: "rgba(255,255,255,.76)", a: "f", e: -.02 });
    const [tit, apoio] = chamada(M);
    if (semHora(M)) { empilha(g, tit, apoio, X, T + (st ? 200 : 146), L, B - (st ? 180 : 150), { t: 100, p: 640, e: -.05, c: "#ffffff" }, "rgba(255,255,255,.8)"); contato(g, M, X, B - (st ? 92 : 86), { t: st ? 62 : 56, c: "#ffffff", s: "rgba(255,255,255,.78)", i: cor }); return; }
    let y = T + (st ? 140 : 104) + (st ? 136 : 104);
    const o = cabe(g, tit, { t: st ? 122 : 98, p: 640, c: "#ffffff", e: -.05 }, L); tx(g, tit, X - 4, y, o);
    const sub = M.vazio ? apoio : M.barb ? `Agenda de ${M.barb}` : ""; if (sub) { y += st ? 60 : 50; tx(g, sub, X, y, cabe(g, sub, { t: st ? 42 : 36, p: 500, c: "rgba(255,255,255,.8)", e: -.015 }, L)); }
    y += st ? 76 : 50;
    // no dia cheio mostra as próximas vagas, todas acesas
    const S = M.vazio ? M.horas.map(t => ({ t, livre: true })) : M.slots, n = S.length, yC = B - (st ? 92 : 86), hD = yC - (st ? 60 : 40) - y;
    if (n) {
      const gap = n > 24 ? 12 : 16, gd = grade(n, L, hD, { lx: 2.75, ly: 1.5, gx: gap, gy: gap, cols: st ? 4 : 5, max: 190 }), y0 = y;
      const alt = Math.min((hD - (gd.l - 1) * gap) / gd.l, gd.cw * .62, 330);
      S.forEach((h, i) => {
        const x = X + (i % gd.c) * (gd.cw + gap), yy = y0 + Math.floor(i / gd.c) * (alt + gap), R = Math.min(26, alt * .22), t = Math.min(gd.t, alt * .62), my = yy + alt / 2;
        g.save();
        if (h.livre) { g.shadowColor = alfa(cor, .5); g.shadowBlur = 34; }
        rr(g, x, yy, gd.cw, alt, R); g.fillStyle = h.livre ? grad(g, 0, yy, 0, yy + alt, [[0, mist(cor, "#ffffff", .2)], [.495, cor], [.505, mist(cor, "#000000", .1)], [1, cor]]) : "rgba(0,0,0,.3)"; g.fill(); g.restore();
        tx(g, h.t, x + gd.cw / 2, my + t * .355, { t, p: h.livre ? 680 : 480, c: h.livre ? "#100d0b" : "rgba(255,255,255,.36)", a: "m", e: -.045 });
        // a emenda da plaqueta que vira, e o risco de quem já marcou
        enche(g, h.livre ? "rgba(0,0,0,.28)" : "rgba(0,0,0,.4)", x, my - 1.5, gd.cw, 3);
      });
    }
    contato(g, M, X, yC, { t: st ? 62 : 56, c: "#ffffff", s: "rgba(255,255,255,.78)", i: cor });
  }

  // sem nenhum horário para mostrar: a frase ocupa o lugar deles, uma palavra por linha
  function empilha(g, tit, apoio, x, y0, L, y1, o, cApoio) {
    const ps = tit.split(" ").reduce((a, p) => { if (a.length && (a[a.length - 1].length < 3 || p.length < 3)) a[a.length - 1] += " " + p; else a.push(p); return a; }, []);
    const lim = (y1 - y0 - 90) / ps.length; let y = y0;
    ps.forEach(p => { const q = Object.assign({}, o, { t: 100 }); q.t = Math.min(lim, 420, L / larg(g, p, q) * 100); y += q.t * (y === y0 ? .84 : 1); tx(g, p, x - q.t * .02, y, q); });
    tx(g, apoio, x, y + 90, cabe(g, apoio, { t: 48, p: 560, c: cApoio, e: -.02 }, L));
  }

  const DES = { cinema, letreiro, vitrine, neon, placar };
  /* M: dados do dia; A: { pal, foto, fotoChave, logoEsc, logoClaro }; larguraPx: tamanho de saída */
  function desenhar(chave, M, alt, A, larguraPx, cv) {
    cv = cv || document.createElement("canvas"); const k = (larguraPx || W) / W;
    cv.width = Math.round(W * k); cv.height = Math.round(alt * k);
    const g = cv.getContext("2d"); g.scale(k, k); g.save(); DES[chave](g, M, alt, A); g.restore();
    return cv;
  }
  return { MODELOS, COM_FOTO, paleta, carregarFontes, carregarFoto, carregarLogo, desenhar };
})();
