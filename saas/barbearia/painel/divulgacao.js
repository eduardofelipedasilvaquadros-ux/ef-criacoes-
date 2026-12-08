/* =========================================================
   Painel da barbearia · Divulgação de horários livres
   (carregar DEPOIS do painel.js; entra no menu por PainelExtra)

   - Arte fixa no layout de cartaz (kraft, faixa escura, caixa clara
     com MANHÃ e TARDE). Só muda o que é do dia: horários livres,
     data, e o texto do rodapé. Logo, telefone e cor de destaque vêm
     da ficha da barbearia.
   - Os horários saem da mesma agenda do app do cliente
     (BB.horariosLivres): expediente, pausa do almoço, folgas,
     escala do barbeiro, duração do serviço e agenda já marcada.
   - Escolhe dia (hoje/amanhã), barbeiro (geral ou um) e formato.
   - PNG gerado no navegador (SVG -> canvas), sem servidor:
     stories 1080x1920 e feed 1080x1350. Baixar ou compartilhar.
   - Nada é gravado no banco: é só leitura da agenda.
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB || !window.PainelExtra) return;
  const P = window.PainelExtra, { U } = BB, esc = U.esc;
  const $ = s => document.querySelector(s);
  const W = 1080;
  const FORMATOS = {
    stories: { w: 1080, h: 1920, rotulo: "Stories 1080×1920" },
    feed: { w: 1080, h: 1350, rotulo: "Feed 1080×1350" }
  };
  const KRAFT = "#c6a277", KRAFT_ESC = "#8f6a43", CREME = "#f6ead7", TINTA = "#2b1d10";
  const ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11v2a1 1 0 0 0 1 1h2l6 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>`;

  let est = { dia: "hoje", barb: "geral", serv: null, fmt: "stories" };

  const css = document.createElement("style");
  css.textContent = `
  .dv-ctl{display:grid;gap:14px;margin-bottom:18px}
  .dv-linha{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
  .dv-linha label{display:grid;gap:6px;font-size:13px;color:var(--muted);min-width:200px}
  .dv-linha select{min-width:200px}
  .dv-grupo{display:grid;gap:6px}
  .dv-grupo>span{font-size:13px;color:var(--muted)}
  .dv-grupo div{display:flex;gap:6px;flex-wrap:wrap}
  .dv-grupo button{border:1px solid var(--line);background:var(--bg2);border-radius:99px;padding:8px 14px;font-size:13.5px;font-weight:600;color:var(--muted)}
  .dv-grupo button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
  .dv-prev{display:flex;justify-content:center;background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:18px}
  .dv-prev svg{width:100%;height:auto;display:block;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .dv-prev.stories svg{max-width:440px}
  .dv-prev.feed svg{max-width:560px}
  .dv-acoes{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
  .dv-acoes .btn{flex:1;min-width:180px}
  .dv-aviso{font-size:13px;color:var(--muted);margin-top:12px;line-height:1.5}`;
  document.head.appendChild(css);

  /* ---------- dados (só leitura da agenda) ---------- */
  const toMin = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + m; };
  const hhmmDe = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

  function dados() {
    const L = BB.loja;
    if (!L) return null;
    const data = est.dia === "amanha" ? U.addDias(U.hoje(), 1) : U.hoje();
    const servs = L.servicos || [];
    const serv = servs.find(s => s.id === est.serv) || servs[0] || null;
    const barbs = (L.barbeiros || []).filter(b => b.ativo !== false);
    const barb = est.barb === "geral" ? null : barbs.find(b => b.id === est.barb) || null;
    const d = { data, rotuloDia: est.dia === "amanha" ? "amanhã" : "hoje", serv, barb, manha: [], tarde: [], pausa: "", msg: "", ultimo: "", termino: "" };
    if (!serv) { d.msg = "Cadastre um serviço em Configurações para gerar a arte."; return d; }
    const h = BB.horarioDoDia(data) || {};
    if (!h.aberto) { d.msg = `${d.rotuloDia[0].toUpperCase() + d.rotuloDia.slice(1)} a barbearia não atende${h.motivo ? " (" + h.motivo + ")" : ""}.`; return d; }
    const livres = BB.horariosLivres(data, serv.id, barb ? barb.id : "qualquer").map(x => x.hora);
    const pI = h.pausaIni ? toMin(h.pausaIni) : null, pF = h.pausaFim ? toMin(h.pausaFim) : null;
    const corte = pI != null ? pI : 720;
    livres.forEach(t => { (toMin(t) < corte ? d.manha : d.tarde).push(t); });
    if (pI != null && pF != null) d.pausa = `${hhmmDe(pI)} às ${hhmmDe(pF)}`;
    if (livres.length) { d.ultimo = livres[livres.length - 1]; d.termino = hhmmDe(toMin(d.ultimo) + (serv.duracao || 30)); }
    else d.msg = `Sem horários livres ${d.rotuloDia}.`;
    return d;
  }

  /* ---------- cores: a cor de destaque sai da marca da barbearia ---------- */
  function corDeDestaque() {
    const raw = (getComputedStyle(document.documentElement).getPropertyValue("--accent") || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(raw.slice(i, i + 2), 16));
      const lum = (.2126 * r + .7152 * g + .0722 * b) / 255;
      if (lum < .45) return raw;           // marca escura: a faixa usa a própria cor
    }
    return "#1a1a1a";                       // marca clara demais para faixa: preto do cartaz
  }
  const txtSobre = cor => {
    const m = /^#([0-9a-f]{6})$/i.exec(cor); if (!m) return "#ffffff";
    const v = parseInt(m[1], 16), r = v >> 16 & 255, g = v >> 8 & 255, b = v & 255;
    return (.2126 * r + .7152 * g + .0722 * b) / 255 > .6 ? TINTA : "#ffffff";
  };

  /* ---------- ícones próprios (SVG desenhado aqui, não é arte de terceiro) ---------- */
  const icTesoura = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"><circle cx="8" cy="20" r="5"/><circle cx="20" cy="20" r="5"/><path d="M11 17.5L26 4M17 17.5L4 4"/></g>`;
  const icPente = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><rect x="0" y="0" width="44" height="12" rx="3"/>${Array.from({ length: 11 }, (_, i) => `<rect x="${2 + i * 4}" y="11" width="2" height="22"/>`).join("")}</g>`;
  const icPoste = (x, y, w, h, c) => `<g transform="translate(${x} ${y})"><rect x="0" y="0" width="${w}" height="${h}" rx="${w / 2}" fill="#fff" stroke="${c}" stroke-width="3"/><clipPath id="pst${x}${y}"><rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="${(w - 8) / 2}"/></clipPath><g clip-path="url(#pst${x}${y})">${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 22 - 20} 0 L${i * 22 + 10} ${h}" stroke="${c}" stroke-width="11"/>`).join("")}</g><rect x="-4" y="${h - 4}" width="${w + 8}" height="14" rx="5" fill="${c}"/></g>`;
  const icRelogio = (x, y, c) => `<g transform="translate(${x} ${y})" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"><circle cx="16" cy="16" r="13"/><path d="M16 8v9l6 4"/></g>`;
  const icSol = (x, y, c) => `<g transform="translate(${x} ${y})" stroke="${c}" stroke-width="2.6" stroke-linecap="round" fill="none"><circle cx="16" cy="16" r="6"/>${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<path d="M${16 + Math.cos(a) * 10} ${16 + Math.sin(a) * 10} L${16 + Math.cos(a) * 14} ${16 + Math.sin(a) * 14}"/>`; }).join("")}</g>`;
  const icXicara = (x, y, c) => `<g transform="translate(${x} ${y})" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"><path d="M4 12h18v8a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z"/><path d="M22 14h2a3 3 0 0 1 0 6h-2"/><path d="M9 4c-1 2 1 3 0 5M14 4c-1 2 1 3 0 5"/></g>`;

  /* ---------- cartaz (SVG); logo: URL (tela) ou data: URL (PNG) ou null ---------- */
  function corpo(d, fmt, logo, nome, tel, cor) {
    const txt = txtSobre(cor);
    let y = 0, out = "", inner = "";
    const logoH = fmt.h > 1500 ? 340 : 250, logoW = 640;
    if (logo) inner += `<image href="${esc(logo)}" x="${(W - logoW) / 2}" y="0" width="${logoW}" height="${logoH}" preserveAspectRatio="xMidYMid meet"/>`;
    else inner += `<text x="540" y="${logoH / 2 + 30}" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-size="78" font-weight="900" fill="${TINTA}">${esc(nome)}</text>`;
    y += logoH + 34;

    const faixa = (yy, texto, h, fs) => `<rect x="90" y="${yy}" width="900" height="${h}" rx="14" fill="${cor}"/><text x="540" y="${yy + h / 2 + fs * .36}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fs}" font-weight="900" fill="${txt}" letter-spacing="1">${esc(texto)}</text>`;
    inner += faixa(y, "HORÁRIOS LIVRES DISPONÍVEIS", 96, 46);
    y += 96 + 24;

    inner += `<text x="540" y="${y + 40}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="${TINTA}">Temos vagas ${d.rotuloDia}! Garanta o seu horário:</text>`;
    y += 70;

    // caixa clara com os horários
    const caixaY = y, pad = 36;
    let by = y + pad;
    const cabecalho = d.serv ? `Atendimento a cada ${d.serv.duracao || 30}min • ${d.rotuloDia.replace(/^./, c => c.toUpperCase())}` : "";
    inner += icRelogio(170, by + 4, TINTA) + `<text x="540" y="${by + 36}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="700" fill="${TINTA}">${esc(cabecalho)}</text>`;
    by += 84;

    const pilulas = lista => {
      if (!lista.length) return 0;
      const linhas = Math.ceil(lista.length / 3); let yy = by;
      for (let l = 0; l < linhas; l++) {
        const itens = lista.slice(l * 3, l * 3 + 3), n = itens.length, pw = 250, gap = 36, x0 = 540 - (n * pw + (n - 1) * gap) / 2;
        itens.forEach((t, i) => {
          const x = x0 + i * (pw + gap);
          inner += `<rect x="${x}" y="${yy}" width="${pw}" height="78" rx="39" fill="none" stroke="${TINTA}" stroke-width="4"/><text x="${x + pw / 2}" y="${yy + 54}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="800" fill="${TINTA}">${esc(t)}</text>`;
        });
        yy += 96;
      }
      const alt = linhas * 96; by += alt; return alt;
    };
    const rotulo = (texto, icone) => { inner += icone + `<text x="540" y="${by + 40}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="900" fill="${TINTA}" letter-spacing="2">${texto}</text>`; by += 76; };

    if (d.msg && !d.manha.length && !d.tarde.length) {
      inner += `<text x="540" y="${by + 60}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="700" fill="${TINTA}">${esc(d.msg)}</text>`;
      by += 130;
    } else {
      if (d.manha.length) { rotulo("MANHÃ", icSol(372, by + 8, TINTA)); pilulas(d.manha); by += 18; }
      if (d.pausa) {
        inner += icXicara(150, by + 6, TINTA) + `<text x="540" y="${by + 34}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="32" font-style="italic" font-weight="700" fill="${TINTA}">PAUSA PARA O ALMOÇO · ${esc(d.pausa)}</text>`;
        by += 70;
      }
      if (d.tarde.length) { rotulo("TARDE", icSol(372, by + 8, TINTA)); pilulas(d.tarde); by += 18; }
      if (d.ultimo) inner += `<text x="540" y="${by + 32}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="30" font-style="italic" fill="${TINTA}">Último horário: ${esc(d.ultimo)} → término às ${esc(d.termino)}</text>` , by += 56;
    }
    const caixaH = by + pad - caixaY;
    out += `<rect x="90" y="${caixaY}" width="900" height="${caixaH}" rx="34" fill="${CREME}"/>`;
    y = caixaY + caixaH + 40;

    // faixa de ação
    out += faixa(y, "AGENDAMENTO RÁPIDO PELO WHATSAPP", 84, 34).replace(`x="90" y="${y}" width="900"`, `x="100" y="${y}" width="880"`);
    y += 84 + 36;

    const linhaTxt = (t, fs, yy) => `<text x="540" y="${yy}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fs}" font-weight="900" fill="${TINTA}">${esc(t)}</text>`;
    out += linhaTxt("Entre em contato pelo WhatsApp para", 42, y + 44) + linhaTxt("garantir seu horário!", 42, y + 96);
    y += 130;
    if (tel) out += linhaTxt(tel, 54, y + 46), y += 70;
    return { conteudo: out + inner, altura: y };
  }

  function cartaz(d, fmt, logo, paraExportar) {
    const L = BB.loja || {};
    const nome = L.nome || "Sua barbearia", tel = L.whatsapp || L.telefone || "";
    const cor = corDeDestaque();
    const bordaCor = KRAFT_ESC, txtFaixa = txtSobre(cor);
    const medida = corpo(d, fmt, logo, nome, tel, cor);
    const topo = 60, rodape = 92, folga = 40;
    const disponivel = fmt.h - topo - rodape - folga;
    const s = Math.min(1, disponivel / medida.altura);
    const fundo = `<rect width="${fmt.w}" height="${fmt.h}" fill="${KRAFT}"/>`
      + `<rect x="40" y="40" width="${fmt.w - 80}" height="${fmt.h - 80}" rx="6" fill="none" stroke="${bordaCor}" stroke-width="3" stroke-dasharray="2 14" stroke-linecap="round"/>`
      + icTesoura(92, 92, 1.7, TINTA) + icPente(fmt.w - 150, 96, 1.5, TINTA)
      + icPoste(64, fmt.h - 340, 46, 150, TINTA) + icTesoura(fmt.w - 150, fmt.h - 300, 1.5, TINTA) + icPente(fmt.w - 150, fmt.h - 240, .9, TINTA);
    const tarja = `<rect x="0" y="${fmt.h - rodape}" width="${fmt.w}" height="${rodape}" fill="#111"/><text x="${fmt.w / 2}" y="${fmt.h - rodape / 2 + 12}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="700" fill="#f5f5f5">Vagas limitadas • Atendimento por ordem de agendamento</text>`;
    const cabeca = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt.w} ${fmt.h}" width="${fmt.w}" height="${fmt.h}" font-family="Arial, Helvetica, sans-serif">`;
    return cabeca + fundo
      + `<g transform="translate(0 ${topo}) translate(${W / 2} 0) scale(${s}) translate(${-W / 2} 0)">${medida.conteudo}</g>`
      + tarja + `</svg>`;
  }

  /* ---------- logo sem quadrado: tira o fundo pela cor da borda ----------
     A logo da ficha vem como imagem quadrada (fundo colorido). Aqui o fundo
     sai: pixels da cor da borda, ligados à borda, viram transparentes; a
     imagem é aparada. Sai data: URL (PNG), que também serve ao canvas. */
  let cacheLogo = { url: null, data: null, prom: null };
  function carregarImg(src) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  }
  async function limparLogo(url) {
    if (!url) return null;
    if (url.startsWith("data:")) return url;
    if (cacheLogo.url === url && cacheLogo.data) return cacheLogo.data;
    if (cacheLogo.url === url && cacheLogo.prom) return cacheLogo.prom;
    const prom = (async () => {
      try {
        const r = await fetch(url, { mode: "cors" });
        if (!r.ok) return null;
        const img = await carregarImg(URL.createObjectURL(await r.blob()));
        const w = img.naturalWidth, h = img.naturalHeight;
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        const cx = cv.getContext("2d", { willReadFrequently: true });
        cx.drawImage(img, 0, 0);
        const im = cx.getImageData(0, 0, w, h), px = im.data;
        // cor do fundo: a mais comum entre os pixels da borda
        const cont = {};
        const olha = (x, y) => { const i = (y * w + x) * 4; const k = (px[i] >> 4) + "," + (px[i + 1] >> 4) + "," + (px[i + 2] >> 4); cont[k] = (cont[k] || 0) + 1; };
        for (let x = 0; x < w; x++) { olha(x, 0); olha(x, h - 1); }
        for (let y = 0; y < h; y++) { olha(0, y); olha(w - 1, y); }
        const top = Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0].split(",").map(v => (+v << 4) + 8);
        const perto = i => Math.hypot(px[i] - top[0], px[i + 1] - top[1], px[i + 2] - top[2]) < 70;
        const fundo = new Uint8Array(w * h), fila = [];
        const marca = p => { if (!fundo[p] && perto(p * 4)) { fundo[p] = 1; fila.push(p); } };
        for (let x = 0; x < w; x++) { marca(x); marca((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { marca(y * w); marca(y * w + w - 1); }
        while (fila.length) {
          const p = fila.pop(), x = p % w, y = (p - x) / w;
          if (x > 0) marca(p - 1); if (x < w - 1) marca(p + 1);
          if (y > 0) marca(p - w); if (y < h - 1) marca(p + w);
        }
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let p = 0; p < w * h; p++) {
          if (fundo[p]) { px[p * 4 + 3] = 0; continue; }
          const x = p % w, y = (p - x) / w;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (x1 < 0) return null;
        const m = 4, cw = x1 - x0 + 1 + m * 2, ch = y1 - y0 + 1 + m * 2;
        cx.putImageData(im, 0, 0);
        const out = document.createElement("canvas"); out.width = cw; out.height = ch;
        out.getContext("2d").drawImage(cv, x0 - m, y0 - m, cw, ch, 0, 0, cw, ch);
        URL.revokeObjectURL(img.src);
        const data = out.toDataURL("image/png");
        cacheLogo = { url, data, prom: null };
        return data;
      } catch (e) { return null; }
    })();
    cacheLogo = { url, data: null, prom };
    return prom;
  }
  const logoParaPNG = limparLogo;
  async function gerarPNG(fmtKey) {
    const fmt = FORMATOS[fmtKey], d = dados();
    const url = BB.C && BB.C.logo;
    const logo = await logoParaPNG(url);
    const svg = cartaz(d, fmt, logo, true);
    const blobSvg = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const u = URL.createObjectURL(blobSvg);
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("imagem")); img.src = u; });
      const cv = document.createElement("canvas"); cv.width = fmt.w; cv.height = fmt.h;
      const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, fmt.w, fmt.h);
      return await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("png")), "image/png"));
    } finally { URL.revokeObjectURL(u); }
  }
  const nomeArquivo = fmtKey => `horarios-${(BB.C && BB.C.id) || "barbearia"}-${dados().data}-${fmtKey}.png`;

  async function baixar(fmtKey) {
    const blob = await gerarPNG(fmtKey);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nomeArquivo(fmtKey);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    P.toast("Imagem baixada. Agora é só postar.");
  }
  async function compartilhar(fmtKey) {
    const blob = await gerarPNG(fmtKey);
    const file = new File([blob], nomeArquivo(fmtKey), { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Horários livres", text: "Horários livres de hoje" }); }
      catch (e) { if (e && e.name !== "AbortError") baixar(fmtKey); }
    } else {
      P.toast("Este aparelho não compartilha imagem daqui. Baixei o arquivo para você.");
      await baixar(fmtKey);
    }
  }

  /* ---------- tela ---------- */
  function logoNaTela() {
    const url = BB.C && BB.C.logo;
    if (!url) return null;
    if (cacheLogo.url === url && cacheLogo.data) return cacheLogo.data;
    limparLogo(url).then(() => { const p = $("#dvPrev"); if (p && cacheLogo.data) { const dd = dados(); if (dd) p.innerHTML = cartaz(dd, FORMATOS[est.fmt] || FORMATOS.stories, cacheLogo.data, false); } });
    return url;   // enquanto limpa, mostra a original
  }
  function render() {
    const main = $("#main"); if (!main || !BB.loja) return;
    const L = BB.loja, fmt = FORMATOS[est.fmt] || FORMATOS.stories;
    const servs = L.servicos || [], barbs = (L.barbeiros || []).filter(b => b.ativo !== false);
    if (!est.serv && servs[0]) est.serv = servs[0].id;
    const botoes = (lista, atual, attr) => lista.map(([v, t]) => `<button data-${attr}="${esc(v)}" class="${atual === v ? "on" : ""}">${esc(t)}</button>`).join("");
    const d = dados();
    const opcBarb = `<option value="geral"${est.barb === "geral" ? " selected" : ""}>Geral (todos os barbeiros)</option>` + barbs.map(b => `<option value="${esc(b.id)}"${est.barb === b.id ? " selected" : ""}>${esc(b.nome)}</option>`).join("");
    const opcServ = servs.map(s => `<option value="${esc(s.id)}"${est.serv === s.id ? " selected" : ""}>${esc(s.nome)} (${s.duracao || 30} min)</option>`).join("");
    main.innerHTML = P.topo("Divulgação de horários") + `
      <div class="dv-ctl">
        <div class="dv-linha">
          <div class="dv-grupo"><span>Dia</span><div>${botoes([["hoje", "Hoje"], ["amanha", "Amanhã"]], est.dia, "dia")}</div></div>
          <label>Barbeiro<select id="dvBarb">${opcBarb}</select></label>
          <label>Duração do intervalo (serviço)<select id="dvServ">${opcServ}</select></label>
          <div class="dv-grupo"><span>Formato</span><div>${botoes([["stories", FORMATOS.stories.rotulo], ["feed", FORMATOS.feed.rotulo]], est.fmt, "fmt")}</div></div>
        </div>
      </div>
      <div class="dv-prev ${est.fmt}" id="dvPrev">${cartaz(d, fmt, logoNaTela(), false)}</div>
      <div class="dv-acoes">
        <button class="btn prim" id="dvBaixar">Baixar PNG ${esc(fmt.rotulo)}</button>
        <button class="btn" id="dvCompartilhar">Compartilhar</button>
      </div>
      <p class="dv-aviso">A arte é montada com a agenda de agora: quando alguém marca ou cancela, ela muda na próxima vez que você abrir esta tela. Os horários já marcados não aparecem. Para o cliente, o mesmo horário também some do link de agendamento.</p>`;

    main.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.dia) { est.dia = b.dataset.dia; return render(); }
      if (b.dataset.fmt) { est.fmt = b.dataset.fmt; return render(); }
      if (b.id === "dvBaixar") return P.tentar(() => baixar(est.fmt));
      if (b.id === "dvCompartilhar") return P.tentar(() => compartilhar(est.fmt));
    };
    $("#dvBarb").onchange = e => { est.barb = e.target.value; render(); };
    $("#dvServ").onchange = e => { est.serv = e.target.value; render(); };
  }

  /* ---------- aviso diário no celular (ver PUSH-CELULAR.md e sql/034) ---------- */
  function avisoConfig() {
    const a = (BB.loja && BB.loja.aviso_divulgacao) || {};
    const h = Number.isInteger(+a.hora) && +a.hora >= 6 && +a.hora <= 11 ? +a.hora : 8;
    return { ativo: a.ativo === true, hora: h };
  }
  function cartaoAviso() {
    const c = avisoConfig();
    const horas = [6, 7, 8, 9, 10, 11].map(h => `<option value="${h}"${h === c.hora ? " selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("");
    return `<div class="card" id="divAvisoCard" style="margin-top:12px"><h3>Aviso de divulgação</h3>
      <p class="muted" style="font-size:13.5px;margin:0 0 12px">Todo dia de funcionamento, na hora escolhida, o celular do dono recebe: “Divulgação de hoje pronta”. Um toque abre a tela para postar.</p>
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="divAvisoOn"${c.ativo ? " checked" : ""}> Ligado</label>
        <label style="display:flex;gap:8px;align-items:center;font-size:14px;white-space:nowrap">Avisar às <select id="divAvisoHora">${horas}</select></label>
        <button class="btn prim" id="divAvisoSalvar">Salvar</button>
      </div></div>`;
  }
  // o cartão nasce logo abaixo do "Aviso no celular" nas Configurações
  new MutationObserver(() => {
    const push = document.getElementById("pushCard");
    if (!push || document.getElementById("divAvisoCard") || !BB.loja) return;
    push.insertAdjacentHTML("afterend", cartaoAviso());
    const btn = document.getElementById("divAvisoSalvar");
    btn.onclick = async () => {
      btn.disabled = true;
      const ativo = document.getElementById("divAvisoOn").checked;
      const hora = +document.getElementById("divAvisoHora").value;
      try { await BB.salvarLoja({ aviso_divulgacao: { ativo, hora } }); if (window.toast) toast(ativo ? `Aviso de divulgação ligado: ${String(hora).padStart(2, "0")}:00.` : "Aviso de divulgação desligado."); }
      catch (e) { console.error(e); if (window.toast) toast("Não deu para salvar agora."); }
      btn.disabled = false;
    };
  }).observe(document.body, { childList: true, subtree: true });

  // abre a tela Divulgação quando o toque vem do aviso (link ?tela=divulgacao ou clique com o painel aberto)
  function irSeAviso() {
    if (new URLSearchParams(location.search).get("tela") !== "divulgacao") return;
    history.replaceState(null, "", location.pathname);
    P.ir("divulgacao");
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => {
    if (e.data && e.data.tela === "divulgacao") P.ir("divulgacao");
  });
  let primeiraLoja = true;
  BB.on("loja", () => { if (primeiraLoja && BB.loja) { primeiraLoja = false; setTimeout(irSeAviso, 300); } });

  P.registrar("divulgacao", { rotulo: "Divulgação", icone: ICONE, render, antesDe: "horarios" });
  // a agenda mudou (marcou, cancelou, trocou de barbeiro): a arte acompanha
  const redesenhar = () => { if (P.view === "divulgacao" && !$("#modal") && !P.digitando()) render(); };
  BB.on("agendamento", redesenhar);
  BB.on("recarregou", redesenhar);
  BB.on("loja", redesenhar);
})();
