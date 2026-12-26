/* =========================================================
   Fenrir Digital · Entrar com o rosto (painel da barbearia, da oficina,
   tela do barbeiro e app da EF)

   Usa a "chave de acesso" (passkey) do próprio celular: o rosto é lido
   pelo Face ID do iPhone ou pelo desbloqueio do Android (rosto, digital
   ou PIN, o que o aparelho usar). O rosto NUNCA sai do celular: o
   aparelho só manda ao Supabase uma assinatura feita com uma chave que
   fica guardada nele. Nenhuma foto, nenhum desenho do rosto no banco.

   Precisa: supabase-js 2.105+ (o vendor/ já é 2.119.2) e, no Supabase,
   Authentication > Passkeys ligado com o domínio do site.
   Sem isso a tela mostra o botão, mas avisa que ainda não foi ligado.
   ========================================================= */
(function () {
  "use strict";
  const BB = window.BB; if (!BB || !BB.sb) return;
  const sb = BB.sb;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MARCA = "ef_rosto_aparelho";            // este aparelho já ligou a entrada pelo rosto
  const suporta = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  const lembra = v => { try { v ? localStorage.setItem(MARCA, "1") : localStorage.removeItem(MARCA); } catch (e) { } };
  const lembrado = () => { try { return localStorage.getItem(MARCA) === "1"; } catch (e) { return false; } };

  // textos de erro em português simples; "" = a pessoa só cancelou (não mostra nada)
  function motivo(e) {
    const c = (e && (e.code || e.error_code)) || "", m = String((e && (e.message || e.name)) || "");
    if (/NotAllowed|AbortError|cancel|abort|ERROR_CEREMONY_ABORTED/i.test(m + " " + c)) return "";
    if (c === "passkey_disabled") return "A entrada pelo rosto ainda não foi ligada pela EF. Por enquanto, use e-mail e senha.";
    if (c === "webauthn_credential_not_found") return "Este celular ainda não está ligado a esta conta. Entre com e-mail e senha e ligue em “Entrar com o rosto”.";
    if (c === "webauthn_challenge_expired" || c === "webauthn_challenge_not_found") return "Demorou um pouco. Toque de novo.";
    if (c === "webauthn_credential_exists") return "Este celular já está ligado a esta conta.";
    if (c === "too_many_passkeys") return "Esta conta já tem aparelhos demais ligados. Desligue um antigo antes.";
    if (c === "email_not_confirmed") return "Confirme o e-mail da conta antes (link que a EF mandou).";
    if (c === "user_banned") return "Esta conta está bloqueada. Fale com a Fenrir Digital.";
    if (/support/i.test(m)) return "Este navegador não tem entrada pelo rosto. Use o Safari (iPhone) ou o Chrome (Android).";
    return "Não deu certo agora. Use e-mail e senha.";
  }

  // o botão só aparece quando a EF já ligou as passkeys no Supabase (pergunta 1x por hora nesta aba)
  async function ligadoNoServidor() {
    const K = "ef_rosto_srv";
    try { const c = JSON.parse(sessionStorage.getItem(K) || "null"); if (c && Date.now() - c.t < 36e5) return c.ok; } catch (e) { }
    let ok = true;
    try { const { error } = await sb.auth.passkey.startAuthentication(); if (error && error.code === "passkey_disabled") ok = false; }
    catch (e) { if (e && e.code === "passkey_disabled") ok = false; }   // outro erro (rede): mostra o botão mesmo assim
    try { sessionStorage.setItem(K, JSON.stringify({ ok, t: Date.now() })); } catch (e) { }
    return ok;
  }

  /* ---------- 1. Botão na tela de login ---------- */
  async function botaoLogin() {
    const f = document.getElementById("formLogin"); if (!f || f.dataset.rosto) return;
    f.dataset.rosto = "1";
    if (!suporta() || BB.demo) return;
    if (!(await ligadoNoServidor())) return;
    const err = document.getElementById("loginErro");
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn" + (lembrado() ? " prim" : ""); b.id = "btnRosto";
    b.style.cssText = "padding:13px;display:flex;align-items:center;justify-content:center;gap:10px";
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 16c1.4 1 3.6 1 5 0"/></svg><span>Entrar com o rosto</span>`;
    const sep = document.createElement("p");
    sep.className = "muted"; sep.style.cssText = "text-align:center;font-size:12.5px;margin:2px 0";
    sep.textContent = lembrado() ? "ou com e-mail e senha" : "Funciona no celular onde você já ligou o rosto";
    // quem já ligou o rosto neste aparelho vê o botão em cima; os outros, embaixo do Entrar
    const entrar = f.querySelector("button:not([type=button])");
    if (lembrado()) { f.insertBefore(sep, f.firstChild); f.insertBefore(b, sep); }
    else if (entrar) { entrar.after(b); b.after(sep); }
    else f.appendChild(b);
    b.onclick = async () => {
      if (err) err.hidden = true;
      b.disabled = true;
      try {
        const { error } = await sb.auth.signInWithPasskey();
        if (error) throw error;
        lembra(true);                          // a sessão nova dispara o roteiro da tela
      } catch (e) {
        console.error(e);
        const t = motivo(e);
        if (t && err) { err.textContent = t; err.hidden = false; }
        if (e && e.code === "webauthn_credential_not_found") lembra(false);
      } finally { b.disabled = false; }
    };
  }

  /* ---------- 2. Cartão "Entrar com o rosto" (Configurações, Ajustes, tela do barbeiro): só para desligar ---------- */
  let lista = null, carregando = null;
  async function carregar(forcar) {
    if (lista && !forcar) return lista;
    if (carregando) return carregando;
    carregando = (async () => {
      try { const { data, error } = await sb.auth.passkey.list(); if (error) throw error; lista = data || []; }
      catch (e) { console.error(e); lista = e && e.code === "passkey_disabled" ? "desligado" : "erro"; }
      carregando = null; return lista;
    })();
    return carregando;
  }
  const quando = t => { if (!t) return ""; const d = new Date(t); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }); };
  function corpo() {
    const itens = lista.map(p => `<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;padding:9px 0;border-top:1px solid var(--line)">
        <div style="min-width:0"><b style="font-size:14px">${esc(p.friendly_name || "Aparelho")}</b><br><small class="muted">ligado em ${esc(quando(p.created_at))}${p.last_used_at ? " · usado em " + esc(quando(p.last_used_at)) : ""}</small></div>
        <button type="button" class="btn mini ghost" data-rosto="apagar" data-id="${esc(p.id)}">Desligar</button></div>`).join("");
    return `<p class="muted" style="font-size:13.5px;margin:0 0 4px">Ligado nestes aparelhos. O rosto é conferido pelo próprio aparelho e não fica guardado no sistema.</p>
      <div>${itens}</div>
      <p class="neg" data-rosto-erro hidden style="font-size:13px;margin:10px 0 0"></p>`;
  }
  // o cartão só existe para DESLIGAR: aparece apenas quando a conta já tem o rosto ligado
  // (ligar é pelo pedido que aparece depois de entrar com e-mail e senha)
  function montar(el) {
    if (!el) return;
    el.style.display = "none";
    if (BB.demo || !suporta()) return;
    const desenha = () => {
      if (!Array.isArray(lista) || !lista.length) { el.style.display = "none"; el.innerHTML = ""; return; }
      el.style.display = "";
      el.innerHTML = `<h3 style="display:flex;align-items:center;gap:8px">Entrar com o rosto</h3><div data-rosto-corpo>${corpo()}</div>`;
    };
    el.onclick = async ev => {
      const b = ev.target.closest("[data-rosto]"); if (!b) return;
      if (b.dataset.rosto !== "apagar") return;
      if (!confirm("Desligar a entrada pelo rosto neste aparelho? Você continua entrando com e-mail e senha.")) return;
      b.disabled = true;
      try {
        const { error } = await sb.auth.passkey.delete({ passkeyId: b.dataset.id }); if (error) throw error;
        await carregar(true);
        if (!Array.isArray(lista) || !lista.length) { lembra(false); recusou(true); }   // desligou tudo: não pergunta de novo tão cedo
        desenha();
      } catch (e) {
        console.error(e); b.disabled = false;
        const p = el.querySelector("[data-rosto-erro]"), t = motivo(e); if (p && t) { p.textContent = t; p.hidden = false; }
      }
    };
    carregar(true).then(desenha);
  }

  /* ---------- 3. Pedido depois de entrar com e-mail e senha ---------- */
  const K_PEDIR = "ef_rosto_pedir", K_RECUSOU = "ef_rosto_recusou", PRAZO_RECUSA = 30 * 864e5;   // pergunta de novo depois de 30 dias
  function recusou(v) {
    try {
      if (v === true) localStorage.setItem(K_RECUSOU, String(Date.now()));
      else if (v === false) localStorage.removeItem(K_RECUSOU);
      const t = Number(localStorage.getItem(K_RECUSOU)) || 0;
      return !!t && Date.now() - t < PRAZO_RECUSA;
    } catch (e) { return false; }
  }
  // quem envia o formulário de e-mail e senha fica marcado para receber o pedido
  document.addEventListener("submit", ev => {
    if (ev.target && ev.target.id === "formLogin") { try { sessionStorage.setItem(K_PEDIR, String(Date.now())); } catch (e) { } }
  }, true);

  async function talvezPedir() {
    let t = 0; try { t = Number(sessionStorage.getItem(K_PEDIR)) || 0; sessionStorage.removeItem(K_PEDIR); } catch (e) { }
    if (!t || Date.now() - t > 120000) return;
    if (BB.demo || !suporta() || lembrado() || recusou()) return;
    if (!(await ligadoNoServidor())) return;
    setTimeout(pedido, 1200);                  // deixa o painel abrir antes
  }

  function pedido() {
    if (document.getElementById("efRostoPedido")) return;
    const fundo = document.createElement("div");
    fundo.id = "efRostoPedido";
    fundo.setAttribute("role", "dialog"); fundo.setAttribute("aria-modal", "true"); fundo.setAttribute("aria-labelledby", "efRostoTit");
    fundo.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center;padding:16px";
    fundo.innerHTML = `<div style="background:var(--card,#1B1B1E);color:var(--text,#F3F3F4);border:1px solid var(--line,#2E2E33);border-radius:18px;max-width:420px;width:100%;padding:22px 20px 18px;box-shadow:0 20px 60px rgba(0,0,0,.45);margin-bottom:max(8px,env(safe-area-inset-bottom))">
        <h3 id="efRostoTit" style="margin:0 0 8px;font-size:18px">Entrar com o rosto neste celular?</h3>
        <p style="font-size:14px;margin:0 0 10px;color:var(--text,#F3F3F4)">Na próxima vez, você entra olhando para o celular, sem digitar senha.</p>
        <p class="muted" style="font-size:13px;margin:0 0 16px">O rosto é conferido pelo próprio aparelho (Face ID do iPhone ou desbloqueio do Android). Nenhuma foto ou desenho do rosto vai para o sistema: só fica guardada uma chave do aparelho. É opcional e dá para desligar depois em Configurações.</p>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button type="button" class="btn prim" data-pedido="sim" style="padding:13px">Ligar o rosto</button>
          <button type="button" class="btn ghost" data-pedido="nao" style="padding:12px">Agora não</button>
        </div>
        <p class="neg" data-pedido-erro hidden style="font-size:13px;margin:10px 0 0"></p>
      </div>`;
    const fechar = () => { fundo.remove(); document.removeEventListener("keydown", esc_); };
    const esc_ = e => { if (e.key === "Escape") { recusou(true); fechar(); } };
    document.addEventListener("keydown", esc_);
    fundo.onclick = async ev => {
      if (ev.target === fundo) { recusou(true); fechar(); return; }
      const b = ev.target.closest("[data-pedido]"); if (!b) return;
      if (b.dataset.pedido === "nao") { recusou(true); fechar(); return; }
      const err = fundo.querySelector("[data-pedido-erro]"); err.hidden = true;
      fundo.querySelectorAll("button").forEach(x => x.disabled = true);
      try {
        const { error } = await sb.auth.registerPasskey(); if (error) throw error;
        lembra(true); recusou(false); lista = null;
        fundo.firstElementChild.innerHTML = `<h3 style="margin:0 0 8px;font-size:18px">Pronto</h3><p style="font-size:14px;margin:0">Neste celular, agora você entra pelo rosto.</p>`;
        setTimeout(fechar, 1800);
        document.querySelectorAll("#cardRosto,#ajRosto").forEach(montar);
      } catch (e) {
        console.error(e);
        fundo.querySelectorAll("button").forEach(x => x.disabled = false);
        if (e && e.code === "webauthn_credential_exists") { lembra(true); fechar(); return; }
        const t = motivo(e);
        if (t) { err.textContent = t.replace(/ Use e-mail e senha\.$/, ""); err.hidden = false; }
      }
    };
    document.body.appendChild(fundo);
    const b = fundo.querySelector("[data-pedido=sim]"); if (b) b.focus();
  }
  sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_IN") setTimeout(talvezPedir, 0); });

  window.EFEntrarRosto = {
    suporta, montar,
    // html de um cartão vazio para encaixar numa tela; depois chame montar(elemento)
    cartao: id => `<div class="card" id="${esc(id || "cardRosto")}"></div>`,
    sair() { lista = null; }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", botaoLogin); else botaoLogin();
})();
