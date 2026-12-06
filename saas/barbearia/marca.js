/* =========================================================
   EF Criações · Marca a partir da logo (linha de produção)
   Recebe a logo do cliente e devolve, sem ninguém mexer em cor:
   - as cores da marca (principal e secundária)
   - o tema base mais parecido e o fundo (claro ou escuro)
   - a cor ajustada para ler bem no fundo claro E no escuro
   - os arquivos prontos: ícone 512×512 e a arte da capa,
     com versão clara (para fundo escuro) e escura (para fundo claro)
   Tudo roda no navegador. Usado pela área da EF (assistente de
   cliente novo e gerador de demo) e pela ficha do cliente.
   ========================================================= */
(function () {
  "use strict";
  const pad = n => (n < 16 ? "0" : "") + n.toString(16);
  const hex = ([r, g, b]) => "#" + [r, g, b].map(v => pad(Math.max(0, Math.min(255, Math.round(v))))).join("");
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function lum(h) { const c = (Array.isArray(h) ? h : rgb(h)).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
  function contraste(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function misturar(h, alvo, t) { const a = rgb(h), b = rgb(alvo); return hex(a.map((v, i) => v + (b[i] - v) * t)); }
  function hsl(h) {
    const [r, g, b] = rgb(h).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    H *= 60; if (H < 0) H += 360;
    return [H, s, l];
  }

  // fundos dos temas (iguais ao tema.css)
  const FUNDO = {
    escuro: { "preto-prata": "#0C0C0D", "preto-dourado": "#0B0A08", "bordo-cobre": "#150A0D", "azul-marinho": "#080D16", "verde-musgo": "#0A0D0A", "grafite-laranja": "#0E0F11", "vermelho-carbono": "#0D0D0E" },
    cardEscuro: { "preto-prata": "#1B1B1E", "preto-dourado": "#1A1712", "bordo-cobre": "#26131A", "azul-marinho": "#131C2B", "verde-musgo": "#161D16", "grafite-laranja": "#1C1F23", "vermelho-carbono": "#1C1C1E" },
    claro: "#F5F4F1", cardClaro: "#FFFFFF"
  };

  // cor que passa de 3:1 (botões e títulos) no fundo e no card do modo
  function legivel(cor, modo, preset) {
    const fundos = modo === "claro" ? [FUNDO.claro, FUNDO.cardClaro] : [FUNDO.escuro[preset] || "#0E0F11", FUNDO.cardEscuro[preset] || "#1C1F23"];
    const alvo = modo === "claro" ? "#000000" : "#FFFFFF";
    let c = cor;
    for (let i = 0; i < 20 && Math.min(...fundos.map(f => contraste(c, f))) < 3.2; i++) c = misturar(c, alvo, .08);
    return c;
  }

  /* ---------- abrir a imagem (arquivo, blob, url ou colado) ---------- */
  function carregar(fonte) {
    return new Promise((ok, ko) => {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => ok(img); img.onerror = () => ko(new Error("Não deu para abrir essa imagem. Use PNG, JPG, WEBP ou SVG."));
      img.src = typeof fonte === "string" ? fonte : URL.createObjectURL(fonte);
    });
  }
  function tela(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  const larg = img => img.naturalWidth || img.width || 512, alt = img => img.naturalHeight || img.height || 512;

  /* ---------- ler a logo ---------- */
  function analisar(img) {
    const N = 128, w = larg(img), h = alt(img), esc = Math.min(1, N / Math.max(w, h));
    const cv = tela(w * esc, h * esc), cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    const { data: px } = cx.getImageData(0, 0, cv.width, cv.height), W = cv.width, H = cv.height;
    const at = (x, y) => { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };

    // fundo: transparente, ou a cor sólida das bordas
    const borda = [];
    for (let x = 0; x < W; x++) { borda.push(at(x, 0), at(x, H - 1)); }
    for (let y = 0; y < H; y++) { borda.push(at(0, y), at(W - 1, y)); }
    const transp = borda.filter(p => p[3] < 40).length / borda.length > .5;
    let fundo = null;
    if (!transp) {
      const m = [0, 1, 2].map(i => borda.reduce((s, p) => s + p[i], 0) / borda.length);
      const dist = borda.filter(p => Math.abs(p[0] - m[0]) + Math.abs(p[1] - m[1]) + Math.abs(p[2] - m[2]) < 60).length / borda.length;
      if (dist > .6) fundo = hex(m);
    }
    const ehFundo = p => p[3] < 40 || (fundo && (() => { const f = rgb(fundo); return Math.abs(p[0] - f[0]) + Math.abs(p[1] - f[1]) + Math.abs(p[2] - f[2]) < 48; })());

    // desenho (sem o fundo): caixa, cores e se é preto/branco
    let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0, somaL = 0, cinza = 0;
    const cont = {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = at(x, y); if (ehFundo(p)) continue;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const c = hex(p), L = lum(c); somaL += L;
      const mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]), sat = mx ? (mx - mn) / mx : 0;
      if (sat < .18 || mx < 35) { cinza++; continue; }
      const k = hex(p.slice(0, 3).map(v => Math.min(255, Math.round(v / 20) * 20)));
      cont[k] = (cont[k] || 0) + 1 + sat * 2;
    }
    if (!n) return { vazia: true, transparente: transp, fundo, cores: [], monocromatica: true, tinta: .5, caixa: [0, 0, 1, 1] };
    const cores = Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const colorido = n - cinza;
    const mono = colorido / n < .06;
    const cor1 = mono ? null : cores[0];
    const cor2 = mono ? null : (cores.find(c => { const a = rgb(c), b = rgb(cor1); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 110; }) || null);
    return {
      transparente: transp, fundo, monocromatica: mono, cores: cores.slice(0, 6), cor1, cor2, tinta: somaL / n,
      caixa: [x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H]
    };
  }

  /* ---------- logo -> tema ---------- */
  function presetDaCor(c, nicho) {
    if (!c) return nicho === "oficina" ? "grafite-laranja" : "preto-dourado";
    const [H, S, Lz] = hsl(c);
    if (S < .15) return "preto-prata";
    if (H >= 345 || H < 15) return Lz < .3 ? "bordo-cobre" : "vermelho-carbono";
    if (H < 38) return S < .5 || Lz < .3 ? "bordo-cobre" : "grafite-laranja";
    if (H < 66) return "preto-dourado";
    if (H < 165) return "verde-musgo";
    if (H < 262) return "azul-marinho";
    return "preto-prata";
  }
  function temaDaLogo(a, nicho, forcarModo) {
    const preset = presetDaCor(a && a.cor1, nicho);
    let modo = nicho === "oficina" ? "escuro" : "escuro";
    if (a && !a.vazia) {
      if (a.fundo) modo = lum(a.fundo) > .5 ? "claro" : "escuro";                      // logo com fundo próprio: acompanha
      else if (!a.monocromatica && a.tinta < .12) modo = "claro";                     // desenho colorido e escuro: fundo claro
    }
    if (forcarModo) modo = forcarModo;
    const base = a && a.cor1 ? a.cor1 : null;
    const sec = a && a.cor2 ? a.cor2 : base ? misturar(base, "#000000", .25) : null;
    const cores = base ? {
      escuro: { cor1: legivel(base, "escuro", preset), cor2: legivel(sec, "escuro", preset) },
      claro: { cor1: legivel(base, "claro", preset), cor2: legivel(sec, "claro", preset) }
    } : null;
    const t = { preset, modo, fonte: nicho === "oficina" ? "forte" : "classica" };
    if (cores) { t.cores = cores; t.cor1 = cores[modo].cor1; t.cor2 = cores[modo].cor2; }
    return t;
  }

  /* ---------- arquivos prontos ---------- */
  // versão "clara" (desenho branco, para fundo escuro) ou "escura" (desenho grafite, para fundo claro) de logos de uma cor só
  function recolorir(cv, cor) {
    const cx = cv.getContext("2d"), d = cx.getImageData(0, 0, cv.width, cv.height), p = d.data, [r, g, b] = rgb(cor);
    for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 8) continue; p[i] = r; p[i + 1] = g; p[i + 2] = b; }
    cx.putImageData(d, 0, 0); return cv;
  }
  function recorte(img, a, max) {
    const w = larg(img), h = alt(img), [x0, y0, x1, y1] = a && !a.vazia && !a.fundo ? a.caixa : [0, 0, 1, 1];
    const sw = (x1 - x0) * w, sh = (y1 - y0) * h, k = Math.min(1, max / Math.max(sw, sh));
    const cv = tela(sw * k, sh * k); cv.getContext("2d").drawImage(img, x0 * w, y0 * h, sw, sh, 0, 0, cv.width, cv.height);
    return cv;
  }
  // a arte que fica boa no fundo do modo (troca a cor do desenho só se ele sumiria)
  function arteParaModo(img, a, modo, max) {
    const cv = recorte(img, a, max || 900);
    if (a && !a.vazia && a.transparente && a.monocromatica) {
      if (modo === "escuro" && a.tinta < .35) recolorir(cv, "#F4F4F5");
      if (modo === "claro" && a.tinta > .6) recolorir(cv, "#18171B");
    }
    return cv;
  }
  function icone(img, a, tema, tam) {
    tam = tam || 512;
    const cv = tela(tam, tam), cx = cv.getContext("2d");
    const fundo = a && a.fundo ? a.fundo : tema.modo === "claro" ? "#FFFFFF" : (FUNDO.escuro[tema.preset] || "#0E0F11");
    cx.fillStyle = fundo; cx.fillRect(0, 0, tam, tam);
    const arte = arteParaModo(img, a, lum(fundo) > .5 ? "claro" : "escuro", tam);
    const caixa = tam * (a && a.fundo ? .86 : .7), k = Math.min(caixa / arte.width, caixa / arte.height);
    const w = arte.width * k, h = arte.height * k;
    cx.drawImage(arte, (tam - w) / 2, (tam - h) / 2, w, h);
    return cv;
  }
  function blob(cv, tipo, q) { return new Promise(ok => cv.toBlob(b => ok(b), tipo || "image/png", q)); }
  async function arquivo(cv, nome) {
    let b = await blob(cv, "image/png");
    if (b.size > 950 * 1024) b = await blob(cv, "image/webp", .9);
    return new File([b], nome + (b.type === "image/webp" ? ".webp" : ".png"), { type: b.type });
  }
  // tudo de uma vez: ícone + arte nas duas versões
  async function arquivos(img, a, tema) {
    return {
      icone: await arquivo(icone(img, a, tema, 512), "logo"),
      arteEscuro: await arquivo(arteParaModo(img, a, "escuro"), "arte-escuro"),
      arteClaro: await arquivo(arteParaModo(img, a, "claro"), "arte-claro")
    };
  }
  // versão pequena embutida no link da demo (quando ainda não há banco)
  function dataUrl(cv, max, q) {
    const k = Math.min(1, max / Math.max(cv.width, cv.height)), c = tela(cv.width * k, cv.height * k);
    c.getContext("2d").drawImage(cv, 0, 0, c.width, c.height);
    const w = c.toDataURL("image/webp", q || .8);
    return /^data:image\/webp/.test(w) ? w : c.toDataURL("image/png");
  }

  // um arquivo de logo -> tema completo + arquivos enviados (ícone, capa clara e escura)
  // enviar(file, nome) -> url pública (Storage do Supabase, ou data: na demonstração)
  async function montarPelaLogo(fonte, op) {
    op = op || {};
    const img = await carregar(fonte), a = analisar(img);
    if (a.vazia) throw new Error("A imagem parece vazia. Tente outra versão da logo.");
    const tema = Object.assign({}, op.temaAtual || {}, temaDaLogo(a, op.nicho, op.modo));
    if (!tema.cores) { delete tema.cor1; delete tema.cor2; delete tema.cores; }
    const f = await arquivos(img, a, tema), env = op.enviar;
    const [icone, escuro, claro] = await Promise.all([env(f.icone, "logo"), env(f.arteEscuro, "arte-escuro"), env(f.arteClaro, "arte-claro")]);
    tema.artes = { escuro, claro };
    return { tema, logo_url: icone, logo_arte_url: tema.modo === "claro" ? claro : escuro, analise: a, img };
  }

  // cliente sem logo: monograma com as iniciais (dá para trocar depois)
  function monograma(nome, cor, fundo) {
    const palavras = String(nome || "?").replace(/\b(barbearia|barber|barbershop|oficina|mec[aâ]nica|auto|center|centro|studio|do|da|de|dos|das|e)\b/gi, " ").trim().split(/\s+/).filter(Boolean);
    const txt = ((palavras[0] || nome || "?")[0] + ((palavras[1] || "")[0] || "")).toUpperCase();
    const cv = tela(512, 512), cx = cv.getContext("2d");
    cx.fillStyle = fundo || "#111111"; cx.beginPath(); cx.arc(256, 256, 256, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = cor || "#D4AF5F"; cx.lineWidth = 14; cx.beginPath(); cx.arc(256, 256, 228, 0, Math.PI * 2); cx.stroke();
    cx.fillStyle = cor || "#D4AF5F"; cx.textAlign = "center"; cx.textBaseline = "middle";
    cx.font = "700 " + (txt.length > 1 ? 210 : 260) + "px Georgia, serif"; cx.fillText(txt, 256, 272);
    return cv;
  }
  function arquivoDeTela(cv, nome) { return new Promise(ok => cv.toBlob(b => ok(new File([b], (nome || "logo") + ".png", { type: "image/png" })), "image/png")); }

  window.EFMarca = { monograma, arquivoDeTela, montarPelaLogo, carregar, analisar, temaDaLogo, presetDaCor, legivel, arteParaModo, icone, arquivos, dataUrl, contraste, lum, misturar, FUNDO };
})();
