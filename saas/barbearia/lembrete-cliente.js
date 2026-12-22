/* =========================================================
   App do cliente · Lembrete automático no celular (sql/040)
   Só aparece quando a barbearia ligou "Lembretes automáticos" no painel.
   Depois de agendar: "Quer um lembrete antes do horário?" [Sim, me avise].
   O Sim pede a permissão de notificação, inscreve ESTE celular só para
   ESTE horário e pronto: o aviso chega X horas antes, sozinho.
   No iPhone o aviso só funciona com o site na Tela de Início (iOS 16.4+).
   O index.html só chama EFLembrete.aposConfirmar(agendamento).
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB) return;
  const U = BB.util, esc = U.esc, $ = s => document.querySelector(s);
  const PREVIA = new URLSearchParams(location.search).has("previa");
  const VAPID = (window.EF_SAAS && window.EF_SAAS.VAPID_PUBLIC_KEY) || "";
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const suportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let cfg = null, pedido = null;
  // horários deste celular que já têm lembrete (para mostrar "Lembrete ligado" em Meus horários)
  const LIG = "ef_lembretes";
  const ligados = () => { try { return JSON.parse(localStorage.getItem(LIG) || "[]"); } catch (_) { return []; } };
  const marcar = id => { try { localStorage.setItem(LIG, JSON.stringify(ligados().filter(x => x !== id).concat(id).slice(-30))); } catch (_) {} };

  const iphoneSo = /iPhone|iPod/.test(navigator.userAgent);   // no iPad o Compartilhar fica no alto
  const Q = new URLSearchParams(location.search);
  // a chave do celular que veio no endereço do ícone vale antes de o app pedir "Meus horários"
  (function () {
    const tk = (Q.get("t") || "").replace(/[^0-9a-z]/gi, "").slice(0, 100);
    if (tk.length < 20) return;
    try { const atual = localStorage.getItem("ef_cli_token"); if (!atual || (instalado() && atual !== tk)) localStorage.setItem("ef_cli_token", tk); } catch (_) {}
  })();

  const css = document.createElement("style");
  css.textContent = `
.lemb-box{margin:16px 0 0;padding:16px;border-radius:20px;text-align:left;display:grid;gap:10px;position:relative;overflow:hidden;
  border:1px solid color-mix(in srgb,var(--accent) 55%,transparent);
  background:radial-gradient(120% 90% at 100% 0%,color-mix(in srgb,var(--accent) 22%,transparent),transparent 60%),var(--card,var(--accent-soft));animation:lembSobe .45s ease both}
@keyframes lembSobe{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.lemb-box h3{margin:0;font-size:18px;line-height:1.25}
.lemb-box p{margin:0;font-size:13.5px;color:var(--muted);line-height:1.45}
.lemb-box .sino{width:54px;height:54px;border-radius:16px;background:var(--accent);color:var(--on-accent,#111);display:grid;place-items:center;box-shadow:0 8px 24px -6px color-mix(in srgb,var(--accent) 60%,transparent)}
.lemb-box .sino svg{width:30px;height:30px;animation:lembBal 2.4s ease-in-out infinite;transform-origin:50% 8%}
@keyframes lembBal{0%,60%,100%{transform:rotate(0)}66%{transform:rotate(14deg)}74%{transform:rotate(-12deg)}82%{transform:rotate(8deg)}90%{transform:rotate(-4deg)}}
.lemb-box .notif{background:rgba(127,127,127,.12);border:1px solid rgba(127,127,127,.2);border-radius:14px;padding:10px 12px;display:flex;gap:10px;align-items:flex-start}
.lemb-box .notif img{width:30px;height:30px;border-radius:8px;background:#000;object-fit:contain;flex:none}
.lemb-box .notif b{font-size:12.5px;display:block}.lemb-box .notif span{font-size:12.5px;opacity:.85}
.lemb-box .notif small{margin-left:auto;color:var(--muted);font-size:11px;white-space:nowrap}
.lemb-box .vant{list-style:none;padding:0;margin:0;display:grid;gap:7px}
.lemb-box .vant li{display:flex;gap:8px;align-items:center;font-size:13.5px}
.lemb-box .vant li i{width:20px;height:20px;border-radius:50%;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:800;flex:none}
.lemb-box .btn{width:100%;padding:14px}
.lemb-box .btn.prim{box-shadow:0 10px 24px -10px var(--accent)}
.lemb-box .btn.ghost{padding:10px}
.lemb-box .pulsa{animation:lembPulsa 1.8s ease-in-out infinite}
@keyframes lembPulsa{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 55%,transparent)}50%{box-shadow:0 0 0 10px transparent}}
.lemb-box .dica{font-size:12px;color:var(--muted);text-align:center;margin-top:-4px}
.lemb-box .passos{display:grid;gap:10px}
.lemb-box .passo{display:flex;gap:12px;align-items:center;border:1px solid var(--line);border-radius:14px;padding:10px 12px;opacity:.6}
.lemb-box .passo.at{opacity:1;border-color:var(--accent)}
.lemb-box .passo .n{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;border:1px solid var(--line)}
.lemb-box .passo.at .n{background:var(--accent);color:var(--on-accent,#111);border-color:var(--accent)}
.lemb-box .passo .ic{width:40px;height:40px;border-radius:12px;background:rgba(127,127,127,.15);display:grid;place-items:center;flex:none;color:#3b82f6}
.lemb-box .passo .ic svg{width:24px;height:24px}
.lemb-box .passo b{font-size:13.5px;display:block}.lemb-box .passo span{font-size:12px;color:var(--muted)}
.lemb-box .feito{text-align:center;padding:8px 4px}
.lemb-box .feito .bola{width:60px;height:60px;border-radius:50%;background:var(--ok);color:#06140c;display:grid;place-items:center;margin:0 auto 10px;animation:lembPop .4s cubic-bezier(.2,1.6,.4,1) both}
@keyframes lembPop{from{transform:scale(.3)}to{transform:scale(1)}}
.lemb-box .feito h3{margin-bottom:4px}
.lemb-box .inst{display:flex;gap:12px;align-items:center}
.lemb-box .inst img{width:48px;height:48px;border-radius:12px;background:#000;object-fit:contain;flex:none}
.lemb-seta{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none;z-index:60;animation:lembQuica 1.1s ease-in-out infinite}
.lemb-seta div{background:var(--accent);color:var(--on-accent,#111);font-weight:800;font-size:13px;padding:7px 12px;border-radius:10px;white-space:nowrap;box-shadow:0 8px 18px -6px rgba(0,0,0,.6)}
.lemb-seta svg{width:28px;height:28px;color:var(--accent)}
@keyframes lembQuica{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,8px)}}
@media (prefers-reduced-motion:reduce){.lemb-box,.lemb-box *,.lemb-seta{animation:none!important}}`;
  document.head.appendChild(css);
  const SINO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
  const CHECK = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
  const COMP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`;
  const MAIS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;
  const BAIXO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v15"/><path d="m6 13 6 6 6-6"/></svg>`;

  function u8(base64) {
    const pad = "=".repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  const horasTxt = h => h === 1 ? "1 hora" : h + " horas";
  function config() {
    if (cfg) return Promise.resolve(cfg);
    if (!pedido) pedido = BB.lembreteConfig().then(c => (cfg = c)).catch(() => ({ ativo: false, horas: 2 }));
    return pedido;
  }
  // página que o aviso abre ao tocar: a mesma em que o cliente agendou (sem o horário escolhido)
  function paginaBase() {
    const u = new URL(location.href); u.hash = "";
    ["c", "previa", "ag", "t"].forEach(k => u.searchParams.delete(k));
    return u.href;
  }
  const C = () => BB.C || {};
  const logo = () => C().logo || "";
  const nomeLoja = () => C().nome || "Barbearia";
  const hhmm = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0") + ":" + String(((m % 60) + 60) % 60).padStart(2, "0");
  const minDe = h => { const p = String(h || "").split(":"); return (+p[0] || 0) * 60 + (+p[1] || 0); };
  // exemplo de como o aviso chega (o mesmo texto do envio de verdade)
  const notif = a => { const h = cfg.horas, hr = String(a.hora || "").slice(0, 5);
    return `<div class="notif">${logo() ? `<img src="${esc(logo())}" alt="">` : ""}<div><b>${esc(nomeLoja())}</b><span>Seu horário é às ${esc(hr)}, daqui a ${horasTxt(h)}. Até já!</span></div>${hr ? `<small>${hhmm(minDe(hr) - h * 60)}</small>` : ""}</div>`; };
  const vant = () => `<ul class="vant"><li><i>✓</i>Chega no celular ${horasTxt(cfg.horas)} antes</li><li><i>✓</i>Sem WhatsApp e sem cadastro</li><li><i>✓</i>Dá para desligar quando quiser</li></ul>`;
  const feito = (t, p) => `<div class="feito"><div class="bola">${CHECK}</div><h3>${t}</h3><p>${p}</p></div>`;
  function seta(mostrar) {
    let s = document.getElementById("lembSeta");
    if (!mostrar) { if (s) s.remove(); return; }
    if (s) return;
    s = document.createElement("div"); s.id = "lembSeta"; s.className = "lemb-seta"; s.innerHTML = `<div>Toque em Compartilhar</div>${BAIXO}`;
    document.body.appendChild(s);
    setTimeout(() => seta(false), 15000);
  }

  // agenda do celular: arquivo .ics com alarme X horas antes (funciona em qualquer celular, sem permissão)
  function linkAgenda(a) {
    const s = (BB.loja && (BB.loja.servicos || []).find(x => x.id === a.servico_id || x.nome === a.servico_nome)) || {};
    const dur = +a.duracao || +s.duracao || 30, d = String(a.data || "").replace(/-/g, ""), ini = minDe(a.hora), fim = ini + dur;
    if (d.length !== 8) return "";
    const t = m => d + "T" + hhmm(m).replace(":", "") + "00";
    const lim = x => String(x || "").replace(/[\;,]/g, m => "\\" + m).replace(/\r?\n/g, " ");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fenrir Digital//Agendamento//PT", "BEGIN:VEVENT",
      "UID:" + (a.id || Date.now()) + "@efcriacoes", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
      "DTSTART:" + t(ini), "DTEND:" + t(fim), "SUMMARY:" + lim((a.servico_nome || "Horário") + " · " + nomeLoja()),
      C().endereco ? "LOCATION:" + lim(C().endereco) : "", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + lim("Seu horário na " + nomeLoja()),
      "TRIGGER:-PT" + cfg.horas + "H", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
    return "data:text/calendar;charset=utf-8," + encodeURIComponent(ics);
  }

  // iPhone: o ícone da Tela de Início abre separado do Safari e não vê o que ficou salvo nele.
  // Por isso o endereço guarda o horário e a chave deste celular; o ícone salvo abre já no horário certo.
  function marcarEndereco(a) {
    try {
      const u = new URL(location.href); u.hash = "";
      u.searchParams.set("ag", a.id); u.searchParams.set("t", BB.token());
      history.replaceState(history.state, "", u.href);
      BB.manifestoDinamico && BB.manifestoDinamico();
    } catch (_) {}
  }

  async function inscrever(a) {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error("PERMISSAO");
    const reg = await navigator.serviceWorker.register("lembrete/sw.js", { scope: "./lembrete/" });
    await navigator.serviceWorker.ready.catch(() => null);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) });
    await BB.lembreteAtivar(a.id, sub, paginaBase());
    marcar(a.id);
  }

  function desenhar(box, a, estado) {
    const h = horasTxt(cfg.horas), hr = String(a.hora || "").slice(0, 5);
    box.className = "lemb-box"; seta(estado === "guia" && iphoneSo);
    const agenda = linkAgenda(a);
    if (estado === "ok") {
      const pode = window.EFApp && EFApp.podeInstalar && EFApp.podeInstalar();
      box.innerHTML = feito("Aviso ligado!", `${hr ? "Às " + esc(hhmm(minDe(hr) - cfg.horas * 60)) + " chega" : "Chega"} o lembrete do seu horário neste celular.`)
        + (pode ? `<div class="inst">${logo() ? `<img src="${esc(logo())}" alt="">` : ""}<div><h3 style="font-size:16px">Ícone da ${esc(nomeLoja())} na tela</h3><p>Para marcar o próximo horário em 1 toque.</p></div></div>
        <button class="btn" data-lemb="instalar">Colocar na tela inicial</button>` : "");
    } else if (estado === "pronto") {
      box.innerHTML = feito("Tudo pronto", "O aviso está ligado e o ícone já está na sua tela inicial.");
    } else if (estado === "agenda") {
      box.innerHTML = feito("Salvo na agenda?", `Se o celular perguntou, toque em Adicionar. O alarme toca ${h} antes. Se a barbearia remarcar, a agenda não muda sozinha.`);
    } else if (estado === "nao") {
      box.innerHTML = `<p style="text-align:center">Tudo bem. Se mudar de ideia, o sino fica em <b style="color:var(--text)">Meus horários</b>.</p>`;
    } else if (estado === "iphone") {
      box.innerHTML = `<div class="sino">${SINO}</div><h3>Quer um aviso antes do horário?</h3><p>Vai chegar assim no seu iPhone:</p>${notif(a)}${vant()}
        <button class="btn prim pulsa" data-lemb="guia">Quero o aviso (3 toques)</button>
        ${agenda ? `<a class="btn" data-lemb-agenda href="${agenda}" download="horario.ics">📅 Prefiro salvar na agenda</a>` : ""}
        <button class="btn ghost" data-lemb="nao">Agora não</button>`;
    } else if (estado === "guia") {
      box.innerHTML = `<h3>No iPhone são 3 toques</h3><p>A Apple só deixa o site avisar depois que ele vira um ícone na tela. Leva 10 segundos e não ocupa espaço.</p>
        <div class="passos">
          <div class="passo at"><div class="n">1</div><div class="ic">${COMP}</div><div><b>Toque em Compartilhar</b><span>${iphoneSo ? "O quadrado com a setinha, lá embaixo" : "O quadrado com a setinha, lá no alto"}</span></div></div>
          <div class="passo at"><div class="n">2</div><div class="ic" style="color:inherit">${MAIS}</div><div><b>“Adicionar à Tela de Início”</b><span>Role a lista um pouco se não aparecer</span></div></div>
          <div class="passo at"><div class="n">3</div><div class="ic" style="${logo() ? `background:#000 url('${esc(logo())}') center/78% no-repeat` : ""}"></div><div><b>Abra pelo ícone novo</b><span>E toque em “Ativar aviso”. Pronto!</span></div></div>
        </div>
        ${agenda ? `<a class="btn ghost" data-lemb-agenda href="${agenda}" download="horario.ics">📅 Prefiro salvar na agenda</a>` : ""}`;
    } else if (estado === "negado") {
      box.innerHTML = `<div class="sino">${SINO}</div><h3>Notificações bloqueadas</h3><p>Libere as notificações deste site nos ajustes do celular para receber o lembrete.</p>
        ${agenda ? `<a class="btn" data-lemb-agenda href="${agenda}" download="horario.ics">📅 Salvar na agenda</a>` : ""}<button class="btn ghost" data-lemb="fechar">Ok</button>`;
    } else {
      const icone = estado === "icone";
      box.innerHTML = `<div class="sino">${SINO}</div><h3>${icone ? "Último passo: ativar o aviso" : "Quer um aviso antes do horário?"}</h3>
        <p>${icone ? `Você abriu pelo ícone, então agora o iPhone deixa. Toque abaixo e depois em <b style="color:var(--text)">Permitir</b>.` : "Vai chegar assim no seu celular:"}</p>${notif(a)}${icone ? "" : vant()}
        <button class="btn prim pulsa" data-lemb="sim">${icone ? "Ativar aviso" : "Sim, me avise"}</button>
        <div class="dica">O celular vai pedir sua autorização. É só tocar em <b style="color:var(--text)">Permitir</b>.</div>
        <button class="btn ghost" data-lemb="nao">Agora não</button>
        <p data-lemb-erro hidden style="margin:0;color:var(--bad);text-align:center"></p>`;
    }
    box.querySelectorAll("[data-lemb-agenda]").forEach(l => l.addEventListener("click", () => setTimeout(() => desenhar(box, a, "agenda"), 400)));
    box.querySelectorAll("[data-lemb]").forEach(b => b.onclick = async () => {
      const o = b.dataset.lemb;
      if (o === "fechar") { box.hidden = true; seta(false); return; }
      if (o === "nao") { desenhar(box, a, "nao"); return; }
      if (o === "guia") { if (!PREVIA) marcarEndereco(a); desenhar(box, a, "guia"); return; }
      if (o === "instalar") { let ok = false; try { ok = await EFApp.instalar(); } catch (_) {} desenhar(box, a, ok ? "pronto" : "ok"); return; }
      if (PREVIA) { desenhar(box, a, "ok"); return; }
      b.disabled = true; b.textContent = "Ativando…";
      try { await inscrever(a); desenhar(box, a, "ok"); }
      catch (e) {
        console.error(e);
        if (String(e && e.message) === "PERMISSAO") { if (Notification.permission === "denied") desenhar(box, a, "negado"); else { b.disabled = false; b.textContent = estado === "icone" ? "Ativar aviso" : "Sim, me avise"; } return; }
        const er = box.querySelector("[data-lemb-erro]"), m = String(e && e.message || "");
        if (er) { er.hidden = false; er.textContent = m.includes("NAO_DA_MAIS") ? "Esse horário já está muito perto para lembrete." : "Não deu para ativar agora. Tente de novo."; }
        b.disabled = false; b.textContent = estado === "icone" ? "Ativar aviso" : "Sim, me avise";
      }
    });
  }

  // chamado logo depois de agendar (index.html)
  async function aposConfirmar(a) {
    let box = $("#lembreteBox");
    if (!box) { const t = $("#ticket"); if (!t) return; box = document.createElement("div"); box.id = "lembreteBox"; t.parentNode.insertBefore(box, t.nextSibling); }
    box.hidden = true; box.innerHTML = ""; seta(false);
    if (!a || !["agendado", "aguardando_sinal"].includes(a.status) || (!PREVIA && (!VAPID || !suportado()) && !iphone)) return;
    const c = PREVIA ? (cfg = { ativo: true, horas: 2 }) : await config();
    if (!c.ativo) return;
    let estado = "pergunta";
    if (PREVIA) { if (iphone && !instalado()) estado = "iphone"; }
    else {
      if (iphone && !instalado()) estado = "iphone";
      else if (!suportado() || !VAPID) return;
      else if (Notification.permission === "denied") estado = "negado";
    }
    box.hidden = false; desenhar(box, a, estado);
  }

  // iPhone aberto pelo ícone novo: o endereço traz o horário (ag) e a chave do celular (t)
  async function aoAbrirIcone() {
    const ag = (Q.get("ag") || "").replace(/[^0-9a-f-]/gi, "").slice(0, 36), tk = (Q.get("t") || "").replace(/[^0-9a-z]/gi, "").slice(0, 100);
    if (!ag && !tk) return;
    if (!instalado() || PREVIA || !ag) return;
    try { const u = new URL(location.href); u.searchParams.delete("t"); history.replaceState(history.state, "", u.href); } catch (_) {}
    const c = await config(); if (!c.ativo || !suportado() || !VAPID || ligados().includes(ag)) return;
    let lista = []; for (let i = 0; i < 3 && !lista.length; i++) { try { lista = await BB.meus(); } catch (_) {} if (!lista.length) await new Promise(r => setTimeout(r, 1200)); }
    const m = lista.find(x => x.id === ag && ["agendado", "aguardando_sinal"].includes(x.status)); if (!m) return;
    const a = { id: m.id, hora: m.hora, data: m.data, servico_id: m.servicoId, servico_nome: m.servicoNome, status: m.status };
    let box = document.getElementById("lembIcone");
    if (!box) { const alvo = $("#cartaoInicio") || $("#proximoBox"); if (!alvo) return; box = document.createElement("div"); box.id = "lembIcone"; alvo.parentNode.insertBefore(box, alvo); }
    desenhar(box, a, Notification.permission === "denied" ? "negado" : "icone");
  }
  if (document.readyState === "complete") setTimeout(aoAbrirIcone, 800); else window.addEventListener("load", () => setTimeout(aoAbrirIcone, 800));

  // Meus horários: sino em cada horário futuro (serve também para quem instalou no iPhone depois)
  async function decorarMeus() {
    const raiz = $("#listaMeus"); if (!raiz || PREVIA) return;
    const c = await config(); if (!c.ativo) return;
    const pode = !iphone || instalado();
    raiz.querySelectorAll(".meu[data-id]").forEach(el => {
      if (el.querySelector(".lemb-l") || !el.querySelector("[data-remarcar]")) return;
      const id = el.dataset.id, l = document.createElement("div"); l.className = "lemb-l"; l.style.cssText = "margin-top:8px;font-size:13.5px";
      if (ligados().includes(id)) l.innerHTML = `<span style="color:var(--ok)">🔔 Lembrete ligado: aviso ${horasTxt(c.horas)} antes</span>`;
      else if (pode && suportado() && VAPID && Notification.permission !== "denied") l.innerHTML = `<button class="btn ghost" data-lemb-meu="${esc(id)}" style="width:100%">🔔 Me avise ${horasTxt(c.horas)} antes</button>`;
      else return;
      el.appendChild(l);
      const b = l.querySelector("[data-lemb-meu]");
      if (b) b.onclick = async () => {
        b.disabled = true; b.textContent = "Ativando…";
        try { await inscrever({ id }); l.innerHTML = `<span style="color:var(--ok)">🔔 Lembrete ligado: aviso ${horasTxt(c.horas)} antes</span>`; }
        catch (e) { console.error(e); b.disabled = false; b.textContent = Notification.permission === "denied" ? "Notificações bloqueadas neste celular" : "Não deu. Tocar de novo"; }
      };
    });
  }

  window.EFLembrete = { aposConfirmar, decorarMeus, config, aoAbrirIcone };
})();
