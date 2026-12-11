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

  let est = { dia: "hoje", barb: "geral", serv: null, fmt: "stories", modelo: null };
  // o modelo escolhido fica guardado neste aparelho, por barbearia
  const chaveModelo = () => "ef_div_modelo_" + ((BB.loja && BB.loja.slug) || "");
  function modeloAtual() {
    if (!est.modelo) { let m = null; try { m = localStorage.getItem(chaveModelo()); } catch (_) {} est.modelo = MODELOS.some(x => x[0] === m) ? m : "classico"; }
    return est.modelo;
  }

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
  .dv-aviso{font-size:13px;color:var(--muted);margin-top:12px;line-height:1.5}
  .dv-grupo .dv-mods{display:flex;flex-wrap:nowrap;gap:10px;overflow-x:auto;padding:2px 2px 8px;scrollbar-width:thin}
  .dv-grupo .dv-mod{flex:none;width:104px;border:2px solid var(--line);background:var(--bg2);border-radius:12px;padding:6px;display:grid;gap:6px;justify-items:center;color:var(--muted);font-size:12.5px;font-weight:600;line-height:1.2;text-align:center}
  .dv-grupo .dv-mod img{width:88px;height:156px;border-radius:6px;object-fit:cover;background:#111;display:block}
  .dv-grupo .dv-mod.on{border-color:var(--accent);color:var(--accent);background:var(--accent-soft)}
  .dv-nota{font-size:13px;color:var(--muted);margin:-6px 0 12px}`;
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

  /* ---------- modelos novos (aprovados em 11/12/2026): Noite, Noite neon, Linha do dia,
     Linha do dia escura e Relógio do dia. Desenhados em 1080×1920; no feed a arte
     inteira encolhe para caber em 1350 de altura, com o fundo do modelo nas laterais. ---------- */
  const MODELOS = [
    ["classico", "Clássico", "#ffffff"],
    ["noite", "Noite", "#0e0d0c"],
    ["neon", "Noite neon", "#07070a"],
    ["linha", "Linha do dia", "#ffffff"],
    ["linhaEscura", "Linha do dia escura", "#0f0e0d"],
    ["relogio", "Relógio do dia", "#0d0c0b"]
  ];
  const ESCUROS = { noite: 1, neon: 1, linhaEscura: 1, relogio: 1 };
  const MW = 1080, MH = 1920;
  const F = "Arial, Helvetica, sans-serif", FB = "'Arial Black', Arial, sans-serif", FS = "Georgia, 'Times New Roman', serif";
  const TX = (x, y, s, fs, w, fill, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a || "middle"}" font-family="${o.f || F}" font-size="${fs}" font-weight="${w}" fill="${fill}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}${o.extra || ""}>${esc(s)}</text>`;
  const sobre = c => lumDe(c) > .6 ? TINTA : BRANCO;
  // logo da barbearia, ou o nome escrito como marca quando não tem logo
  function marcaM(M, x, y, w, h, escuro) {
    const src = escuro ? M.logoEsc : M.logoClaro;
    if (src) return `<image href="${esc(src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
    const tinta = escuro ? BRANCO : TINTA, cx = x + w / 2, cy = y + h / 2;
    const [a, ...b] = M.nome.split(" ");
    return TX(cx, cy - 18, a.toUpperCase(), Math.min(46, w / 8), 700, M.cor, { ls: 10 })
      + TX(cx, cy + 58, b.join(" ") || a, Math.min(92, w / 5.5), 700, tinta, { f: FS });
  }
  // grade de horários centralizada; encolhe se passar da altura disponível
  function gradeM(lista, cx, y0, cols, cw, ch, gap, maxH, desenha) {
    let s = "";
    lista.forEach((t, i) => {
      const l = Math.floor(i / cols), c = i % cols, n = Math.min(cols, lista.length - l * cols);
      const larg = n * cw + (n - 1) * gap, x = cx - larg / 2 + c * (cw + gap), y = y0 + l * (ch + gap);
      s += desenha(t, x, y);
    });
    let h = lista.length ? Math.ceil(lista.length / cols) * (ch + gap) - gap : 0;
    if (maxH && h > maxH) { const k = maxH / h; s = `<g transform="translate(${cx} ${y0}) scale(${k}) translate(${-cx} ${-y0})">${s}</g>`; h = maxH; }
    return { s, h };
  }
  const brilho = (id, cor, f) => `<filter id="${id}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${f}" result="b"/><feFlood flood-color="${cor}" flood-opacity=".9"/><feComposite in2="b" operator="in" result="c"/><feMerge><feMergeNode in="c"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  const rodapeWpp = (M, y, escuro) => `<rect x="130" y="${y}" width="820" height="128" rx="64" fill="${M.cor}"/>`
    + `<g transform="translate(250 ${y + 64})"><circle r="34" fill="${sobre(M.cor)}" fill-opacity=".16"/><path d="M-14 12 l3-10 a16 16 0 1 1 7 7 z" fill="none" stroke="${sobre(M.cor)}" stroke-width="4" stroke-linejoin="round"/></g>`
    + TX(570, y + 82, "Agende pelo WhatsApp", 48, 900, sobre(M.cor)) + (M.tel ? TX(540, y + 204, M.tel, 54, 800, escuro ? BRANCO : TINTA) : "");
  const vagasTxt = M => M.todos.length === 1 ? "1 horário livre" : M.todos.length + " horários livres";

  // dados que os modelos novos usam: dia, horários livres e a grade inteira do dia (para livre x ocupado)
  function ctxModelo(d, cor, logoEsc, logoClaro) {
    const L = BB.loja || {}, h = BB.horarioDoDia(d.data) || {}, dt = new Date(d.data + "T12:00:00");
    const dur = (d.serv && d.serv.duracao) || 30, passo = Math.max(5, +(BB.C && BB.C.intervaloMin) || 30);
    let abre = toMin(h.abre || "09:00"), fecha = toMin(h.fecha || "18:00");
    if (d.barb) { if (d.barb.inicio) abre = Math.max(abre, toMin(d.barb.inicio)); if (d.barb.fim) fecha = Math.min(fecha, toMin(d.barb.fim)); }
    const pI = h.pausaIni ? toMin(h.pausaIni) : null, pF = h.pausaFim ? toMin(h.pausaFim) : null;
    const slots = [];
    for (let t = abre; t + dur <= fecha && slots.length < 96; t += passo) { if (pI != null && pF != null && t < pF && t + dur > pI) continue; slots.push(hhmmDe(t)); }
    const todos = d.manha.concat(d.tarde);
    return {
      cor, d, nome: L.nome || "Sua barbearia", tel: fmtTel(L.whatsapp || L.telefone || ""), logoEsc, logoClaro,
      todos, livres: new Set(todos), slots, abre, fecha, pI, pF, passo, corte: pI != null ? pI : 720,
      amanha: est.dia === "amanha", diaSem: cap(dt.toLocaleDateString("pt-BR", { weekday: "long" })), diaNum: dt.getDate(),
      mes: dt.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase(), mesLongo: dt.toLocaleDateString("pt-BR", { month: "long" })
    };
  }

  /* 1. Noite: fundo escuro, brilho da cor da barbearia, horários em cápsulas */
  function mNoite(M) {
    const cor = M.cor, tx = misturar(cor, BRANCO, .15);
    let s = `<defs><radialGradient id="g1" cx="50%" cy="18%" r="70%"><stop offset="0" stop-color="${cor}" stop-opacity=".45"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></radialGradient></defs>`
      + `<rect width="${MW}" height="${MH}" fill="#0e0d0c"/><rect width="${MW}" height="${MH}" fill="url(#g1)"/>`
      + `<rect x="40" y="40" width="${MW - 80}" height="${MH - 80}" rx="44" fill="none" stroke="${cor}" stroke-opacity=".5" stroke-width="3"/>`
      + marcaM(M, 340, 110, 400, 360, true)
      + TX(540, 560, M.amanha ? "AGENDA DE AMANHÃ" : "AGENDA DE HOJE", 30, 700, tx, { ls: 12 })
      + TX(540, 660, M.diaSem + ", " + M.diaNum, 92, 700, BRANCO, { f: FS });
    let y = 780, mio = "";
    [["MANHÃ", M.d.manha], ["TARDE", M.d.tarde]].filter(b => b[1].length).forEach(([nome, lista]) => {
      mio += `<line x1="140" y1="${y + 20}" x2="400" y2="${y + 20}" stroke="${cor}" stroke-opacity=".5" stroke-width="2"/><line x1="680" y1="${y + 20}" x2="940" y2="${y + 20}" stroke="${cor}" stroke-opacity=".5" stroke-width="2"/>`
        + TX(540, y + 32, nome, 32, 700, tx, { ls: 8 });
      y += 70;
      const g = gradeM(lista, 540, y, 3, 250, 88, 20, 0, (t, x, yy) => `<rect x="${x}" y="${yy}" width="250" height="88" rx="44" fill="${cor}" fill-opacity=".12" stroke="${cor}" stroke-width="3"/>` + TX(x + 125, yy + 60, t, 46, 800, BRANCO));
      mio += g.s; y += g.h + 44;
    });
    const altN = y - 780, kN = Math.min(1, 750 / altN);
    s += `<g transform="translate(540 ${780 + Math.max(0, (750 - altN * kN) / 2)}) scale(${kN.toFixed(4)}) translate(-540 -780)">${mio}</g>`;
    const by = 1560;
    s += `<rect x="130" y="${by}" width="820" height="128" rx="64" fill="${cor}"/>` + TX(540, by + 82, "Chame no WhatsApp", 50, 900, sobre(cor))
      + (M.tel ? TX(540, by + 200, M.tel, 54, 800, BRANCO) : "") + TX(540, by + 250, "Vagas limitadas · por ordem de chegada no WhatsApp", 26, 600, "#bdb5aa");
    return s;
  }

  /* 2. Noite neon: letreiro aceso, cada horário brilhando */
  function mNeon(M) {
    const cor = M.cor, n = misturar(cor, BRANCO, .25);
    const contorno = (y, txt) => TX(540, y, txt, 104, 900, "none", { f: FB, extra: ` stroke="${n}" stroke-width="4"` });
    let s = `<defs>${brilho("nz", cor, 10)}${brilho("nz2", cor, 22)}</defs><rect width="${MW}" height="${MH}" fill="#07070a"/>`
      + `<rect x="60" y="60" width="${MW - 120}" height="${MH - 120}" rx="60" fill="none" stroke="${cor}" stroke-width="5" filter="url(#nz)" opacity=".85"/>`
      + marcaM(M, 390, 120, 300, 250, true)
      + `<g filter="url(#nz2)">${contorno(520, "HORÁRIOS")}${contorno(630, M.amanha ? "LIVRES AMANHÃ" : "LIVRES HOJE")}</g>`
      + TX(540, 700, M.diaSem + " · " + M.diaNum + " " + M.mes + " · " + vagasTxt(M), 32, 700, "#d8d2ca", { ls: 2 });
    const g = gradeM(M.todos, 540, 0, 3, 260, 104, 30, 740, (t, x, y) => `<rect x="${x}" y="${y}" width="260" height="104" rx="22" fill="#0d0d12" stroke="${cor}" stroke-width="4" filter="url(#nz)"/>` + TX(x + 130, y + 70, t, 52, 800, BRANCO));
    s += `<g transform="translate(0 ${790 + Math.max(0, (740 - g.h) / 2)})">${g.s}</g>` + rodapeWpp(M, 1580, true);
    return s;
  }

  /* 3. Linha do dia: o dia desenhado numa régua, vagas acesas, e a lista grande */
  function mLinha(M) {
    const cor = M.cor, ink = TINTA, claro = misturar(cor, BRANCO, .88);
    let s = `<rect width="${MW}" height="${MH}" fill="#ffffff"/><rect width="${MW}" height="16" fill="${cor}"/>`
      + marcaM(M, 340, 70, 400, 330, false)
      + TX(540, 500, M.amanha ? "Horários livres amanhã" : "Horários livres", 84, 800, ink) + TX(540, 570, M.diaSem + ", " + M.diaNum + " de " + M.mesLongo, 36, 600, MUTED);
    const h0 = Math.floor(M.abre / 60) * 60, h1 = Math.max(h0 + 60, Math.ceil(M.fecha / 60) * 60);
    const x0 = 110, x1 = 970, px = m => x0 + (m - h0) / (h1 - h0) * (x1 - x0);
    const agora = M.d.data === U.hoje() ? U.agoraMin() : -1;
    s += `<rect x="${x0}" y="660" width="${x1 - x0}" height="70" rx="35" fill="#efebe6"/>`;
    M.slots.forEach(t => { const m = toMin(t), on = M.livres.has(t);
      s += `<rect x="${(px(m) + 2).toFixed(1)}" y="666" width="${Math.max(2, px(m + M.passo) - px(m) - 4).toFixed(1)}" height="58" rx="10" fill="${on ? cor : "#d9d3cc"}"${on ? "" : ` opacity="${m <= agora ? ".3" : ".6"}"`}/>`; });
    if (M.pI != null && M.pF != null && M.pF > M.pI) s += `<rect x="${(px(M.pI) + 2).toFixed(1)}" y="666" width="${(px(M.pF) - px(M.pI) - 4).toFixed(1)}" height="58" rx="10" fill="#ffffff" stroke="#d9d3cc" stroke-width="2"/>` + (px(M.pF) - px(M.pI) > 70 ? TX((px(M.pI) + px(M.pF)) / 2, 704, "almoço", 20, 700, "#9a9087") : "");
    const salto = (h1 - h0) / 60 > 12 ? 3 : 2;
    for (let h = h0 / 60; h <= h1 / 60; h += salto) s += TX(px(h * 60), 780, h + "h", 26, 700, "#9a9087");
    s += `<rect x="${x0}" y="820" width="26" height="26" rx="6" fill="${cor}"/>` + TX(x0 + 40, 842, "livre", 26, 700, ink, { a: "start" })
      + `<rect x="${x0 + 160}" y="820" width="26" height="26" rx="6" fill="#d9d3cc"/>` + TX(x0 + 200, 842, "ocupado", 26, 700, ink, { a: "start" });
    let y = 920, mio = "";
    [["MANHÃ", M.d.manha], ["TARDE", M.d.tarde]].filter(b => b[1].length).forEach(([nome, lista]) => {
      mio += TX(x0, y, nome, 30, 800, cor, { a: "start", ls: 6 }); y += 30;
      const g = gradeM(lista, 540, y, 4, 200, 100, 20, 0, (t, x, yy) => `<rect x="${x}" y="${yy}" width="200" height="100" rx="18" fill="${claro}"/><rect x="${x}" y="${yy}" width="10" height="100" rx="5" fill="${cor}"/>` + TX(x + 105, yy + 66, t, 44, 800, ink));
      mio += g.s; y += g.h + 60;
    });
    const altL = y - 920, k = Math.min(1, 620 / altL);   // cabe entre a régua e o botão
    s += `<g transform="translate(540 ${920 + Math.max(0, (620 - altL * k) / 2)}) scale(${k.toFixed(4)}) translate(-540 -920)">${mio}</g>`;
    const by = 1580;
    s += `<rect x="110" y="${by}" width="860" height="124" rx="62" fill="${cor}"/>` + TX(540, by + 80, "Agende pelo WhatsApp", 48, 800, sobre(cor))
      + (M.tel ? TX(540, by + 200, M.tel, 52, 800, ink) : "");
    return s;
  }

  /* 4. Linha do dia escura: cada horário do dia numa linha, livre aceso e ocupado apagado */
  function mLinhaEscura(M) {
    const cor = M.cor, agora = M.d.data === U.hoje() ? U.agoraMin() : -1;
    let s = `<defs>${brilho("le", cor, 9)}<radialGradient id="lg" cx="50%" cy="0%" r="80%"><stop offset="0" stop-color="${cor}" stop-opacity=".35"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></radialGradient></defs>`
      + `<rect width="${MW}" height="${MH}" fill="#0f0e0d"/><rect width="${MW}" height="900" fill="url(#lg)"/>`
      + marcaM(M, 340, 80, 400, 320, true)
      + TX(540, 500, "O seu horário está aqui", 64, 800, BRANCO)
      + TX(540, 560, M.diaSem + ", " + M.diaNum + " · " + vagasTxt(M), 32, 600, "#bdb5aa");
    const manha = M.slots.filter(t => toMin(t) < M.corte), tarde = M.slots.filter(t => toMin(t) >= M.corte);
    const linhas = Math.max(manha.length, tarde.length, 1), passoY = Math.min(76, 900 / linhas), alt = passoY * .82, k = alt / 62;
    const col = (lista, x, titulo) => {
      if (!lista.length) return "";
      let o = TX(x + 190, 624, titulo, 28, 800, cor, { ls: 8 });
      lista.forEach((t, i) => {
        const on = M.livres.has(t), pass = !on && toMin(t) <= agora, y = 650 + i * passoY;
        o += `<rect x="${x}" y="${y.toFixed(1)}" width="380" height="${alt.toFixed(1)}" rx="${(16 * k).toFixed(1)}" fill="${on ? cor : "#1d1b19"}"${on ? ' filter="url(#le)"' : ""}/>`
          + TX(x + 36, (y + alt * .71).toFixed(1), t, Math.round(36 * k), 800, on ? sobre(cor) : "#5c5650", { a: "start" })
          + TX(x + 350, (y + alt * .69).toFixed(1), on ? "livre" : pass ? "passou" : "ocupado", Math.round(28 * k), 700, on ? sobre(cor) : "#5c5650", { a: "end" });
      });
      return o;
    };
    s += col(manha, 100, "MANHÃ") + col(tarde, 600, "TARDE") + rodapeWpp(M, 1600, true);
    return s;
  }

  /* 5. Relógio do dia: o expediente num mostrador, cada horário livre aceso, almoço tracejado */
  function mRelogio(M) {
    const cor = M.cor, cx = 540, cy = 980, r = 300, A0 = -135, A1 = 135;
    const INI = M.abre, FIM = Math.max(INI + M.passo, M.slots.length ? toMin(M.slots[M.slots.length - 1]) + M.passo : M.fecha);
    const ang = m => A0 + (m - INI) / (FIM - INI) * (A1 - A0);
    const pt = (a, rr) => [cx + rr * Math.sin(a * Math.PI / 180), cy - rr * Math.cos(a * Math.PI / 180)];
    const arco = (a0, a1, rr) => { const [x0, y0] = pt(a0, rr), [x1, y1] = pt(a1, rr); return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    const claro = misturar(cor, BRANCO, .35), prox = M.todos[0];
    let s = `<defs>${brilho("rl", cor, 16)}<radialGradient id="rg" cx="50%" cy="51%" r="45%"><stop offset="0" stop-color="${cor}" stop-opacity=".30"/><stop offset=".55" stop-color="${cor}" stop-opacity=".08"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="mio" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#25221f"/><stop offset="1" stop-color="#121110"/></radialGradient></defs>`
      + `<rect width="${MW}" height="${MH}" fill="#0d0c0b"/><rect width="${MW}" height="${MH}" fill="url(#rg)"/>`
      + marcaM(M, 390, 60, 300, 230, true)
      + TX(540, 380, M.amanha ? "Horários livres amanhã" : "Horários livres hoje", 66, 900, BRANCO) + TX(540, 438, M.diaSem + ", " + M.diaNum + " de " + M.mesLongo, 30, 600, "#bdb5aa")
      + `<path d="${arco(A0 - 12, A1 + 12, r + 170)}" fill="none" stroke="${cor}" stroke-opacity=".22" stroke-width="2"/>`
      + `<path d="${arco(A0 - 4, A1 + 4, r)}" fill="none" stroke="#1d1b19" stroke-width="92" stroke-linecap="round"/>`
      + `<circle cx="${cx}" cy="${cy}" r="${r - 70}" fill="url(#mio)" stroke="#2c2926" stroke-width="2"/>`;
    const horas = (FIM - INI) / 60, saltoH = horas > 10 ? 2 : 1;
    for (let m = Math.ceil(INI / 30) * 30; m <= FIM; m += 30) {
      const a = ang(m), hora = m % 60 === 0, [x0, y0] = pt(a, r + 56), [x1, y1] = pt(a, r + (hora ? 84 : 70));
      s += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${hora ? "#8a8178" : "#4a4540"}" stroke-width="${hora ? 5 : 3}" stroke-linecap="round"/>`;
      if (hora && (m / 60) % saltoH === 0) { const [x, y] = pt(a, r + 124); s += TX(x.toFixed(1), (y + 13).toFixed(1), (m / 60) + "h", 34, 800, "#9a9187"); }
    }
    if (M.pI != null && M.pF != null && M.pF > M.pI && M.pI > INI && M.pI < FIM) {
      const a0 = ang(M.pI) + 1.6, a1 = ang(Math.min(M.pF, FIM)) - 1.6;
      s += `<path d="${arco(a0, a1, r + 18)}" fill="none" stroke="#4a4540" stroke-width="6" stroke-dasharray="4 10" stroke-linecap="round"/>`;
      if (a1 - a0 > 8) { const [x, y] = pt((a0 + a1) / 2, r - 20); s += TX(x.toFixed(1), (y + 8).toFixed(1), "almoço", 22, 700, "#7a7168"); }
    }
    const vao = Math.min(1.6, (ang(INI + M.passo) - ang(INI)) / 4);
    M.slots.forEach(t => {
      const m = toMin(t), a0 = ang(m) + vao, a1 = ang(m + M.passo) - vao, on = M.livres.has(t);
      s += `<path d="${arco(a0, a1, r)}" fill="none" stroke="${on ? cor : "#2e2b28"}" stroke-width="64"${on ? ' filter="url(#rl)"' : ""}/>`;
      if (on && t === prox) { const [x, y] = pt((a0 + a1) / 2, r); s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="#ffffff"/>`; }
    });
    s += TX(cx, cy - 30, String(M.todos.length), 190, 900, BRANCO, { f: FB }) + TX(cx, cy + 34, (M.todos.length === 1 ? "VAGA " : "VAGAS ") + (M.amanha ? "AMANHÃ" : "HOJE"), 34, 800, claro, { ls: 6 });
    if (prox) s += `<rect x="${cx - 150}" y="${cy + 74}" width="300" height="70" rx="35" fill="${cor}"/>` + TX(cx, cy + 121, "Próxima: " + prox, 32, 900, sobre(cor));
    let ty = 1350;
    const turno = (lista, nome) => {
      if (!lista.length) { const o = TX(540, ty + 30, nome + ": sem vagas", 28, 700, "#6f675f"); ty += 56; return o; }
      const g = gradeM(lista, 540, ty + 22, 9, 106, 58, 10, 0, (t, x, yy) => `<rect x="${x}" y="${yy}" width="106" height="58" rx="29" fill="${cor}" fill-opacity=".16" stroke="${cor}" stroke-width="2"/>` + TX(x + 53, yy + 39, t, 27, 800, BRANCO));
      const o = TX(540, ty + 6, nome, 22, 800, claro, { ls: 8 }) + g.s; ty += 22 + g.h + 26; return o;
    };
    const listas = turno(M.d.manha, "MANHÃ") + turno(M.d.tarde, "TARDE"), altT = ty - 1350, kT = Math.min(1, 240 / altT);
    s += `<g transform="translate(540 1350) scale(${kT.toFixed(4)}) translate(-540 -1350)">${listas}</g>` + rodapeWpp(M, 1610, true);
    return s;
  }
  const DESENHOS = { noite: mNoite, neon: mNeon, linha: mLinha, linhaEscura: mLinhaEscura, relogio: mRelogio };
  // arte de um modelo novo, no formato pedido (feed: encolhe e centraliza)
  function cartazModelo(chave, d, fmt, logoEsc, logoClaro) {
    const M = ctxModelo(d, corDeDestaque(), logoEsc, logoClaro), corpo = DESENHOS[chave](M);
    const fundo = (MODELOS.find(m => m[0] === chave) || [])[2] || "#ffffff";
    let svg;
    if (fmt.h >= MH) svg = corpo;
    else { const k = fmt.h / MH; svg = `<rect width="${fmt.w}" height="${fmt.h}" fill="${fundo}"/><g transform="translate(${((fmt.w - MW * k) / 2).toFixed(1)} 0) scale(${k.toFixed(5)})">${corpo}</g>`; }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt.w} ${fmt.h}" width="${fmt.w}" height="${fmt.h}" font-family="${F}">${svg}</svg>`;
  }

  /* ---------- logo sem quadrado: tira o fundo pela cor da borda ----------
     A logo da ficha vem como imagem quadrada (fundo colorido). Aqui o fundo
     sai: pixels da cor da borda, ligados à borda, viram transparentes; a
     imagem é aparada. Sai data: URL (PNG), que também serve ao canvas. */
  const cacheLogos = new Map();   // endereço -> { data, prom }
  function carregarImg(src) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  }
  async function limparLogo(url) {
    if (!url) return null;
    if (url.startsWith("data:")) return url;
    const ja = cacheLogos.get(url);
    if (ja) return ja.feito ? ja.data : ja.prom;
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
        const cont = {}; let borda = 0, transp = 0;
        const olha = (x, y) => { const i = (y * w + x) * 4; borda++; if (px[i + 3] < 10) { transp++; return; } const k = (px[i] >> 4) + "," + (px[i + 1] >> 4) + "," + (px[i + 2] >> 4); cont[k] = (cont[k] || 0) + 1; };
        for (let x = 0; x < w; x++) { olha(x, 0); olha(x, h - 1); }
        for (let y = 0; y < h; y++) { olha(0, y); olha(w - 1, y); }
        // imagem já sem fundo (arte em PNG transparente): só apara, não apaga cor nenhuma
        const jaTransp = transp > borda * .6;
        const top = jaTransp ? [0, 0, 0] : (Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0] || "0,0,0").split(",").map(v => (+v << 4) + 8);
        const perto = jaTransp ? (i => px[i + 3] < 10) : (i => Math.hypot(px[i] - top[0], px[i + 1] - top[1], px[i + 2] - top[2]) < 70);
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
        return data;
      } catch (e) { return null; }
    })();
    const fim = prom.then(r => { cacheLogos.set(url, { data: r, prom: null, feito: true }); return r; });
    cacheLogos.set(url, { data: null, prom: fim });
    return fim;
  }
  // logos: a do cartaz clássico, e as artes para fundo escuro e claro dos modelos novos
  function urlsLogo() {
    const L = BB.loja || {}, a = (L.tema && L.tema.artes) || {}, u = x => (x && BB.urlArq ? BB.urlArq(x) : x) || "";
    const base = (BB.C && BB.C.logo) || "";
    return { classico: base, esc: u(a.escuro) || u(L.logo_arte_url) || base, claro: u(a.claro) || base };
  }
  const usaModeloNovo = d => modeloAtual() !== "classico" && DESENHOS[modeloAtual()] && (d.manha.length || d.tarde.length);
  function montar(d, fmt, logos, chave) {
    chave = chave || modeloAtual();
    if (chave !== "classico" && DESENHOS[chave] && (d.manha.length || d.tarde.length)) return cartazModelo(chave, d, fmt, logos.esc, logos.claro);
    return cartaz(d, fmt, logos.classico, true);
  }
  async function gerarPNG(fmtKey) {
    const fmt = FORMATOS[fmtKey], d = dados(), ul = urlsLogo();
    const [c, e, cl] = await Promise.all([limparLogo(ul.classico), limparLogo(ul.esc), limparLogo(ul.claro)]);
    const svg = montar(d, fmt, { classico: c, esc: e || c, claro: cl || c });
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
  // logos prontas para a tela: a limpa se já existe; senão a original, e redesenha quando a limpa chegar
  let esperando = false;
  function logosNaTela() {
    const u = urlsLogo(), out = {};
    let falta = false;
    for (const k of ["classico", "esc", "claro"]) {
      const url = u[k]; if (!url) { out[k] = null; continue; }
      const c = cacheLogos.get(url);
      if (c && c.feito) out[k] = c.data || url;      // não deu para limpar: usa a original
      else { out[k] = url; falta = true; limparLogo(url); }
    }
    if (falta && !esperando) {
      esperando = true;
      Promise.all(Object.values(u).filter(Boolean).map(x => limparLogo(x))).then(() => { esperando = false; if (P.view === "divulgacao" && !P.digitando()) desenharArte(); });
    }
    return out;
  }
  const svgImg = svg => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  function desenharArte() {
    const p = $("#dvPrev"), d = dados(); if (!p || !d) return;
    const logos = logosNaTela(), fmt = FORMATOS[est.fmt] || FORMATOS.stories;
    p.innerHTML = montar(d, fmt, logos);
    const mods = $("#dvMods");
    if (mods) mods.innerHTML = MODELOS.map(([k, nome]) => `<button class="dv-mod${modeloAtual() === k ? " on" : ""}" data-modelo="${k}" aria-pressed="${modeloAtual() === k}"><img alt="" src="${svgImg(montar(d, FORMATOS.stories, logos, k))}">${esc(nome)}</button>`).join("");
    const nota = $("#dvNota");
    if (nota) nota.hidden = !(modeloAtual() !== "classico" && !usaModeloNovo(d));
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
      <div class="dv-grupo" style="margin-bottom:14px"><span>Modelo da arte</span><div class="dv-mods" id="dvMods"></div></div>
      <p class="dv-nota" id="dvNota" hidden>Sem horário livre neste dia: a arte sai no modelo Clássico, que mostra a próxima vaga.</p>
      <div class="dv-prev ${est.fmt}" id="dvPrev"></div>
      <div class="dv-acoes">
        <button class="btn prim" id="dvBaixar">Baixar PNG ${esc(fmt.rotulo)}</button>
        <button class="btn" id="dvCompartilhar">Compartilhar</button>
      </div>
      <p class="dv-aviso">A arte é montada com a agenda de agora: quando alguém marca ou cancela, ela muda na próxima vez que você abrir esta tela. Os horários já marcados não aparecem. Para o cliente, o mesmo horário também some do link de agendamento.</p>`;

    main.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.dia) { est.dia = b.dataset.dia; return render(); }
      if (b.dataset.fmt) { est.fmt = b.dataset.fmt; return render(); }
      if (b.dataset.modelo) { est.modelo = b.dataset.modelo; try { localStorage.setItem(chaveModelo(), est.modelo); } catch (_) {} return desenharArte(); }
      if (b.id === "dvBaixar") return P.tentar(() => baixar(est.fmt));
      if (b.id === "dvCompartilhar") return P.tentar(() => compartilhar(est.fmt));
    };
    $("#dvBarb").onchange = e => { est.barb = e.target.value; render(); };
    $("#dvServ").onchange = e => { est.serv = e.target.value; render(); };
    desenharArte();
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
