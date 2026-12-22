/* =========================================================
   Fenrir Digital · Saída automática depois de 30 minutos sem uso
   (painel da barbearia, tela do barbeiro, painel da oficina e app da EF)

   Conta como "uso" tocar, clicar, digitar ou rolar a tela. Vale para
   todas as abas do mesmo aparelho (o último uso fica no localStorage).
   Passou de 30 minutos parado, ou o celular ficou guardado mais do que
   isso, a sessão sai só NESTE aparelho e a pessoa entra de novo com o
   rosto ou com e-mail e senha.
   ========================================================= */
(function () {
  "use strict";
  const BB = window.BB; if (!BB || !BB.sb || BB.demo) return;
  const sb = BB.sb;
  const LIMITE = 30 * 60 * 1000;               // 30 minutos
  const K_USO = "ef_ultimo_uso";               // último toque/clique/tecla (todas as abas)
  const K_AVISO = "ef_saiu_por_tempo";         // mostra o aviso na tela de login
  const K_SESSAO = "ef-saas-auth";             // storageKey do supabase em nucleo.js
  const AVISO = "Por segurança, você saiu depois de 30 minutos sem usar. Entre de novo com o rosto ou com e-mail e senha.";

  const ler = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
  const temSessao = () => !!ler(K_SESSAO);
  const ultimo = () => Number(ler(K_USO)) || 0;
  const marcar = () => gravar(K_USO, String(Date.now()));

  let saindo = false;
  async function sair() {
    if (saindo) return; saindo = true;
    try { sessionStorage.setItem(K_AVISO, "1"); } catch (e) { }
    gravar(K_USO, null);
    try { await sb.auth.signOut({ scope: "local" }); }   // só este aparelho; os outros continuam
    catch (e) { console.error(e); try { localStorage.removeItem(K_SESSAO); } catch (x) { } location.replace(location.pathname); }
  }
  function conferir() {
    if (saindo || !temSessao()) return;
    const u = ultimo();
    if (!u) { marcar(); return; }              // primeira vez depois desta versão: começa a contar agora
    if (Date.now() - u > LIMITE) sair();
  }

  // aviso na tela de login depois da saída (a página pode recarregar)
  function aviso() {
    let tem = false; try { tem = sessionStorage.getItem(K_AVISO) === "1"; } catch (e) { }
    if (!tem || temSessao()) return;
    const m = document.getElementById("loginMsg"); if (!m) return;
    m.textContent = AVISO;
    try { sessionStorage.removeItem(K_AVISO); } catch (e) { }
  }

  conferir();                                  // abriu o app depois de muito tempo: sai antes de usar
  aviso();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", aviso);

  // uso da tela (grava no máximo a cada 15 s)
  let gravadoEm = 0;
  const uso = () => {
    if (saindo || !temSessao()) return;
    const agora = Date.now();
    if (agora - gravadoEm < 15000) return;
    if (ultimo() && agora - ultimo() > LIMITE) return sair();   // voltou depois do prazo: não renova
    gravadoEm = agora; marcar();
  };
  ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(ev =>
    window.addEventListener(ev, uso, { capture: true, passive: true }));

  sb.auth.onAuthStateChange(ev => {
    if (ev === "SIGNED_IN" && !saindo) { gravadoEm = 0; uso(); if (!ultimo()) marcar(); }
    if (ev === "SIGNED_OUT") { saindo = false; gravar(K_USO, null); setTimeout(aviso, 50); setTimeout(aviso, 600); }
  });

  setInterval(conferir, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) conferir(); });
  window.addEventListener("focus", conferir);
  window.addEventListener("storage", e => { if (e.key === K_USO) gravadoEm = 0; });
})();
