/* =========================================================
   EF Criações · Entrar com o rosto (painel da barbearia, da oficina,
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
    if (c === "user_banned") return "Esta conta está bloqueada. Fale com a EF Criações.";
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

  /* ---------- 2. Cartão "Entrar com o rosto" (Configurações, Ajustes, tela do barbeiro) ---------- */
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
  let aviso = "";
  function corpo() {
    if (BB.demo) return `<p class="muted" style="font-size:13.5px;margin:0">No sistema de verdade, cada pessoa liga o rosto no próprio celular e entra sem senha. O rosto é conferido pelo aparelho (Face ID ou desbloqueio do Android) e não fica guardado no sistema.</p>`;
    if (!suporta()) return `<p class="muted" style="font-size:13.5px;margin:0">Este navegador não tem entrada pelo rosto. Abra o painel no Safari (iPhone) ou no Chrome (Android) e ligue por lá.</p>`;
    if (lista == null) return `<p class="muted" style="font-size:13.5px;margin:0">Carregando…</p>`;
    if (lista === "desligado") return `<p class="muted" style="font-size:13.5px;margin:0">A entrada pelo rosto ainda não foi ligada pela EF Criações.</p>`;
    if (lista === "erro") return `<p class="muted" style="font-size:13.5px;margin:0">Não deu para ver os aparelhos agora. <button type="button" class="btn mini ghost" data-rosto="recarregar">Tentar de novo</button></p>`;
    const itens = lista.map(p => `<div style="display:flex;align-items:center;gap:10px;justify-content:space-between;padding:9px 0;border-top:1px solid var(--line)">
        <div style="min-width:0"><b style="font-size:14px">${esc(p.friendly_name || "Aparelho")}</b><br><small class="muted">ligado em ${esc(quando(p.created_at))}${p.last_used_at ? " · usado em " + esc(quando(p.last_used_at)) : ""}</small></div>
        <button type="button" class="btn mini ghost" data-rosto="apagar" data-id="${esc(p.id)}">Desligar</button></div>`).join("");
    return `<p class="muted" style="font-size:13.5px;margin:0 0 12px">Na próxima vez, toque em “Entrar com o rosto” e olhe para o celular. O rosto é conferido pelo próprio aparelho (Face ID ou desbloqueio do Android) e não fica guardado no sistema.</p>
      <button type="button" class="btn prim" data-rosto="ligar">${lista.length ? "Ligar outro aparelho" : "Ligar neste celular"}</button>
      ${lista.length ? `<div style="margin-top:12px">${itens}</div>` : ""}
      ${aviso ? `<p class="pos" style="font-size:13px;margin:10px 0 0;color:var(--ok)">${esc(aviso)}</p>` : ""}
      <p class="neg" data-rosto-erro hidden style="font-size:13px;margin:10px 0 0"></p>`;
  }
  function montar(el) {
    if (!el) return;
    el.innerHTML = `<h3 style="display:flex;align-items:center;gap:8px">Entrar com o rosto</h3><div data-rosto-corpo>${corpo()}</div>`;
    const caixa = el.querySelector("[data-rosto-corpo]");
    const redesenha = () => { caixa.innerHTML = corpo(); };
    const falha = t => { const p = el.querySelector("[data-rosto-erro]"); if (p && t) { p.textContent = t; p.hidden = false; } };
    el.onclick = async ev => {
      const b = ev.target.closest("[data-rosto]"); if (!b) return;
      const ac = b.dataset.rosto; b.disabled = true;
      try {
        if (ac === "recarregar") { lista = null; redesenha(); await carregar(true); }
        if (ac === "ligar") {
          const { error } = await sb.auth.registerPasskey(); if (error) throw error;
          lembra(true); await carregar(true);
          aviso = "Pronto: neste celular você entra pelo rosto.";
        }
        if (ac === "apagar") {
          if (!confirm("Desligar a entrada pelo rosto neste aparelho? Você continua entrando com e-mail e senha.")) { b.disabled = false; return; }
          const { error } = await sb.auth.passkey.delete({ passkeyId: b.dataset.id }); if (error) throw error;
          await carregar(true); if (!Array.isArray(lista) || !lista.length) lembra(false);
        }
        redesenha();
      } catch (e) { console.error(e); b.disabled = false; falha(motivo(e)); }
    };
    if (!BB.demo && suporta() && lista == null) carregar().then(() => { if (lista === "desligado") el.style.display = "none"; else redesenha(); });
    else if (lista === "desligado") el.style.display = "none";   // a EF ainda não ligou: o cartão nem aparece
  }

  window.EFEntrarRosto = {
    suporta, montar,
    // html de um cartão vazio para encaixar numa tela; depois chame montar(elemento)
    cartao: id => `<div class="card" id="${esc(id || "cardRosto")}"></div>`,
    sair() { lista = null; }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", botaoLogin); else botaoLogin();
})();
