/* =========================================================
   Fenrir Digital · Marca a partir da logo (linha de produção)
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

  /* ---------- limpar a logo: tira o fundo que não é dela (print do Instagram, quadrado cinza, fundo preto/branco/colorido do JPG) ----------
     Nunca recorta pedaço da logo: o fundo sai "desmisturado" (cor para transparência), então brilho, degradê e
     letras finas continuam, e a logo mescla com qualquer fundo do tema sem quadrado de outra cor.
     op.corte  = [x0,y0,x1,y1] (0..1) recorte manual antes de tudo
     op.fundo  = true/false: apagar o fundo que encosta nas bordas (aceita degradê)
     op.redonda= "auto" | true | false: máscara redonda quando a logo é um círculo
     op.toques = [[x,y],...] (0..1 da área recortada): apagar a região tocada
     Devolve { cv, info: { fundo, redonda, corFundo, mapa } } — corFundo = cor predominante do fundo que saiu;
     mapa converte toque na prévia em ponto de op.toques */
  function limpar(fonte, op) {
    op = Object.assign({ corte: [0, 0, 1, 1], fundo: true, redonda: "auto", toques: [] }, op || {});
    const w0 = larg(fonte), h0 = alt(fonte), c = op.corte;
    const sw = Math.max(1, (c[2] - c[0]) * w0), sh = Math.max(1, (c[3] - c[1]) * h0), k = Math.min(1, (op.max || 1000) / Math.max(sw, sh));
    const cv = tela(sw * k, sh * k), cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(fonte, c[0] * w0, c[1] * h0, sw, sh, 0, 0, cv.width, cv.height);
    const W = cv.width, H = cv.height, d = cx.getImageData(0, 0, W, H), p = d.data, N = W * H;
    const fora = new Uint8Array(N);                     // 1 = não faz parte da logo
    const corDe = new Int16Array(N).fill(-1);           // de qual fundo saiu (para desmisturar a borda); -1 = apagar inteiro
    const fundos = [];                                  // cores de fundo encontradas [r,g,b]
    const info = { fundo: false, redonda: false, corFundo: null };
    const dist = (i, j) => Math.abs(p[i] - p[j]) + Math.abs(p[i + 1] - p[j + 1]) + Math.abs(p[i + 2] - p[j + 2]);
    // quanto o pixel i é desenho sobre o fundo f: 0 = é o próprio fundo, 1 = desenho puro (o "cor para transparência")
    function tinta(i, f) {
      let a = 0;
      for (let ch = 0; ch < 3; ch++) { const v = p[i * 4 + ch], b = f[ch], t = v > b ? (v - b) / (255 - b || 1) : v < b ? (b - v) / (b || 1) : 0; if (t > a) a = t; }
      return a;
    }
    const fila = new Int32Array(N), orig = new Int32Array(N);
    function circulo([x0, y0, x1, y1]) {
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (!(bw / bh > .9 && bw / bh < 1.11 && bw > 40)) return false;
      const cxm = x0 + bw / 2, cym = y0 + bh / 2, r = (bw + bh) / 4, st = Math.max(1, Math.round(Math.max(bw, bh) / 160));
      let dentro = 0, dCheio = 0, foraC = 0, fCheio = 0;
      for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) {
        const rr = Math.hypot(x + .5 - cxm, y + .5 - cym), cheio = !fora[y * W + x];
        if (rr < r * .94) { dentro++; dCheio += cheio; } else if (rr > r * 1.04) { foraC++; fCheio += cheio; }
      }
      return dentro > 0 && foraC > 0 && dCheio / dentro > .9 && fCheio / foraC < .15;
    }
    // pinta a partir das sementes: entra no vizinho que é quase o fundo (pouca tinta) ou que segue um degradê suave
    // sem fugir muito da cor de onde começou. Brilho e borda das letras entram só "pela metade" (desmisturados no fim)
    function encher(sementes, cor, fi, passo, limite) {
      passo = passo || 16; limite = limite || 50;
      let a = 0, b = 0, n = 0;
      for (const s of sementes) if (!fora[s]) { fora[s] = 1; corDe[s] = fi; fila[b] = s; orig[b++] = s; n++; }
      while (a < b) {
        const q = fila[a], o = orig[a++], x = q % W, y = (q - x) / W;
        for (let v = 0; v < 4; v++) {
          const nb = v === 0 ? (x > 0 ? q - 1 : -1) : v === 1 ? (x < W - 1 ? q + 1 : -1) : v === 2 ? (y > 0 ? q - W : -1) : (y < H - 1 ? q + W : -1);
          if (nb < 0 || fora[nb]) continue;
          if (p[nb * 4 + 3] < 40 || tinta(nb, cor) <= .3 || (p[q * 4 + 3] >= 40 && dist(nb * 4, q * 4) <= passo && dist(nb * 4, o * 4) <= limite)) { fora[nb] = 1; corDe[nb] = fi; fila[b] = nb; orig[b++] = o; n++; }
        }
      }
      return n;
    }
    // pedaços do desenho (componentes ligados): rótulo, tamanho e caixa de cada um
    function pedacos() {
      const rot = new Int32Array(N).fill(-1), tam = [], cx0 = [], cy0 = [], cx1 = [], cy1 = [];
      for (let s0 = 0; s0 < N; s0++) {
        if (fora[s0] || rot[s0] >= 0) continue;
        const id = tam.length; let a = 0, b = 0, n = 0, X0 = W, Y0 = H, X1 = -1, Y1 = -1; fila[b++] = s0; rot[s0] = id;
        while (a < b) {
          const q = fila[a++], x = q % W, y = (q - x) / W; n++;
          if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y;
          if (x > 0 && !fora[q - 1] && rot[q - 1] < 0) { rot[q - 1] = id; fila[b++] = q - 1; }
          if (x < W - 1 && !fora[q + 1] && rot[q + 1] < 0) { rot[q + 1] = id; fila[b++] = q + 1; }
          if (y > 0 && !fora[q - W] && rot[q - W] < 0) { rot[q - W] = id; fila[b++] = q - W; }
          if (y < H - 1 && !fora[q + W] && rot[q + W] < 0) { rot[q + W] = id; fila[b++] = q + W; }
        }
        tam.push(n); cx0.push(X0); cy0.push(Y0); cx1.push(X1); cy1.push(Y1);
      }
      let im = -1; tam.forEach((v, i) => { if (im < 0 || v > tam[im]) im = i; });
      return { rot, tam, cx0, cy0, cx1, cy1, im };
    }
    for (let i = 0; i < N; i++) if (p[i * 4 + 3] < 40) fora[i] = 1;   // o que já é transparente
    // fundo das bordas; repete na caixa que sobrou (print: moldura escura do app + quadrado cinza da foto)
    const caixa = () => { let a = W, b = H, c2 = -1, d2 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!fora[y * W + x]) { if (x < a) a = x; if (x > c2) c2 = x; if (y < b) b = y; if (y > d2) d2 = y; }
      return c2 < 0 ? null : [a, b, c2, d2]; };
    const perto = (i, cor) => Math.abs(p[i * 4] - cor[0]) + Math.abs(p[i * 4 + 1] - cor[1]) + Math.abs(p[i * 4 + 2] - cor[2]) <= 60;
    function rodada(cx0, cy0, cx1, cy1, segunda) {
      const borda = [];
      for (let x = cx0; x <= cx1; x++) borda.push(cy0 * W + x, cy1 * W + x);
      for (let y = cy0 + 1; y < cy1; y++) borda.push(y * W + cx0, y * W + cx1);
      const opacas = borda.filter(i => !fora[i]);
      if (opacas.length < 8) return false;
      // 1º: cor predominante da borda (a mais comum, não a média: a logo pode encostar na borda)
      const cont = new Map();
      for (const i of opacas) { const kq = (p[i * 4] >> 5) << 6 | (p[i * 4 + 1] >> 5) << 3 | p[i * 4 + 2] >> 5; cont.set(kq, (cont.get(kq) || 0) + 1); }
      let kq = -1, kn = 0; cont.forEach((n, k2) => { if (n > kn) { kn = n; kq = k2; } });
      const doBalde = opacas.filter(i => ((p[i * 4] >> 5) << 6 | (p[i * 4 + 1] >> 5) << 3 | p[i * 4 + 2] >> 5) === kq);
      let ref = [0, 1, 2].map(ch => { const v = doBalde.map(i => p[i * 4 + ch]).sort((a, b) => a - b); return v[v.length >> 1]; });
      let sementes = opacas.filter(i => perto(i, ref));
      if (sementes.length / opacas.length < .5) {
        // 2º: cor dos cantos (logo redonda encostando no meio das bordas do quadrado)
        const cantos = [[cx0, cy0], [cx1, cy0], [cx0, cy1], [cx1, cy1]].map(([x, y]) => y * W + x).filter(i => !fora[i]).map(i => [p[i * 4], p[i * 4 + 1], p[i * 4 + 2]]);
        const r2 = cantos.find(c0 => cantos.filter(c1 => Math.abs(c1[0] - c0[0]) + Math.abs(c1[1] - c0[1]) + Math.abs(c1[2] - c0[2]) <= 60).length >= 3);
        if (!r2) return false;
        ref = r2; sementes = opacas.filter(i => perto(i, ref));
        if (sementes.length / opacas.length < .2) return false;
      }
      const antes = fora.slice(), antesCor = corDe.slice(), fi = fundos.length;
      fundos.push(ref);
      const n = encher(sementes, ref, fi);
      let resta = 0; for (let i = 0; i < N; i++) resta += !fora[i];
      const volta = () => { fora.set(antes); corDe.set(antesCor); fundos.pop(); return false; };
      if (resta < N * .02) return volta();
      if (segunda) {
        // depois da 1ª volta, só vale se o pedaço principal que sobrou é uma logo redonda (foto de perfil dentro do
        // quadrado do print); aí o que ficou fora dela (nome do perfil, ícones do app) também é resto do print.
        // Senão era o fundo da própria logo e volta como estava
        const P = pedacos(); if (P.im < 0) return volta();
        const bx = [P.cx0[P.im], P.cy0[P.im], P.cx1[P.im], P.cy1[P.im]];
        // e o quadrado tirado era maior que ela (o anel da própria logo não conta como quadrado do print)
        if (!circulo(bx) || (bx[2] - bx[0] + 1) * (bx[3] - bx[1] + 1) > .8 * (cx1 - cx0 + 1) * (cy1 - cy0 + 1)) return volta();
        for (let i = 0; i < N; i++) { const r = P.rot[i]; if (r < 0 || r === P.im) continue;
          if (P.cx1[r] < bx[0] || P.cx0[r] > bx[2] || P.cy1[r] < bx[1] || P.cy0[r] > bx[3]) { fora[i] = 1; corDe[i] = -1; } }
        info.print = true;
      }
      if (n <= N * .005) return volta();
      return true;
    }
    if (op.fundo) {
      let cx0 = 0, cy0 = 0, cx1 = W - 1, cy1 = H - 1;
      // logo já salva antes da limpeza: veio com margem transparente fina em volta do quadrado do print.
      // começa na caixa do desenho, se ela tem os 4 cantos cheios (um quadrado) e a margem é pequena
      const cx = caixa();
      if (cx && (cx[0] || cx[1] || cx[2] < W - 1 || cx[3] < H - 1)) {
        const mg = Math.max(cx[0], cx[1], W - 1 - cx[2], H - 1 - cx[3]) / Math.max(W, H);
        const cheios = [[cx[0], cx[1]], [cx[2], cx[1]], [cx[0], cx[3]], [cx[2], cx[3]]].filter(([x, y]) => !fora[y * W + x]).length;
        if (mg <= .04 && cheios === 4) [cx0, cy0, cx1, cy1] = cx; else cx0 = -1;
      }
      for (let volta = 0; volta < 3 && cx0 >= 0; volta++) {
        if (!rodada(cx0, cy0, cx1, cy1, volta > 0)) break;
        info.fundo = true; if (info.print) break;
        const P = pedacos(); if (P.im < 0) break;
        [cx0, cy0, cx1, cy1] = [P.cx0[P.im], P.cy0[P.im], P.cx1[P.im], P.cy1[P.im]];   // próxima volta: no pedaço principal
      }
      if (info.fundo) info.corFundo = hex(fundos[0]);
      if (info.fundo && !info.print) {
        const f = fundos[0];
        // miolo fechado da cor do fundo (dentro do "D", do "O", do círculo): também é fundo
        const cand = new Uint8Array(N); for (let i = 0; i < N; i++) if (!fora[i] && tinta(i, f) <= .1) cand[i] = 1;
        const minimo = Math.max(24, N * .0004), vis = new Uint8Array(N), miolos = [];
        for (let s0 = 0; s0 < N; s0++) {
          if (!cand[s0] || vis[s0]) continue;
          let a = 0, b = 0; fila[b++] = s0; vis[s0] = 1;
          while (a < b) { const q = fila[a++], x = q % W, y = (q - x) / W;
            for (const nb of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1]) if (nb >= 0 && cand[nb] && !vis[nb]) { vis[nb] = 1; fila[b++] = nb; } }
          if (b >= minimo) for (let j = 0; j < b; j++) miolos.push(fila[j]);
        }
        encher(miolos, f, 0);   // o miolo recebe o mesmo tratamento do fundo de fora (sombra suave junto)
      }
    }
    // toques: apagar a parte que sobrou
    for (const [tx, ty] of op.toques || []) {
      const x = Math.max(0, Math.min(W - 1, Math.round(tx * (W - 1)))), y = Math.max(0, Math.min(H - 1, Math.round(ty * (H - 1))));
      const s = y * W + x; if (fora[s]) continue;
      encher([s], [p[s * 4], p[s * 4 + 1], p[s * 4 + 2]], -1, 26, 80);   // o que o toque apaga sai inteiro
    }
    // aplica: o fundo vira transparência "desmisturada" — o pixel guarda só a parte que é desenho (brilho, sombra,
    // serrilhado da letra) e solta a cor do fundo. Assim não sobra quadrado nem contorno escuro em fundo nenhum
    const faixa = new Int16Array(N).fill(-1);            // 2 px de desenho encostado no fundo: borda das letras
    for (let i = 0; i < N; i++) { if (fora[i] || p[i * 4 + 3] < 40) continue; const x = i % W, y = (i - x) / W;
      for (let dy = -2; dy <= 2 && faixa[i] < 0; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx; if (fora[j] && corDe[j] >= 0) { faixa[i] = corDe[j]; break; } } }
    // fundo local: o fundo longe da logo (mais de 8 px) sai inteiro e empresta a cor dele ao brilho e à borda
    // vizinhos — assim fundo em degradê (vinheta, luz no meio) não deixa névoa
    const R = 8, dd = new Uint8Array(N).fill(255), local = new Int32Array(N).fill(-1);
    { let a = 0, b = 0;
      for (let i = 0; i < N; i++) if (!fora[i] && p[i * 4 + 3] >= 40) { dd[i] = 0; fila[b++] = i; }
      while (a < b) { const q = fila[a++], x = q % W, y = (q - x) / W; if (dd[q] > R) continue;
        for (const nb of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1])
          if (nb >= 0 && dd[nb] === 255 && fora[nb]) { dd[nb] = dd[q] + 1; fila[b++] = nb; } }
      a = 0; b = 0;
      for (let i = 0; i < N; i++) if (fora[i] && corDe[i] >= 0 && dd[i] > R) { local[i] = i; fila[b++] = i; }
      while (a < b) { const q = fila[a++], x = q % W, y = (q - x) / W;
        for (const nb of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1])
          if (nb >= 0 && local[nb] < 0 && ((fora[nb] && corDe[nb] >= 0) || faixa[nb] >= 0)) { local[nb] = local[q]; fila[b++] = nb; } } }
    const corLocal = (i, fi) => { const s = local[i]; return s >= 0 ? [p[s * 4], p[s * 4 + 1], p[s * 4 + 2]] : fundos[fi]; };
    function desmisturar(i, f, apagaSeForte) {
      const t = tinta(i, f);
      if (apagaSeForte && t > .3) { p[i * 4 + 3] = 0; return; }   // entrou pelo degradê do fundo: é fundo
      const a = Math.max(0, Math.min(1, (t - .07) / .93));
      if (a <= .01) { p[i * 4 + 3] = 0; return; }
      for (let ch = 0; ch < 3; ch++) p[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(f[ch] + (p[i * 4 + ch] - f[ch]) / a)));
      p[i * 4 + 3] = Math.round(p[i * 4 + 3] * a);
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (fora[i]) { if (corDe[i] < 0 || p[i * 4 + 3] < 40 || local[i] === i) p[i * 4 + 3] = 0; else desmisturar(i, corLocal(i, corDe[i]), true); }
      else if (faixa[i] >= 0) desmisturar(i, corLocal(i, faixa[i]), false);
      if (p[i * 4 + 3] < 24) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
    cx.putImageData(d, 0, 0);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // é um círculo? (caixa quase quadrada, miolo cheio, cantos vazios)
    const redonda = op.redonda === true || (op.redonda === "auto" && circulo([x0, y0, x1, y1]));
    info.redonda = !!redonda;
    let ox, oy, ow, oh;
    if (redonda) { const lado = Math.max(bw, bh); ox = Math.round(x0 + bw / 2 - lado / 2); oy = Math.round(y0 + bh / 2 - lado / 2); ow = oh = lado; }
    else { const m = Math.round(Math.max(bw, bh) * .02); ox = x0 - m; oy = y0 - m; ow = bw + 2 * m; oh = bh + 2 * m; }
    const out = tela(ow, oh), ox2 = out.getContext("2d");
    if (redonda) { ox2.beginPath(); ox2.arc(ow / 2, oh / 2, ow / 2 - .5, 0, Math.PI * 2); ox2.clip(); }
    ox2.drawImage(cv, -ox, -oy);
    // toque na prévia (0..1 da saída) -> ponto de op.toques (0..1 da área recortada)
    info.mapa = (u, v) => [(ox + u * ow) / (W - 1), (oy + v * oh) / (H - 1)];
    out.efFundo = info.corFundo;   // analisar() lê: o tema acompanha o fundo que a logo tinha
    return { cv: out, info, op };
  }

  /* ---------- tela de ajuste (prévia antes de salvar; funciona no toque do iPhone) ----------
     ajustar(fonte, opInicial) -> Promise<{ cv, file, op, info } | null (cancelou)> */
  let estiloOk = false;
  function estilo() {
    if (estiloOk) return; estiloOk = true;
    const s = document.createElement("style");
    s.textContent = `.efm-ov{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:12px;font:15px/1.4 system-ui,-apple-system,sans-serif}
.efm-box{background:#17181b;color:#f1f1f3;border:1px solid #2c2e33;border-radius:16px;width:min(460px,100%);max-height:100%;overflow:auto;padding:16px;display:grid;gap:12px;-webkit-overflow-scrolling:touch}
.efm-box h3{margin:0;font-size:18px}.efm-box p{margin:0;color:#a5a7ad;font-size:13px}
.efm-area{position:relative;border-radius:12px;overflow:hidden;height:min(52vh,340px);display:flex;align-items:center;justify-content:center;touch-action:none;
background:#fff;background-image:conic-gradient(#d9d9de 25%,#fff 0 50%,#d9d9de 0 75%,#fff 0);background-size:20px 20px}
.efm-area.escuro{background:#0e0f11;background-image:none}
.efm-area canvas,.efm-area img{max-width:100%;max-height:100%;display:block;user-select:none;-webkit-user-select:none;-webkit-user-drag:none}
.efm-corte{position:relative;overflow:hidden;max-width:100%;max-height:100%;outline:2px dashed #fff;box-shadow:0 0 0 999px rgba(0,0,0,.35)}
.efm-corte img{position:absolute;left:0;top:0;max-width:none;max-height:none;transform-origin:0 0}
.efm-seg{display:flex;gap:4px;background:#0e0f11;border-radius:10px;padding:3px}.efm-seg button{flex:1;min-height:40px;border:0;border-radius:8px;background:none;color:#c9cbd1;font:inherit;font-size:14px}
.efm-seg button.on{background:#2f3239;color:#fff;font-weight:600}
.efm-lin{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.efm-lin>*{flex:1}
.efm-b{min-height:44px;border-radius:10px;border:1px solid #3a3d44;background:#22242a;color:#f1f1f3;font:inherit;font-size:15px;padding:0 12px}
.efm-b.prim{background:#e9c46a;color:#141414;border-color:#e9c46a;font-weight:700}.efm-b:disabled{opacity:.45}
.efm-chk{display:flex;align-items:center;gap:10px;min-height:40px}.efm-chk input{width:22px;height:22px}
.efm-zoom{width:100%;height:32px}`;
    document.head.appendChild(s);
  }
  function ajustar(fonte, inicial) {
    estilo();
    return new Promise(fim => {
      const op = Object.assign({ corte: [0, 0, 1, 1], fundo: true, redonda: "auto", toques: [] }, inicial || {});
      op.toques = (op.toques || []).slice();
      const ov = document.createElement("div"); ov.className = "efm-ov";
      ov.innerHTML = `<div class="efm-box" role="dialog" aria-label="Ajustar logo">
        <h3>Ajustar logo</h3>
        <div class="efm-seg" data-k="vista"><button data-v="res" class="on">Resultado</button><button data-v="corte">Recortar</button></div>
        <div class="efm-area" id="efmArea"></div>
        <p id="efmDica"></p>
        <div id="efmRes" style="display:grid;gap:10px">
          <label class="efm-chk"><input type="checkbox" id="efmFundo"> Remover o fundo (o que encosta nas bordas)</label>
          <div><p style="margin-bottom:6px">Formato</p><div class="efm-seg" data-k="redonda"><button data-v="auto">Automático</button><button data-v="sim">Redonda</button><button data-v="nao">Como está</button></div></div>
          <div class="efm-lin"><button class="efm-b" id="efmDesf">Desfazer toque</button><button class="efm-b" id="efmVer">Ver no escuro</button></div>
        </div>
        <div id="efmCorte" hidden style="display:grid;gap:8px"><p>Zoom</p><input type="range" class="efm-zoom" id="efmZoom" min="1" max="5" step="0.01" value="1">
          <button class="efm-b" id="efmCorteLimpo">Sem recorte</button></div>
        <div class="efm-lin"><button class="efm-b" id="efmOrig">Usar original</button></div>
        <div class="efm-lin"><button class="efm-b" id="efmCanc">Cancelar</button><button class="efm-b prim" id="efmOk">Usar esta logo</button></div>
      </div>`;
      document.body.appendChild(ov);
      const $ = s => ov.querySelector(s), area = $("#efmArea");
      let vista = "res", res = null, escuro = false;
      const fechar = v => { ov.remove(); fim(v); };
      const marcarSeg = () => {
        ov.querySelectorAll('[data-k="vista"] button').forEach(b => b.classList.toggle("on", b.dataset.v === vista));
        const rv = op.redonda === true ? "sim" : op.redonda === false ? "nao" : "auto";
        ov.querySelectorAll('[data-k="redonda"] button').forEach(b => b.classList.toggle("on", b.dataset.v === rv));
      };
      function desenharRes() {
        res = limpar(fonte, op);
        area.innerHTML = ""; area.classList.toggle("escuro", escuro); area.appendChild(res.cv);
        res.cv.style.cursor = "crosshair";
        $("#efmFundo").checked = !!op.fundo; $("#efmDesf").disabled = !op.toques.length;
        const partes = [];
        if (res.info.fundo) partes.push("fundo removido"); if (res.info.redonda) partes.push("recorte redondo");
        if (op.toques.length) partes.push(op.toques.length + (op.toques.length > 1 ? " partes apagadas" : " parte apagada"));
        $("#efmDica").textContent = (partes.length ? "Feito: " + partes.join(", ") + ". " : "") + "Sobrou algo que não é da logo? Toque em cima para apagar.";
        res.cv.onclick = e => {
          const r = res.cv.getBoundingClientRect();
          op.toques.push(res.info.mapa((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)); desenharRes();
        };
      }
      // recorte: a moldura mostra a imagem inteira; zoom e arrastar escolhem a parte
      let zoom = 1, px = 0, py = 0;
      function desenharCorte() {
        area.innerHTML = ""; area.classList.remove("escuro");
        const w0 = larg(fonte), h0 = alt(fonte), ar = area.getBoundingClientRect();
        const k = Math.min((ar.width - 16) / w0, (ar.height - 16) / h0), fw = w0 * k, fh = h0 * k;
        const moldura = document.createElement("div"); moldura.className = "efm-corte"; moldura.style.width = fw + "px"; moldura.style.height = fh + "px";
        const im = document.createElement("img"); im.src = fonte.toDataURL ? fonte.toDataURL() : fonte.src; im.style.width = fw + "px"; im.style.height = fh + "px"; im.draggable = false;
        moldura.appendChild(im); area.appendChild(moldura);
        const c = op.corte; zoom = 1 / Math.max(c[2] - c[0], c[3] - c[1]); px = c[0]; py = c[1];
        $("#efmZoom").value = zoom;
        const aplicar = () => {
          const t = 1 / zoom; px = Math.max(0, Math.min(1 - t, px)); py = Math.max(0, Math.min(1 - t, py));
          im.style.transform = `scale(${zoom}) translate(${-px * fw}px,${-py * fh}px)`;
          op.corte = [px, py, px + t, py + t];
        };
        $("#efmZoom").oninput = e => { const cxp = px + .5 / zoom, cyp = py + .5 / zoom; zoom = +e.target.value; px = cxp - .5 / zoom; py = cyp - .5 / zoom; aplicar(); };
        let ini = null;
        moldura.onpointerdown = e => { ini = { x: e.clientX, y: e.clientY, px, py }; moldura.setPointerCapture(e.pointerId); };
        moldura.onpointermove = e => { if (!ini) return; px = ini.px - (e.clientX - ini.x) / (fw * zoom); py = ini.py - (e.clientY - ini.y) / (fh * zoom); aplicar(); };
        moldura.onpointerup = moldura.onpointercancel = () => { ini = null; };
        aplicar();
        $("#efmDica").textContent = "Use o zoom e arraste a imagem para deixar só a logo dentro da moldura.";
      }
      function mostrar() {
        marcarSeg(); $("#efmRes").hidden = vista !== "res"; $("#efmCorte").hidden = vista !== "corte";
        $("#efmRes").style.display = vista === "res" ? "grid" : "none"; $("#efmCorte").style.display = vista === "corte" ? "grid" : "none";
        if (vista === "res") desenharRes(); else desenharCorte();
      }
      ov.querySelector('[data-k="vista"]').onclick = e => { const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.v === "corte" && vista !== "corte") op.toques = []; vista = b.dataset.v; mostrar(); };
      ov.querySelector('[data-k="redonda"]').onclick = e => { const b = e.target.closest("button"); if (!b) return;
        op.redonda = b.dataset.v === "sim" ? true : b.dataset.v === "nao" ? false : "auto"; marcarSeg(); desenharRes(); };
      $("#efmFundo").onchange = e => { op.fundo = e.target.checked; desenharRes(); };
      $("#efmDesf").onclick = () => { op.toques.pop(); desenharRes(); };
      $("#efmVer").onclick = () => { escuro = !escuro; $("#efmVer").textContent = escuro ? "Ver no xadrez" : "Ver no escuro"; desenharRes(); };
      $("#efmCorteLimpo").onclick = () => { op.corte = [0, 0, 1, 1]; desenharCorte(); };
      $("#efmCanc").onclick = () => fechar(null);
      $("#efmOrig").onclick = async () => {
        const o = { corte: [0, 0, 1, 1], fundo: false, redonda: false, toques: [] }, r = limpar(fonte, o);
        fechar({ cv: r.cv, file: await arquivoDeTela(r.cv, "logo"), op: o, info: r.info });
      };
      $("#efmOk").onclick = async () => {
        if (vista !== "res") desenharRes();
        fechar({ cv: res.cv, file: await arquivoDeTela(res.cv, "logo"), op: JSON.parse(JSON.stringify(op)), info: res.info });
      };
      mostrar();
    });
  }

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
      if (sat < .18 || mx < 60) { cinza++; continue; }   // quase preto (sombra, preto do JPG) não é cor da marca
      const k = hex(p.slice(0, 3).map(v => Math.min(255, Math.round(v / 20) * 20)));
      cont[k] = (cont[k] || 0) + (1 + sat * 2) * (.3 + L);   // tom mais claro pesa mais: o dourado é o brilho, não a sombra marrom
    }
    if (!n) return { vazia: true, transparente: transp, fundo, fundoOrig: img.efFundo || null, cores: [], monocromatica: true, tinta: .5, caixa: [0, 0, 1, 1] };
    const cores = Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const colorido = n - cinza;
    const mono = colorido / n < .06;
    const cor1 = mono ? null : cores[0];
    const cor2 = mono ? null : (cores.find(c => { const a = rgb(c), b = rgb(cor1); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 110; }) || null);
    // logo redonda já recortada (fundo transparente): o ícone usa o círculo inteiro
    let redonda = false;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (transp && bw / bh > .9 && bw / bh < 1.11 && bw > 20) {
      const cxm = x0 + bw / 2, cym = y0 + bh / 2, r = (bw + bh) / 4; let dt = 0, dc = 0, ft = 0, fc = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const rr = Math.hypot(x + .5 - cxm, y + .5 - cym), ch = at(x, y)[3] >= 40;
        if (rr < r * .9) { dt++; dc += ch; } else if (rr > r * 1.06) { ft++; fc += ch; } }
      redonda = dt > 0 && ft > 0 && dc / dt > .9 && fc / ft < .15;
    }
    return {
      transparente: transp, fundo, fundoOrig: img.efFundo || null, monocromatica: mono, redonda, cores: cores.slice(0, 6), cor1, cor2, tinta: somaL / n,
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
  // cor de fundo que é marca (azul, vermelho...) e não preto, branco ou cinza
  function colorida(h) { if (!h) return false; const [, S, L] = hsl(h); return S > .25 && L > .1 && L < .9; }
  function temaDaLogo(a, nicho, forcarModo) {
    // fundo que a logo tinha antes da limpeza: o tema acompanha (preto -> escuro, branco -> claro) e, se a logo
    // tinha fundo colorido (azul, vermelho...), essa é a cor da marca e a cor do desenho vira a secundária
    const fo = a && a.fundoOrig, deFundo = colorida(fo), cor = deFundo ? fo : a && a.cor1 ? a.cor1 : null;
    const preset = presetDaCor(cor, nicho);
    let modo = nicho === "oficina" ? "escuro" : "escuro";
    if (a && !a.vazia) {
      if (a.fundo) modo = lum(a.fundo) > .5 ? "claro" : "escuro";                      // logo com fundo próprio: acompanha
      else if (fo) modo = lum(fo) > .4 ? "claro" : "escuro";                           // fundo tirado na limpeza: acompanha
      else if (!a.monocromatica && a.tinta < .12) modo = "claro";                     // desenho colorido e escuro: fundo claro
    }
    if (forcarModo) modo = forcarModo;
    const base = cor;
    const sec = deFundo && a.cor1 ? a.cor1 : a && a.cor2 ? a.cor2 : base ? misturar(base, "#000000", .25) : null;
    const cores = base ? {
      escuro: { cor1: legivel(base, "escuro", preset), cor2: legivel(sec, "escuro", preset) },
      claro: { cor1: legivel(base, "claro", preset), cor2: legivel(sec, "claro", preset) }
    } : null;
    const t = { preset, modo, fonte: nicho === "oficina" ? "forte" : "classica" };
    if (cores) { t.usar = "marca"; t.cores = cores; t.cor1 = cores[modo].cor1; t.cor2 = cores[modo].cor2; }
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
    const caixa = tam * (a && a.redonda ? .94 : a && a.fundo ? .86 : .7), k = Math.min(caixa / arte.width, caixa / arte.height);
    const w = arte.width * k, h = arte.height * k;
    cx.drawImage(arte, (tam - w) / 2, (tam - h) / 2, w, h);
    return cv;
  }
  function blob(cv, tipo, q) { return new Promise(ok => cv.toBlob(b => ok(b), tipo || "image/png", q)); }
  // leve=true (capas): tenta WEBP com transparência, que fica bem menor que PNG e abre mais rápido no
  // link do cliente; o navegador que não gera WEBP (alguns iPhones) devolve PNG e segue como antes
  async function arquivo(cv, nome, leve) {
    let b = null;
    if (leve) { const w = await blob(cv, "image/webp", .86); if (w && w.type === "image/webp") b = w; }
    if (!b) { b = await blob(cv, "image/png"); if (b.size > 950 * 1024) b = await blob(cv, "image/webp", .9); }
    return new File([b], nome + (b.type === "image/webp" ? ".webp" : ".png"), { type: b.type });
  }
  // tudo de uma vez: ícone + arte nas duas versões
  async function arquivos(img, a, tema) {
    return {
      icone: await arquivo(icone(img, a, tema, 512), "logo"),
      arteEscuro: await arquivo(arteParaModo(img, a, "escuro"), "arte-escuro", true),
      arteClaro: await arquivo(arteParaModo(img, a, "claro"), "arte-claro", true)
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
    let img = await carregar(fonte);
    if (op.limpar !== false) img = limpar(img, op.ajuste).cv;   // tira fundo de print, quadrado cinza etc.
    const a = analisar(img);
    if (op.fundoLogo && !a.fundoOrig) a.fundoOrig = op.fundoLogo;   // logo já limpa no ajuste: o fundo que ela tinha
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

  window.EFMarca = { limpar, ajustar, monograma, arquivoDeTela, montarPelaLogo, carregar, analisar, temaDaLogo, presetDaCor, legivel, arteParaModo, icone, arquivos, dataUrl, contraste, lum, misturar, FUNDO };
})();
