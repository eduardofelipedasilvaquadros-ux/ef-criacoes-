/* =========================================================
   Fenrir Digital · SaaS Barbearia · núcleo compartilhado
   (link do cliente, painel da loja e ficha da EF)

   - Dados no Supabase, um banco para todas as barbearias.
   - Tempo real: Supabase Realtime. Agendou pelo link -> o painel
     recebe em ~1 s e o horário some da tela dos outros clientes.
   - A trava contra horário duplo está no banco (sql/001_estrutura.sql).
   - As telas leem do cache em memória (BB.agendamentos() etc.),
     que o tempo real mantém atualizado.
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.EF_SAAS || {};

  /* ---------- utilitários ---------- */
  const pad = n => String(n).padStart(2, "0");
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  const hoje = () => iso(new Date());
  function parse(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function addDias(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  const min = h => { if (!h) return null; const [a, b] = String(h).split(":").map(Number); return a * 60 + b; };
  const hhmm = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const brl = v => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const DIAS_C = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function dataLonga(s) { const d = parse(s); return DIAS[d.getDay()] + ", " + d.getDate() + " de " + MESES[d.getMonth()]; }
  function dataCurta(s) { const d = parse(s); return pad(d.getDate()) + "/" + pad(d.getMonth() + 1); }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const U = { pad, hoje, iso, parse, addDias, min, hhmm, agoraMin, brl, uid, DIAS, DIAS_C, MESES, dataLonga, dataCurta, esc };

  /* ---------- textos e módulos padrão (a ficha do cliente sobrescreve) ---------- */
  const TEXTOS_PADRAO = {
    hero_titulo: "Seu horário em menos de um minuto",
    botao_agendar: "Agendar horário",
    titulo_servicos: "Serviços",
    titulo_equipe: "Nossa equipe",
    rodape: "Sistema desenvolvido por Fenrir Digital",
    aviso_topo: "",
    msg_confirmacao: "Olá, {cliente}! Aqui é da {loja}. Seu horário está confirmado: {servico} com {barbeiro}, {data} às {hora}. Qualquer coisa é só chamar aqui.",
    msg_lembrete: "Olá, {cliente}! Passando para lembrar do seu horário amanhã, {data} às {hora}, na {loja}: {servico} com {barbeiro}.\nConfirme sua presença (ou remarque) por aqui: {link}",
    msg_cliente_avisa: "Olá! Agendei pelo app: {servico} com {barbeiro}, {data} às {hora}. Nome: {cliente}.",
    msg_cancelamento: "Olá, {cliente}. Aqui é da {loja}. Precisamos cancelar seu horário de {data} às {hora} ({servico}). Desculpe pelo transtorno!\nEscolha outro horário por aqui: {link}"
  };
  const MODULOS_PADRAO = {
    app_cliente: true,      // link de agendamento do cliente
    precos_no_app: true,    // mostra preços no link
    equipe_no_app: true,    // mostra a equipe no link
    escolher_barbeiro: true,// cliente pode escolher o barbeiro
    caixa: true, financeiro: true, vendas: true, produtos: true, comissao: true,
    lembretes: true,        // botões de confirmação/lembrete no WhatsApp
    vende_produtos: false   // botão "Produtos" (catálogo) no app do cliente: a EF liga na ficha
  };
  // o próprio barbeiro liga/desliga no painel (Configurações › Lembrete do dia anterior)
  const AVISOS_PADRAO = {
    lembrete: true,          // lista "Amanhã" com o botão Enviar lembrete no Início
    link_confirmacao: true,  // a mensagem leva o link para o cliente confirmar, remarcar ou cancelar
    lembrete_auto: false,    // o app oferece ao cliente um lembrete no celular (sql/040)
    lembrete_horas: 2        // quantas horas antes do horário o lembrete automático chega
  };
  const PRESETS = [
    ["rose", "Rosé", "#C07480", "#FFFFFF"],
    ["vinho", "Vinho", "#7A1832", "#FFFFFF"],
    ["lilas", "Lilás", "#5A4FC0", "#FFFFFF"],
    ["terracota", "Terracota", "#9C4522", "#FFFFFF"],
    ["salvia", "Sálvia", "#3F6340", "#FFFFFF"],
    ["azul", "Azul", "#1F5A86", "#FFFFFF"],
    ["champanhe", "Champanhe", "#C2A26B", "#FFFFFF"]
  ];
  const presetDe = t => PRESETS.some(p => p[0] === (t && t.preset)) ? t.preset : "rose";   // tema antigo (da barbearia) cai no rosé

  /* ---------- Supabase ---------- */
  function chavePublica(k) {
    if (!k || typeof k !== "string") return false;
    if (/^sb_secret_/.test(k)) return false;
    const p = k.split(".");
    if (p.length === 3) { try { return JSON.parse(atob(p[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "anon"; } catch (e) { return false; } }
    return /^sb_publishable_/.test(k);
  }
  const SB_URL = String(CFG.SUPABASE_URL || "").replace(/\/+$/, "");
  let configErro = "";
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(SB_URL)) configErro = "Falta configurar o endereço do Supabase em config.js.";
  else if (!chavePublica(CFG.SUPABASE_CHAVE_PUBLICA))
    configErro = CFG.SUPABASE_CHAVE_PUBLICA ? "A chave em config.js NÃO é a pública. Tire ela do site e gere uma nova chave secreta no Supabase." : "Falta a chave pública do Supabase em config.js.";
  const sb = !configErro && window.supabase ? window.supabase.createClient(SB_URL, CFG.SUPABASE_CHAVE_PUBLICA, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit", storageKey: "ef-saas-auth",
      experimental: { passkey: true } },   // entrar com o rosto (entrar-rosto.js)
    realtime: { params: { eventsPerSecond: 10 } }
  }) : null;

  /* ---------- estado ---------- */
  let L = null;                                  // loja atual (linha do banco já normalizada)
  const C = {};                                  // atalho no formato antigo (C.nome, C.logo...)
  const D = { agendamentos: [], movimentos: [], ocupacoes: [] };
  let modo = "cliente";                          // "cliente" usa ocupações; "painel" usa agendamentos
  let minhaReserva = null;                       // {reserva_id, barbeiro_id, expira_em}
  let ocupacoesProntas = false;                  // link do cliente: agenda (ocupações) já veio do banco
  let canal = null, pub = null, aoVivo = false;
  const ouvintes = {};
  const emitir = (ev, x) => (ouvintes[ev] || []).forEach(f => { try { f(x); } catch (e) { console.error(e); } });
  const on = (ev, f) => { (ouvintes[ev] = ouvintes[ev] || []).push(f); };

  function normLoja(r) {
    const l = Object.assign({}, r);
    l.tema = Object.assign({ modo: "claro" }, r.tema || {}); l.tema.preset = presetDe(l.tema);
    l.textos = Object.assign({}, TEXTOS_PADRAO, r.textos || {});
    l.modulos = Object.assign({}, MODULOS_PADRAO, r.modulos || {});
    l.avisos = Object.assign({}, AVISOS_PADRAO, r.avisos && typeof r.avisos === "object" ? r.avisos : {});
    ["servicos", "produtos", "barbeiros", "especiais", "folgas"].forEach(k => { l[k] = Array.isArray(r[k]) ? r[k] : []; });
    l.servicos.forEach(s => { s.duracao = +s.duracao || 30; s.preco = +s.preco || 0; });
    l.produtos.forEach(s => { s.preco = +s.preco || 0; if (s.esgotado && !s.situacao) s.situacao = "esgotado"; });
    l.barbeiros.forEach(b => { b.dias = Array.isArray(b.dias) ? b.dias.map(Number) : []; });
    l.expediente = Array.isArray(r.expediente) && r.expediente.length === 7 ? r.expediente : [0, 1, 2, 3, 4, 5, 6].map(d => ({ dia: d, aberto: d > 1, abre: "09:00", fecha: "19:00", pausaIni: "", pausaFim: "" }));
    l.intervalo_min = +r.intervalo_min || 30; l.dias_agenda = +r.dias_agenda || 21;
    l.antecedencia_min = r.antecedencia_min == null ? 15 : +r.antecedencia_min;
    return l;
  }
  function setLoja(r) {
    L = normLoja(r);
    Object.assign(C, {
      id: L.slug, uuid: L.id, nome: L.nome, slogan: L.slogan || "", cidade: L.cidade || "", endereco: L.endereco || "",
      mapa: L.mapa || "", telefone: L.telefone || "", whatsapp: L.whatsapp || "", instagram: L.instagram || "",
      logo: urlArq(L.logo_url) || urlArq(L.logo_arte_url), logoArte: urlArq(arteDoModo(L)) || urlArq(L.logo_url),
      intervaloMin: L.intervalo_min, diasAgenda: L.dias_agenda, antecedencia: L.antecedencia_min,
      textos: L.textos, modulos: L.modulos
    });
    aplicarTema();
    emitir("loja", L);
    return L;
  }
  // caminhos relativos ("exemplo/logo.png") valem a partir da raiz do SaaS
  const RAIZ = (document.currentScript && document.currentScript.src || location.href).replace(/nucleo\.js.*$/, "");
  function urlArq(u) { if (!u) return ""; if (/^https:\/\//.test(u) || /^data:image\//.test(u)) return u; return RAIZ + u.replace(/^\.\.?\//, ""); }
  // a logo da capa tem versão para fundo escuro e para fundo claro (gerada pela área da EF a partir de uma logo só)
  function arteDoModo(l) { const t = l.tema || {}, a = t.artes || {}; return a[t.modo === "claro" ? "claro" : "escuro"] || l.logo_arte_url; }

  /* ---------- tema por cliente ---------- */
  const HEX = /^#[0-9a-fA-F]{6}$/;
  function rgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function lum(h) { const c = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
  function contraste(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function misturar(h, alvo, t) { const a = rgb(h), b = rgb(alvo); return "#" + a.map((v, i) => pad(Math.round(v + (b[i] - v) * t).toString(16))).join(""); }
  // foto da casa (tema.foto): abre o app enquanto o salão não publica os próprios trabalhos
  const FOTOS = [["cobre", "Cobre"], ["tranca", "Trança"], ["ondas", "Ondas"], ["liso", "Liso"], ["cachos", "Cachos"], ["escuro", "Castanho"]];
  const fotoDoTema = t => FOTOS.some(f => f[0] === (t && t.foto)) ? t.foto : FOTOS[0][0];
  const fotoCasa = k => RAIZ + "visual/capa-" + (k || fotoDoTema(L && L.tema)) + ".webp";
  // tema.usar: "marca" = cores da logo por cima do tema (padrão de quem tem cores salvas); "tema" = o tema puro, sem apagar as cores salvas
  const usaMarca = t => !!t && t.usar !== "tema" && (HEX.test(t.cor1 || "") || !!(t.cores && t.cores.escuro && HEX.test(t.cores.escuro.cor1 || "")));
  const corDoModo = (t, m) => { const c = t.cores && t.cores[m]; return c && HEX.test(c.cor1 || "") ? c.cor1 : t.cor1; };
  function hsl(h) {
    const [r, g, b] = rgb(h).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const H = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [H * 60, d / (1 - Math.abs(2 * l - 1)), l];
  }
  function deHsl(H, S, l) {
    const a = S * Math.min(l, 1 - l), f = n => { const k = (n + H / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return "#" + [0, 8, 4].map(n => pad(f(n).toString(16))).join("");
  }
  function ateLer(c, fundo, alvo, meta) { for (let i = 0; i < 30 && contraste(c, fundo) < meta; i++) c = misturar(c, alvo, .07); return c; }
  // clareia sem lavar a cor (sobe a luz no próprio tom, com um pouco mais de saturação)
  function acender(c, fundo, meta) {
    let [H, S, l] = hsl(c); if (S > .1) S = Math.max(S, .62);
    for (let i = 0; i < 40 && contraste(c, fundo) < meta && l < .9; i++) c = deHsl(H, S, l += .02);
    return c;
  }
  // as cores da logo geram a paleta inteira (mesmos nomes dos sete temas em luz.css): fundo, blocos e botões
  function tonsDaMarca(t) {
    const n = corDoModo(t, "escuro"), d = corDoModo(t, "claro") || n; if (!HEX.test(n || "")) return null;
    const [H, S0] = hsl(n), S = S0 > .1 ? Math.min(Math.max(S0, .5), .8) : S0, x = (k, l) => deHsl(H, S * k, l), on = c => contraste(c, "#FFFFFF") >= 4.5 ? "#FFFFFF" : "#120C08";
    const v = { "n-bg": x(.42, .065), "n-bg2": x(.42, .095), "n-card": x(.4, .13), "n-card2": x(.4, .19), "n-line": x(.34, .27), "n-text": x(.5, .965), "n-muted": x(.3, .76),
      "d-bg": "#FFFFFF", "d-card": "#FFFFFF", "d-card2": x(.9, .925), "d-line": x(.6, .87), "d-text": x(.6, .085), "d-muted": x(.24, .37) };
    v["n-accent"] = v["n-forte"] = acender(n, v["n-card2"], 5); v["n-on"] = on(v["n-forte"]);
    v["d-accent"] = v["d-forte"] = ateLer(d, v["d-card2"], "#000000", 4.8); v["d-on"] = on(v["d-forte"]);
    // o brilho dos botões leva letra escura: a cor da marca clareia (ou escurece) até ficar no meio da escala
    let m = d; for (let i = 0; i < 40 && lum(m) < .24; i++) m = misturar(m, "#FFFFFF", .04); for (let i = 0; i < 40 && lum(m) > .42; i++) m = misturar(m, "#000000", .04);
    v.metal = m;
    return v;
  }
  const TONS = ["bg", "bg2", "card", "card2", "line", "text", "muted", "accent", "forte", "on"].flatMap(k => ["--n-" + k, "--d-" + k]).concat("--metal");
  function aplicarTema(t) {
    t = t || (L && L.tema) || {};
    const r = document.documentElement;
    r.setAttribute("data-tema", presetDe(t));
    r.setAttribute("data-modo", t.modo === "escuro" ? "escuro" : "claro");
    r.setAttribute("data-fonte", t.fonte || "classica");
    r.setAttribute("data-foto", fotoDoTema(t));
    ["--accent", "--accent2", "--on-accent", "--accent-soft"].concat(TONS).forEach(v => r.style.removeProperty(v));
    const tons = usaMarca(t) && getComputedStyle(r).getPropertyValue("--n-bg").trim() ? tonsDaMarca(t) : null;   // só onde o luz.css está carregado (barbearia)
    if (tons) for (const k in tons) r.style.setProperty("--" + k, tons[k]);
    // guarda para a primeira pintura da próxima visita (index.html)
    if (L && L.slug && t === L.tema) try { tons ? localStorage.setItem("ef_tons_" + L.slug, JSON.stringify(tons)) : localStorage.removeItem("ef_tons_" + L.slug); } catch (e) {}
    // oficina: cores da marca só no destaque. Vale a versão do modo se existir; senão a única, clareada/escurecida até ler bem no fundo
    let c1 = tons || !usaMarca(t) ? "" : corDoModo(t, t.modo === "claro" ? "claro" : "escuro");
    if (HEX.test(c1 || "")) {
      const doModo = t.cores && t.cores[t.modo === "claro" ? "claro" : "escuro"], c2x = doModo && HEX.test(doModo.cor2 || "") ? doModo.cor2 : t.cor2;
      const fundo = getComputedStyle(r).getPropertyValue("--bg").trim(), alvo = t.modo === "claro" ? "#000000" : "#FFFFFF";
      if (HEX.test(fundo)) for (let i = 0; i < 20 && contraste(c1, fundo) < 3; i++) c1 = misturar(c1, alvo, .08);
      const c2 = HEX.test(c2x || "") ? c2x : misturar(c1, "#000000", .25);
      r.style.setProperty("--accent", c1);
      r.style.setProperty("--accent2", c2);
      r.style.setProperty("--on-accent", lum(c1) > .45 ? "#111111" : "#FFFFFF");
      const [a, b, c] = rgb(c1); r.style.setProperty("--accent-soft", `rgba(${a},${b},${c},.12)`);
    }
    const bg = getComputedStyle(r).getPropertyValue("--bg").trim();
    let m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement("meta"); m.name = "theme-color"; document.head.appendChild(m); }
    if (bg) m.content = bg;
  }
  // cor mais marcante de uma imagem (para "usar as cores da logo")
  function coresDaImagem(img) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, 64, 64);
    const px = cx.getImageData(0, 0, 64, 64).data, cont = {};
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx < 40 || mn > 225) continue;                         // ignora quase preto / quase branco
      const k = [r, g, b].map(v => Math.round(v / 24) * 24).join(",");
      const sat = mx ? (mx - mn) / mx : 0;
      cont[k] = (cont[k] || 0) + 1 + sat * 2;
    }
    const top = Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([k]) => "#" + k.split(",").map(v => pad(Math.min(255, +v).toString(16))).join(""));
    if (!top.length) return null;
    const c2 = top.find(c => { const a = rgb(c), b = rgb(top[0]); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 90; });
    return { cor1: top[0], cor2: c2 || misturar(top[0], "#000000", .25) };
  }

  /* ---------- qual barbearia abrir ---------- */
  function lojaDoEndereco() {
    const q = new URLSearchParams(location.search).get("b");
    if (q) return q.toLowerCase();
    const host = location.hostname.toLowerCase(), base = String(CFG.DOMINIO_BASE || "").toLowerCase();
    if (base && host.endsWith("." + base)) { const sub = host.slice(0, -base.length - 1); if (sub && sub !== "www" && !sub.includes(".")) return sub; }
    const nossoHost = host === base || host === "www." + base || host.endsWith("github.io") || host === "localhost" || /^[\d.]+$/.test(host) || host.endsWith(".vercel.app") || host.endsWith(".pages.dev");
    if (!nossoHost) return host;                     // domínio próprio do cliente (coluna "dominio")
    try { const s = localStorage.getItem("ef_loja"); if (s) return s; } catch (e) {}
    return (CFG.LOJA_PADRAO || "").toLowerCase();
  }

  /* ---------- regras de horário (iguais às do banco) ---------- */
  const cfg = {
    servicos: () => L ? L.servicos.filter(s => s.ativo !== false) : [],
    todosServicos: () => L ? L.servicos : [],
    produtos: () => L ? L.produtos : [],
    // o que aparece no botão "Produtos" do app do cliente (o banco já manda filtrado; a prévia manda a ficha inteira)
    vitrine: () => L && L.modulos.vende_produtos ? L.produtos.filter(p => p.situacao !== "caixa").map(p => Object.assign({}, p, { esgotado: p.situacao === "esgotado" })) : [],
    barbeiros: () => L ? L.barbeiros.filter(b => b.ativo !== false) : [],
    expediente: () => L ? L.expediente : [],
    especiais: () => L ? L.especiais : [],
    folgas: () => L ? L.folgas : [],
    tema: () => L ? L.tema : {},
    textos: () => L ? L.textos : TEXTOS_PADRAO,
    modulos: () => L ? L.modulos : MODULOS_PADRAO,
    avisos: () => L ? L.avisos : AVISOS_PADRAO
  };
  const servico = id => L && L.servicos.find(s => s.id === id);
  const barbeiro = id => L && L.barbeiros.find(b => b.id === id);

  function horarioDoDia(data) {
    const esp = cfg.especiais().find(e => e.data === data);
    const base = cfg.expediente()[parse(data).getDay()] || {};
    if (esp) {
      if (esp.tipo === "fechado") return { aberto: false, motivo: esp.nome || "Fechado" };
      return { aberto: true, abre: esp.abre, fecha: esp.fecha, pausaIni: base.pausaIni, pausaFim: base.pausaFim, especial: esp.nome };
    }
    return base.aberto ? Object.assign({}, base) : { aberto: false, motivo: "Fechado" };
  }
  function barbeiroTrabalha(b, data) {
    if (!b.dias.includes(parse(data).getDay())) return false;
    return !cfg.folgas().some(f => f.barbeiroId === b.id && f.data === data);
  }
  const ATIVOS = ["aguardando_sinal", "agendado", "chegou", "atendendo", "concluido"];
  // esperando o sinal e o prazo venceu sem o cliente avisar que pagou: o horário já está livre
  const sinalVencido = a => a.status === "aguardando_sinal" && a.sinalExpiraEm && Date.parse(a.sinalExpiraEm) <= Date.now(); // avisado também tem prazo (sql/031)
  // TRECHOS-INICIO
  // Trechos de trabalho de um serviço, a partir de um início em minutos (sql/053).
  // Serviço sem trechos = um intervalo só, com a duração do atendimento.
  function trechosDe(s, ini, dur) {
    const t = s && Array.isArray(s.trechos) ? s.trechos : [];
    const total = dur || (s && +s.duracao) || 30;
    const out = []; let o = ini;
    t.forEach(x => { const m = +x.min || 0, p = +x.pausa || 0; if (m > 0) out.push([o, o + m]); o += m + p; });
    return out.length ? out : [[ini, ini + total]];
  }
  // TRECHOS-FIM
  function ocupados(barbeiroId, data) {
    if (modo === "cliente") {
      const agora = Date.now(), minha = minhaReserva && minhaReserva.reserva_id;
      // reserva de 5 min e horário esperando sinal têm prazo (expira_em); passou do prazo, está livre
      return D.ocupacoes.filter(o => o.barbeiro_id === barbeiroId && o.data === data && !(o.reserva_id && o.reserva_id === minha) && (!o.expira_em || Date.parse(o.expira_em) > agora))
        .map(o => [o.ini_min, o.fim_min]);
    }
    // um atendimento ocupa só os trechos de trabalho: a pausa fica livre
    return D.agendamentos.filter(a => a.barbeiroId === barbeiroId && a.data === data && ATIVOS.includes(a.status) && !sinalVencido(a))
      .flatMap(a => trechosDe(servico(a.servicoId), min(a.hora), a.duracao || 30));
  }
  function livresDoBarbeiro(b, data, s, todos) {
    const dur = s.duracao;
    const h = horarioDoDia(data);
    if (!h.aberto || !barbeiroTrabalha(b, data)) return [];
    const ini = Math.max(min(h.abre), min(b.inicio) || 0);
    const fim = Math.min(min(h.fecha), min(b.fim) || 24 * 60);
    const pI = min(h.pausaIni), pF = min(h.pausaFim);
    const occ = todos ? [] : ocupados(b.id, data);
    const limite = data === hoje() ? agoraMin() + C.antecedencia : -1;
    const out = [];
    for (let t = ini; t + dur <= fim; t += C.intervaloMin) {
      if (t <= limite) continue;
      if (pI != null && pF != null && t < pF && t + dur > pI) continue;
      const segs = trechosDe(s, t, dur);
      if (segs.some(([i, f]) => occ.some(([a, z]) => i < z && f > a))) continue;
      out.push(t);
    }
    return out;
  }
  // serviços que o barbeiro faz: sem lista (ou vazia) = faz todos
  // preço do serviço com um barbeiro: o dele (barbeiros[].precos[id]) ou o normal da barbearia
  const precoServico = (s, barbId) => {
    if (typeof s === "string") s = servico(s); if (!s) return 0;
    const b = barbId ? barbeiro(barbId) : null, v = b && b.precos ? +b.precos[s.id] : 0;
    return v > 0 ? v : (+s.preco || 0);
  };
  // menor e maior preço entre os barbeiros que fazem o serviço (para "Sem preferência")
  const faixaPreco = s => {
    if (typeof s === "string") s = servico(s); if (!s) return [0, 0];
    const v = ((L && L.barbeiros) || []).filter(b => b.ativo !== false && fazServico(b, s.id)).map(b => precoServico(s, b.id));
    return v.length ? [Math.min(...v), Math.max(...v)] : [+s.preco || 0, +s.preco || 0];
  };
  const fazServico = (b, servicoId) => !b || !Array.isArray(b.servicos) || !b.servicos.length || b.servicos.includes(servicoId);
  // [{hora:'09:00', barbeiros:[ids]}]
  function horariosLivres(data, servicoId, barbeiroId) {
    const s = servico(servicoId); if (!s) return [];
    const lista = (barbeiroId && barbeiroId !== "qualquer" ? cfg.barbeiros().filter(b => b.id === barbeiroId) : cfg.barbeiros()).filter(b => fazServico(b, s.id));
    const mapa = {};
    lista.forEach(b => livresDoBarbeiro(b, data, s).forEach(t => { (mapa[t] = mapa[t] || []).push(b.id); }));
    return Object.keys(mapa).map(Number).sort((a, b) => a - b).map(t => ({ hora: hhmm(t), barbeiros: mapa[t] }));
  }

  // todas as horas em que o serviço caberia no dia, ocupadas ou não (a tela risca as ocupadas)
  function horariosDoDia(data, servicoId, barbeiroId) {
    const s = servico(servicoId); if (!s) return [];
    const l = (barbeiroId && barbeiroId !== "qualquer" ? cfg.barbeiros().filter(b => b.id === barbeiroId) : cfg.barbeiros()).filter(b => fazServico(b, s.id));
    return [...new Set(l.flatMap(b => livresDoBarbeiro(b, data, s, true)))].sort((a, b) => a - b).map(hhmm);
  }

  /* ---------- conversão banco <-> telas ---------- */
  const hm = h => String(h || "").slice(0, 5);
  const agDe = r => ({
    id: r.id, cliente: r.cliente, telefone: r.telefone || "", servicoId: r.servico_id, servicoNome: r.servico_nome,
    duracao: r.duracao, preco: Number(r.preco), barbeiroId: r.barbeiro_id, data: r.data, hora: hm(r.hora), status: r.status,
    origem: r.origem, pago: r.pago, forma: r.forma, fiadoEm: r.fiado_em || null, confirmadoEm: r.confirmado_em, lembreteEm: r.lembrete_em,
    canceladoPeloCliente: r.cancelado_pelo_cliente, clienteConfirmouEm: r.cliente_confirmou_em || null, linkCodigo: r.link_codigo || "", lembreteAuto: !!r.lembrete_auto, criadoEm: Date.parse(r.criado_em) || Date.now(),
    assinaturaId: r.assinatura_id || null,                     // horário pelo plano de assinatura (sql/025)
    // sinal por Pix (sql/023): valor, situação (aguardando/avisado/pago/expirado/recusado) e prazos
    sinalValor: r.sinal_valor == null ? null : Number(r.sinal_valor), sinalSituacao: r.sinal_situacao || null,
    sinalExpiraEm: r.sinal_expira_em || null, sinalAvisadoEm: r.sinal_avisado_em || null, sinalPagoEm: r.sinal_pago_em || null,
    produtos: Array.isArray(r.produtos) ? r.produtos.map(p => ({ id: p.id, nome: p.nome, preco: +p.preco || 0, qtd: +p.qtd || 1 })) : []
  });
  const AG_COL = { cliente: "cliente", telefone: "telefone", servicoId: "servico_id", servicoNome: "servico_nome", duracao: "duracao", preco: "preco",
    barbeiroId: "barbeiro_id", data: "data", hora: "hora", status: "status", origem: "origem", pago: "pago", forma: "forma",
    confirmadoEm: "confirmado_em", lembreteEm: "lembrete_em", clienteConfirmouEm: "cliente_confirmou_em", fiadoEm: "fiado_em" };
  const paraBanco = (obj, mapa) => { const o = {}; Object.keys(obj).forEach(k => { if (mapa[k]) o[mapa[k]] = obj[k]; }); return o; };
  const mvDe = r => ({
    id: r.id, data: r.data, hora: hm(r.hora), tipo: r.tipo, categoria: r.categoria, descricao: r.descricao, cliente: r.cliente,
    barbeiroId: r.barbeiro_id, agendamentoId: r.agendamento_id, itens: r.itens, subtotal: r.subtotal == null ? null : Number(r.subtotal),
    desconto: Number(r.desconto) || 0, valor: Number(r.valor), forma: r.forma, interno: r.interno, manual: r.manual
  });
  const MV_COL = { data: "data", hora: "hora", tipo: "tipo", categoria: "categoria", descricao: "descricao", cliente: "cliente", barbeiroId: "barbeiro_id",
    agendamentoId: "agendamento_id", itens: "itens", subtotal: "subtotal", desconto: "desconto", valor: "valor", forma: "forma", interno: "interno", manual: "manual" };

  function upsert(lista, item) { const i = lista.findIndex(x => x.id === item.id); if (i < 0) lista.push(item); else lista[i] = item; }
  function erroAmigavel(e) {
    const m = String((e && (e.message || e.msg)) || e || "");
    const c = e && e.code;
    const T = {
      HORARIO_OCUPADO: "Esse horário acabou de ser ocupado. Escolha outro.",
      RESERVA_EXPIRADA: "O tempo para confirmar acabou. Toque no horário de novo.",
      LIMITE_AGENDAMENTOS: "Esse WhatsApp já tem 3 horários marcados. Fale com o salão.",
      TELEFONE_INVALIDO: "Confira o número do WhatsApp.", NOME_INVALIDO: "Digite seu nome.",
      CANCELE_ANTES: "Esse cliente está ativo: cancele antes de excluir.",
      LOJA_INDISPONIVEL: "Agenda indisponível no momento.", MUITAS_RESERVAS: "Muita gente agendando agora. Tente em 1 minuto.",
      SERVICO_INVALIDO: "Esse serviço não está mais disponível.", SEM_PERMISSAO: "Sua conta não tem permissão para isso.",
      ASSINATURA_VENCIDA: "Sua assinatura venceu. Pague o Pix da assinatura para voltar a agendar, ou fale com o salão.",
      LIMITE_SINAIS: "Esse WhatsApp já tem horários esperando o sinal. Pague ou cancele um deles antes.",
      SINAL_EXPIRADO: "O prazo do sinal acabou e o horário foi liberado. Se já pagou, mande o comprovante para o salão.",
      SINAL_JA_CONFIRMADO: "Esse sinal já foi confirmado.", SEM_SINAL: "Esse agendamento não tem sinal.",
      AGENDAMENTO_NAO_ENCONTRADO: "Não encontramos esse horário neste aparelho.",
      LINK_INVALIDO: "Esse link não vale mais. Fale com o salão.", NAO_DA_MAIS: "Esse horário já passou ou já foi cancelado."
    };
    for (const k in T) if (m.includes(k)) return T[k];
    if (c === "23P01" || m.includes("sem_horario_duplo")) return "Essa profissional já tem atendimento nesse horário.";
    if (c === "42501" || m.includes("permission")) return "Sem permissão. Entre de novo no painel.";
    if (c === "23514" || c === "22P02") return "Algum campo está fora do formato. Confira e tente de novo.";
    if (c === "23505") return "Já existe um cadastro com esse endereço (slug ou domínio).";
    return "Não deu certo. Confira a internet e tente de novo.";
  }
  async function todos(montar) {                 // passa do limite de 1000 linhas por consulta
    const out = []; let de = 0;
    for (;;) { const { data, error } = await montar().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; de += 1000; }
    return out;
  }

  /* ---------- tempo real ---------- */
  function ligarTempoReal() {
    if (!sb || !L) return;
    if (canal) sb.removeChannel(canal);
    const f = "barbearia_id=eq." + L.id;
    canal = sb.channel("loja-" + L.id + "-" + modo + "-" + uid());
    if (modo === "cliente") {
      canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "ocupacoes", filter: f }, p => {
        upsert(D.ocupacoes, p.new); emitir("ocupacoes", p);
      }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "ocupacoes", filter: f }, p => {
        upsert(D.ocupacoes, p.new); emitir("ocupacoes", p);
      }).on("postgres_changes", { event: "DELETE", schema: "public", table: "ocupacoes" }, p => {
        // o Supabase não entrega DELETE com filtro: escutamos sem filtro (chega só o id) e ignoramos ids de outras lojas
        if (!D.ocupacoes.some(o => o.id === p.old.id)) return;
        D.ocupacoes = D.ocupacoes.filter(o => o.id !== p.old.id);
        emitir("ocupacoes", p);
      }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "barbearias", filter: "id=eq." + L.id }, () => recarregarLojaPublica());
      // o link público não lê a tabela barbearias: o painel avisa por "broadcast" quando muda produto/preço
      if (pub) sb.removeChannel(pub);
      pub = sb.channel("pub-" + L.id).on("broadcast", { event: "loja" }, () => recarregarLojaPublica()).subscribe();
    } else {
      // DELETE não respeita filtro no Supabase: vem sem filtro (só o id) e só vale se o id for desta loja
      canal.on("postgres_changes", { event: "DELETE", schema: "public", table: "agendamentos" }, p => {
        if (!D.agendamentos.some(a => a.id === p.old.id)) return;
        D.agendamentos = D.agendamentos.filter(a => a.id !== p.old.id); emitir("agendamento", { tipo: "apagado", id: p.old.id });
      }).on("postgres_changes", { event: "DELETE", schema: "public", table: "movimentos" }, p => {
        if (!D.movimentos.some(m => m.id === p.old.id)) return;
        D.movimentos = D.movimentos.filter(m => m.id !== p.old.id); emitir("movimento", p);
      });
      canal.on("postgres_changes", { event: "*", schema: "public", table: "agendamentos", filter: f }, p => {
        if (p.eventType === "DELETE") return;
        const antes = D.agendamentos.find(a => a.id === p.new.id), a = agDe(p.new);
        upsert(D.agendamentos, a);
        emitir("agendamento", { tipo: p.eventType === "INSERT" ? "novo" : "mudou", ag: a, antes });
      }).on("postgres_changes", { event: "*", schema: "public", table: "movimentos", filter: f }, p => {
        if (p.eventType === "DELETE") return;
        upsert(D.movimentos, mvDe(p.new));
        emitir("movimento", p);
      }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "barbearias", filter: "id=eq." + L.id }, p => {
        setLoja(Object.assign({}, L, p.new));
      });
    }
    canal.subscribe(st => {
      const antes = aoVivo; aoVivo = st === "SUBSCRIBED";
      if (aoVivo && antes === false && D._carregadoUmaVez) recarregar();      // voltou a conexão: busca o que perdeu
      emitir("aovivo", aoVivo);
    });
  }
  // painel -> app do cliente: "mudei a loja, busque de novo" (produtos, preços, fotos)
  function avisarClientes() {
    if (!sb || !L || modo === "cliente") return;
    try {
      if (!pub) { pub = sb.channel("pub-" + L.id); pub.subscribe(); }
      const c = pub, ir = () => c.send && c.send({ type: "broadcast", event: "loja", payload: { em: Date.now() } });
      if (c.state === "joined" || !("state" in c)) ir(); else setTimeout(ir, 1200);
    } catch (e) { console.warn(e); }
  }
  let ultLoja = 0;
  async function recarregar() {
    if (modo === "cliente" && Date.now() - ultLoja > 15000) { ultLoja = Date.now(); recarregarLojaPublica().catch(() => {}); }
    try { if (modo === "cliente") { await carregarOcupacoes(); ocupacoesProntas = true; } else await carregarPainelDados(); emitir("recarregou"); }
    catch (e) { console.error(e); }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && L && sb) recarregar(); });
  setInterval(() => { if (L && sb && !aoVivo && document.visibilityState === "visible") recarregar(); }, 20000); // plano B sem tempo real

  /* ---------- link do cliente ---------- */
  function token() {
    try {
      let t = localStorage.getItem("ef_cli_token");
      if (!t) { const a = new Uint8Array(24); crypto.getRandomValues(a); t = Array.from(a, x => pad(x.toString(16))).join(""); localStorage.setItem("ef_cli_token", t); }
      return t;
    } catch (e) { return (window.__tk = window.__tk || uid() + uid() + uid() + uid()); }
  }
  // Medição (sql/048): registra a abertura sem travar nada se falhar.
  function medirUmaVez(tipo, slug, quando) {
    try {
      if (!slug) return;
      const d = new Date(), dia = quando === "dia" ? d.toISOString().slice(0, 10) : "";
      const chave = "ef_med_" + tipo + "_" + slug + (dia ? "_" + dia : "");
      const guardado = quando === "dia" ? localStorage : sessionStorage;
      if (guardado.getItem(chave)) return;
      guardado.setItem(chave, "1");
      Promise.resolve(sb.rpc("medir_abertura", { p_loja: slug, p_tipo: tipo })).catch(() => {});
    } catch (e) {}
  }
  async function iniciarCliente() {
    modo = "cliente";
    if (configErro) throw new Error(configErro);
    const slug = lojaDoEndereco();
    if (!slug) throw new Error("LOJA_NAO_INFORMADA");
    // quem já abriu o link antes tem o id da loja guardado: a agenda já começa a vir junto com a loja
    const vista = lojaEmCache(), adiantada = vista && String(vista.slug).toLowerCase() === String(slug).toLowerCase() ? buscarOcupacoes(vista.id, vista.dias_agenda) : null;
    if (adiantada) adiantada.catch(() => {});
    const { data, error } = await sb.rpc("barbearia_publica", { p_loja: slug });
    if (error) throw error;
    medirUmaVez("abriu_link", slug);   // etapa 5: uma vez por aba (sem dado pessoal)
    if (!data) {
      try { localStorage.removeItem("ef_loja_cache_" + slug); } catch (e) {}
      // ainda é demonstração (lead/demo/teste sem link ativo): manda para a página da demo em vez de "não encontrada"
      let dm = null; try { dm = await sb.rpc("demo_publica", { p_slug: slug }); } catch (e) {}
      if (dm && dm.data) { const e = new Error("LOJA_EM_DEMO"); e.slug = slug; throw e; }
      throw new Error("LOJA_NAO_ENCONTRADA");
    }
    setLoja(data);
    try { localStorage.setItem("ef_loja", L.slug); localStorage.setItem("ef_loja_cache_" + slug, JSON.stringify(data)); } catch (e) {}
    // a tela abre já com a loja; a agenda (ocupações) chega logo depois e os horários aparecem sozinhos
    D._carregadoUmaVez = true;
    ligarTempoReal();
    const pedirOcupacoes = () => carregarOcupacoes().then(() => { ocupacoesProntas = true; emitir("recarregou"); });
    const primeira = adiantada && vista.id === L.id && (vista.dias_agenda || 21) === (C.diasAgenda || 21)
      ? adiantada.then(rows => { D.ocupacoes = rows; ocupacoesProntas = true; emitir("recarregou"); }, () => pedirOcupacoes())
      : pedirOcupacoes();
    primeira.catch(e => { console.error(e); setTimeout(() => pedirOcupacoes().catch(() => {}), 3000); });
    return L;
  }
  // última versão da loja vista neste aparelho: a tela abre na hora e o banco atualiza logo depois
  function lojaEmCache() {
    try { const s = lojaDoEndereco(); const r = s && JSON.parse(localStorage.getItem("ef_loja_cache_" + s) || "null"); return r && r.id && r.slug ? r : null; } catch (e) { return null; }
  }
  function buscarOcupacoes(lojaId, dias) {
    const ate = addDias(hoje(), (dias || C.diasAgenda || 21) + 1);
    return todos(() => sb.from("ocupacoes").select("id,barbeiro_id,data,ini_min,fim_min,reserva_id,expira_em")
      .eq("barbearia_id", lojaId).gte("data", hoje()).lte("data", ate).order("data"));
  }
  async function carregarOcupacoes() { D.ocupacoes = await buscarOcupacoes(L.id); }
  // Galeria pública: só fotos publicadas e com autorização confirmada (a RLS do banco também filtra).
  async function galeria() {
    if (window.EF_DEMO) return (window.EF_GAL_DEMO || []).filter(g => g.publicada && g.autorizacao_confirmada).slice(0, 12).map(g => Object.assign({}, g, { foto_url: urlArq(g.foto_url) }));
    if (!sb || !L || !L.id) return [];
    const { data, error } = await sb.from("galeria_trabalhos").select("id,foto_url,legenda,servico_nome")
      .eq("barbearia_id", L.id).eq("publicada", true).eq("autorizacao_confirmada", true).order("ordem").limit(12);
    return error ? [] : (data || []);
  }
  async function recarregarLojaPublica() {
    const { data } = await sb.rpc("barbearia_publica", { p_loja: L.slug });
    if (data) setLoja(data);
  }
  async function reservar(servicoId, barbeiroId, data, hora, comprimento) {
    const args = { p_barbearia: L.id, p_servico: servicoId, p_barbeiro: barbeiroId || "qualquer", p_data: data, p_hora: hora, p_token: token() };
    // 050: serviço com comprimentos reserva com o comprimento escolhido
    const { data: r, error } = comprimento
      ? await sb.rpc("reservar_com_comprimento", { ...args, p_comprimento: comprimento })
      : await sb.rpc("reservar_horario", args);
    if (error) throw error;
    minhaReserva = r; return r;
  }
  async function liberarReserva() {
    if (!minhaReserva) return; minhaReserva = null;
    try { await sb.rpc("liberar_reserva", { p_token: token() }); } catch (e) {}
  }
  // lembrete automático no celular do cliente (sql/040)
  async function lembreteConfig() {
    if (!L) return { ativo: false, horas: 2 };
    const { data, error } = await sb.rpc("lembrete_config", { p_loja: L.id });
    if (error || !data) return { ativo: false, horas: 2 };
    return { ativo: !!data.ativo, horas: +data.horas || 2 };
  }
  async function lembreteAtivar(agendamentoId, inscricao, url) {
    const j = inscricao.toJSON ? inscricao.toJSON() : inscricao;
    const { error } = await sb.rpc("lembrete_ativar", { p_id: agendamentoId, p_token: token(), p_endpoint: j.endpoint,
      p_p256dh: j.keys && j.keys.p256dh, p_auth: j.keys && j.keys.auth, p_url: url || "" });
    if (error) throw error;
    return true;
  }
  async function confirmar(nome, telefone, produtos) {
    if (!minhaReserva) throw new Error("RESERVA_EXPIRADA");
    const args = { p_reserva: minhaReserva.reserva_id, p_token: token(), p_nome: nome, p_telefone: telefone };
    // sempre manda p_produtos (lista vazia se não tem produto): sem ele o banco não acha a função (erro 42883)
    args.p_produtos = (produtos && produtos.length) ? produtos.map(p => ({ id: p.id, qtd: p.qtd })) : [];
    const { data, error } = await sb.rpc("confirmar_agendamento", args);
    if (error) throw error;
    minhaReserva = null; return data;
  }
  async function meus() {
    const { data, error } = await sb.rpc("meus_agendamentos", { p_token: token() });
    if (error) throw error;
    return (data || []).filter(a => a.barbearia_id === L.id).map(a => ({ id: a.id, servicoId: a.servico_id, servicoNome: a.servico_nome, barbeiroId: a.barbeiro_id, data: a.data, hora: a.hora, preco: Number(a.preco), status: a.status, produtos: Array.isArray(a.produtos) ? a.produtos : [] }));
  }
  // link do lembrete (?c=CODIGO): mostra um horário só e deixa confirmar, remarcar ou cancelar
  async function pelLink(codigo) {
    const { data, error } = await sb.rpc("agendamento_pelo_link", { p_codigo: codigo });
    if (error) throw error; return data;
  }
  async function responderLink(codigo, acao) {
    const { data, error } = await sb.rpc("responder_lembrete", { p_codigo: codigo, p_acao: acao });
    if (error) throw error; return data;
  }
  async function cancelarMeu(id) {
    const { data, error } = await sb.rpc("cancelar_meu_agendamento", { p_id: id, p_token: token() });
    if (error) throw error; return data;
  }
  function manifestoDinamico() {
    if (!L) return;
    const icone = C.logo || "";
    const m = { name: L.nome, short_name: L.nome.slice(0, 12), start_url: location.origin + location.pathname + "?b=" + L.slug + (function () { const q = new URLSearchParams(location.search), ag = q.get("ag"), t = q.get("t"); return ag && t ? "&ag=" + encodeURIComponent(ag) + "&t=" + encodeURIComponent(t) : ""; })(), scope: location.origin + location.pathname,
      display: "standalone", background_color: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0C0C0D",
      theme_color: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0C0C0D",
      icons: icone ? [{ src: icone, sizes: "512x512", type: "image/png", purpose: "any" }] : [] };
    let l = document.querySelector('link[rel="manifest"]');
    if (!l) { l = document.createElement("link"); l.rel = "manifest"; document.head.appendChild(l); }
    l.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: "application/manifest+json" }));
    document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(x => { if (icone) x.href = icone; });
  }

  /* ---------- painel da loja ---------- */
  async function sessao() { if (!sb) return null; const { data } = await sb.auth.getSession(); return data.session; }
  async function minhasLojas() {
    const { data: s } = await sb.auth.getUser(); if (!s.user) return [];
    const ef = await sb.from("ef_admins").select("user_id").eq("user_id", s.user.id).maybeSingle();
    const efAdmin = !!(ef.data);
    const { data, error } = efAdmin ? await sb.from("barbearias").select("id,slug,nome,ativo,nicho").order("nome")
      : await sb.from("membros").select("papel,barbearias(id,slug,nome,ativo,nicho)").eq("user_id", s.user.id).neq("papel", "barbeiro");
    if (error) throw error;
    const nicho = window.EF_NICHO || "barbearia";        // o painel da oficina define EF_NICHO = "oficina"
    const lojas = (efAdmin ? data.map(b => Object.assign({ papel: "ef" }, b)) : data.filter(m => m.barbearias).map(m => Object.assign({ papel: m.papel }, m.barbearias)))
      .filter(l => (l.nicho || "barbearia") === nicho);
    return { lojas, efAdmin, email: s.user.email };
  }
  // login do barbeiro (sql/041): só a agenda dele e a comissão
  async function painelBarbeiro(lojaId) {
    const { data, error } = await sb.rpc("painel_barbeiro", { p_loja: lojaId || null });
    if (error) { if (/painel_barbeiro/.test(error.message || "")) return null; throw error; }
    return data || null;
  }
  async function acessosBarbeiros() {
    if (!L) return [];
    const { data, error } = await sb.rpc("acessos_barbeiros", { p_loja: L.id });
    return error ? [] : (data || []);
  }
  async function darAcessoBarbeiro(barbeiroId, email, redirect) {
    const { data, error } = await sb.functions.invoke("ef-convite", { body: { loja_id: L.id, email, redirect, papel: "barbeiro", barbeiro_id: barbeiroId } });
    if (error) {
      let cod = ""; try { cod = (await error.context.json()).erro; } catch (e) {}
      throw new Error(cod || error.message || "CONVITE_FALHOU");
    }
    return data;
  }
  async function removerAcessoBarbeiro(barbeiroId) {
    const { error } = await sb.rpc("remover_acesso_barbeiro", { p_loja: L.id, p_barbeiro: barbeiroId });
    if (error) throw error;
  }
  async function iniciarPainel(lojaId) {
    modo = "painel";
    // loja_do_painel (sql/035): o dono recebe a ficha sem a situação, o vencimento nem os dados de cobrança da EF
    const { data, error } = await sb.rpc("loja_do_painel", { p_id: lojaId });
    if (!error && !data) throw new Error("LOJA_NAO_ENCONTRADA");
    if (error) throw error;
    setLoja(data);
    medirUmaVez("abriu_painel", data.slug, "dia");   // etapa 5: uma vez por dia neste aparelho
    await carregarPainelDados();
    D._carregadoUmaVez = true;
    ligarTempoReal();
    return L;
  }
  async function carregarPainelDados() {
    const [ags, mvs] = await Promise.all([
      todos(() => sb.from("agendamentos").select("*").eq("barbearia_id", L.id).gte("data", addDias(hoje(), -45)).order("data").order("hora")),
      todos(() => sb.from("movimentos").select("*").eq("barbearia_id", L.id).gte("data", [addDias(hoje(), -100), hoje().slice(0, 4) + "-01-01"].sort()[0]).order("data").order("hora"))
    ]);
    D.agendamentos = ags.map(agDe); D.movimentos = mvs.map(mvDe);
  }
  // salva um campo da loja (servicos, barbeiros, expediente, tema...). Otimista: a tela muda na hora.
  async function salvarLoja(campos) {
    const antes = {}; Object.keys(campos).forEach(k => { antes[k] = L[k]; L[k] = campos[k]; });
    setLoja(L);
    const { error } = await sb.from("barbearias").update(campos).eq("id", L.id);
    if (error) { Object.assign(L, antes); setLoja(L); throw error; }
    avisarClientes();
  }
  async function criarAgendamentoBalcao(d) {
    const s = servico(d.servicoId);
    const row = { barbearia_id: L.id, cliente: d.cliente, telefone: d.telefone || "", servico_id: s.id, servico_nome: s.nome, duracao: s.duracao, preco: precoServico(s, d.barbeiroId),
      barbeiro_id: d.barbeiroId, data: d.data, hora: d.hora, status: d.status || "agendado", origem: "balcao", confirmado_em: new Date().toISOString() };
    const { data, error } = await sb.from("agendamentos").insert(row).select().single();
    if (error) throw error;
    const a = agDe(data); upsert(D.agendamentos, a); return a;
  }
  async function atualizarAgendamento(id, mud) {
    const a = D.agendamentos.find(x => x.id === id); if (!a) return;
    const antes = Object.assign({}, a); Object.assign(a, mud);
    const { error } = await sb.from("agendamentos").update(paraBanco(mud, AG_COL)).eq("id", id);
    if (error) { Object.assign(a, antes); throw error; }
    return a;
  }
  async function addMovimento(m) {
    const row = paraBanco(m, MV_COL); row.barbearia_id = L.id;
    const { data, error } = await sb.from("movimentos").insert(row).select().single();
    if (error) throw error;
    const mv = mvDe(data); upsert(D.movimentos, mv); return mv;
  }
  async function delMovimento(id) {
    const { error } = await sb.from("movimentos").delete().eq("id", id);
    if (error) throw error;
    D.movimentos = D.movimentos.filter(m => m.id !== id);
  }
  async function enviarLogo(arquivo, nome) {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) throw new Error("Use uma imagem PNG, JPG, WEBP ou SVG.");
    if (arquivo.size > 1024 * 1024) throw new Error("A imagem passa de 1 MB. Diminua antes de enviar.");
    const ext = arquivo.type === "image/svg+xml" ? "svg" : arquivo.type.split("/")[1].replace("jpeg", "jpg");
    const caminho = L.id + "/" + (nome || "logo") + "-" + Date.now().toString(36) + "." + ext;
    const { error } = await sb.storage.from("logos").upload(caminho, arquivo, { contentType: arquivo.type, upsert: false, cacheControl: "31536000" });
    if (error) throw error;
    return sb.storage.from("logos").getPublicUrl(caminho).data.publicUrl;
  }

  // foto de produto tirada no celular (vários MB, às vezes HEIC): reduz para JPG de até 900 px antes de enviar
  async function reduzirFoto(arquivo, max) {
    max = max || 900;
    let fonte;
    try { fonte = await createImageBitmap(arquivo); }
    catch (e) { fonte = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error("Não deu para abrir a foto. Tente outra.")); i.src = URL.createObjectURL(arquivo); }); }
    const w = fonte.width || fonte.naturalWidth, h = fonte.height || fonte.naturalHeight, k = Math.min(1, max / Math.max(w, h));
    const cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(fonte, 0, 0, cv.width, cv.height);
    let q = .85, blob;
    do { blob = await new Promise(ok => cv.toBlob(ok, "image/jpeg", q)); q -= .1; } while (blob && blob.size > 900 * 1024 && q > .4);
    if (!blob) throw new Error("Não deu para preparar a foto.");
    return new File([blob], "produto.jpg", { type: "image/jpeg" });
  }
  async function enviarFotoProduto(arquivo, id) { return enviarLogo(await reduzirFoto(arquivo), "produto-" + String(id || "x").replace(/[^a-z0-9-]/gi, "")); }

  /* ---------- WhatsApp (botão, sem API paga) ---------- */
  function foneZap(t) { let d = String(t || "").replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d; }
  // extra: { link } e outros campos que só quem chama conhece. Sem link, a linha que tem {link} sai inteira.
  function preencher(modelo, a, extra) {
    const b = a && barbeiro(a.barbeiroId);
    const v = Object.assign({ cliente: a ? String(a.cliente || "").split(" ")[0] : "", loja: L ? L.nome : "", servico: a ? a.servicoNome : "", barbeiro: b ? b.nome : "",
      data: a ? dataLonga(a.data).toLowerCase() : "", hora: a ? a.hora : "", valor: a ? brl(a.preco) : "", link: "" }, extra || {});
    let t = String(modelo || "");
    if (!v.link) { const ls = t.split("\n"), sem = ls.filter(l => !l.includes("{link}")); t = (sem.length ? sem.join("\n") : t).replace(/[ \t]*\{link\}/g, ""); }
    return t.replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m);
  }
  function linkZap(numero, texto) { return "https://wa.me/" + foneZap(numero) + "?text=" + encodeURIComponent(texto); }

  window.BB = {
    sb, configErro, C, cfg, U, D, PRESETS, demo: window.EF_DEMO || null, arteDoModo, TEXTOS_PADRAO, MODULOS_PADRAO, AVISOS_PADRAO,
    get loja() { return L; }, get aoVivo() { return aoVivo; }, get minhaReserva() { return minhaReserva; }, get ocupacoesProntas() { return ocupacoesProntas || modo !== "cliente"; },
    on, setLoja, aplicarTema, usaMarca, tonsDaMarca, FOTOS, fotoDoTema, fotoCasa, coresDaImagem, contraste, urlArq, erroAmigavel, lojaDoEndereco,
    servico, barbeiro, horarioDoDia, barbeiroTrabalha, horariosLivres, horariosDoDia, trechosDe, fazServico, precoServico, faixaPreco, sinalVencido,
    agendamentos: () => D.agendamentos, movimentos: () => D.movimentos,
    // cliente
    iniciarCliente, lojaEmCache, recarregarLojaPublica, galeria, reservar, liberarReserva, confirmar, meus, cancelarMeu, pelLink, responderLink, manifestoDinamico, token, lembreteConfig, lembreteAtivar,
    // painel
    sessao, minhasLojas, painelBarbeiro, acessosBarbeiros, darAcessoBarbeiro, removerAcessoBarbeiro, iniciarPainel, recarregar, salvarLoja, criarAgendamentoBalcao, atualizarAgendamento, addMovimento, delMovimento, enviarLogo, reduzirFoto, enviarFotoProduto, avisarClientes,
    // whatsapp
    preencher, linkZap, foneZap,
    util: U
  };
})();

