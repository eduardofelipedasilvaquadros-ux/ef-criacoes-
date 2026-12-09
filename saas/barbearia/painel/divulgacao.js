/* =========================================================
   Painel da barbearia · Divulgação de horários livres
   (carregar DEPOIS do painel.js; entra no menu por PainelExtra)

   - Cartaz no tema da própria barbearia: cabeçalho na cor de destaque
     (sai da marca/tema, nunca fixa), logo em cartão branco, folha
     branca com os horários em chips, botão do WhatsApp destacado e
     telefone formatado. Só muda o que é do dia: horários livres, data,
     e a mensagem de "sem horário" (que mostra a próxima vaga).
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
  const TINTA = "#1f1a17", MUTED = "#6b625c", BRANCO = "#ffffff", PADRAO = "#1a1a1a";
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
  const diaLabel = iso => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  function dados() {
    const L = BB.loja;
    if (!L) return null;
    const data = est.dia === "amanha" ? U.addDias(U.hoje(), 1) : U.hoje();
    const servs = L.servicos || [];
    const serv = servs.find(s => s.id === est.serv) || servs[0] || null;
    const barbs = (L.barbeiros || []).filter(b => b.ativo !== false);
    const barb = est.barb === "geral" ? null : barbs.find(b => b.id === est.barb) || null;
    const d = { data, rotuloDia: est.dia === "amanha" ? "amanhã" : "hoje", serv, barb, manha: [], tarde: [], pausa: "", msg: "", ultimo: "", termino: "", fechado: false, motivo: "", proximo: null };
    if (!serv) { d.msg = "Cadastre um serviço em Configurações para gerar a arte."; return d; }
    const h = BB.horarioDoDia(data) || {};
    if (!h.aberto) {
      d.fechado = true; d.motivo = h.motivo || "";
      d.msg = `${d.rotuloDia[0].toUpperCase() + d.rotuloDia.slice(1)} a barbearia não atende${h.motivo ? " (" + h.motivo + ")" : ""}.`;
      return d;
    }
    const livres = BB.horariosLivres(data, serv.id, barb ? barb.id : "qualquer").map(x => x.hora);
    const pI = h.pausaIni ? toMin(h.pausaIni) : null, pF = h.pausaFim ? toMin(h.pausaFim) : null;
    const corte = pI != null ? pI : 720;
    livres.forEach(t => { (toMin(t) < corte ? d.manha : d.tarde).push(t); });
    if (pI != null && pF != null) d.pausa = `${hhmmDe(pI)} às ${hhmmDe(pF)}`;
    if (livres.length) { d.ultimo = livres[livres.length - 1]; d.termino = hhmmDe(toMin(d.ultimo) + (serv.duracao || 30)); }
    else {
      d.msg = `Sem horários livres ${d.rotuloDia}.`;
      // sem vaga: procura a próxima data com horário livre (até 7 dias) para o cliente ver
      for (let k = 1; k <= 7 && !d.proximo; k++) {
        const dt = U.addDias(data, k), hd = BB.horarioDoDia(dt) || {};
        if (!hd.aberto) continue;
        const hs = BB.horariosLivres(dt, serv.id, barb ? barb.id : "qualquer").map(x => x.hora);
        if (hs.length) d.proximo = { rotulo: diaLabel(dt), horas: hs.slice(0, 8) };
      }
    }
    return d;
  }

  /* ---------- cores: tudo sai da cor de destaque do tema da barbearia ---------- */
  const hexRgb = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return null; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const lumDe = c => { const a = hexRgb(c); return a ? (.2126 * a[0] + .7152 * a[1] + .0722 * a[2]) / 255 : 0; };
  // mistura duas cores hex: t=0 é c, t=1 é a outra
  const misturar = (c, outra, t) => {
    const a = hexRgb(c), b = hexRgb(outra); if (!a || !b) return c;
    return "#" + a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, "0")).join("");
  };
  function corDeDestaque() {
    const raw = (getComputedStyle(document.documentElement).getPropertyValue("--accent") || "").trim();
    if (!hexRgb(raw)) return PADRAO;
    return lumDe(raw) > .8 ? misturar(raw, "#000000", .35) : raw;   // cor muito clara some no branco: escurece um pouco
  }
  const txtSobre = cor => lumDe(cor) > .6 ? TINTA : BRANCO;

  /* ---------- telefone: 5542998672091 -> (42) 99867-2091 ---------- */
  function fmtTel(t) {
    let s = String(t || "").replace(/\D/g, "");
    if (s.length > 11 && s.startsWith("55")) s = s.slice(2);
    if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
    if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
    return String(t || "");
  }

  /* ---------- cartaz (SVG); logo: URL (tela) ou data: URL (PNG) ou null ---------- */
  const T = (x, y, s, fs, w, fill, extra = "") =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fs}" font-weight="${w}" fill="${fill}"${extra}>${esc(s)}</text>`;
  const cap = s => s.replace(/^./, c => c.toUpperCase());

  // conteúdo da folha branca (sem o cabeçalho e o rodapé); altura medida para encaixar
  function conteudo(d, cols, p) {
    const { cor, txt, chipTxt, chipBg, chipBorda, tel } = p;
    const CW = (856 - (cols - 1) * 24) / cols;   // chip: 856 px de largura no total
    let by = 0, out = "";

    // chips centralizados; a última linha fica centralizada também
    const chips = (lista, y0) => {
      lista.forEach((t, i) => {
        const l = Math.floor(i / cols), c = i % cols, n = Math.min(cols, lista.length - l * cols);
        const x = 540 - (n * CW + (n - 1) * 24) / 2 + c * (CW + 24), y = y0 + l * 106;
        out += `<rect x="${x}" y="${y}" width="${CW}" height="84" rx="42" fill="${chipBg}" stroke="${chipBorda}" stroke-width="2"/>` + T(x + CW / 2, y + 56, t, 38, 800, chipTxt);
      });
      return Math.ceil(lista.length / cols) * 106 - 22;
    };
    const rotulo = s => { out += T(540, by + 30, s, 26, 900, cor, ' letter-spacing="5"'); by += 56; };

    if (d.manha.length || d.tarde.length) {
      out += T(540, by + 66, `Horários livres ${d.rotuloDia}`, 66, 900, TINTA); by += 102;
      const partes = [`Atendimento a cada ${d.serv.duracao || 30} min`];
      if (d.barb) partes.push(`com ${d.barb.nome}`);
      out += T(540, by + 30, partes.join(" · "), 32, 600, MUTED); by += 72;
      if (d.manha.length) { rotulo("MANHÃ"); by += chips(d.manha, by) + 40; }
      if (d.pausa) { out += T(540, by + 30, `Pausa para o almoço · ${d.pausa}`, 30, 600, MUTED); by += 64; }
      if (d.tarde.length) { rotulo("TARDE"); by += chips(d.tarde, by) + 40; }
      if (d.ultimo) { out += T(540, by + 30, `Último horário ${d.ultimo} · termina às ${d.termino}`, 30, 600, MUTED); by += 60; }
    } else {
      // sem horário livre: mensagem amigável + próxima vaga (se houver)
      const titulo = !d.serv ? "Sem serviço cadastrado"
        : d.fechado ? `${cap(d.rotuloDia)} não tem atendimento`
        : `${cap(d.rotuloDia)} já está tudo marcado`;
      const sub = !d.serv ? d.msg
        : d.fechado ? (d.motivo || "Confira os próximos dias de atendimento.")
        : "Vale chamar no WhatsApp: às vezes sobra um encaixe.";
      const prox = d.proximo;
      const linhasProx = prox ? Math.ceil(prox.horas.length / cols) : 0;
      const alt = prox ? 222 + linhasProx * 106 + 20 : 180;
      out += `<rect x="90" y="${by}" width="900" height="${alt}" rx="36" fill="${chipBg}"/>`;
      out += T(540, by + 84, titulo, 46, 900, TINTA);
      out += T(540, by + 134, sub, 30, 600, MUTED);
      if (prox) {
        out += T(540, by + 196, `Próximas vagas · ${prox.rotulo}`, 30, 800, cor);
        chips(prox.horas, by + 222);
      }
      by += alt + 40;
    }

    // botão do WhatsApp e telefone
    out += `<rect x="150" y="${by}" width="780" height="120" rx="60" fill="${cor}"/>` + T(540, by + 77, "Agende pelo WhatsApp", 44, 900, txt);
    by += 120 + 30;
    out += T(540, by + 28, "Chame no WhatsApp e garanta o seu horário", 30, 600, MUTED); by += 46;
    if (tel) { out += T(540, by + 50, tel, 56, 900, TINTA); by += 74; }
    return { out, altura: by };
  }

  function cartaz(d, fmt, logo, paraExportar) {
    const L = BB.loja || {};
    const nome = L.nome || "Sua barbearia", tel = fmtTel(L.whatsapp || L.telefone || "");
    const cor = corDeDestaque();
    const cols = fmt.h > 1500 ? 4 : 5;
    const headerH = fmt.h > 1500 ? 420 : 320, footerH = 120;
    const folhaTopo = headerH - 40, folhaBase = fmt.h - footerH - 40;
    const boxW = 620, boxH = headerH - 100, boxX = (W - boxW) / 2, boxY = 50;

    const p = {
      cor, txt: txtSobre(cor), tel,
      chipTxt: lumDe(cor) < .5 ? cor : TINTA,
      chipBg: misturar(cor, BRANCO, .9), chipBorda: misturar(cor, BRANCO, .65)
    };
    const medida = conteudo(d, cols, p);

    // fundo, folha, cabeçalho com a logo em cartão branco, rodapé
    let svg = `<rect width="${fmt.w}" height="${fmt.h}" fill="${misturar(cor, BRANCO, .93)}"/>`
      + `<rect x="50" y="${folhaTopo}" width="980" height="${folhaBase - folhaTopo}" rx="40" fill="${BRANCO}"/>`
      + `<rect width="${fmt.w}" height="${headerH}" fill="${cor}"/>`
      + `<rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="36" fill="${BRANCO}"/>`;
    if (logo) svg += `<image href="${esc(logo)}" x="${boxX + 40}" y="${boxY + 30}" width="${boxW - 80}" height="${boxH - 60}" preserveAspectRatio="xMidYMid meet"/>`;
    else svg += T(540, boxY + boxH / 2 + 22, nome, 60, 900, TINTA);
    svg += `<rect y="${fmt.h - footerH}" width="${fmt.w}" height="${footerH}" fill="${cor}"/>`
      + T(540, fmt.h - footerH / 2 + 10, "Vagas limitadas • Atendimento por ordem de agendamento", 30, 700, p.txt);

    // conteúdo centralizado na folha; encolhe só se não couber
    const topo = folhaTopo + 70, disponivel = folhaBase - 40 - topo;
    const s = Math.min(1, disponivel / medida.altura);
    const desloc = Math.min(140, Math.max(0, (disponivel - medida.altura * s) / 2));
    svg += `<g transform="translate(0 ${topo + desloc}) translate(${W / 2} 0) scale(${s}) translate(${-W / 2} 0)">${medida.out}</g>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt.w} ${fmt.h}" width="${fmt.w}" height="${fmt.h}" font-family="Arial, Helvetica, sans-serif">`
      + svg + `</svg>`;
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
