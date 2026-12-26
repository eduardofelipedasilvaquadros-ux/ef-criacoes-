/* =========================================================
   App do cliente · Confirmação e lembrete no WhatsApp (sql/044)
   Só aparece quando a barbearia está no plano com WhatsApp.
   Na tela "Seus dados" aparece a caixinha (desmarcada):
     [ ] Quero receber a confirmação e o lembrete no WhatsApp
   Marcou e confirmou o horário: grava o aceite (wpp_aceitar) e o
   banco põe a confirmação na fila. A mensagem sai do número da EF.
   O index.html só chama EFWpp.aposConfirmar(agendamento).
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB) return;
  const $ = s => document.querySelector(s), esc = BB.util.esc;
  const GUARDA = "ef_wpp_aceite";      // lembra a escolha do cliente neste aparelho
  let cfg = null;

  const css = document.createElement("style");
  css.textContent = `
.wpp-aceite{display:flex;gap:12px;align-items:flex-start;margin:14px 0 0;padding:12px 14px;border:1px solid var(--line);border-radius:14px;cursor:pointer;line-height:1.4}
.wpp-aceite input{width:22px;height:22px;margin:1px 0 0;flex:none;accent-color:#25D366}
.wpp-aceite b{display:block;font-size:14.5px}
.wpp-aceite small{display:block;color:var(--muted);font-size:12.5px;margin-top:2px}
.wpp-aceite:has(input:checked){border-color:#25D366;background:color-mix(in srgb,#25D366 10%,transparent)}
.wpp-ok{margin:14px 0 0;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,#25D366 12%,transparent);border:1px solid color-mix(in srgb,#25D366 45%,transparent);font-size:14px;text-align:left}`;
  document.head.appendChild(css);

  async function carregar() {
    const id = BB.C && BB.C.uuid;
    if (!id || !BB.sb) return null;
    try {
      const { data, error } = await BB.sb.rpc("wpp_publico", { p_loja: id });
      return error ? null : data;
    } catch (_) { return null; }
  }

  function desenhar() {
    const box = $("#wppAceite"); if (!box) return;
    if (!cfg || !cfg.ativo) { box.innerHTML = ""; return; }
    let marcado = false; try { marcado = localStorage.getItem(GUARDA) === "1"; } catch (_) {}
    const o = cfg.confirmacao && cfg.lembrete ? "a confirmação e o lembrete" : cfg.confirmacao ? "a confirmação" : "o lembrete";
    box.innerHTML = `<label class="wpp-aceite"><input type="checkbox" id="wppQuero" ${marcado ? "checked" : ""}>
      <span><b>Quero receber ${o} no WhatsApp</b><small>Mensagem automática da ${esc(BB.C.nome || "barbearia")}, só sobre este horário, no número acima.</small></span></label>`;
    $("#wppQuero").onchange = e => { try { localStorage.setItem(GUARDA, e.target.checked ? "1" : "0"); } catch (_) {} };
  }

  // a loja chega depois do script: tenta por alguns segundos
  async function iniciar(tentativa) {
    if (!(BB.C && BB.C.uuid)) { if ((tentativa || 0) < 40) setTimeout(() => iniciar((tentativa || 0) + 1), 250); return; }
    cfg = await carregar(); desenhar();
  }

  const quer = () => !!(cfg && cfg.ativo && $("#wppQuero") && $("#wppQuero").checked);

  // depois de agendar: grava o aceite e avisa na tela de "pronto"
  async function aposConfirmar(a) {
    const ok = $("#wppOk"); if (ok) ok.remove();
    if (!quer() || !a || !a.id) return false;
    let deu = false;
    try { const { error } = await BB.sb.rpc("wpp_aceitar", { p_id: a.id, p_token: BB.token() }); deu = !error; } catch (_) {}
    const t = $("#ticket"); if (!t) return deu;
    const d = document.createElement("div"); d.id = "wppOk"; d.className = "wpp-ok";
    d.textContent = deu
      ? (a.status === "aguardando_sinal" ? "A confirmação chega no seu WhatsApp assim que o sinal for pago." : "A confirmação está a caminho do seu WhatsApp.")
        + (cfg.lembrete ? " Antes do horário chega o lembrete." : "")
      : "Não deu para ligar a mensagem no WhatsApp agora. Seu horário está marcado normalmente.";
    t.after(d);
    return deu;
  }

  // com o WhatsApp ligado, o lembrete no celular (sql/040) fica sobrando
  const cobreLembrete = () => quer() && !!cfg.lembrete;

  window.EFWpp = { aposConfirmar, cobreLembrete, recarregar: () => iniciar(0) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => iniciar(0)); else iniciar(0);
})();