/* ---------- botão "Mostrar" em todo campo de senha (login, nova senha) ---------- */
(function () {
  function olhos(raiz) {
    (raiz || document).querySelectorAll('input[type="password"]:not([data-olho])').forEach(i => {
      i.dataset.olho = "1"; i.setAttribute("autocapitalize", "off"); i.setAttribute("autocorrect", "off"); i.spellcheck = false;
      const w = document.createElement("div"); w.className = "senha-box"; w.style.position = "relative";
      i.parentNode.insertBefore(w, i); w.appendChild(i); i.style.paddingRight = "86px"; i.style.width = "100%";
      const b = document.createElement("button"); b.type = "button"; b.className = "senha-olho"; b.textContent = "Mostrar"; b.setAttribute("aria-label", "Mostrar senha");
      b.style.cssText = "position:absolute;right:6px;top:50%;transform:translateY(-50%);min-height:36px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:inherit;opacity:.85;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer";
      b.onclick = () => { const ver = i.type === "password"; i.type = ver ? "text" : "password"; b.textContent = ver ? "Ocultar" : "Mostrar"; b.setAttribute("aria-label", ver ? "Ocultar senha" : "Mostrar senha"); i.focus(); };
      w.appendChild(b);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => olhos()); else olhos();
  window.BBOlhos = olhos;
})();

/* ---------- link do e-mail (recuperação/convite) que voltou com erro: explica o motivo ---------- */
window.BBErroLink = function () {
  const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
  const cod = h.get("error_code") || q.get("error_code"), desc = h.get("error_description") || q.get("error_description");
  if (!cod && !desc) return null;
  const limpa = new URLSearchParams(location.search); ["error", "error_code", "error_description"].forEach(k => limpa.delete(k));
  history.replaceState(null, "", location.pathname + (limpa.toString() ? "?" + limpa : ""));
  if (cod === "otp_expired" || /expired|invalid/i.test(desc || ""))
    return "Esse link já foi usado ou passou de 1 hora. Cada link vale uma vez só: abra o do e-mail mais recente, ou digite seu e-mail e toque em “Esqueci minha senha” para receber outro.";
  return "Não deu para abrir o link (" + String(desc || cod).replace(/\+/g, " ") + "). Toque em “Esqueci minha senha” para receber outro.";
};
