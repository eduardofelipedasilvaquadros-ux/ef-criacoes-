/* =========================================================
   App do cliente · Sinal por Pix para agendar
   Só faz algo quando o barbeiro ligou "Pedir sinal" no painel.
   Fluxo: escolhe horário -> confirma -> paga o Pix (QR ou copia e
   cola) -> toca "Já paguei" -> a barbearia confere e confirma.
   O horário fica segurado até o prazo; sem pagamento, volta para a
   agenda. Tudo aqui é módulo à parte: o index.html só chama
   EFSinal.etapa2 / aposConfirmar / decorarMeus / inicio.
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB) return;
  const { C, util: U } = BB;
  const $ = s => document.querySelector(s), esc = U.esc;
  const PREVIA = new URLSearchParams(location.search).has("previa");

  let cfg = null;                 // dados públicos do Pix (sinal_publico)
  let pedido = null;              // promessa da busca
  let sinais = [];                // meus_sinais deste aparelho
  let ultBusca = 0, timer = null, poll = null, aberto = null;   // aberto = id do agendamento na tela de pagamento

  /* ---------- estilo (fica aqui para não mexer no index) ---------- */
  const css = document.createElement("style");
  css.textContent = `
.sinal-av{margin-top:14px;padding:12px 14px;border-radius:12px;border:1px solid var(--accent);background:var(--accent-soft);font-size:13.5px;display:flex;gap:10px;align-items:flex-start}
.sinal-av svg{flex:none;width:20px;height:20px;color:var(--accent);margin-top:1px}
.sinal-av b{font-size:14.5px}
.pix-box{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:16px;margin:16px 0;text-align:left}
.pix-box .val{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px}
.pix-box .val b{font-family:var(--font-display);font-size:28px}
.pix-box .qr{width:min(190px,56vw);aspect-ratio:1/1;margin:14px auto 12px;background:#fff;border-radius:12px;padding:8px;display:grid;place-items:center}
.pix-box .qr svg{width:100%;height:100%;display:block}
.pix-box .qr .sk{width:100%;height:100%;border-radius:8px}
.pix-box .cod{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;word-break:break-all;background:var(--bg2);border:1px dashed var(--line);border-radius:10px;padding:10px;color:var(--muted);max-height:64px;overflow:hidden}
.pix-box .btn{width:100%;padding:13px;margin-top:10px;font-size:15px}
.pix-box .linha{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;padding:6px 0;border-bottom:1px dashed var(--line)}
.pix-box .linha:last-of-type{border:0}.pix-box .linha span{color:var(--muted)}
.pix-box .tempo{display:flex;gap:8px;align-items:center;justify-content:center;font-size:13.5px;margin:4px 0 2px;color:var(--muted)}
.pix-box .tempo b{color:var(--text);font-variant-numeric:tabular-nums}
.pix-box .passo{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;margin:10px 0 0;color:var(--muted)}
.pix-box .passo i{font-style:normal;flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-weight:700;font-size:12px}
.pix-box .estado{text-align:center;padding:10px 4px;font-size:14px}
.pix-box .estado b{display:block;font-size:16px;margin-bottom:4px}
.pix-box .regra{font-size:12.5px;color:var(--muted);margin-top:10px}
.pix-ok{color:var(--ok)}.pix-bad{color:var(--bad)}
.st.aguardando_sinal{background:rgba(240,180,70,.14);color:#E9B44C}
.sinal-fundo{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:60;display:flex;align-items:flex-end;justify-content:center}
.sinal-folha{background:var(--bg);width:100%;max-width:560px;max-height:92vh;overflow:auto;border-radius:20px 20px 0 0;padding:16px 16px calc(18px + env(safe-area-inset-bottom,0px))}
.sinal-folha .topo-f{display:flex;justify-content:space-between;align-items:center}
.sinal-folha .topo-f b{font-family:var(--font-display);font-size:21px}
.meu .sinal-l{font-size:13px;margin-top:6px}
.sk{background:linear-gradient(90deg,var(--card2,#222) 25%,var(--line,#333) 37%,var(--card2,#222) 63%);background-size:400% 100%;animation:sk 1.3s ease infinite}
@keyframes sk{0%{background-position:100% 50%}100%{background-position:0 50%}}`;
  document.head.appendChild(css);

  /* ---------- dados ---------- */
  function buscarCfg() {
    if (PREVIA || !BB.sb) return Promise.resolve(null);
    if (!pedido) {
      const loja = BB.loja ? BB.loja.slug : BB.lojaDoEndereco && BB.lojaDoEndereco();
      if (!loja) return Promise.resolve(null);
      pedido = BB.sb.rpc("sinal_publico", { p_loja: loja }).then(({ data, error }) => {
        if (error) throw error; cfg = data && data.ativo ? data : null; return cfg;
      }).catch(e => { console.warn("sinal", e); pedido = null; cfg = null; return null; });
    }
    return pedido;
  }
  buscarCfg().then(() => etapaAtual());                             // já começa junto com a agenda
  BB.on("loja", () => { if (Date.now() - ultBusca > 15000) { ultBusca = Date.now(); pedido = null; buscarCfg().then(() => { if (window.EFSinal) etapaAtual(); }); } });

  function valorPara(preco) {
    if (!cfg) return 0;
    const v = cfg.modo === "percentual" ? Math.round((+preco || 0) * Math.min(100, Math.max(0, +cfg.valor || 0))) / 100
      : (+preco > 0 ? Math.min(+preco, +cfg.valor || 0) : 0);
    return v >= 1 ? v : 0;
  }
  async function carregarSinais() {
    if (PREVIA || !BB.sb) return sinais;
    try {
      const { data, error } = await BB.sb.rpc("meus_sinais", { p_token: BB.token() });
      if (error) throw error;
      sinais = (data || []).filter(s => !BB.loja || s.barbearia_id === BB.loja.id);
    } catch (e) { console.warn(e); }
    return sinais;
  }
  const doId = id => sinais.find(s => s.id === id);
  const txid = id => "SINAL" + String(id || "").replace(/[^a-f0-9]/gi, "").slice(0, 8).toUpperCase();
  const quando = s => U.dataLonga(s.data) + " às " + s.hora;

  /* ---------- etapa 2: avisa antes de confirmar ---------- */
  let servAtual = null;
  function etapaAtual() { if (servAtual !== null) etapa2(servAtual); }
  function etapa2(serv) {
    servAtual = serv || null;
    const el = $("#sinalAviso"), btn = $("#btnConfirmar");
    if (!el) return;
    const v = serv ? valorPara(serv.preco) : 0;
    if (!cfg || !v) { el.innerHTML = ""; if (btn && !btn.disabled && /sinal/i.test(btn.textContent)) btn.textContent = "Confirmar agendamento"; return; }
    el.innerHTML = `<div class="sinal-av"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/></svg>
      <div><b>Sinal de ${U.brl(v)} por Pix</b><br>Para garantir o horário, a barbearia pede um sinal. Você paga na próxima tela e tem ${cfg.prazo_min} minutos.
      ${cfg.regra ? esc(cfg.regra) : "Ele é descontado do valor no dia."}</div></div>`;
    if (btn && /^Confirmar agendamento$/.test(btn.textContent)) btn.textContent = "Confirmar e pagar o sinal";
  }

  /* ---------- tela de pagamento ---------- */
  function htmlPagar(s) {
    const exp = Date.parse(s.expira_em), rest = Math.max(0, Math.round((exp - Date.now()) / 1000));
    if (s.situacao === "pago" || s.status === "agendado" && s.pago_em) {
      return `<div class="pix-box"><div class="estado"><b class="pix-ok">✓ Sinal recebido</b>A barbearia confirmou o Pix de ${U.brl(s.valor)}. Seu horário está garantido: ${esc(s.servico_nome)}, ${quando(s)}.</div></div>`;
    }
    if (s.status === "cancelado" || (s.situacao === "aguardando" && rest <= 0)) {
      return `<div class="pix-box"><div class="estado"><b class="pix-bad">Tempo esgotado</b>O sinal não foi pago a tempo e o horário voltou para a agenda.
        ${C.whatsapp ? "Se você já pagou, mande o comprovante para a barbearia." : ""}</div>
        ${C.whatsapp ? `<a class="btn zap" target="_blank" rel="noopener" href="${esc(linkComprovante(s))}">Mandar comprovante no WhatsApp</a>` : ""}
        <button class="btn prim" data-ir="agendar" data-fechar-sinal>Escolher outro horário</button></div>`;
    }
    const avisado = s.situacao === "avisado";
    const cod = cfg ? codigo(s) : "";
    return `<div class="pix-box" data-pix="${esc(s.id)}">
      <div class="val"><span class="muted">Sinal por Pix</span><b>${U.brl(s.valor)}</b></div>
      ${avisado ? `<div class="estado"><b>Pagamento informado</b>Aguardando a barbearia conferir o Pix. Você recebe a confirmação aqui${C.whatsapp ? " e pelo WhatsApp" : ""}.</div>`
        : `<div class="tempo"><span>Pague em até <b data-tempo="${esc(s.expira_em)}">${Math.floor(rest / 60)}:${U.pad(rest % 60)}</b> para garantir o horário</span></div>`}
      ${cfg ? `<button class="btn ${avisado ? "" : "prim"}" data-copiar>Copiar código Pix (copia e cola)</button>
        <div class="cod" data-cod style="margin-top:10px">${esc(cod)}</div>
        ${avisado ? "" : `<div class="qr" data-qr><div class="sk"></div></div><div class="muted" style="text-align:center;font-size:12.5px;margin-top:-6px">ou leia o QR Code com o app do banco em outro celular</div>`}
        <div class="linha" style="margin-top:12px"><span>Recebedor</span><b>${esc(cfg.titular || C.nome)}</b></div>
        <div class="linha"><span>Chave Pix (${esc((EFPix.TIPOS[cfg.chave_tipo] || "chave").toLowerCase())})</span><b style="word-break:break-all;text-align:right">${esc(cfg.chave)}</b></div>
        <div class="linha"><span>Horário</span><b>${esc(s.servico_nome)}, ${quando(s)}</b></div>`
        : `<div class="estado">Carregando o Pix…</div>`}
      ${avisado ? (C.whatsapp ? `<a class="btn zap" target="_blank" rel="noopener" href="${esc(linkComprovante(s))}">Mandar comprovante no WhatsApp</a>` : "")
        : `<div class="passo"><i>1</i><span>Abra o app do seu banco, escolha <b>Pix › Ler QR Code</b> ou <b>Pix copia e cola</b> e pague.</span></div>
           <div class="passo"><i>2</i><span>Volte aqui e toque em <b>Já paguei</b>.</span></div>
           <button class="btn ok" data-japaguei>Já paguei</button>`}
      ${cfg && cfg.regra ? `<div class="regra">${esc(cfg.regra)}</div>` : ""}
    </div>`;
  }
  function codigo(s) {
    try { return EFPix.payload({ chave: cfg.chave, tipo: cfg.chave_tipo, nome: cfg.titular || C.nome, cidade: cfg.cidade || C.cidade, valor: s.valor, txid: txid(s.id) }); }
    catch (e) { console.warn(e); return ""; }
  }
  function linkComprovante(s) {
    const nome = (s.cliente || (JSON.parse(localStorage.getItem("ef_cli_perfil") || "{}").nome) || "").trim();
    return BB.linkZap(C.whatsapp, `Olá! Paguei o sinal de ${U.brl(s.valor)} pelo app (código ${txid(s.id).slice(5)}): ${s.servico_nome}, ${quando(s).toLowerCase()}.${nome ? " Nome: " + nome + "." : ""} Segue o comprovante:`);
  }
  async function desenharPagar(raiz, s) {
    if (!raiz || !s) return;
    if (!cfg) await buscarCfg();
    raiz.innerHTML = htmlPagar(s);
    const q = raiz.querySelector("[data-qr]"), cod = codigo(s);
    if (q && cod) EFPix.qrSvg(cod).then(svg => { q.innerHTML = svg; }).catch(() => { q.remove(); });
    const cp = raiz.querySelector("[data-copiar]");
    if (cp) cp.onclick = () => copiar(cod, cp);
    const jp = raiz.querySelector("[data-japaguei]");
    if (jp) jp.onclick = async () => {
      jp.disabled = true; jp.textContent = "Enviando…";
      try {
        const { error } = await BB.sb.rpc("avisar_sinal_pago", { p_id: s.id, p_token: BB.token() });
        if (error) throw error;
        s.situacao = "avisado"; s.avisado_em = new Date().toISOString();
        desenharPagar(raiz, s); toast("Pronto! A barbearia vai conferir o Pix.");
      } catch (e) { toast(BB.erroAmigavel(e)); await atualizar(); }
    };
    ligarTempo();
  }
  function copiar(txt, b) {
    const ok = () => { if (b) { const t = b.textContent; b.textContent = "Código copiado ✓"; setTimeout(() => { b.textContent = t; }, 2200); } toast("Código Pix copiado. Cole no app do banco em Pix copia e cola."); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok).catch(() => manual(txt, ok));
    else manual(txt, ok);
  }
  function manual(txt, ok) {
    const t = document.createElement("textarea"); t.value = txt; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); ok(); } catch (e) { toast("Segure no código para copiar."); } t.remove();
  }
  function ligarTempo() {
    clearInterval(timer);
    timer = setInterval(() => {
      const els = document.querySelectorAll("[data-tempo]");
      if (!els.length) { clearInterval(timer); timer = null; return; }
      els.forEach(el => {
        const r = Math.max(0, Math.round((Date.parse(el.dataset.tempo) - Date.now()) / 1000));
        el.textContent = Math.floor(r / 60) + ":" + U.pad(r % 60);
        if (r <= 0) { const s = doId(el.closest("[data-pix]").dataset.pix); if (s) { s.status = "cancelado"; redesenharAberto(); } }
      });
    }, 1000);
    vigiar();
  }

  // a barbearia confirmou? confere de tempos em tempos enquanto a tela de pagamento está aberta
  function vigiar() {
    if (poll) return;
    poll = setInterval(async () => {
      if (!aberto || document.visibilityState !== "visible") return;
      await atualizar();
    }, 12000);
  }
  async function atualizar() {
    const antes = aberto && doId(aberto) && doId(aberto).situacao;
    await carregarSinais();
    const s = aberto && doId(aberto);
    if (!s) return;
    if (s.situacao !== antes) {
      if (s.situacao === "pago") { toast("Sinal confirmado! Seu horário está garantido."); okConfirmado(); }
      redesenharAberto();
    }
    if (["pago", "expirado", "recusado"].includes(s.situacao)) { clearInterval(poll); poll = null; }
  }
  let atraso = null;
  BB.on("ocupacoes", () => { if (!aberto) return; clearTimeout(atraso); atraso = setTimeout(atualizar, 1500); });   // o painel mexeu na agenda
  function redesenharAberto() {
    const s = aberto && doId(aberto); if (!s) return;
    const r = document.querySelector("#sinalPagar:not([hidden])") || document.querySelector(".sinal-folha [data-corpo]");
    if (r) desenharPagar(r, s);
  }
  function okConfirmado() {
    const t = $("#okTit"), p = $("#okTxt");
    if (t && !$("#v-ok").hidden) { t.textContent = "Horário confirmado!"; document.body.classList.remove("sinal-on"); const cn = $("#cena"); if (cn) cn.dataset.c = "ok"; const cx = $("#v-ok .ok-box"); if (cx) cx.classList.add("noite"); if (p) p.textContent = "Sinal recebido. Se precisar, cancele em “Meus horários”."; }
  }

  /* ---------- depois de confirmar: mostra o Pix no lugar do "pronto" ---------- */
  // devolve true quando o horário está esperando o sinal
  function aposConfirmar(a) {
    const box = $("#sinalPagar"), t = $("#okTit"), p = $("#okTxt"), zap = $("#btnZapOk");
    if (!box) return false;
    if (!a || a.status !== "aguardando_sinal") {
      box.hidden = true; box.innerHTML = ""; aberto = null;
      if (t) t.textContent = "Horário reservado!";
      if (p) p.textContent = "A barbearia já recebeu na agenda. Se precisar, cancele em “Meus horários”.";
      return false;
    }
    if (t) t.textContent = "Falta só o sinal";
    const tk = $("#ticket"), vs = valorPara(a.preco);
    if (tk && vs && BB.cfg.modulos().precos_no_app && !tk.querySelector("[data-sinal-t]")) {
      const tot = (+a.preco || 0) + (Array.isArray(a.produtos) ? a.produtos.reduce((x, i) => x + (+i.preco || 0) * (+i.qtd || 1), 0) : 0);
      tk.insertAdjacentHTML("beforeend", `<div data-sinal-t><span>Sinal agora (Pix)</span><b>${U.brl(vs)}</b></div><div><span>Falta pagar no dia</span><b>${U.brl(Math.max(0, tot - vs))}</b></div>`);
    }
    if (p) p.textContent = "Seu horário está segurado. Pague o sinal por Pix para confirmar.";
    if (zap) zap.hidden = true;
    box.hidden = false; box.innerHTML = `<div class="pix-box"><div class="qr"><div class="sk"></div></div></div>`;
    aberto = a.id;
    carregarSinais().then(() => {
      let s = doId(a.id);
      if (!s) {   // ainda não voltou da busca: usa o que já sabemos
        const v = valorPara(a.preco);
        s = { id: a.id, status: a.status, situacao: "aguardando", valor: v, preco: a.preco, servico_nome: a.servico_nome, data: a.data, hora: a.hora,
          expira_em: new Date(Date.now() + ((cfg && cfg.prazo_min) || 15) * 60e3).toISOString() };
        sinais.push(s);
      }
      desenharPagar(box, s);
    });
    return true;
  }

  /* ---------- Meus horários e Início ---------- */
  async function decorarMeus() {
    const raiz = $("#listaMeus"); if (!raiz || PREVIA) return;
    await carregarSinais();
    if (!cfg) await buscarCfg();
    raiz.querySelectorAll(".meu[data-id]").forEach(el => {
      const s = doId(el.dataset.id); if (!s || el.querySelector(".sinal-l")) return;
      const linha = document.createElement("div"); linha.className = "sinal-l";
      if (s.status === "aguardando_sinal") {
        linha.innerHTML = `<span class="muted">${s.situacao === "avisado" ? "Pagamento do sinal informado: a barbearia está conferindo." : "Sinal de " + U.brl(s.valor) + " por Pix ainda não pago."}</span>
          <div class="acoes"><button class="btn bad" data-cancel="${esc(s.id)}">Cancelar</button><button class="btn prim" data-pagar-sinal="${esc(s.id)}">${s.situacao === "avisado" ? "Ver pagamento" : "Pagar sinal"}</button></div>`;
      } else if (s.situacao === "pago") {
        linha.innerHTML = `<span class="pix-ok">✓ Sinal de ${U.brl(s.valor)} pago</span> <span class="muted">· descontado no dia</span>`;
        const rem = el.querySelector("[data-remarcar]");
        if (rem && C.whatsapp) {     // remarcar com sinal pago é combinado com a barbearia (o sinal vai junto)
          const a = document.createElement("a"); a.className = rem.className; a.style.cssText = "justify-content:center;text-align:center"; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Remarcar no WhatsApp";
          a.href = BB.linkZap(C.whatsapp, `Olá! Preciso remarcar meu horário de ${s.servico_nome}, ${quando(s).toLowerCase()}. Já paguei o sinal de ${U.brl(s.valor)}.`);
          rem.replaceWith(a);
        }
      } else if (s.situacao === "expirado") linha.innerHTML = `<span class="muted">Cancelado: o sinal não foi pago a tempo.</span>`;
      else if (s.situacao === "recusado") linha.innerHTML = `<span class="muted">Cancelado: a barbearia não encontrou o Pix.${C.whatsapp ? ` <a target="_blank" rel="noopener" href="${esc(linkComprovante(s))}">Mandar comprovante</a>` : ""}</span>`;
      else return;
      const ac = el.querySelector(":scope > .acoes");
      if (ac) el.insertBefore(linha, ac); else el.appendChild(linha);
    });
  }
  async function inicio() {
    const box = $("#proximoBox"); if (!box || PREVIA) return;
    await carregarSinais();
    const s = sinais.find(x => x.status === "aguardando_sinal" && x.situacao === "aguardando" && Date.parse(x.expira_em) > Date.now());
    const velho = box.querySelector(".sinal-av"); if (velho) velho.remove();
    if (!s) return;
    const d = document.createElement("div"); d.className = "sinal-av"; d.style.alignItems = "center";
    d.innerHTML = `<div style="flex:1"><b>Falta pagar o sinal</b><br>${esc(s.servico_nome)}, ${quando(s)}. Sem o sinal, o horário volta para a agenda.</div><button class="btn prim" data-pagar-sinal="${esc(s.id)}" style="padding:9px 12px;font-size:13.5px">Pagar ${U.brl(s.valor)}</button>`;
    box.prepend(d);
  }
  // abre o Pix numa folha por cima (vindo de Meus horários ou do Início)
  function abrirFolha(id) {
    const s = doId(id); if (!s) return;
    fecharFolha();
    const f = document.createElement("div"); f.className = "sinal-fundo"; f.id = "sinalFolha";
    f.innerHTML = `<div class="sinal-folha"><div class="topo-f"><b>Pagar sinal</b><button class="btn ghost" data-fechar-sinal aria-label="Fechar">✕</button></div><div data-corpo></div></div>`;
    f.onclick = e => { if (e.target === f || e.target.closest("[data-fechar-sinal]")) fecharFolha(); };
    document.body.appendChild(f);
    aberto = id; desenharPagar(f.querySelector("[data-corpo]"), s);
  }
  function fecharFolha() { const f = $("#sinalFolha"); if (f) { f.remove(); aberto = null; const l = $("#listaMeus"); if (l && !$("#v-meus").hidden) { l.querySelectorAll(".sinal-l").forEach(x => x.remove()); decorarMeus(); } } }
  document.addEventListener("click", e => { const b = e.target.closest("[data-pagar-sinal]"); if (b) abrirFolha(b.dataset.pagarSinal); });

  function toast(t) { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3800); }

  window.EFSinal = { etapa2, aposConfirmar, decorarMeus, inicio, valorPara, get ativo() { return !!cfg; }, recarregar: () => { pedido = null; return buscarCfg(); } };
})();
