/* =========================================================
   Painel do salão · Divulgação de horários livres
   (carregar DEPOIS do painel.js; entra no menu por PainelExtra)

   - Três modelos com a logo e a cor do próprio salão, desenhados
     em divulgacao-artes.js. Sem horário livre, a arte avisa e mostra a
     próxima data com vaga.
   - Os horários saem da mesma agenda do app da cliente
     (BB.horariosLivres): expediente, pausa do almoço, folgas,
     escala da profissional, duração do serviço e agenda já marcada.
   - Escolhe dia (hoje/amanhã), profissional (todas ou uma) e formato.
   - PNG gerado no navegador (canvas), sem servidor:
     stories 1080x1920 e feed 1080x1350. Baixar ou compartilhar.
   - Nada é gravado no banco: é só leitura da agenda.
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB || !window.PainelExtra || !window.DivArtes) return;
  const P = window.PainelExtra, A = window.DivArtes, { U } = BB, esc = U.esc;
  const $ = s => document.querySelector(s);
  const W = 1080;
  const FORMATOS = {
    stories: { w: W, h: 1920 },
    feed: { w: W, h: 1350 }
  };
  const PADRAO = "#1a1a1a";
  const ICONE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11v2a1 1 0 0 0 1 1h2l6 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>`;

  let est = { dia: "hoje", barb: "geral", serv: null, fmt: "stories", modelo: null, foto: null };
  // modelo e foto escolhidos ficam guardados neste aparelho, por salão
  const chaveGuarda = q => `ef_div_${q}_` + ((BB.loja && BB.loja.slug) || "");
  const guardado = q => { try { return localStorage.getItem(chaveGuarda(q)); } catch (_) { return null; } };
  const guardar = (q, v) => { try { localStorage.setItem(chaveGuarda(q), v); } catch (_) {} };
  const nomeModelo = k => (A.MODELOS.find(m => m[0] === k) || ["", ""])[1];
  // quem usava um modelo antigo cai no novo mais parecido
  const ANTIGOS = { classico: "pagina", noite: "capa", linha: "pagina", linhaEscura: "capa", cinema: "capa", vitrine: "pagina", neon: "brilho" };
  function modeloAtual() {
    if (!est.modelo) { let m = guardado("modelo"); m = ANTIGOS[m] || m; est.modelo = nomeModelo(m) ? m : "capa"; }
    return est.modelo;
  }
  // primeiro os trabalhos publicados do salão; da casa, só as fotos em que ninguém é reconhecido
  function fotosArte() {
    const meus = window.PainelTrabalhos ? PainelTrabalhos.publicadas().slice(0, 8).map(g => [BB.urlArq(g.foto_url), g.legenda || "Trabalho", BB.urlArq(g.foto_url)]) : [];
    return meus.length ? meus : (BB.FOTOS || []).filter(f => ["cobre", "tranca"].includes(f[0])).map(([k, n]) => [k, n, `../visual/mini-${k}.webp`]);
  }
  function fotoAtual() {
    const l = fotosArte(), f = est.foto || guardado("foto");
    return l.some(x => x[0] === f) ? f : l[0] && l[0][0];
  }

  const css = document.createElement("style");
  css.textContent = `
  .dv{display:grid;gap:26px}
  .dv-esq{display:grid;gap:22px;align-content:start;min-width:0}
  .dv-dir{min-width:0}
  .dv-linha{display:flex;gap:16px 28px;flex-wrap:wrap}
  .dv-linha label{display:grid;gap:8px;font-size:15px;color:var(--muted);flex:1 1 200px;min-width:0}
  .dv-linha select{width:100%;min-width:0}
  .dv-grupo{display:grid;gap:8px;min-width:0}
  .dv-grupo[hidden]{display:none}
  .dv-grupo>span{font-size:15px;color:var(--muted)}
  .dv-grupo>div{display:flex;gap:8px;flex-wrap:wrap}
  .dv-grupo button{border:0;background:var(--vidro);border-radius:22px;min-height:44px;padding:0 20px;font:inherit;font-size:16px;font-weight:550;color:var(--text);cursor:pointer;transition:box-shadow .2s,transform .2s}
  .dv-grupo button.on{background:var(--forte);color:var(--on-forte)}
  .dv-grupo .dv-mods{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;max-width:520px}
  .dv-grupo .dv-mod{padding:0 0 4px;background:none;border-radius:16px;display:grid;gap:9px;justify-items:center;align-content:start;font-size:15px;line-height:1.2;color:var(--muted)}
  .dv-mod canvas{width:100%;height:auto;display:block;border-radius:14px;background:var(--vidro);transition:box-shadow .2s,transform .25s}
  .dv-mod:active canvas{transform:scale(.97)}
  .dv-grupo .dv-mod.on{background:none;color:var(--text)}
  .dv-mod.on canvas{box-shadow:0 0 0 3px var(--bg),0 0 0 6px var(--accent)}
  .dv-grupo .dv-foto{padding:0;width:60px;height:60px;border-radius:50%;overflow:hidden;background:var(--vidro)}
  .dv-foto img{width:100%;height:100%;object-fit:cover;display:block}
  .dv-grupo .dv-foto.on{box-shadow:0 0 0 3px var(--bg),0 0 0 6px var(--accent)}
  .dv-grupo #dvFotos>div,#dvFotos>div{gap:16px;padding:6px}
  .dv-grupo button:focus-visible{outline:3px solid var(--accent);outline-offset:4px}
  .dv-prev canvas{width:100%;height:auto;display:block;border-radius:26px;background:var(--vidro);box-shadow:0 24px 60px -24px rgba(0,0,0,.6);opacity:.4;transition:opacity .3s}
  .dv-prev.pronta canvas{opacity:1}
  .dv-acoes{display:flex;gap:10px;margin-top:18px}
  .dv-acoes .btn{flex:1;min-width:0}
  .dv-aviso{font-size:15px;color:var(--muted);margin:14px 0 0;line-height:1.45}
  .dv-prev,.dv-acoes,.dv-aviso{max-width:430px;margin-inline:auto}
  @media(min-width:981px){.dv{grid-template-columns:minmax(0,1fr) minmax(300px,390px);gap:44px}.dv-dir{position:sticky;top:20px;align-self:start}
    .dv-prev.stories canvas{width:auto;max-width:100%;max-height:calc(100vh - 210px);min-height:380px;margin-inline:auto}}
  @media(max-width:700px){.dv-linha{gap:16px 14px}.dv-grupo button{padding:0 14px}.dv-grupo>div{gap:6px}.dv-grupo .dv-mods{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:14px;margin-inline:-18px;padding:7px 18px 6px;scrollbar-width:none;scroll-snap-type:x proximity;scroll-padding:18px}
    .dv-mods::-webkit-scrollbar{display:none}.dv-grupo .dv-mod{flex:none;width:124px;scroll-snap-align:start}.dv-linha label{flex-basis:140px}}
  @media(prefers-reduced-motion:reduce){.dv *{transition:none!important}}`;
  document.head.appendChild(css);

  /* ---------- dados (só leitura da agenda) ---------- */
  const toMin = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + m; };

  function dados() {
    const L = BB.loja;
    if (!L) return null;
    const data = est.dia === "amanha" ? U.addDias(U.hoje(), 1) : U.hoje();
    const servs = L.servicos || [];
    const serv = servs.find(s => s.id === est.serv) || servs[0] || null;
    const barbs = (L.barbeiros || []).filter(b => b.ativo !== false);
    const barb = est.barb === "geral" ? null : barbs.find(b => b.id === est.barb) || null;
    const d = { data, rotuloDia: est.dia === "amanha" ? "amanhã" : "hoje", serv, barb, manha: [], tarde: [], msg: "", fechado: false, proximo: null };
    if (!serv) { d.msg = "Cadastre um serviço em Configurações para gerar a arte."; return d; }
    const quem = barb ? barb.id : "qualquer", h = BB.horarioDoDia(data) || {};
    let livres = [];
    if (h.aberto) {
      livres = BB.horariosLivres(data, serv.id, quem).map(x => x.hora);
      const corte = h.pausaIni ? toMin(h.pausaIni) : 720;
      livres.forEach(t => { (toMin(t) < corte ? d.manha : d.tarde).push(t); });
    } else d.fechado = true;
    // sem vaga ou fechado: procura a próxima data com horário livre (até 7 dias) para a cliente ver
    for (let k = 1; k <= 7 && !livres.length && !d.proximo; k++) {
      const dt = U.addDias(data, k), hd = BB.horarioDoDia(dt) || {};
      if (!hd.aberto) continue;
      const hs = BB.horariosLivres(dt, serv.id, quem).map(x => x.hora);
      if (hs.length) d.proximo = { data: dt, horas: hs.slice(0, 8) };
    }
    return d;
  }

  /* ---------- telefone: 5542998672091 -> (42) 99867-2091 ---------- */
  function fmtTel(t) {
    let s = String(t || "").replace(/\D/g, "");
    if (s.length > 11 && s.startsWith("55")) s = s.slice(2);
    if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
    if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
    return String(t || "");
  }
  const cap = s => s.replace(/^./, c => c.toUpperCase());
  const partesDia = iso => { const dt = new Date(iso + "T12:00:00"); return { sem: dt.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0], num: dt.getDate(), mes: dt.toLocaleDateString("pt-BR", { month: "long" }), fds: dt.getDay() === 0 || dt.getDay() === 6 }; };

  /* ---------- o que a arte precisa saber do dia ---------- */
  function contexto(d) {
    const L = BB.loja || {}, h = BB.horarioDoDia(d.data) || {}, p = partesDia(d.data);
    const dur = (d.serv && d.serv.duracao) || 30, passo = Math.max(5, +(BB.C && BB.C.intervaloMin) || 30);
    const livres = d.manha.concat(d.tarde);
    const agora = est.dia === "hoje" ? U.agoraMin() : -1;
    let restaHora = false;
    if (h.aberto) {
      let abre = toMin(h.abre || "09:00"), fecha = toMin(h.fecha || "18:00");
      if (d.barb) { if (d.barb.inicio) abre = Math.max(abre, toMin(d.barb.inicio)); if (d.barb.fim) fecha = Math.min(fecha, toMin(d.barb.fim)); }
      const pI = h.pausaIni ? toMin(h.pausaIni) : null, pF = h.pausaFim ? toMin(h.pausaFim) : null;
      for (let t = abre, n = 0; t + dur <= fecha && n < 96; t += passo, n++) {
        if (pI != null && pF != null && t < pF && t + dur > pI) continue;
        if (t > agora) { restaHora = true; break; }   // ainda há atendimento hoje: sem vaga quer dizer lotado, não encerrado
      }
    }
    const vazio = !livres.length, prox = d.proximo && partesDia(d.proximo.data);
    return {
      nome: L.nome || "Seu salão", tel: fmtTel(L.whatsapp || L.telefone || ""), barb: d.barb ? d.barb.nome : "",
      quando: d.rotuloDia, Quando: cap(d.rotuloDia), diaSem: cap(p.sem), diaNum: p.num, mes: p.mes,
      vazio, fechado: d.fechado, fim: vazio && !d.fechado && !restaHora,
      prox: prox ? `${prox.fds ? "no" : "na"} ${prox.sem}, ${prox.num} de ${prox.mes}` : "",
      horas: vazio ? (d.proximo ? d.proximo.horas : []) : livres
    };
  }

  /* ---------- cor, fotos e logos do salão ---------- */
  function corDaMarca() {
    const cs = getComputedStyle(document.documentElement);
    return ["--d-forte", "--accent"].map(v => cs.getPropertyValue(v).trim()).find(c => /^#[0-9a-f]{6}$/i.test(c)) || PADRAO;
  }
  // artes para fundo escuro e claro, se o salão tiver; senão a logo da ficha serve às duas
  function urlsLogo() {
    const L = BB.loja || {}, a = (L.tema && L.tema.artes) || {}, u = x => (x && BB.urlArq ? BB.urlArq(x) : x) || "";
    const base = (BB.C && BB.C.logo) || "";
    return { esc: u(a.escuro) || u(L.logo_arte_url) || base, claro: u(a.claro) || base };
  }
  let kit = null;   // fontes, logos e foto já carregadas: com elas em mãos a tela desenha na hora
  const chaveKit = () => { const u = urlsLogo(); return [u.esc, u.claro, fotoAtual()].join("|"); };
  async function preparar() {
    const chave = chaveKit(); if (kit && kit.chave === chave) return kit;
    const u = urlsLogo(), f = fotoAtual();
    const [, foto, logoEsc, logoClaro] = await Promise.all([A.carregarFontes(), A.carregarFoto(f), A.carregarLogo(u.esc), A.carregarLogo(u.claro)]);
    const k = { chave, foto, fotoChave: f, logoEsc: logoEsc || logoClaro, logoClaro: logoClaro || logoEsc };
    if (foto) kit = k;   // foto que falhou (sem internet) tenta de novo na próxima
    return k;
  }
  const desenho = (k, chave, M, fmt, larg, cv) => A.desenhar(chave, M, fmt.h, Object.assign({ pal: A.paleta(corDaMarca(), getComputedStyle(document.documentElement).getPropertyValue("--metal").trim()) }, k), larg, cv);

  async function gerarPNG(fmtKey) {
    const d = dados(); if (!d || !d.serv) throw new Error((d && d.msg) || "Sem dados para a arte.");
    const cv = desenho(await preparar(), modeloAtual(), contexto(d), FORMATOS[fmtKey], W);
    return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("png")), "image/png"));
  }
  const nomeArquivo = fmtKey => `horarios-${(BB.C && BB.C.id) || "salao"}-${dados().data}-${fmtKey}.png`;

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
      try { await navigator.share({ files: [file], title: "Horários livres", text: `Horários livres de ${dados().rotuloDia}` }); }
      catch (e) { if (e && e.name !== "AbortError") baixar(fmtKey); }
    } else {
      P.toast("Este aparelho não compartilha imagem daqui. Baixei o arquivo para você.");
      await baixar(fmtKey);
    }
  }

  /* ---------- tela ---------- */
  let vez = 0;
  function desenharArte() {
    const k = kit && kit.chave === chaveKit() ? kit : null, minha = ++vez;
    if (k) return pintar(k);
    preparar().then(k => { if (minha === vez && P.view === "divulgacao") pintar(k); });
  }
  function pintar(k) {
    const p = $("#dvPrev"), d = dados(); if (!p || !d || !d.serv) return;
    const M = contexto(d), fmt = FORMATOS[est.fmt] || FORMATOS.stories, cv = p.querySelector("canvas");
    desenho(k, modeloAtual(), M, fmt, W, cv);
    cv.setAttribute("aria-label", `Arte ${nomeModelo(modeloAtual())}: ${M.horas.length ? M.horas.join(", ") : "sem horário livre"}`);
    p.classList.add("pronta");
    document.querySelectorAll("#dvMods [data-modelo]").forEach(b => desenho(k, b.dataset.modelo, M, fmt, 264, b.querySelector("canvas")));
  }
  function marcarEscolha() {
    document.querySelectorAll("#dvMods [data-modelo]").forEach(b => { const on = b.dataset.modelo === modeloAtual(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    document.querySelectorAll("#dvFotos [data-foto-arte]").forEach(b => { const on = b.dataset.fotoArte === fotoAtual(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    const f = $("#dvFotos"); if (f) f.hidden = !A.COM_FOTO[modeloAtual()];
  }
  function render() {
    const main = $("#main"); if (!main || !BB.loja) return;
    if (window.PainelTrabalhos) PainelTrabalhos.garantir();
    const L = BB.loja, fmt = FORMATOS[est.fmt] || FORMATOS.stories;
    const servs = L.servicos || [], barbs = (L.barbeiros || []).filter(b => b.ativo !== false);
    if (!est.serv && servs[0]) est.serv = servs[0].id;
    const botoes = (lista, atual, attr) => lista.map(([v, t]) => `<button data-${attr}="${esc(v)}" class="${atual === v ? "on" : ""}">${esc(t)}</button>`).join("");
    const d = dados();
    const opcBarb = `<option value="geral"${est.barb === "geral" ? " selected" : ""}>Todas</option>` + barbs.map(b => `<option value="${esc(b.id)}"${est.barb === b.id ? " selected" : ""}>${esc(b.nome)}</option>`).join("");
    const opcServ = servs.map(s => `<option value="${esc(s.id)}"${est.serv === s.id ? " selected" : ""}>${esc(s.nome)} (${s.duracao || 30} min)</option>`).join("");
    const mods = A.MODELOS.map(([k, n]) => `<button type="button" class="dv-mod" data-modelo="${k}"><canvas width="264" height="${Math.round(264 * fmt.h / W)}"></canvas>${esc(n)}</button>`).join("");
    const fts = fotosArte().map(([k, n, src]) => `<button type="button" class="dv-foto" data-foto-arte="${esc(k)}" aria-label="${esc(n)}" title="${esc(n)}"><img src="${esc(src)}" alt=""></button>`).join("");
    main.innerHTML = P.topo("Divulgação de horários") + (!d.serv ? `<div class="card"><p style="margin:0">${esc(d.msg)}</p></div>` : `
      <div class="dv">
        <div class="dv-esq">
          <div class="dv-linha">
            <div class="dv-grupo"><span>Dia</span><div>${botoes([["hoje", "Hoje"], ["amanha", "Amanhã"]], est.dia, "dia")}</div></div>
            <div class="dv-grupo"><span>Formato</span><div>${botoes([["stories", "Stories"], ["feed", "Feed"]], est.fmt, "fmt")}</div></div>
          </div>
          <div class="dv-linha">
            <label>Profissional<select id="dvBarb">${opcBarb}</select></label>
            <label>Serviço<select id="dvServ">${opcServ}</select></label>
          </div>
          <div class="dv-grupo"><span>Modelo</span><div class="dv-mods ${est.fmt}" id="dvMods">${mods}</div></div>
          <div class="dv-grupo" id="dvFotos" hidden><span>Foto</span><div>${fts}</div></div>
        </div>
        <div class="dv-dir">
          <div class="dv-prev ${est.fmt}" id="dvPrev"><canvas width="${fmt.w}" height="${fmt.h}" role="img" aria-label="Montando a arte"></canvas></div>
          <div class="dv-acoes">
            <button class="btn prim" id="dvCompartilhar">Compartilhar</button>
            <button class="btn" id="dvBaixar">Baixar imagem</button>
          </div>
          <p class="dv-aviso">A arte usa a agenda de agora. Se alguém marcar ou cancelar depois, volte aqui e gere outra.</p>
        </div>
      </div>`);
    if (!d.serv) { main.onclick = null; return; }
    marcarEscolha();

    main.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.dia) { est.dia = b.dataset.dia; return render(); }
      if (b.dataset.fmt) { est.fmt = b.dataset.fmt; return render(); }
      if (b.dataset.modelo) { est.modelo = b.dataset.modelo; guardar("modelo", est.modelo); marcarEscolha(); return desenharArte(); }
      if (b.dataset.fotoArte) { est.foto = b.dataset.fotoArte; guardar("foto", est.foto); marcarEscolha(); return desenharArte(); }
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
      <p class="muted" style="font-size:13.5px;margin:0 0 12px">Todo dia de funcionamento, na hora escolhida, o seu celular recebe: “Divulgação de hoje pronta”. Um toque abre a tela para postar.</p>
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
