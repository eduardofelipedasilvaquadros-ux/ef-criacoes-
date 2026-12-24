/* =========================================================
   Fenrir Digital · painel da barbearia: aviso no celular (Web Push)
   Cartão "Aviso no celular" em Configurações. O dono toca em
   "Ativar" neste aparelho; a inscrição vai para push_inscricoes.
   No iPhone só funciona com o painel instalado na Tela de Início.
   ========================================================= */
(function () {
  const VAPID = (window.EF_SAAS && window.EF_SAAS.VAPID_PUBLIC_KEY) || "";
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const suportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const sb = () => window.BB && BB.sb;
  const loja = () => window.BB && BB.loja;

  function u8(base64) {
    const pad = "=".repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function registrar() {
    await navigator.serviceWorker.register("sw.js", { scope: "./" });
    return navigator.serviceWorker.ready;
  }

  // diz em que pé está o aviso neste aparelho
  async function situacao() {
    if (!VAPID) return { nivel: "desligado", msg: "Ainda não foi ligado pela Fenrir Digital. Quando for, este cartão ativa sozinho." };
    if (!suportado()) return { nivel: "nao", msg: "Este aparelho ou navegador não aceita aviso no celular." };
    if (iphone && !instalado()) return { nivel: "instalar", msg: "No iPhone: abra o painel no Safari, toque em Compartilhar › Adicionar à Tela de Início, depois abra o painel por esse ícone e volte aqui." };
    if (Notification.permission === "denied") return { nivel: "negado", msg: "Notificações bloqueadas neste aparelho. Libere nos ajustes do aparelho (Notificações) e tente de novo." };
    const reg = await navigator.serviceWorker.getRegistration("./");
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub ? { nivel: "ativo", msg: "Este aparelho recebe aviso quando alguém agenda pelo link.", sub } : { nivel: "inativo", msg: "Toque para receber aviso quando alguém agenda pelo link." };
  }

  async function ativar() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error("Permissão não liberada para notificações.");
    const reg = await registrar();
    // assinatura antiga pode ter sido feita com outra chave VAPID: refaz sempre
    const antiga = await reg.pushManager.getSubscription();
    if (antiga) { try { await antiga.unsubscribe(); } catch (_) {} }
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) });
    const j = sub.toJSON();
    const { error } = await sb().from("push_inscricoes").upsert({
      barbearia_id: loja().id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
      aparelho: (navigator.userAgent || "").slice(0, 120)
    }, { onConflict: "endpoint" });
    if (error) throw error;
  }

  async function desativar(sub) {
    const endpoint = sub.endpoint;
    await sb().from("push_inscricoes").delete().eq("endpoint", endpoint);
    await sub.unsubscribe();
  }

  function cartao() {
    return `<div class="card" id="pushCard" data-pronto=""><h3>Avisos de agendamento</h3><p class="muted" style="font-size:13.5px;margin:0">Carregando…</p></div>`;
  }

  async function desenhar(el) {
    const s = await situacao();
    const botao = s.nivel === "inativo" ? `<button class="btn prim" id="pushAtivar">Ativar neste aparelho</button>`
      : s.nivel === "ativo" ? `<button class="btn ghost" id="pushDesativar">Desligar neste aparelho</button>` : "";
    el.innerHTML = `<h3>Avisos de agendamento</h3><p class="muted" style="font-size:13.5px;margin:0 0 12px">${esc(s.msg)}</p>${botao}
      ${s.nivel === "ativo" ? `<button class="btn ghost" id="pushTestar" style="margin-left:8px">Testar aviso</button>` : ""}
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">Ative em cada aparelho que deve avisar (celular e computador). Com o painel aberto, o som toca neste aparelho; o aviso do sistema chega mesmo com o painel fechado.</p>`;
    const a = el.querySelector("#pushAtivar");
    if (a) a.onclick = async () => {
      a.disabled = true;
      try { await ativar(); if (window.toast) toast("Aviso ativado neste aparelho."); }
      catch (e) { if (window.toast) toast(e.message || "Não deu para ativar o aviso."); console.error(e); }
      desenhar(el);
    };
    const t = el.querySelector("#pushTestar");
    if (t) t.onclick = async () => {
      t.disabled = true;
      try {
        if (window.bip) bip(true);
        const reg = await navigator.serviceWorker.getRegistration("./");
        if (reg) await reg.showNotification("Teste do aviso", { body: "Assim vai aparecer quando alguém agendar.", tag: "teste-aviso", icon: "../ef/icones/ef-192.png", vibrate: [200, 100, 200] });
        if (window.toast) toast("Teste enviado. Se não apareceu, veja as permissões de notificação do navegador.");
      } catch (e) { console.error(e); if (window.toast) toast("Não deu para mandar o teste neste aparelho."); }
      t.disabled = false;
    };
    const d = el.querySelector("#pushDesativar");
    if (d) d.onclick = async () => {
      d.disabled = true;
      try { const reg = await navigator.serviceWorker.getRegistration("./"); const sub = reg && (await reg.pushManager.getSubscription()); if (sub) await desativar(sub); if (window.toast) toast("Aviso desligado neste aparelho."); }
      catch (e) { console.error(e); if (window.toast) toast("Não deu para desligar agora."); }
      desenhar(el);
    };
  }

  // o cartão nasce no painel quando a tela de Configurações é aberta
  new MutationObserver(() => {
    const el = document.getElementById("pushCard");
    if (el && !el.dataset.pronto && loja()) { el.dataset.pronto = "1"; desenhar(el); }
  }).observe(document.body, { childList: true, subtree: true });

  // o service worker precisa existir mesmo sem tela: registra quando o painel abre
  if (VAPID && suportado() && (!iphone || instalado())) registrar().catch(() => {});

  window.PainelPush = { cartao };
})();
