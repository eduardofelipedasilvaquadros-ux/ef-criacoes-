/* =========================================================
   Painel · Sinal por Pix para agendar
   - Configurações: liga/desliga, chave Pix, valor fixo ou %, prazo
   - Início e Agenda: sinais para conferir, "Pix chegou" / "Não chegou"
   - Caixa: o sinal entra como "Sinal" (Pix) e é descontado na cobrança
   O painel.js só chama EFSinalPainel.* (módulo à parte).
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB) return;
  const { C, util: U } = BB;
  const $ = s => document.querySelector(s), esc = U.esc;
  let H = { modal() {}, fecharModal() {}, toast() {}, render() {}, bip() {} };   // ajudantes do painel.js (init)

  const PADRAO = { ativo: false, chave_tipo: "", chave: "", titular: "", cidade: "", modo: "fixo", valor: 10, prazo_min: 15, prazo_aviso_min: 120,
    regra: "O sinal é descontado do valor no dia. Se não puder vir, avise com antecedência." };
  const cfg = () => Object.assign({}, PADRAO, (BB.loja && BB.loja.sinal) || {});
  const ligado = () => { const c = cfg(); return !!(c.ativo && c.chave); };
  function valorPara(preco, c) {
    c = c || cfg();
    const v = c.modo === "percentual" ? Math.round((+preco || 0) * Math.min(100, Math.max(0, +c.valor || 0))) / 100
      : (+preco > 0 ? Math.min(+preco, +c.valor || 0) : 0);
    return v >= 1 ? v : 0;
  }
  const codigo = id => String(id || "").replace(/[^a-f0-9]/gi, "").slice(0, 8).toUpperCase();
  const nomeB = id => (BB.barbeiro(id) || {}).nome || "";
  const quando = a => (a.data === U.hoje() ? "hoje" : U.dataLonga(a.data).toLowerCase()) + " às " + a.hora;

  /* ---------- quanto já foi pago de sinal (para descontar na cobrança) ---------- */
  const pago = a => a && a.sinalSituacao === "pago" && a.sinalValor ? a.sinalValor : 0;

  /* ---------- Configurações ---------- */
  function card() {
    const c = cfg(), L = BB.loja;
    const ex = (L.servicos || [])[0];
    return `<div class="card" id="cardSinal"><h3>Sinal por Pix para agendar</h3>
      <label class="chk" style="font-size:15px"><input type="checkbox" id="snAtivo" ${c.ativo ? "checked" : ""}> <b>Pedir sinal para agendar pelo link</b></label>
      <p class="muted" style="font-size:13px;margin:4px 0 12px">Vale para todos os clientes que agendam pelo link. Agendamento no balcão nunca pede sinal.
        O cliente paga direto na sua conta (sem taxa) e você confirma aqui quando o Pix chegar.</p>
      <div id="snCampos" ${c.ativo ? "" : 'style="opacity:.55"'}>
        <div class="campo-linha">
          <div><label>Tipo da chave Pix</label><select id="snTipo"><option value="">Escolha…</option>${Object.entries(EFPix.TIPOS).map(([k, v]) => `<option value="${k}" ${c.chave_tipo === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
          <div><label>Chave Pix da barbearia</label><input id="snChave" value="${esc(c.chave)}" maxlength="77" placeholder="CPF, CNPJ, celular, e-mail ou aleatória" autocomplete="off"></div>
          <div><label>Nome do titular (como aparece no banco)</label><input id="snTitular" value="${esc(c.titular || L.nome)}" maxlength="60"></div>
          <div><label>Cidade da conta</label><input id="snCidade" value="${esc(c.cidade || (L.cidade || "").split("-")[0])}" maxlength="40"></div>
        </div>
        <div class="grid3" style="margin-top:12px;align-items:end">
          <div><label>Como cobrar</label><div class="seg" style="width:100%"><button type="button" data-snmodo="fixo" class="${c.modo !== "percentual" ? "on" : ""}" style="flex:1">Valor fixo</button><button type="button" data-snmodo="percentual" class="${c.modo === "percentual" ? "on" : ""}" style="flex:1">% do serviço</button></div></div>
          <div><label id="snValorRot">${c.modo === "percentual" ? "Porcentagem (%)" : "Valor do sinal (R$)"}</label><input id="snValor" inputmode="decimal" value="${esc(String(c.valor).replace(".", ","))}"></div>
          <div><label>Prazo para pagar</label><select id="snPrazo">${[10, 15, 20, 30, 45, 60, 120].map(m => `<option value="${m}" ${+c.prazo_min === m ? "selected" : ""}>${m < 60 ? m + " minutos" : m / 60 + (m === 60 ? " hora" : " horas")}</option>`).join("")}</select></div>
          <div><label>Se o Pix não for confirmado em</label><select id="snPrazoAviso">${[30, 60, 120, 240, 720].map(m => `<option value="${m}" ${+c.prazo_aviso_min === m ? "selected" : ""}>${m < 60 ? m + " minutos" : m / 60 + (m === 60 ? " hora" : " horas")}</option>`).join("")}</select></div>
        </div>
        <div style="margin-top:12px"><label>Aviso para o cliente (aparece na hora de pagar)</label><input id="snRegra" value="${esc(c.regra)}" maxlength="200"></div>
        <p class="muted" id="snExemplo" style="font-size:13px;margin:10px 0 0">${exemplo(c, ex)}</p>
        <p class="neg" id="snErro" style="font-size:13px;margin:8px 0 0" hidden></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn prim" id="snSalvar" type="button">Salvar sinal</button><button class="btn" id="snTestar" type="button">Testar o Pix (R$ 1,00)</button></div>
      </div></div>`;
  }
  function exemplo(c, s) {
    if (!s) return "";
    const v = valorPara(s.preco, c);
    return v ? `Exemplo: ${esc(s.nome)} de ${U.brl(s.preco)} → sinal de <b>${U.brl(v)}</b>, e no dia o cliente paga ${U.brl(Math.max(0, s.preco - v))}.` : "Com esse valor não há sinal (menos de R$ 1,00).";
  }
  function lerForm() {
    const c = cfg();
    const modo = document.querySelector("[data-snmodo].on") ? document.querySelector("[data-snmodo].on").dataset.snmodo : c.modo;
    return Object.assign({}, c, {
      ativo: $("#snAtivo").checked, chave_tipo: $("#snTipo").value, chave: $("#snChave").value.trim(), titular: $("#snTitular").value.trim(),
      cidade: $("#snCidade").value.trim(), modo, valor: Math.max(0, parseFloat($("#snValor").value.replace(",", ".")) || 0),
      prazo_min: +$("#snPrazo").value || 15, prazo_aviso_min: +$("#snPrazoAviso").value || 120, regra: $("#snRegra").value.trim()
    });
  }
  function validar(n) {
    if (!n.chave && !n.ativo) return "";
    const k = EFPix.normalizarChave(n.chave, n.chave_tipo || EFPix.tipoDaChave(n.chave));
    if (k.erro) return k.erro;
    if (n.ativo && !n.titular) return "Preencha o nome do titular da conta.";
    if (n.ativo && n.modo === "percentual" && (n.valor <= 0 || n.valor > 100)) return "A porcentagem vai de 1 a 100.";
    if (n.ativo && n.modo !== "percentual" && n.valor < 1) return "O sinal precisa ser de pelo menos R$ 1,00.";
    return "";
  }
  function ligarConfig(salvar) {
    const erro = t => { const e = $("#snErro"); e.textContent = t; e.hidden = !t; };
    const ex = () => { const n = lerForm(); $("#snExemplo").innerHTML = exemplo(n, (BB.loja.servicos || [])[0]); };
    $("#snAtivo").onchange = () => { $("#snCampos").style.opacity = $("#snAtivo").checked ? "" : ".55"; };
    document.querySelectorAll("[data-snmodo]").forEach(b => b.onclick = () => {
      document.querySelectorAll("[data-snmodo]").forEach(x => x.classList.toggle("on", x === b));
      $("#snValorRot").textContent = b.dataset.snmodo === "percentual" ? "Porcentagem (%)" : "Valor do sinal (R$)"; ex();
    });
    $("#snValor").oninput = ex;
    $("#snChave").onchange = () => { if (!$("#snTipo").value) { const t = EFPix.tipoDaChave($("#snChave").value); if (t) $("#snTipo").value = t; } };
    $("#snSalvar").onclick = async () => {
      const n = lerForm();
      if (!n.chave_tipo && n.chave) n.chave_tipo = EFPix.tipoDaChave(n.chave);
      const e = validar(n); erro(e); if (e) return;
      if (n.chave) n.chave = EFPix.normalizarChave(n.chave, n.chave_tipo).chave;
      await salvar({ sinal: n }, n.ativo ? "Sinal ligado: o link já pede o Pix para agendar." : "Sinal desligado: o link agenda direto.");
      H.render();
    };
    $("#snTestar").onclick = () => {
      const n = lerForm(); if (!n.chave_tipo && n.chave) n.chave_tipo = EFPix.tipoDaChave(n.chave);
      const k = EFPix.normalizarChave(n.chave, n.chave_tipo); if (k.erro) { erro(k.erro); return; } erro("");
      let cod; try { cod = EFPix.payload({ chave: n.chave, tipo: n.chave_tipo, nome: n.titular || C.nome, cidade: n.cidade || C.cidade, valor: 1, txid: "TESTE" }); } catch (x) { erro(x.message); return; }
      H.modal(`<h2>Teste do Pix</h2><p class="muted" style="font-size:13.5px">Pague este Pix de R$ 1,00 pelo celular (de outra conta ou da sua). Se o app do banco mostrar <b>${esc(n.titular || C.nome)}</b> e o dinheiro cair na conta certa, está tudo pronto.</p>
        <div id="snQr" style="width:220px;height:220px;margin:8px auto;background:#fff;border-radius:12px;padding:8px"></div>
        <div style="font-family:ui-monospace,monospace;font-size:11.5px;word-break:break-all;background:var(--bg2);border:1px dashed var(--line);border-radius:10px;padding:10px">${esc(cod)}</div>
        <div class="fim"><button class="btn ghost" data-fechar>Fechar</button><button class="btn prim" id="snCopiar">Copiar código</button></div>`, () => {
        EFPix.qrSvg(cod).then(svg => { const q = $("#snQr"); if (q) q.innerHTML = svg; }).catch(() => {});
        $("#snCopiar").onclick = () => navigator.clipboard.writeText(cod).then(() => H.toast("Código copiado."));
      });
    };
  }

  /* ---------- Início: o que conferir ---------- */
  function pendencias() {
    const l = BB.agendamentos().filter(a => a.status === "aguardando_sinal" && !BB.sinalVencido(a))
      .sort((x, y) => (!!y.sinalAvisadoEm - !!x.sinalAvisadoEm) || (x.data + x.hora).localeCompare(y.data + y.hora));
    return { id: "sinal", tit: "Sinais por Pix para conferir", dica: "veja no app do banco se o Pix chegou", itens: l };
  }
  function infoSinal(a) {
    if (a.sinalValor == null) return "";
    if (a.status === "aguardando_sinal") {
      const v = U.brl(a.sinalValor), cod = codigo(a.id);
      return a.sinalAvisadoEm
        ? `<div class="sinal-i avisado">💸 Sinal ${v}: cliente disse que pagou às ${hora(a.sinalAvisadoEm)} · código ${cod}</div>`
        : `<div class="sinal-i">⏳ Sinal ${v} aguardando pagamento · libera às ${hora(a.sinalExpiraEm)} se não pagar · código ${cod}</div>`;
    }
    if (a.sinalSituacao === "pago") return `<div class="sinal-i pago">✓ Sinal ${U.brl(a.sinalValor)} pago (Pix)${["agendado", "chegou", "atendendo"].includes(a.status) ? " · falta " + U.brl(Math.max(0, total(a) - a.sinalValor)) : ""}</div>`;
    if (a.sinalSituacao === "expirado") return `<div class="sinal-i neg">Sinal não pago no prazo: horário liberado</div>`;
    if (a.sinalSituacao === "recusado") return `<div class="sinal-i neg">Pix do sinal não chegou: cancelado</div>`;
    return "";
  }
  const total = a => a.preco + ((a.produtos || []).reduce((s, i) => s + i.preco * i.qtd, 0));
  const hora = iso => { const d = new Date(iso); return isNaN(d) ? "" : U.pad(d.getHours()) + ":" + U.pad(d.getMinutes()); };
  function acoes(a) {
    if (a.status === "aguardando_sinal")
      return `<button class="btn mini ok" data-sinal-ok="${a.id}">Pix chegou: confirmar</button><button class="btn mini bad" data-sinal-nao="${a.id}">Não chegou</button>${a.telefone && !a.sinalAvisadoEm ? `<a class="btn mini zap" target="_blank" rel="noopener" href="${esc(BB.linkZap(a.telefone, msgCobrar(a)))}">Lembrar</a>` : ""}`;
    if (a.status === "cancelado" && ["expirado", "recusado"].includes(a.sinalSituacao) && a.data >= U.hoje())
      return `<button class="btn mini" data-sinal-ok="${a.id}" title="O Pix caiu depois do prazo: volta para a agenda se o horário ainda estiver livre">Pix chegou depois</button>`;
    return "";
  }
  function msgCobrar(a) {
    const c = cfg();
    return `Olá, ${a.cliente.split(" ")[0]}! Aqui é da ${C.nome}. Seu horário (${a.servicoNome}, ${quando(a)}) está reservado esperando o sinal de ${U.brl(a.sinalValor)} por Pix. Chave: ${c.chave}. Depois de pagar, toque em "Já paguei" no app ou mande o comprovante aqui.`;
  }
  function msgConfirmado(a) {
    return `Olá, ${a.cliente.split(" ")[0]}! Recebemos seu sinal de ${U.brl(a.sinalValor)}. Seu horário na ${C.nome} está confirmado: ${a.servicoNome} com ${nomeB(a.barbeiroId)}, ${quando(a)}. No dia, falta ${U.brl(Math.max(0, total(a) - a.sinalValor))}.`;
  }
  function msgRecusado(a) {
    return `Olá, ${a.cliente.split(" ")[0]}! Aqui é da ${C.nome}. Não encontramos o Pix do sinal (${U.brl(a.sinalValor)}) do seu horário de ${quando(a)}, então o horário foi liberado. Se você pagou, mande o comprovante aqui que a gente resolve.`;
  }

  async function confirmar(id) {
    const a = BB.agendamentos().find(x => x.id === id); if (!a) return;
    const { data, error } = await BB.sb.rpc("confirmar_sinal", { p_id: id });
    if (error) { H.toast(BB.erroAmigavel(error)); return; }
    Object.assign(a, { status: "agendado", sinalSituacao: "pago", sinalPagoEm: new Date().toISOString() });
    if (!BB.aoVivo || BB.demo) BB.recarregar();
    H.render();
    H.modal(`<h2>Sinal confirmado ✓</h2><p style="font-size:14.5px">${esc(a.cliente)} · ${esc(a.servicoNome)}, ${quando(a)}.</p>
      <p class="muted" style="font-size:13.5px">${U.brl(data && data.valor || a.sinalValor)} lançado no caixa como <b>Sinal (Pix)</b>. Na hora de cobrar, o painel já desconta.</p>
      <div class="fim"><button class="btn ghost" data-fechar>Fechar</button>${a.telefone ? `<button class="btn zap" id="snAvisar">Avisar o cliente no WhatsApp</button>` : ""}</div>`, () => {
      const b = $("#snAvisar"); if (b) b.onclick = () => {
        window.open(BB.linkZap(a.telefone, msgConfirmado(a)), "_blank", "noopener");
        BB.atualizarAgendamento(a.id, { confirmadoEm: new Date().toISOString() }).catch(() => {});
        H.fecharModal(); H.render();
      };
    });
  }
  function recusar(id) {
    const a = BB.agendamentos().find(x => x.id === id); if (!a) return;
    H.modal(`<h2>O Pix não chegou?</h2><p style="font-size:14.5px">${esc(a.cliente)} · ${esc(a.servicoNome)}, ${quando(a)} · sinal ${U.brl(a.sinalValor)}.</p>
      <p class="muted" style="font-size:13.5px">O agendamento é cancelado e o horário volta para a agenda na hora.</p>
      <div class="fim"><button class="btn ghost" data-fechar>Voltar</button><button class="btn bad" id="snNao">Cancelar o horário</button></div>`, () => {
      $("#snNao").onclick = async () => {
        $("#snNao").disabled = true;
        const { error } = await BB.sb.rpc("recusar_sinal", { p_id: id });
        if (error) { H.toast(BB.erroAmigavel(error)); H.fecharModal(); return; }
        Object.assign(a, { status: "cancelado", sinalSituacao: "recusado" });
        if (!BB.aoVivo || BB.demo) BB.recarregar();
        H.fecharModal(); H.render();
        if (a.telefone) H.modal(`<h2>Horário liberado</h2><p class="muted" style="font-size:13.5px">Quer avisar ${esc(a.cliente.split(" ")[0])}?</p>
          <div class="fim"><button class="btn ghost" data-fechar>Não precisa</button><a class="btn zap" target="_blank" rel="noopener" data-fechar href="${esc(BB.linkZap(a.telefone, msgRecusado(a)))}">Avisar no WhatsApp</a></div>`);
      };
    });
  }
  function ligar(raiz) {
    (raiz || document).querySelectorAll("[data-sinal-ok]").forEach(b => b.onclick = () => { b.disabled = true; confirmar(b.dataset.sinalOk).finally(() => { b.disabled = false; }); });
    (raiz || document).querySelectorAll("[data-sinal-nao]").forEach(b => b.onclick = () => recusar(b.dataset.sinalNao));
  }

  /* ---------- prazo vencido: libera no banco (o app do cliente já mostra livre) ---------- */
  let ultExp = 0;
  setInterval(() => {
    if (!BB.loja || !BB.sb || Date.now() - ultExp < 45000) return;
    if (!BB.agendamentos().some(BB.sinalVencido)) return;
    ultExp = Date.now();
    BB.sb.rpc("expirar_sinais", { p_barbearia: BB.loja.id }).then(() => { if (!BB.aoVivo || BB.demo) BB.recarregar(); }).catch(() => {});
  }, 20000);

  /* ---------- avisos em tempo real ---------- */
  BB.on("agendamento", ev => {
    if (ev.tipo !== "mudou" || !ev.antes) return;
    if (!ev.antes.sinalAvisadoEm && ev.ag.sinalAvisadoEm && ev.ag.status === "aguardando_sinal") {
      H.toast(`${ev.ag.cliente} disse que pagou o sinal de ${U.brl(ev.ag.sinalValor)}. Confira no banco.`); H.bip();
    }
  });

  const estilo = document.createElement("style");
  estilo.textContent = `.sinal-i{font-size:12.5px;margin-top:4px;color:#E9B44C}.sinal-i.avisado{font-weight:600}.sinal-i.pago{color:var(--ok)}.sinal-i.neg{color:var(--bad)}
.st.aguardando_sinal{background:rgba(240,180,70,.14);color:#E9B44C}.at.aguardando_sinal{border-style:dashed;border-color:#E9B44C}`;
  document.head.appendChild(estilo);

  window.EFSinalPainel = {
    init(h) { H = Object.assign(H, h || {}); }, card, ligarConfig, pendencias, infoSinal, acoes, ligar, pago, ligado, valorPara
  };
})();
