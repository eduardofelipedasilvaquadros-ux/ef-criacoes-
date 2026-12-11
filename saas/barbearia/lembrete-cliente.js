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

  const css = document.createElement("style");
  css.textContent = `
.lemb-box{margin:16px 0 0;padding:14px;border-radius:var(--r);border:1px solid var(--accent);background:var(--accent-soft);text-align:left;display:grid;gap:10px}
.lemb-box .l1{display:flex;gap:10px;align-items:flex-start}
.lemb-box svg{flex:none;width:22px;height:22px;color:var(--accent);margin-top:1px}
.lemb-box b{font-size:15.5px;display:block}
.lemb-box p{margin:2px 0 0;font-size:13.5px;color:var(--muted)}
.lemb-box .bts{display:flex;gap:8px}
.lemb-box .bts .btn{flex:1;padding:12px}
.lemb-box.ok{border-color:var(--ok);background:transparent}
.lemb-box.ok svg{color:var(--ok)}`;
  document.head.appendChild(css);
  const SINO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>`;
  const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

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
    ["c", "previa"].forEach(k => u.searchParams.delete(k));
    return u.href;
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
    const h = horasTxt(cfg.horas);
    box.className = "lemb-box" + (estado === "ok" ? " ok" : "");
    if (estado === "ok") {
      box.innerHTML = `<div class="l1">${CHECK}<div><b>Combinado!</b><p>Você recebe um aviso neste celular ${h} antes do horário.</p></div></div>`;
      return;
    }
    if (estado === "iphone") {
      box.innerHTML = `<div class="l1">${SINO}<div><b>Lembrete no iPhone</b><p>Para receber o aviso, adicione este site à Tela de Início: toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra pelo ícone e toque no sino em “Meus horários”.</p></div></div>
        <div class="bts"><button class="btn ghost" data-lemb="fechar">Entendi</button></div>`;
    } else if (estado === "negado") {
      box.innerHTML = `<div class="l1">${SINO}<div><b>Notificações bloqueadas</b><p>Libere as notificações deste site nos ajustes do celular para receber o lembrete.</p></div></div>
        <div class="bts"><button class="btn ghost" data-lemb="fechar">Ok</button></div>`;
    } else {
      box.innerHTML = `<div class="l1">${SINO}<div><b>Quer um lembrete antes do horário?</b><p>A gente avisa neste celular ${h} antes. Sem precisar de WhatsApp.</p></div></div>
        <div class="bts"><button class="btn prim" data-lemb="sim">Sim, me avise</button><button class="btn ghost" data-lemb="fechar">Agora não</button></div>
        <p class="st-bad" data-lemb-erro hidden style="margin:0;color:var(--bad)"></p>`;
    }
    box.querySelectorAll("[data-lemb]").forEach(b => b.onclick = async () => {
      if (b.dataset.lemb === "fechar") { box.hidden = true; return; }
      if (PREVIA) { desenhar(box, a, "ok"); return; }
      b.disabled = true; b.textContent = "Ativando…";
      try { await inscrever(a); desenhar(box, a, "ok"); }
      catch (e) {
        console.error(e);
        if (String(e && e.message) === "PERMISSAO") { desenhar(box, a, Notification.permission === "denied" ? "negado" : "pergunta"); return; }
        const er = box.querySelector("[data-lemb-erro]"), m = String(e && e.message || "");
        if (er) { er.hidden = false; er.textContent = m.includes("NAO_DA_MAIS") ? "Esse horário já está muito perto para lembrete." : "Não deu para ativar agora. Tente de novo."; }
        b.disabled = false; b.textContent = "Sim, me avise";
      }
    });
  }

  // chamado logo depois de agendar (index.html)
  async function aposConfirmar(a) {
    let box = $("#lembreteBox");
    if (!box) { const t = $("#ticket"); if (!t) return; box = document.createElement("div"); box.id = "lembreteBox"; t.parentNode.insertBefore(box, t.nextSibling); }
    box.hidden = true; box.innerHTML = "";
    if (!a || !["agendado", "aguardando_sinal"].includes(a.status) || (!PREVIA && (!VAPID || !suportado()) && !iphone)) return;
    const c = PREVIA ? (cfg = { ativo: true, horas: 2 }) : await config();
    if (!c.ativo) return;
    let estado = "pergunta";
    if (!PREVIA) {
      if (iphone && !instalado()) estado = "iphone";
      else if (!suportado() || !VAPID) return;
      else if (Notification.permission === "denied") estado = "negado";
    }
    box.hidden = false; desenhar(box, a, estado);
  }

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

  window.EFLembrete = { aposConfirmar, decorarMeus, config };
})();
