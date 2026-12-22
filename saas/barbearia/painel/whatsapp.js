/* =========================================================
   Fenrir Digital · painel da barbearia: WhatsApp automático (sql/044)
   Cartão em Configurações que SÓ aparece no plano com WhatsApp.
   O dono liga/desliga cada mensagem (fica em barbearias.avisos)
   e vê quantas mensagens saíram no mês. Quem muda o plano é a EF.
   ========================================================= */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const loja = () => window.BB && BB.loja;
  const avisa = t => { if (window.toast) toast(t); };
  const TIPO = { confirmacao: "Confirmação", lembrete: "Lembrete", cancelamento: "Cancelamento" };
  const ST = { pendente: "Na fila", enviando: "Enviando", enviado: "Enviada", simulado: "Teste (não saiu)", erro: "Não saiu", cancelado: "Não precisou" };
  const liga = (a, k) => a[k] !== false;     // padrão: ligado

  function cartao() {
    return `<div class="card" id="wppCard" data-pronto="" hidden></div>`;
  }

  async function situacao(id) {
    try { const { data, error } = await BB.sb.rpc("wpp_situacao", { p_loja: id }); return error ? null : data; }
    catch (_) { return null; }
  }

  async function desenhar(el) {
    const L = loja(); if (!L) return;
    const s = await situacao(L.id);
    if (!s || s.plano !== "whatsapp") { el.remove(); return; }      // plano básico: o cartão não aparece
    const a = L.avisos || {}, horas = Math.max(1, Math.min(24, +a.wpp_lembrete_horas || 3));
    const chave = (k, txt) => `<label class="chave"><input type="checkbox" data-wpp="${k}" ${liga(a, k) ? "checked" : ""}><i></i><span>${txt}</span></label>`;
    const ult = (s.ultimas || []).slice(0, 5).map(m => {
      const d = m.data ? String(m.data).slice(8, 10) + "/" + String(m.data).slice(5, 7) : "";
      return `<li><b>${esc(TIPO[m.tipo] || m.tipo)}</b> · ${esc(m.cliente || "cliente")}${d ? " · " + d + " " + esc(m.hora || "") : ""}<span class="muted"> · ${esc(ST[m.status] || m.status)}</span></li>`;
    }).join("");
    el.hidden = false;
    el.innerHTML = `<h3>WhatsApp automático</h3>
      <div style="display:grid;gap:12px">
        ${chave("wpp_confirmacao", "Confirmação assim que o cliente agenda")}
        ${chave("wpp_lembrete", "Lembrete antes do horário")}
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-left:4px"><label for="wppHoras" style="margin:0">Mandar o lembrete</label>
          <select id="wppHoras" style="width:auto" ${liga(a, "wpp_lembrete") ? "" : "disabled"}>${[1, 2, 3, 4, 6, 12, 24].map(h => `<option value="${h}" ${horas === h ? "selected" : ""}>${h === 1 ? "1 hora" : h + " horas"} antes</option>`).join("")}</select></div>
        ${chave("wpp_cancelamento", "Aviso quando você cancela um horário")}
      </div>
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">Sai sozinho, do número da Fenrir Digital, com o nome da ${esc(L.nome)} e o link para o cliente confirmar, remarcar ou cancelar. Só recebe quem marcou “Quero receber no WhatsApp” ao agendar pelo link.</p>
      <p style="margin:12px 0 0"><b>${+s.enviadas_mes || 0}</b> mensagens enviadas este mês${+s.falhas_mes ? ` · <b>${+s.falhas_mes}</b> não saíram (número sem WhatsApp)` : ""}</p>
      ${ult ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:13px;display:grid;gap:4px">${ult}</ul>` : ""}`;

    const gravar = async (campos, msg) => {
      try { await BB.salvarLoja({ avisos: Object.assign({}, loja().avisos, campos) }); avisa(msg); }
      catch (e) { avisa(BB.erroAmigavel ? BB.erroAmigavel(e) : "Não deu para salvar."); }
      desenhar(el);
    };
    el.querySelectorAll("[data-wpp]").forEach(c => c.onchange = () => gravar({ [c.dataset.wpp]: c.checked }, c.checked ? "Ligado." : "Desligado."));
    const h = el.querySelector("#wppHoras");
    if (h) h.onchange = () => gravar({ wpp_lembrete_horas: Math.max(1, Math.min(24, parseInt(h.value, 10) || 3)) }, "Salvo.");
  }

  // o cartão nasce quando a tela de Configurações abre
  new MutationObserver(() => {
    const el = document.getElementById("wppCard");
    if (el && !el.dataset.pronto && loja()) { el.dataset.pronto = "1"; desenhar(el); }
  }).observe(document.body, { childList: true, subtree: true });

  window.PainelWpp = { cartao };
})();
