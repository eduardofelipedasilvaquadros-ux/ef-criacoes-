/* =========================================================
   Orçamentos de serviços · painel do prestador
   ========================================================= */
window.ORC_PAINEL = function (raiz) {
  "use strict";
  const O = window.ORC, { esc, brl, num, dados } = O, $ = (s, e) => (e || document).querySelector(s);
  let conta = null, orcs = [], clientes = [], filtro = "todos", ed = null, vivo = false, contas = [];
  const CH_ED = "orc-editando";
  const falhou = e => { console.error(e); O.toast(O.erro(e)); };
  const sozinha = html => { raiz.innerHTML = `<div class="sozinha">${html}</div>`; };
  const MARCA = `<div class="marca"><img src="${window.ORC_LOGO || "../../../logo-fenrir.png"}" alt=""><span>Orçamentos<small>Fenrir Digital</small></span></div>`;
  const ico = { lista: "M5 4h14v17l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h6", gente: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7", ajuste: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5", mais: "M12 5v14M5 12h14", volta: "M15 5l-7 7 7 7" };
  const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ico[n]}"/></svg>`;

  /* ---------- entrada ---------- */
  const qs = O.qs, hash0 = new URLSearchParams(location.hash.slice(1));
  let convite = qs.get("convite"), tipoConvite = ["recovery", "magiclink"].includes(qs.get("tipo")) ? qs.get("tipo") : "invite";
  let trocarSenha = ["invite", "recovery"].includes(hash0.get("type")), avisoLink = "";
  if (hash0.get("error_code") || qs.get("error_code")) { avisoLink = "Esse link já foi usado ou venceu. Digite seu e-mail e toque em “Esqueci minha senha” para receber outro."; history.replaceState(null, "", location.pathname); }

  function telaLogin(aviso) {
    O.aplicarVisual("trena");
    sozinha(`<div class="capa" style="--foto:url('${O.foto("obra")}')"></div>${MARCA}<h1>Seu orçamento pronto antes de sair da visita</h1>
      <form id="fl" class="form"><p class="nota" id="lAviso">${esc(aviso || avisoLink || "")}</p>
      <label>E-mail<input id="lEmail" type="email" autocomplete="username" required></label>
      <label>Senha<input id="lSenha" type="password" autocomplete="current-password" required></label>
      <button class="bt">Entrar</button><button type="button" class="bt liso" id="lEsqueci">Esqueci minha senha</button></form>`);
    $("#fl").onsubmit = async e => { e.preventDefault(); const b = $("#fl .bt"); b.disabled = true;
      const { error } = await dados.sb.auth.signInWithPassword({ email: $("#lEmail").value.trim(), password: $("#lSenha").value }); b.disabled = false;
      if (error) $("#lAviso").textContent = error.status === 429 ? "Muitas tentativas. Espere alguns minutos." : error.status >= 400 && error.status < 500 ? "E-mail ou senha não conferem." : O.erro(error); };
    $("#lEsqueci").onclick = async () => { const em = $("#lEmail").value.trim(); if (!em) { $("#lAviso").textContent = "Digite seu e-mail primeiro."; $("#lEmail").focus(); return; }
      const { error } = await dados.sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
      $("#lAviso").textContent = error ? (error.status === 429 ? "Já mandamos um link há pouco. Espere um minuto." : O.erro(error)) : "Se esse e-mail tiver conta, chega um link para criar uma senha nova. Olhe também o spam."; };
  }
  function telaSenha() {
    O.aplicarVisual("trena"); const nova = convite ? tipoConvite === "invite" : hash0.get("type") === "invite";
    sozinha(`${MARCA}<h1>${nova ? "Crie sua senha" : "Escolha uma senha nova"}</h1><form id="fs" class="form"><p class="nota" id="sAviso"></p>
      <label>Senha, com 8 letras ou números no mínimo<input id="s1" type="password" autocomplete="new-password" minlength="8" required></label>
      <label>Repita a senha<input id="s2" type="password" autocomplete="new-password" minlength="8" required></label><button class="bt">Salvar senha</button></form>`);
    $("#fs").onsubmit = async e => { e.preventDefault(); const av = t => $("#sAviso").textContent = t; if ($("#s1").value !== $("#s2").value) return av("As duas senhas estão diferentes.");
      const b = $("#fs .bt"); b.disabled = true;
      // o código do convite só é gasto aqui, no toque: a prévia do WhatsApp não queima o link
      if (convite) { const { error } = await dados.sb.auth.verifyOtp({ token_hash: convite, type: tipoConvite }); if (error) { b.disabled = false; return av("Este convite já foi usado ou venceu. Peça outro para a Fenrir Digital."); } convite = null; }
      const { error } = await dados.sb.auth.updateUser({ password: $("#s1").value }); b.disabled = false;
      if (error) return av(/different|same/i.test(error.message) ? "Escolha uma senha diferente da anterior." : /weak|short|pwned/i.test(error.message) ? "Senha fácil de adivinhar. Escolha outra." : O.erro(error));
      trocarSenha = false; history.replaceState(null, "", location.pathname); O.toast("Senha salva."); entrar(); };
  }
  async function entrar() {
    if (dados.erroConfig) return sozinha(`${MARCA}<h1>Sistema fora do ar</h1><p>${esc(dados.erroConfig)}</p>`);
    if (!O.DEMO) {
      if (convite) return telaSenha();
      const { data } = await dados.sb.auth.getSession(); if (!data.session) return telaLogin(); if (trocarSenha) return telaSenha();
      sozinha(`${MARCA}<p class="nota">Abrindo sua conta…</p>`);
      try { contas = await dados.contas(); } catch (e) { return telaLogin(O.erro(e)); }
      if (!contas.length) { await dados.sb.auth.signOut(); return telaLogin("Esta conta ainda não tem um painel de orçamentos. Fale com a Fenrir Digital."); }
      const quer = qs.get("loja") || localStorage.getItem("orc_conta"), a = contas.find(c => c.id === quer) || (contas.length === 1 && contas[0]);
      if (!a) { sozinha(`${MARCA}<h1>Qual conta?</h1><div class="form">${contas.map(c => `<button class="bt vazado" data-c="${c.id}">${esc(c.nome)}</button>`).join("")}</div>`); raiz.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { localStorage.setItem("orc_conta", b.dataset.c); entrar(); }); return; }
      dados.usar(a.id); localStorage.setItem("orc_conta", a.id);
    }
    try { conta = await dados.conta(); O.aplicarVisual(conta.orc.visual); await recarregar(); } catch (e) { console.error(e); sozinha(`${MARCA}<h1>Não abriu</h1><p>${esc(O.erro(e))}</p><button class="bt" id="dn">Tentar de novo</button>`); $("#dn").onclick = entrar; return; }
    if (!vivo) { vivo = true; const at = () => { if (!document.hidden && conta) recarregar().then(() => { if (!document.getElementById("folha") && !["editar", "novo", "conta", "areas"].includes(rota()[0])) desenhar(true); }).catch(() => { }); };
      dados.aoVivo(at); document.addEventListener("visibilitychange", at); setInterval(at, 30000); }
    if (!(conta.orc.areas || []).length) return telaAreas(true);
    desenhar();
  }
  async function recarregar() { const r = await dados.tudo(); orcs = r.orcs; clientes = r.clientes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")); }

  /* ---------- primeira vez: escolha das áreas ---------- */
  function telaAreas(primeira) {
    const tem = new Set(conta.orc.areas || []);
    raiz.innerHTML = `<div class="sozinha areas">${MARCA}<h1>O que você faz?</h1><p>Marque uma ou mais áreas. Os campos do orçamento seguem o que você marcar.</p>
      <div class="cartoes">${Object.entries(O.AREAS).map(([k, a]) => `<button type="button" class="cartao" data-a="${k}" aria-pressed="${tem.has(k)}" style="--foto:url('${O.foto(k)}')"><b>${a.nome}</b></button>`).join("")}</div>
      <div class="form">${primeira ? `<label>Nome que o cliente vai ver<input id="aNome" maxlength="80" value="${O.DEMO ? "" : esc(conta.nome)}" placeholder="Seu nome ou da sua empresa"></label>
      <label>Seu WhatsApp, com DDD<input id="aZap" type="tel" inputmode="tel" value="${O.DEMO ? "" : esc(O.foneTela(conta.whatsapp))}" placeholder="(42) 90000-0000"></label>` : ""}
      <button class="bt" id="aOk">${primeira ? "Começar" : "Salvar áreas"}</button></div></div>`;
    raiz.querySelectorAll("[data-a]").forEach(b => b.onclick = () => { const k = b.dataset.a; tem.has(k) ? tem.delete(k) : tem.add(k); b.setAttribute("aria-pressed", tem.has(k)); });
    $("#aOk").onclick = async () => {
      if (!tem.size) return O.toast("Marque pelo menos uma área.");
      const p = { orc: Object.assign({}, conta.orc, { areas: Object.keys(O.AREAS).filter(k => tem.has(k)) }) };
      if (primeira) { const n = $("#aNome").value.trim(), z = $("#aZap").value; if (n.length < 2 && !O.DEMO) return O.toast("Escreva o nome que o cliente vai ver.");
        if (O.foneZap(z).length < 12 && !O.DEMO) return O.toast("Confira o WhatsApp, com DDD. É por ele que o cliente avisa você."); if (n.length > 1) p.nome = n; if (O.foneZap(z).length >= 12) p.whatsapp = O.foneZap(z); }
      try { conta = await dados.salvarConta(p); location.hash = primeira ? "#lista" : "#conta"; desenhar(); } catch (e) { falhou(e); }
    };
  }

  /* ---------- caminhos ---------- */
  const rota = () => { const [r, ...x] = location.hash.slice(1).split("-"); return [r || "lista", x.join("-")]; };
  const TELAS = { lista: telaLista, orc: telaOrc, novo: telaEditar, editar: telaEditar, clientes: telaClientes, conta: telaConta, areas: () => telaAreas(false) };
  function desenhar(manter) {
    if (!conta) return; const [r, id] = rota(), y = scrollY; O.fecharFolha();
    if (r !== "novo" && r !== "editar") ed = null;
    (TELAS[r] || telaLista)(id); scrollTo(0, manter ? y : 0);
  }
  addEventListener("hashchange", () => { if (/^#ver-/.test(location.hash)) return; if (conta && (conta.orc.areas || []).length) desenhar(); });
  const moldura = (aba, html, pe) => { raiz.innerHTML = `<main class="tela">${html}</main>${pe || `<nav class="abas"><a href="#lista" ${aba === "lista" ? 'aria-current="page"' : ""}>${svg("lista")}Orçamentos</a><a href="#novo" class="mais" aria-label="Novo orçamento">${svg("mais")}</a><a href="#clientes" ${aba === "clientes" ? 'aria-current="page"' : ""}>${svg("gente")}Clientes</a><a href="#conta" ${aba === "conta" ? 'aria-current="page"' : ""}>${svg("ajuste")}Ajustes</a></nav>`}`; };
  const topo = (t, volta, extra) => `<header class="topo"><a href="${volta}" class="volta" aria-label="Voltar">${svg("volta")}</a><b>${esc(t)}</b>${extra || ""}</header>`;
  const selo = o => `<span class="selo s-${o.status}">${o.status === "enviado" && o.visto_em ? "Cliente já abriu" : O.STATUS[o.status]}</span>`;

  /* ---------- lista ---------- */
  function telaLista() {
    const soma = f => orcs.filter(f).reduce((s, o) => O.r2(s + o.total), 0);
    const esp = soma(o => ["enviado", "mudanca"].includes(o.status)), apr = soma(o => o.status === "aprovado"), a = conta.orc.areas[0];
    const F = [["todos", "Todos", () => true], ["mudanca", "Pediu mudança", o => o.status === "mudanca"], ["enviado", "Esperando", o => o.status === "enviado"], ["aprovado", "Aprovados", o => o.status === "aprovado"], ["rascunho", "Rascunhos", o => o.status === "rascunho"], ["fim", "Encerrados", o => ["concluido", "recusado"].includes(o.status)]]
      .map(f => [...f, orcs.filter(f[2]).length]).filter(f => f[0] === "todos" || f[3]);
    if (!F.some(f => f[0] === filtro)) filtro = "todos";
    const ord = { mudanca: 0 }, l = orcs.filter(F.find(f => f[0] === filtro)[2]).sort((x, y) => (ord[x.status] ?? 1) - (ord[y.status] ?? 1));
    moldura("lista", `<header class="abre" style="--foto:url('${O.foto(a)}')"><div class="quem">${conta.logo_url ? `<img src="${esc(conta.logo_url)}" alt="">` : ""}<span>${esc(conta.nome)}</span></div>
      ${orcs.length ? `<div class="medida"><small>Esperando resposta</small><strong>${brl(esp)}</strong></div>${O.trena([{ nome: "Aprovado", v: apr, c: "cheio" }, { nome: "Esperando resposta", v: esp, c: "ponto" }])}
      <div class="legenda"><span><i class="cheio"></i>Aprovado ${brl(apr)}</span><span><i class="ponto"></i>Esperando</span></div>` : ""}</header>
      ${O.DEMO ? `<p class="faixa">Demonstração: nomes e valores são de exemplo.</p>` : ""}
      ${orcs.length ? `<div class="fichas" role="group" aria-label="Filtrar">${F.map(f => `<button data-f="${f[0]}" aria-pressed="${f[0] === filtro}">${f[1]} <i>${f[3]}</i></button>`).join("")}</div>
      <ul class="lista">${l.map(o => `<li><a href="#orc-${o.id}"><span class="l1"><b>${esc(o.titulo)}</b><b class="v">${brl(o.total)}</b></span><span class="l2"><span>${esc(o.cliente_nome || "Sem cliente")}</span>${selo(o)}</span>${o.status === "mudanca" ? `<q>${esc(o.mensagem_cliente)}</q>` : ""}</a></li>`).join("")}</ul>`
        : `<div class="vazio"><h2>Nenhum orçamento ainda</h2><p>Monte o primeiro em poucos toques e mande o link para o cliente.</p><a class="bt" href="#novo">Fazer orçamento</a></div>`}`);
    raiz.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { filtro = b.dataset.f; const x = $(".fichas").scrollLeft; telaLista(); $(".fichas").scrollLeft = x; });
  }

  /* ---------- um orçamento ---------- */
  const textoEnvio = o => `Olá${o.cliente_nome ? ", " + o.cliente_nome.split(" ")[0] : ""}! Aqui é ${conta.nome}. ${o.versao > 1 ? "Ajustei o orçamento" : "Segue o orçamento"} "${o.titulo}": ${brl(o.total)}. Você pode ver tudo e responder por aqui: ${O.linkCliente(o)}`;
  const ACAO = { enviou: "Liberado para o cliente", alterou: "Mudado por você", aprovou: "Aprovado", mudanca: "Pediu mudança", recusou: "Não aprovou", concluiu: "Serviço concluído" };
  const linhasGrupos = o => O.grupos(o.itens).map(g => `<section class="grupo"><h3><span>${esc(g.nome)}</span><b>${brl(g.total)}</b></h3>${g.itens.map(i => `<div class="item"><span>${esc(i.descricao)}<small>${esc(O.medida(i.qtd, i.unidade))} × ${brl(i.valor)} · ${i.tipo === "material" ? "material" : "mão de obra"}</small></span><b>${brl(O.totalItem(i))}</b></div>`).join("")}</section>`).join("");
  async function telaOrc(id) {
    const o = orcs.find(x => x.id === id); if (!o) { location.hash = "#lista"; return; }
    const resp = o.status === "mudanca" || o.status === "recusado";
    moldura("lista", `${topo("Orçamento " + o.numero, "#lista", selo(o))}
      <div class="cabeca"><h1>${esc(o.titulo)}</h1><p>${esc(o.cliente_nome || "Sem cliente")}${o.endereco ? " · " + esc(o.endereco) : ""}</p><strong class="grande">${brl(o.total)}</strong>
      ${O.trena([{ nome: "Mão de obra", v: o.total_mao, c: "cheio" }, { nome: "Material", v: o.total_material, c: "ponto" }])}
      <div class="legenda"><span><i class="cheio"></i>Mão de obra ${brl(o.total_mao)}</span><span><i class="ponto"></i>Material ${brl(o.total_material)}</span></div></div>
      ${resp ? `<div class="recado"><small>${esc(o.respondido_por)} ${o.status === "mudanca" ? "pediu mudança" : "não aprovou"} ${O.quando(o.respondido_em)}</small><p>${esc(o.mensagem_cliente || "Sem mensagem.")}</p></div>` : ""}
      ${o.status === "aprovado" ? `<div class="recado bom"><small>${O.quando(o.respondido_em)}</small><p>${esc(o.respondido_por)} aprovou ${brl(o.total)}.</p></div>` : ""}
      ${o.status === "enviado" ? `<p class="nota">${o.visto_em ? "O cliente abriu " + O.quando(o.visto_em) + "." : "O cliente ainda não abriu o link."}${o.validade ? " Vale até " + O.dataTela(o.validade) + (o.validade < O.isoHoje() ? ", já venceu." : ".") : ""}</p>` : ""}
      <div class="acoes">${{ rascunho: `<button class="bt" data-x="mandar">Mandar para o cliente</button><a class="bt vazado" href="#editar-${o.id}">Editar</a>`,
        enviado: `<button class="bt" data-x="mandar">Mandar o link de novo</button><a class="bt vazado" href="#editar-${o.id}">Editar</a>`,
        mudanca: `<a class="bt" href="#editar-${o.id}">Ajustar o orçamento</a>`, recusado: `<a class="bt" href="#editar-${o.id}">Refazer a proposta</a>`,
        aprovado: `<button class="bt" data-x="concluido">Marcar serviço concluído</button><a class="bt vazado" href="#editar-${o.id}">Editar</a>`, concluido: `<button class="bt vazado" data-x="reabrir">Voltar para aprovado</button>` }[o.status]}
      <button class="bt liso" data-x="ver">Ver como cliente</button><button class="bt liso" data-x="duplicar">Duplicar</button>${o.status === "rascunho" ? `<button class="bt liso" data-x="apagar">Apagar rascunho</button>` : ""}</div>
      ${linhasGrupos(o)}${o.desconto ? `<div class="item soma"><span>Desconto</span><b>− ${brl(o.desconto)}</b></div>` : ""}<div class="item soma total"><span>Total</span><b>${brl(o.total)}</b></div>
      ${[["Prazo", o.prazo], ["Pagamento", o.pagamento], ["Recado para o cliente", o.obs], ["Só você vê", o.obs_interna]].filter(x => x[1]).map(x => `<div class="cond"><small>${x[0]}</small><p>${esc(x[1])}</p></div>`).join("")}
      <section class="hist" id="hist"></section>`);
    const X = {
      mandar: async () => { try { const n = o.status === "rascunho" ? await dados.mudarStatus(o.id, "enviado") : o; await recarregar(); folhaMandar(n); } catch (e) { falhou(e); } },
      concluido: () => mudar(o.id, "concluido", "Serviço concluído."), reabrir: () => mudar(o.id, "aprovado", "Voltou para aprovado."),
      ver: () => { if (window.ORC_UMA_PAGINA) { sessionStorage.setItem("orc-meu", "1"); location.hash = "#ver-" + o.link_token; } else window.open(O.linkCliente(o) + (O.DEMO ? "&meu=1" : ""), "_blank"); },
      duplicar: () => { ed = novo({ titulo: o.titulo, itens: o.itens.map(i => Object.assign({}, i, { id: O.uid() })), desconto: o.desconto, prazo: o.prazo, pagamento: o.pagamento, obs: o.obs }); location.hash = "#novo"; },
      apagar: () => { O.folha(`<h2>Apagar este rascunho?</h2><p>O cliente ainda não viu. Não dá para recuperar depois.</p><button class="bt" id="apg">Apagar</button><button class="bt liso" data-fechar>Manter</button>`); $("#apg").onclick = async () => { try { await dados.apagar(o.id); await recarregar(); O.fecharFolha(); location.hash = "#lista"; } catch (e) { falhou(e); } }; }
    };
    raiz.querySelectorAll("[data-x]").forEach(b => b.onclick = async () => { b.disabled = true; await X[b.dataset.x](); b.disabled = false; });
    try { const h = await dados.historico(id), s = $("#hist"); if (s && h.length) s.innerHTML = `<h2>O que aconteceu</h2><ol>${h.slice().reverse().map(x => `<li><b>${ACAO[x.acao]}${x.nome ? " por " + esc(x.nome) : ""}</b><small>${O.quando(x.criado_em)} · ${brl(x.total)}${x.versao > 1 ? " · versão " + x.versao : ""}</small>${x.mensagem ? `<q>${esc(x.mensagem)}</q>` : ""}</li>`).join("")}</ol>`; } catch (e) { console.warn(e); }
  }
  async function mudar(id, s, msg) { try { await dados.mudarStatus(id, s); await recarregar(); O.toast(msg); desenhar(true); } catch (e) { falhou(e); } }
  function folhaMandar(o) {
    const semFone = O.foneZap(o.cliente_telefone).length < 12;
    O.folha(`<h2>Pronto para mandar</h2><p>${brl(o.total)} para ${esc(o.cliente_nome || "seu cliente")}. Pelo link o cliente aprova ou pede mudança, sem instalar nada.</p>
      <a class="bt zap" target="_blank" rel="noopener" href="${esc(O.linkZap(o.cliente_telefone, textoEnvio(o)))}">Mandar pelo WhatsApp</a>${semFone ? `<p class="nota">Este cliente está sem WhatsApp no cadastro. Você escolhe a conversa na hora.</p>` : ""}
      <button class="bt vazado" id="cpl">Copiar o link</button>${O.DEMO ? `<button class="bt vazado" id="abC">Abrir como cliente</button><p class="nota">Na demonstração o link só abre neste aparelho.</p>` : ""}<button class="bt liso" data-fechar>Fechar</button>`, () => { if (rota()[0] === "orc" && rota()[1] === o.id) desenhar(true); });
    $("#cpl").onclick = () => O.copiar(O.linkCliente(o)); if ($("#abC")) $("#abC").onclick = () => { O.fecharFolha(); if (window.ORC_UMA_PAGINA) location.hash = "#ver-" + o.link_token; else window.open(O.linkCliente(o), "_blank"); };
  }

  /* ---------- montar o orçamento ---------- */
  const novo = x => Object.assign({ id: null, cliente_id: null, cliente_nome: "", cliente_telefone: "", endereco: "", titulo: "", itens: [], desconto: 0, validade: O.isoHoje(15), prazo: conta.orc.prazo || "", pagamento: conta.orc.pagamento || "", obs: "", obs_interna: "", area: conta.orc.areas[0], etapa: "" }, x);
  const guardarEd = () => { try { localStorage.setItem(CH_ED, JSON.stringify({ c: conta.id, ed })); } catch (e) { } };
  const largarEd = () => { ed = null; try { localStorage.removeItem(CH_ED); } catch (e) { } };
  function telaEditar(id) {
    if (!ed || (id && ed.id !== id)) {
      let g = null; try { const x = JSON.parse(localStorage.getItem(CH_ED)); if (x && x.c === conta.id && (x.ed.id || "") === (id || "")) g = x.ed; } catch (e) { }
      if (id) { const o = orcs.find(x => x.id === id); if (!o || o.status === "concluido") { location.hash = "#lista"; return; }
        ed = g && g.base && g.base.versao === o.versao && g.base.status === o.status ? g : Object.assign(novo(), JSON.parse(JSON.stringify(o)), { base: { versao: o.versao, status: o.status }, area: o.areas[0] || conta.orc.areas[0], etapa: (o.itens.find(i => i.etapa) || {}).etapa || "" }); }
      else { ed = g || novo(); }
      if (g && (g.itens.length || g.titulo)) O.toast("Continuando de onde você parou.");
    }
    const volta = id ? "#orc-" + id : "#lista", antiga = id && ed.base.status !== "rascunho";
    const areas = [...new Set([...conta.orc.areas, ...ed.itens.map(i => i.area)])];
    moldura("", `${topo(id ? "Editar orçamento " + ed.numero : "Novo orçamento", volta)}
      ${antiga ? `<p class="faixa">${ed.base.status === "aprovado" ? "Este orçamento já foi aprovado. Se você mudar algo, o cliente precisa aprovar de novo." : "Se você mudar algo, o cliente recebe a versão nova no mesmo link."}</p>` : ""}
      ${ed.base && ed.base.status === "mudanca" ? `<div class="recado"><small>${esc(ed.respondido_por)} pediu</small><p>${esc(ed.mensagem_cliente)}</p></div>` : ""}
      <section class="bloco"><h2>Para quem</h2><button type="button" class="escolha" id="eCli"></button>
        <label>Serviço<input id="eTit" maxlength="120" value="${esc(ed.titulo)}" placeholder="Ex.: Pintura da sala"></label>
        <label>Endereço do serviço<input id="eEnd" maxlength="200" value="${esc(ed.endereco)}"></label></section>
      <section class="bloco"><h2>Itens</h2>${areas.length > 1 ? `<div class="fichas" role="group" aria-label="Área" id="eAreas">${areas.map(a => `<button type="button" data-a="${a}">${O.AREAS[a].nome}</button>`).join("")}</div>` : ""}
        <div id="eCampos"></div><div id="eItens"></div></section>
      <section class="bloco"><h2>Condições</h2><div class="dupla"><label>Desconto em R$<input id="eDes" inputmode="decimal" value="${ed.desconto ? num(ed.desconto) : ""}" placeholder="0"></label><label>Vale até<input id="eVal" type="date" value="${esc(ed.validade || "")}"></label></div>
        <label>Prazo do serviço<input id="ePra" maxlength="120" value="${esc(ed.prazo)}" placeholder="Ex.: 3 dias depois de aprovado"></label>
        <label>Pagamento<input id="ePag" maxlength="300" value="${esc(ed.pagamento)}" placeholder="Ex.: metade no início, metade na entrega"></label>
        <label>Recado para o cliente<textarea id="eObs" rows="2" maxlength="1000">${esc(ed.obs)}</textarea></label>
        <label>Anotação só sua<textarea id="eInt" rows="2" maxlength="1000">${esc(ed.obs_interna)}</textarea></label></section>`,
      `<footer class="pe"><div id="ePe"></div><div class="dupla"><button class="bt vazado" id="eSalvar">Salvar</button><button class="bt" id="eMandar">Salvar e mandar</button></div></footer>`);
    const liga = (s, k, f) => $(s).oninput = e => { ed[k] = f ? f(e.target.value) : e.target.value; guardarEd(); if (k === "desconto") pe(); };
    liga("#eTit", "titulo"); liga("#eEnd", "endereco"); liga("#ePra", "prazo"); liga("#ePag", "pagamento"); liga("#eObs", "obs"); liga("#eInt", "obs_interna"); liga("#eVal", "validade", v => v || null); liga("#eDes", "desconto", v => { const n = O.lerNum(v); return n > 0 ? O.r2(n) : 0; });
    $("#eCli").onclick = () => folhaClientes(c => { Object.assign(ed, { cliente_id: c.id, cliente_nome: c.nome, cliente_telefone: c.telefone || "" }); if (c.endereco && !ed.endereco.trim()) { ed.endereco = c.endereco; $("#eEnd").value = c.endereco; } guardarEd(); pinta(); });
    if ($("#eAreas")) $("#eAreas").onclick = e => { const b = e.target.closest("[data-a]"); if (b) { ed.area = b.dataset.a; guardarEd(); pinta(); } };
    $("#eSalvar").onclick = () => salvar(false); $("#eMandar").onclick = () => salvar(true);
    pinta();
  }
  const precoDe = (area, desc) => (conta.orc.precos || []).find(p => p.area === area && p.descricao.toLowerCase() === desc.toLowerCase());
  function pinta() {
    $("#eCli").innerHTML = ed.cliente_nome ? `<span><b>${esc(ed.cliente_nome)}</b><small>${esc(O.foneTela(ed.cliente_telefone) || "Sem WhatsApp")}</small></span><i>Trocar</i>` : `<span><b>Escolher cliente</b><small>Da sua lista ou um novo</small></span><i>Abrir</i>`;
    raiz.querySelectorAll("#eAreas [data-a]").forEach(b => b.setAttribute("aria-pressed", b.dataset.a === ed.area));
    const a = ed.area, meus = (conta.orc.precos || []).filter(p => p.area === a && !O.CATALOGO[a].some(c => c[0].toLowerCase() === p.descricao.toLowerCase()));
    const etapas = [...new Set([...ed.itens.filter(i => i.etapa).map(i => i.etapa), ...(ed.etapa ? [ed.etapa] : [])])];
    $("#eCampos").innerHTML = (a === "obra" ? `<div class="etapas"><h3>Etapa</h3><div class="fichas">${[...new Set([...etapas, ...O.ETAPAS])].map(e => `<button type="button" data-et="${esc(e)}" aria-pressed="${e === ed.etapa}">${esc(e)}</button>`).join("")}<button type="button" data-et="+">+ outra</button></div>${ed.etapa ? "" : `<p class="nota">Escolha a etapa. Material e mão de obra ficam somados dentro dela.</p>`}</div>` : "")
      + (a === "pintura" ? `<button type="button" class="escolha" id="eM2"><span><b>Calcular pela parede</b><small>Metragem, demãos e litros de tinta</small></span><i>Abrir</i></button>` : "")
      + (a === "obra" && !ed.etapa ? "" : `<h3>${a === "obra" ? "O que entra em " + esc(ed.etapa) : "Toque para pôr no orçamento"}</h3><div class="fichas solta">${[...meus.map(p => [p.descricao, p.tipo, p.unidade]), ...O.CATALOGO[a]].map((c, n) => { const p = precoDe(a, c[0]); return `<button type="button" data-cat="${n}" class="${c[1] === "material" ? "mat" : ""}">${esc(c[0])}${p ? ` <i>${brl(p.valor)}</i>` : ""}</button>`; }).join("")}<button type="button" data-cat="+">+ outro item</button></div>`);
    const cat = [...meus.map(p => [p.descricao, p.tipo, p.unidade]), ...O.CATALOGO[a]];
    $("#eCampos").onclick = e => { const b = e.target.closest("button"); if (!b) return;
      if (b.id === "eM2") return folhaPintura();
      if (b.dataset.et === "+") return folhaEtapa(); if (b.dataset.et) { ed.etapa = b.dataset.et; guardarEd(); return pinta(); }
      if (b.dataset.cat === "+") return folhaItem({ area: a, etapa: a === "obra" ? ed.etapa : "", tipo: "mao", descricao: "", unidade: "un", qtd: 1, valor: null });
      if (b.dataset.cat) { const c = cat[+b.dataset.cat], p = precoDe(a, c[0]); folhaItem({ area: a, etapa: a === "obra" ? ed.etapa : "", tipo: p ? p.tipo : c[1], descricao: c[0], unidade: p ? p.unidade : c[2], qtd: 1, valor: p ? p.valor : null }); } };
    $("#eItens").innerHTML = ed.itens.length ? O.grupos(ed.itens).map(g => `<section class="grupo"><h3><span>${esc(g.nome)}</span><b>${brl(g.total)}</b></h3>${g.area === "obra" ? `<p class="sub">Mão de obra ${brl(g.mao)} · Material ${brl(g.material)}</p>` : ""}${g.itens.map(i => `<button type="button" class="item" data-i="${i.n}"><span>${esc(i.descricao)}<small>${esc(O.medida(i.qtd, i.unidade))} × ${brl(i.valor)}${g.area === "obra" ? "" : i.tipo === "material" ? " · material" : " · mão de obra"}</small></span><b>${brl(O.totalItem(i))}</b></button>`).join("")}</section>`).join("") : `<p class="nota">Nenhum item ainda.</p>`;
    $("#eItens").onclick = e => { const b = e.target.closest("[data-i]"); if (b) folhaItem(ed.itens[+b.dataset.i], +b.dataset.i); };
    pe();
  }
  function pe() { const c = O.contas(ed.itens, ed.desconto); const era = [...document.querySelectorAll("#ePe .fita i")].map(x => x.style.flexGrow); $("#ePe").innerHTML = `<div class="soma"><span>Total${c.desconto ? ` <small>já com desconto de ${brl(c.desconto)}</small>` : ""}</span><strong>${brl(c.total)}</strong></div>${O.trena([{ nome: "Mão de obra", v: c.mao, c: "cheio" }, { nome: "Material", v: c.material, c: "ponto" }])}`;
    // a fita anda do tamanho antigo para o novo
    if (era.length) document.querySelectorAll("#ePe .fita i").forEach((x, n) => { const v = x.style.flexGrow; x.style.flexGrow = era[n] || 0; x.offsetWidth; x.style.flexGrow = v; }); }

  function folhaItem(i, n) {
    const editando = n != null; let tipo = i.tipo;
    O.folha(`<h2>${editando ? "Editar item" : i.etapa ? esc(i.etapa) : esc(O.AREAS[i.area].nome)}</h2><form id="fi" class="form">
      <div class="troca" role="group" aria-label="Tipo"><button type="button" data-t="mao">Mão de obra</button><button type="button" data-t="material">Material</button></div>
      <label>O que é<input id="iD" maxlength="160" required value="${esc(i.descricao)}"></label>
      <div class="dupla"><label>Quantidade<input id="iQ" inputmode="decimal" required value="${num(i.qtd)}"></label><label>Medida<select id="iU">${[...new Set([...O.UNIDADES, i.unidade || "un"])].map(u => `<option value="${esc(u)}" ${u === i.unidade ? "selected" : ""}>${u === "vb" ? "valor fechado" : esc(u)}</option>`).join("")}</select></label></div>
      <label><span id="iVl"></span><input id="iV" inputmode="decimal" required value="${i.valor == null ? "" : i.valor.toFixed(2).replace(".", ",")}" placeholder="0,00"></label>
      <label class="marca-op"><input type="checkbox" id="iL" checked><span>Lembrar este preço na próxima vez</span></label>
      <div class="soma"><span>Neste item</span><strong id="iT"></strong></div>
      <button class="bt">${editando ? "Salvar item" : "Pôr no orçamento"}</button>${editando ? `<button type="button" class="bt liso" id="iX">Tirar do orçamento</button>` : ""}</form>`);
    const f = $("#fi"), conta1 = () => { const q = O.lerNum($("#iQ").value), v = O.lerNum($("#iV").value); $("#iT").textContent = brl(q > 0 && v >= 0 ? O.vezes(q, O.r2(v)) : 0); const u = $("#iU").value; $("#iVl").textContent = u === "vb" ? "Preço em R$" : "Preço por " + u + ", em R$"; f.querySelectorAll("[data-t]").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === tipo)); };
    f.oninput = conta1; f.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { tipo = b.dataset.t; conta1(); }); conta1();
    if (!editando) setTimeout(() => { const c = i.descricao ? $(i.valor == null ? "#iV" : "#iQ") : $("#iD"); if (c) { c.focus(); c.select(); } }, 60);
    f.onsubmit = e => { e.preventDefault(); const q = O.lerNum($("#iQ").value), v = O.r2(O.lerNum($("#iV").value)), d = $("#iD").value.trim();
      if (!d) return O.toast("Escreva o que é."); if (!(q > 0 && q <= 100000)) return O.toast("Confira a quantidade."); if (!(v >= 0 && v <= 1000000)) return O.toast("Confira o preço.");
      const x = Object.assign({ id: O.uid() }, i, { tipo, descricao: d, unidade: $("#iU").value, qtd: Math.round(q * 1000) / 1000, valor: v });
      if (editando) ed.itens[n] = x; else ed.itens.push(x);
      if ($("#iL").checked && v > 0 && x.unidade !== "vb") lembrar(x);
      guardarEd(); O.fecharFolha(); pinta(); };
    if (editando) $("#iX").onclick = () => { ed.itens.splice(n, 1); guardarEd(); O.fecharFolha(); pinta(); };
  }
  function lembrar(x) {
    const p = (conta.orc.precos || []).filter(y => !(y.area === x.area && y.descricao.toLowerCase() === x.descricao.toLowerCase())); p.unshift({ area: x.area, tipo: x.tipo, descricao: x.descricao, unidade: x.unidade, valor: x.valor });
    conta.orc = Object.assign({}, conta.orc, { precos: p.slice(0, 200) }); dados.salvarConta({ orc: conta.orc }).catch(e => console.warn(e));
  }
  function folhaEtapa() { O.folha(`<h2>Outra etapa</h2><form id="ft" class="form"><label>Nome da etapa<input id="tN" maxlength="60" required></label><button class="bt">Usar esta etapa</button></form>`); setTimeout(() => $("#tN") && $("#tN").focus(), 60); $("#ft").onsubmit = e => { e.preventDefault(); const t = $("#tN").value.trim(); if (!t) return; ed.etapa = t; guardarEd(); O.fecharFolha(); pinta(); }; }
  // pintura: o preço por m² já vale para o serviço pronto. As demãos só entram na conta da tinta.
  function folhaPintura() {
    const pp = precoDe("pintura", "Pintura de parede"), pt = precoDe("pintura", "Tinta");
    O.folha(`<h2>Calcular pela parede</h2><form id="fp" class="form"><div class="dupla"><label>Área em m²<input id="pA" inputmode="decimal" required placeholder="0"></label><label>Demãos<input id="pD" inputmode="numeric" value="2"></label></div>
      <details><summary>Não sei a área: medir as paredes</summary><div class="dupla"><label>Soma das larguras, em m<input id="pL" inputmode="decimal"></label><label>Altura, em m<input id="pH" inputmode="decimal"></label></div><label>Portas e janelas para descontar, em m²<input id="pJ" inputmode="decimal" placeholder="0"></label></details>
      <label>Seu preço por m² pronto, em R$<input id="pV" inputmode="decimal" value="${pp ? num(pp.valor) : ""}" placeholder="0,00"></label>
      <div class="dupla"><label>1 litro rende, em m² por demão<input id="pR" inputmode="decimal" value="10"></label><label>Preço do litro, em R$<input id="pT" inputmode="decimal" value="${pt ? num(pt.valor) : ""}" placeholder="0,00"></label></div>
      <p class="nota">O rendimento muda de tinta para tinta: confira na lata. Se o cliente compra a tinta, deixe o preço do litro vazio.</p>
      <div class="soma"><span id="pLit"></span><strong id="pTot"></strong></div><button class="bt">Pôr no orçamento</button></form>`);
    const n = s => { const x = O.lerNum($(s).value); return x > 0 ? x : 0; }, c = () => { const a = n("#pA"), l = a && n("#pR") ? Math.ceil(a * (n("#pD") || 1) / n("#pR")) : 0; return { a, l, v: O.r2(n("#pV")), t: O.r2(n("#pT")) }; };
    const f = $("#fp"), pi = e => { if (e && ["pL", "pH", "pJ"].includes(e.target.id)) { const a = O.r2(n("#pL") * n("#pH") - n("#pJ")); $("#pA").value = a > 0 ? num(a) : ""; } const x = c(); $("#pLit").textContent = `Tinta: ${x.l} L`; $("#pTot").textContent = brl(O.r2(O.vezes(x.a, x.v) + O.vezes(x.l, x.t))); };
    f.oninput = pi; pi();
    f.onsubmit = e => { e.preventDefault(); const x = c(); if (!x.a) return O.toast("Informe a área em m²."); if (!x.v) return O.toast("Informe o seu preço por m².");
      const it = [{ id: O.uid(), area: "pintura", etapa: "", tipo: "mao", descricao: "Pintura de parede", unidade: "m²", qtd: x.a, valor: x.v }]; if (x.l && x.t) it.push({ id: O.uid(), area: "pintura", etapa: "", tipo: "material", descricao: "Tinta", unidade: "L", qtd: x.l, valor: x.t });
      it.forEach(i => { ed.itens.push(i); lembrar(i); }); guardarEd(); O.fecharFolha(); pinta(); };
  }
  let salvando = false;
  async function salvar(mandar) {
    if (salvando) return; const t = ed.titulo.trim();
    if (!t || t.length < 2) { O.toast("Escreva qual é o serviço."); $("#eTit").focus(); return; }
    if (mandar && !ed.cliente_nome) { O.toast("Escolha o cliente antes de mandar."); $("#eCli").scrollIntoView({ block: "center" }); return; }
    if (mandar && O.contas(ed.itens, ed.desconto).total <= 0) return O.toast(ed.itens.length ? "O total está zerado. Confira os preços." : "Ponha pelo menos um item.");
    if (mandar && ed.validade && ed.validade < O.isoHoje()) { O.toast("A validade já passou. Escolha outra data."); $("#eVal").focus(); return; }
    salvando = true; $("#eSalvar").disabled = $("#eMandar").disabled = true;
    try {
      let o = await dados.salvarOrc(Object.assign({}, ed, { titulo: t, area: undefined, etapa: undefined }), ed.base);
      if (mandar && o.status === "rascunho") o = await dados.mudarStatus(o.id, "enviado");
      largarEd(); await recarregar(); history.replaceState(null, "", "#orc-" + o.id); desenhar(); if (mandar) folhaMandar(o); else O.toast(o.status === "rascunho" ? "Rascunho salvo." : "Salvo.");
    } catch (e) { falhou(e); if (/RESPONDEU_ANTES/.test(e.message)) { const id = ed.id; largarEd(); await recarregar(); location.hash = "#orc-" + id; } }
    finally { salvando = false; ["#eSalvar", "#eMandar"].forEach(s => { if ($(s)) $(s).disabled = false; }); }
  }

  /* ---------- clientes ---------- */
  const formCliente = (c, txt) => `<form id="fc" class="form"><label>Nome<input id="cN" maxlength="100" required value="${esc(c.nome || "")}"></label><label>WhatsApp, com DDD<input id="cT" type="tel" inputmode="tel" value="${esc(O.foneTela(c.telefone))}"></label><label>Endereço<input id="cE" maxlength="200" value="${esc(c.endereco || "")}"></label><button class="bt">${txt}</button></form>`;
  function ligaCliente(c, depois) { $("#fc").onsubmit = async e => { e.preventDefault(); const nome = $("#cN").value.trim(), t = O.foneZap($("#cT").value); if (nome.length < 2) return O.toast("Escreva o nome do cliente."); if (t && t.length < 12) return O.toast("Confira o WhatsApp, com DDD.");
    const b = $("#fc .bt"); b.disabled = true; try { const x = await dados.salvarCliente({ id: c.id, nome, telefone: t, endereco: $("#cE").value.trim() }); await recarregar(); O.fecharFolha(); depois(x); } catch (er) { falhou(er); b.disabled = false; } }; }
  function folhaClientes(escolheu) {
    if (!clientes.length) { O.folha(`<h2>Novo cliente</h2>${formCliente({}, "Usar este cliente")}`); ligaCliente({}, escolheu); return; }
    O.folha(`<h2>Quem é o cliente?</h2>${clientes.length > 7 ? `<label>Procurar<input id="cB" type="search"></label>` : ""}<div class="lista-cli" id="cL"></div><button class="bt vazado" id="cNovo">Novo cliente</button>`);
    const p = () => { const b = ($("#cB") ? $("#cB").value : "").toLowerCase(); $("#cL").innerHTML = clientes.filter(c => c.nome.toLowerCase().includes(b)).map(c => `<button class="escolha" data-c="${c.id}"><span><b>${esc(c.nome)}</b><small>${esc(O.foneTela(c.telefone) || c.endereco || "Sem WhatsApp")}</small></span></button>`).join("") || `<p class="nota">Ninguém com esse nome.</p>`; };
    p(); if ($("#cB")) $("#cB").oninput = p; $("#cL").onclick = e => { const b = e.target.closest("[data-c]"); if (b) { const c = clientes.find(x => x.id === b.dataset.c); O.fecharFolha(); escolheu(c); } };
    $("#cNovo").onclick = () => { O.folha(`<h2>Novo cliente</h2>${formCliente({}, "Usar este cliente")}`); ligaCliente({}, escolheu); };
  }
  function telaClientes() {
    moldura("clientes", `<header class="simples"><h1>Clientes</h1><button class="bt mini" id="nC">Novo cliente</button></header>${clientes.length ? `<ul class="lista">${clientes.map(c => { const m = orcs.filter(o => o.cliente_id === c.id); return `<li><button data-c="${c.id}"><span class="l1"><b>${esc(c.nome)}</b></span><span class="l2"><span>${esc(O.foneTela(c.telefone) || "Sem WhatsApp")}</span><span>${m.length ? m.length + (m.length > 1 ? " orçamentos" : " orçamento") : ""}</span></span></button></li>`; }).join("")}</ul>` : `<div class="vazio"><h2>Nenhum cliente ainda</h2><p>Você também pode cadastrar na hora de montar o orçamento.</p></div>`}`);
    $("#nC").onclick = () => { O.folha(`<h2>Novo cliente</h2>${formCliente({}, "Salvar cliente")}`); ligaCliente({}, () => telaClientes()); };
    raiz.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { const c = clientes.find(x => x.id === b.dataset.c), m = orcs.filter(o => o.cliente_id === c.id);
      O.folha(`<h2>${esc(c.nome)}</h2><button class="bt" id="cO">Fazer orçamento</button>${m.map(o => `<a class="escolha" href="#orc-${o.id}"><span><b>${esc(o.titulo)}</b><small>${O.STATUS[o.status]}</small></span><i>${brl(o.total)}</i></a>`).join("")}<h3>Cadastro</h3>${formCliente(c, "Salvar cadastro")}`);
      ligaCliente(c, () => { O.toast("Cadastro salvo."); telaClientes(); }); $("#cO").onclick = () => { ed = novo({ cliente_id: c.id, cliente_nome: c.nome, cliente_telefone: c.telefone, endereco: c.endereco }); location.hash = "#novo"; }; });
  }

  /* ---------- ajustes ---------- */
  function telaConta() {
    const p = conta.orc.precos || [];
    moldura("conta", `<header class="simples"><h1>Ajustes</h1></header>
      <section class="bloco"><h2>O que o cliente vê</h2><form id="fa" class="form"><label>Seu nome ou da empresa<input id="kN" maxlength="80" value="${esc(conta.nome)}"></label><label>WhatsApp que recebe os avisos<input id="kZ" type="tel" inputmode="tel" value="${esc(O.foneTela(conta.whatsapp))}"></label><label>Cidade<input id="kC" maxlength="80" value="${esc(conta.cidade || "")}"></label>
      <label>Pagamento que já vem escrito<input id="kP" maxlength="300" value="${esc(conta.orc.pagamento || "")}"></label><label>Prazo que já vem escrito<input id="kR" maxlength="120" value="${esc(conta.orc.prazo || "")}"></label><button class="bt">Salvar</button></form></section>
      <section class="bloco"><h2>Suas áreas</h2><a class="escolha" href="#areas"><span><b>${conta.orc.areas.map(a => O.AREAS[a].nome).join(", ")}</b><small>Pode ter mais de uma</small></span><i>Mudar</i></a></section>
      <section class="bloco"><h2>Visual</h2><div class="troca tres" role="group" aria-label="Visual">${Object.entries(O.VISUAIS).map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${k === (conta.orc.visual || "trena")}">${n}</button>`).join("")}</div><p class="nota">Vale para o seu painel e para a página que o cliente abre.</p></section>
      <section class="bloco"><h2>Preços lembrados</h2>${p.length ? p.map((x, n) => `<div class="item"><span>${esc(x.descricao)}<small>${O.AREAS[x.area].nome} · por ${esc(x.unidade)}</small></span><b>${brl(x.valor)}</b><button class="tira" data-p="${n}" aria-label="Esquecer o preço de ${esc(x.descricao)}">×</button></div>`).join("") : `<p class="nota">Quando você põe um preço num item, ele fica guardado aqui para o próximo orçamento.</p>`}</section>
      ${O.DEMO ? `<button class="bt liso" id="kRec">Recomeçar a demonstração</button>` : `${contas.length > 1 ? `<button class="bt liso" id="kTro">Trocar de conta</button>` : ""}<button class="bt liso" id="kSair">Sair</button>`}<p class="rodape">Sistema desenvolvido por Fenrir Digital</p>`);
    $("#fa").onsubmit = async e => { e.preventDefault(); const z = O.foneZap($("#kZ").value), n = $("#kN").value.trim(); if (n.length < 2) return O.toast("Escreva o nome."); if (z.length < 12) return O.toast("Confira o WhatsApp, com DDD.");
      try { conta = await dados.salvarConta({ nome: n, whatsapp: z, cidade: $("#kC").value.trim(), orc: Object.assign({}, conta.orc, { pagamento: $("#kP").value.trim(), prazo: $("#kR").value.trim() }) }); O.toast("Salvo."); } catch (er) { falhou(er); } };
    const guarda = async o => { try { conta = await dados.salvarConta({ orc: Object.assign({}, conta.orc, o) }); O.aplicarVisual(conta.orc.visual); const y = scrollY; telaConta(); scrollTo(0, y); } catch (e) { falhou(e); } };
    raiz.querySelectorAll("[data-v]").forEach(b => b.onclick = () => guarda({ visual: b.dataset.v })); raiz.querySelectorAll("[data-p]").forEach(b => b.onclick = () => guarda({ precos: p.filter((_, n) => n !== +b.dataset.p) }));
    if ($("#kSair")) $("#kSair").onclick = async () => { largarEd(); localStorage.removeItem("orc_conta"); await dados.sb.auth.signOut(); };
    if ($("#kTro")) $("#kTro").onclick = () => { localStorage.removeItem("orc_conta"); location.href = location.pathname; };
    if ($("#kRec")) $("#kRec").onclick = () => { largarEd(); dados.recomecar(); location.hash = "#lista"; entrar(); };
  }

  if (dados.sb) dados.sb.auth.onAuthStateChange((ev, s) => { setTimeout(() => {
    if (ev === "PASSWORD_RECOVERY") { trocarSenha = true; telaSenha(); }
    else if (ev === "SIGNED_OUT" && conta) { conta = null; location.href = location.pathname; }
    else if (ev === "SIGNED_IN" && !conta && $("#fl")) entrar(); }, 0); });
  entrar();
  return { desenhar: () => conta ? recarregar().then(() => (conta.orc.areas || []).length ? desenhar() : telaAreas(true)) : entrar() };
};
