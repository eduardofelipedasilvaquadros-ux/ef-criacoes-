/* =========================================================
   Fenrir Digital · SaaS Barbearia · entrada do cliente + cartão fidelidade
   (link do cliente; carregar DEPOIS do nucleo.js)

   - Primeira tela do link: nome + WhatsApp. Fica guardado neste
     aparelho (ef_cli_perfil, o mesmo que o agendamento já usa), então
     o cliente só digita uma vez e o agendamento já vem preenchido.
   - O banco (sql/024) cria/acha o cadastro do cliente pelo WhatsApp e
     devolve o cartão: atendimentos, carimbos da fidelidade e, quando
     existir, a assinatura (assinante não usa fidelidade).
   - Cartão aparece no Início e na tela de agendamento.
   ========================================================= */
(function () {
  "use strict";
  if (!window.BB) return;
  const { U } = BB, esc = U.esc;
  const $ = s => document.querySelector(s);
  const PREVIA = new URLSearchParams(location.search).has("previa");
  // link do lembrete (?c=CÓDIGO): o cliente veio confirmar presença, então a tela "Entrar" não abre sozinha por cima
  const VEIO_DO_LEMBRETE = /^[0-9a-f]{20}$/i.test(new URLSearchParams(location.search).get("c") || "");
  const DEMO = !!BB.demo;
  const K_PERFIL = "ef_cli_perfil", K_PULOU = "ef_cli_pulou";

  let regras = null;      // {ativo, meta, premios[], servicos[]}
  let cartao = null;      // {primeiro_nome, concluidos, pontos, resgates, assinante, assinatura}
  let carregou = false, ultimaBusca = 0, buscando = null;

  const lerPerfil = () => { try { return JSON.parse(localStorage.getItem(K_PERFIL) || "{}") || {}; } catch (e) { return {}; } };
  const gravarPerfil = p => { try { localStorage.setItem(K_PERFIL, JSON.stringify(p)); } catch (e) {} avisarNome(); };
  const avisarNome = () => setTimeout(() => document.dispatchEvent(new Event("ef-perfil")), 0);   // a capa chama o cliente pelo nome
  const digitos = t => String(t || "").replace(/\D/g, "");
  const perfilOk = p => p && String(p.nome || "").trim().length > 1 && digitos(p.fone).length >= 10;
  const mascara = v => { const d = digitos(v).slice(0, 11); return d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d; };

  /* ---------- banco ---------- */
  // demonstração e prévia da ficha: cartão de exemplo, nada sai do aparelho
  function regrasLocais() {
    const f = (BB.loja && BB.loja.fidelidade) || {};
    const ativo = DEMO && f.ativo == null ? true : !!f.ativo;
    const premios = Array.isArray(f.premios) && f.premios.length ? f.premios : DEMO ? ["Corte grátis", "Barba grátis", "Cerveja"] : [];
    const ids = Array.isArray(f.servicos) ? f.servicos : [];
    return { ativo, meta: Math.max(2, Math.min(50, +f.meta || 10)), premios, servicos: BB.cfg.servicos().filter(s => ids.includes(s.id)).map(s => s.nome) };
  }
  async function buscar(nome, fone) {
    if (PREVIA || DEMO) {
      regras = regrasLocais();
      cartao = fone || PREVIA ? { primeiro_nome: String(nome || "Cliente").split(" ")[0], concluidos: Math.max(0, regras.meta - 3), pontos: Math.max(0, regras.meta - 3), resgates: 0, assinante: false, assinatura: null } : null;
      return;
    }
    const slug = BB.lojaDoEndereco(); if (!slug || !BB.sb) return;
    const args = { p_loja: slug }; if (fone) { args.p_nome = nome; args.p_telefone = fone; }
    const { data, error } = await BB.sb.rpc("cliente_entrar", args);
    if (error) throw error;
    if (!data) return;                                     // loja fora do ar: o app já mostra o erro
    regras = data.fidelidade || null;
    cartao = data.cliente || null;
    try { localStorage.setItem("ef_cartao_" + slug, JSON.stringify({ regras, cartao, em: Date.now() })); } catch (e) {}
  }
  function atualizar(forcar) {
    if (!forcar && Date.now() - ultimaBusca < 20000) return buscando || Promise.resolve();
    ultimaBusca = Date.now();
    const p = lerPerfil();
    buscando = buscar(perfilOk(p) ? p.nome : null, perfilOk(p) ? p.fone : null)
      .catch(e => { console.warn("cartão:", e && e.message); })
      .then(() => { carregou = true; buscando = null; desenhar(); });
    return buscando;
  }
  // o último cartão visto aparece na hora (antes da resposta do banco)
  (function doCache() {
    try { const c = JSON.parse(localStorage.getItem("ef_cartao_" + BB.lojaDoEndereco()) || "null"); if (c) { regras = c.regras; cartao = perfilOk(lerPerfil()) ? c.cartao : null; carregou = true; } } catch (e) {}
  })();

  /* ---------- cartão ---------- */
  const listaPremios = l => l.length > 1 ? l.slice(0, -1).join(", ") + " ou " + l[l.length - 1] : l[0] || "um prêmio";
  const unid = () => regras.servicos && regras.servicos.length === 1 ? regras.servicos[0].toLowerCase() : "atendimento";
  const plural = (n, s) => n + " " + (n === 1 ? s : s.replace(/ão$/, "ões").replace(/([^s])$/, "$1s"));
  function htmlCartao(onde) {
    if (!carregou) return `<div class="fid-card"><div class="sk" style="height:14px;width:46%"></div><div class="sk" style="height:26px;margin-top:12px"></div><div class="sk" style="height:12px;width:70%;margin-top:12px"></div></div>`;
    const ativo = regras && regras.ativo;
    // assinatura: o cartão é desenhado por assinatura-cliente.js (EFAssinCli), sem fidelidade
    if (cartao && cartao.assinatura && window.EFAssinCli) return `<div data-assin-host="${onde}"></div>`;
    if (cartao && cartao.assinante) {
      const a = cartao.assinatura || {};
      return `<div class="fid-card assin"><div class="fid-top"><b>Olá, ${esc(cartao.primeiro_nome)}!</b><span class="tag">Assinante</span></div>
        <p>${a.plano ? esc(a.plano) + ". " : ""}Seus atendimentos estão no plano${a.vence_em ? " · vence " + esc(U.dataCurta(String(a.vence_em).slice(0, 10))) : ""}.</p></div>`;
    }
    if (!ativo) return cartao && onde === "inicio" ? `<div class="fid-ola">Olá, <b>${esc(cartao.primeiro_nome)}</b> <button class="fid-link" data-fid-sair>Não é você?</button></div>` : "";
    const meta = regras.meta, prem = regras.premios || [];
    const so = regras.servicos && regras.servicos.length ? ` <small>(vale: ${esc(regras.servicos.join(", "))})</small>` : "";
    if (!cartao) {
      return `<div class="fid-card convite"><div class="fid-top"><b>Cartão fidelidade</b></div>
        <p>A cada <b>${meta}</b> ${unid() === "atendimento" ? "atendimentos" : esc(unid()) + "s"} você ganha <b>${esc(listaPremios(prem))}</b>.${so}</p>
        <button class="btn" data-fid-entrar>Entrar com meu WhatsApp</button></div>`;
    }
    const p = Math.max(0, +cartao.pontos || 0), cheio = p >= meta, falta = Math.max(0, meta - p);
    const selos = meta <= 12
      ? `<div class="fid-selos" role="img" aria-label="${Math.min(p, meta)} de ${meta}">${Array.from({ length: meta }, (_, i) => `<i class="${i < p ? "on" : ""}${i === p - 1 && !cheio ? " pisca" : ""}"></i>`).join("")}</div>`
      : `<div class="fid-barra"><i style="width:${Math.min(100, p / meta * 100)}%"></i></div>`;
    return `<div class="fid-card ${cheio ? "cheio" : ""}"><div class="fid-top"><b>${cheio ? "Prêmio liberado" : falta === 1 ? "Falta 1 para o seu prêmio" : `Faltam ${falta} para o seu prêmio`}</b><span>${Math.min(p, meta)} de ${meta}</span></div>
      ${selos}
      <p>${cheio ? `Parabéns, ${esc(cartao.primeiro_nome)}! No próximo atendimento é só pedir: <b>${esc(listaPremios(prem))}</b>.`
        : `${esc(cartao.primeiro_nome)}, com mais <b>${plural(falta, unid())}</b> você ganha <b>${esc(listaPremios(prem))}</b>.${so}`}</p>
      ${onde === "inicio" ? `<div class="fid-rod"><span>${plural(+cartao.concluidos || 0, "atendimento")} com a gente${cartao.resgates ? " · " + plural(cartao.resgates, "prêmio") + " ganho" + (cartao.resgates > 1 ? "s" : "") : ""}</span>${PREVIA ? "" : `<button class="fid-link" data-fid-sair>Não é você?</button>`}</div>` : ""}</div>`;
  }
  function desenhar() {
    const a = $("#cartaoInicio"), b = $("#cartaoAgendar");
    if (a) a.innerHTML = htmlCartao("inicio");
    if (b) b.innerHTML = htmlCartao("agendar");
    document.querySelectorAll("[data-assin-host]").forEach(el => { try { EFAssinCli.cartao(cartao.assinatura, el, el.dataset.assinHost); } catch (e) { console.error(e); } });
    const s = $("#quemSou");
    if (s) { const p = lerPerfil(); s.innerHTML = perfilOk(p) && !PREVIA ? `<div class="fid-ola">Entrou como <b>${esc(p.nome)}</b> · ${esc(mascara(p.fone))} <button class="fid-link" data-fid-sair>Trocar</button></div>` : ""; }
  }

  /* ---------- primeira tela: nome + WhatsApp ---------- */
  function telaEntrar(forcar) {
    if (PREVIA || $("#fidEntrar")) return;
    const p = lerPerfil();
    if (!forcar && (VEIO_DO_LEMBRETE || perfilOk(p) || sessionStorage.getItem(K_PULOU))) return;
    const L = BB.loja || {}, C = BB.C, r = regras && regras.ativo ? regras : null;
    const d = document.createElement("div"); d.id = "fidEntrar"; d.className = "fid-entrar noite";
    d.innerHTML = `<form class="in" novalidate>
      ${C.logoArte ? `<img src="${esc(C.logoArte)}" alt="${esc(C.nome)}" decoding="async">` : ""}
      <h1>${esc(C.nome || "Bem-vindo")}</h1>
      <p class="muted">Entre com seu nome e WhatsApp para agendar em segundos${r ? " e acompanhar suas vantagens" : ""}.</p>
      ${r ? `<div class="fid-vant"><span>A cada <b>${r.meta}</b> ${unid() === "atendimento" ? "atendimentos" : esc(unid()) + "s"}, você ganha <b>${esc(listaPremios(r.premios || []))}</b>.</span></div>` : ""}
      <div class="campos">
        <div><label for="feNome">Seu nome</label><input id="feNome" autocomplete="name" maxlength="80" placeholder="Como podemos te chamar?" value="${esc(p.nome || "")}"></div>
        <div><label for="feFone">WhatsApp</label><input id="feFone" inputmode="tel" autocomplete="tel" placeholder="(42) 9 0000-0000" value="${esc(mascara(p.fone || ""))}"></div>
      </div>
      <p class="neg" id="feErro" hidden></p>
      <button class="btn prim cta" id="feOk">Entrar</button>
      <button type="button" class="fid-link" id="fePular">Agora não, só quero ver</button>
      <p class="aviso">Ao entrar, você concorda que a ${esc(L.nome || "barbearia")} use seu nome e WhatsApp para confirmar seus horários. Você pode pedir para apagar seus dados a qualquer momento. <a href="../politica-de-privacidade/" target="_blank" rel="noopener">Ver política de privacidade</a>.</p>
    </form>`;
    document.body.appendChild(d); document.body.classList.add("fid-travado");
    const nome = d.querySelector("#feNome"), fone = d.querySelector("#feFone"), ok = d.querySelector("#feOk"), err = d.querySelector("#feErro");
    fone.addEventListener("input", () => { fone.value = mascara(fone.value); });
    const fechar = () => { d.remove(); document.body.classList.remove("fid-travado"); };
    d.querySelector("#fePular").onclick = () => { try { sessionStorage.setItem(K_PULOU, "1"); } catch (e) {} fechar(); };
    d.querySelector("form").onsubmit = async e => {
      e.preventDefault(); err.hidden = true;
      const n = nome.value.trim(), f = fone.value.trim();
      if (n.length < 2) { err.textContent = "Digite seu nome."; err.hidden = false; nome.focus(); return; }
      if (digitos(f).length < 10) { err.textContent = "Confira o WhatsApp com DDD."; err.hidden = false; fone.focus(); return; }
      ok.disabled = true; ok.textContent = "Entrando…";
      try { await buscar(n, f); }
      catch (x) { ok.disabled = false; ok.textContent = "Entrar"; err.textContent = BB.erroAmigavel(x); err.hidden = false; return; }
      gravarPerfil({ nome: n, fone: f }); preencherAgendamento(true); carregou = true; ultimaBusca = Date.now();
      fechar(); desenhar();
    };
    setTimeout(() => (p.nome ? fone : nome).focus({ preventScroll: true }), 60);
  }
  // os campos da etapa 2 do agendamento já vêm preenchidos
  function preencherAgendamento(trocar) {
    const p = lerPerfil(), n = $("#fNome"), f = $("#fFone"); if (!n || !f || !perfilOk(p)) return;
    if (trocar || !n.value) n.value = p.nome;
    if (trocar || !f.value) f.value = mascara(p.fone);
    n.dispatchEvent(new Event("input")); f.dispatchEvent(new Event("input"));
  }
  function sair() {
    try { localStorage.removeItem(K_PERFIL); localStorage.removeItem("ef_cartao_" + BB.lojaDoEndereco()); sessionStorage.removeItem(K_PULOU); } catch (e) {}
    cartao = null; const n = $("#fNome"), f = $("#fFone"); if (n) n.value = ""; if (f) f.value = "";
    avisarNome(); desenhar(); telaEntrar(true);
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-fid-entrar]")) { e.preventDefault(); telaEntrar(true); }
    if (e.target.closest("[data-fid-sair]")) { e.preventDefault(); sair(); }
  });

  // agendou: o cadastro já existe no banco; busca o cartão atualizado
  if (typeof BB.confirmar === "function") {
    const orig = BB.confirmar;
    BB.confirmar = async function (nome, fone) { const r = await orig.apply(this, arguments); gravarPerfil({ nome, fone }); setTimeout(() => atualizar(true), 400); return r; };
  }

  /* ---------- partida ---------- */
  // pede as regras/cartão junto com a loja (em paralelo), sem esperar a agenda
  if (!PREVIA) atualizar(true);
  let primeiraLoja = true;
  BB.on("loja", () => {
    if (PREVIA) { buscar().then(() => { carregou = true; desenhar(); }); return; }
    if (primeiraLoja) { primeiraLoja = false; desenhar(); return; }
    atualizar();                                              // barbeiro mudou as regras no painel
  });
  // app apareceu: primeira tela (se ainda não entrou) e campos preenchidos
  const app = $("#telaApp");
  if (app) new MutationObserver(() => { if (!app.hidden) { desenhar(); preencherAgendamento(); if (!PREVIA) (buscando || Promise.resolve()).then(() => telaEntrar()); } })
    .observe(app, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !PREVIA) atualizar(); });

  window.EFCliente = { get regras() { return regras; }, get cartao() { return cartao; }, perfil: lerPerfil, atualizar, sair, entrar: () => telaEntrar(true), desenhar };
})();
