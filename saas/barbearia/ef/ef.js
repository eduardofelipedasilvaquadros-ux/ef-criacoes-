/* =========================================================
   Área da EF Criações: gestão dos clientes do SaaS
   - funil (lead > demo > teste > pagante, suspenso/cancelado)
   - vencimento, mensalidade, uso e último acesso de cada cliente
   - "O que precisa de você": cobranças, testes acabando, demos abertas...
     cada uma com a mensagem de WhatsApp pronta (botão wa.me, sem API paga)
   - assistente de cliente novo e de demo, com cronômetro (meta: 5 min)
   Tempo real: mudou no banco (cadastro, agendamento, OS), a tela atualiza.
   ========================================================= */
(function () {
"use strict";
const DEMO = window.EF_DEMO || null;
if (window.top !== window.self && !(DEMO && DEMO.quadroPermitido())) { document.body.textContent = ""; return; }
const sb = BB.sb, U = BB.util, esc = U.esc, $ = s => document.querySelector(s);
const MOD = window.EF_MODELOS;
const mostrar = t => ["Carregando", "Login", "Senha", "App"].forEach(x => $("#tela" + x).hidden = x !== t);
if (BB.configErro) {
  $("#telaCarregando").innerHTML = `<div style="text-align:center;max-width:460px"><h2>Falta ligar o banco</h2><p class="muted">${esc(BB.configErro)}</p>
    </div>`;
  return;
}
const irPara = u => { location.href = DEMO ? DEMO.marcarUrl(u) : u; };
const brl = v => U.brl(+v || 0);
const toast = t => { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4000); };
const SIT = { lead: "Lead", demo: "Demo", teste: "Teste grátis", pagante: "Pagante", suspenso: "Suspenso", cancelado: "Cancelado" };
const ORDEM_SIT = ["todos", "lead", "demo", "teste", "pagante", "suspenso", "cancelado"];
let clientes = [], conta = { email: "" }, filtroSit = "todos", filtroNicho = "todos", busca = "";
// valor mensal de um cliente = mensalidade + adicionais por mês - desconto (valores da tabela ef_valores)
const totalMes = v => Math.max(0, (+v.mensalidade || 0) + (v.adicionais || []).reduce((s, a) => s + (+a.valor || 0), 0) - (+v.desconto || 0));

/* ---------------- entrada ---------------- */
async function carregar() {
  const { data, error } = await sb.rpc("ef_resumo_clientes");
  if (error || data === null) throw error || new Error("SEM_PERMISSAO");
  clientes = data.map(c => { const o = Object.assign({ situacao: c.ativo ? "pagante" : "suspenso", contato: {}, onboarding: {}, mensalidade: 0 }, c);
    if (o.valores) o.mensalidade = totalMes(o.valores); return o; });
}
const hashUrl = new URLSearchParams(location.hash.slice(1));
let modoSenha = ["invite", "recovery"].includes(hashUrl.get("type"));
{ const m = BBErroLink(); if (m) { modoSenha = false; $("#loginMsg").textContent = m; } }
async function roteiro(s) {
  if (!s || !s.user) { mostrar("Login"); return; }
  if (modoSenha) { $("#senhaTit").textContent = hashUrl.get("type") === "invite" ? "Crie sua senha" : "Nova senha"; mostrar("Senha"); return; }
  try { await carregar(); }
  catch (e) { console.error(e); await sb.auth.signOut(); mostrar("Login"); $("#loginMsg").textContent = "Esta conta não é administradora da EF."; return; }
  conta.email = s.user.email; $("#quem").textContent = s.user.email; mostrar("App"); tudo(); tempoReal();
}
sb.auth.onAuthStateChange((ev, s) => { if (ev === "PASSWORD_RECOVERY") modoSenha = true; setTimeout(() => roteiro(s), 0); });
const erroLogin = t => { $("#loginErro").textContent = t; $("#loginErro").hidden = !t; };
$("#formLogin").onsubmit = async e => { e.preventDefault(); erroLogin("");
  const { error } = await sb.auth.signInWithPassword({ email: $("#lEmail").value.trim(), password: $("#lSenha").value });
  if (error) erroLogin(error.status === 429 ? "Muitas tentativas. Aguarde alguns minutos." : /confirm/i.test(error.message || "") ? "Esse e-mail ainda não foi confirmado. Toque em “Esqueci minha senha” para receber o link."
    : "E-mail ou senha incorretos. Se nunca criou senha (entrou pelo convite), toque em “Esqueci minha senha”."); };
$("#btnEsqueci").onclick = async () => {
  const email = $("#lEmail").value.trim(); if (!/.+@.+\..+/.test(email)) { erroLogin("Digite seu e-mail acima e toque de novo."); $("#lEmail").focus(); return; }
  const bt = $("#btnEsqueci"); bt.disabled = true; erroLogin("");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  bt.disabled = false;
  if (error) { erroLogin(error.status === 429 ? "Já enviamos um link há pouco. Aguarde 1 minuto e tente de novo." : "Não deu para enviar: " + (error.message || "tente de novo.")); return; }
  $("#loginMsg").textContent = "Pronto: se o e-mail tiver conta, chega um link para criar uma senha nova (olhe também o Spam). Abra o link neste aparelho.";
};
$("#formSenha").onsubmit = async e => {
  e.preventDefault(); const a = $("#nSenha").value, b = $("#nSenha2").value, err = $("#senhaErro"); err.hidden = true;
  if (a !== b) { err.textContent = "As senhas não conferem."; err.hidden = false; return; }
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) { err.textContent = "Não deu certo: " + (error.message || "tente de novo."); err.hidden = false; return; }
  modoSenha = false; history.replaceState(null, "", location.pathname + location.search); toast("Senha salva.");
  const { data } = await sb.auth.getSession(); roteiro(data.session);
};
$("#btnSair").onclick = () => sb.auth.signOut();

/* ---------------- app na tela inicial (iPhone) ---------------- */
(() => {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let dispensou = false; try { dispensou = !!localStorage.getItem("ef_instalar_nao"); } catch (e) {}
  if (ios && !app && !dispensou) $("#instalar").hidden = false;
  $("#instalarFechar").onclick = () => { $("#instalar").hidden = true; try { localStorage.setItem("ef_instalar_nao", "1"); } catch (e) {} };
})();

/* ---------------- tempo real ---------------- */
let canal = null, tRec = null;
function tempoReal() {
  if (canal) return;
  const rec = () => { clearTimeout(tRec); tRec = setTimeout(async () => { try { await carregar(); tudo(); } catch (e) { console.error(e); } }, 1200); };
  canal = sb.channel("ef-gestao-" + U.uid())
    .on("postgres_changes", { event: "*", schema: "public", table: "barbearias" }, rec)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "agendamentos" }, rec)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "ofi_os" }, rec)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "movimentos" }, rec);
  canal.subscribe(st => { const on = st === "SUBSCRIBED"; $("#vivo").classList.toggle("on", on); $("#vivo span").textContent = on ? "ao vivo" : "reconectando…"; });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rec(); });
  setInterval(() => { if (!$("#vivo").classList.contains("on") && document.visibilityState === "visible") rec(); }, 30000);
}

/* ---------------- contas ---------------- */
const hoje = () => U.hoje();
const diasAte = d => d ? Math.round((U.parse(d) - U.parse(hoje())) / 864e5) : null;
const ofi = c => c.nicho === "oficina";
const uso = c => ofi(c) ? (c.os_30d || 0) : (c.agend_30d || 0);
const zapDe = c => String((c.contato && c.contato.whatsapp) || c.whatsapp || "").replace(/\D/g, "");
const donoDe = c => ((c.contato && c.contato.responsavel) || "").split(" ")[0] || "tudo bem";
function quando(iso) {
  if (!iso) return "—";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return "agora"; if (m < 60) return "há " + m + " min"; const h = Math.round(m / 60); if (h < 24) return "há " + h + " h";
  const d = Math.round(h / 24); return d === 1 ? "ontem" : "há " + d + " dias";
}
function linkCliente(c) {
  if (ofi(c)) return null;
  const base = (window.EF_SAAS || {}).DOMINIO_BASE;
  if (c.dominio) return "https://" + c.dominio + "/"; if (base && !DEMO) return "https://" + c.slug + "." + base + "/";
  return new URL("../?b=" + c.slug, location.href).href;
}
const linkPainel = c => new URL(ofi(c) ? "../../oficina/painel/" : "../painel/", location.href).href;
const linkFicha = c => (ofi(c) ? "../../oficina/painel/" : "../painel/") + "?loja=" + c.id + "&v=config";
// valores de venda: página só da EF (o dono não vê), não fica dentro do painel dele
const linkValores = c => new URL("valores.html?id=" + c.id, location.href).href;
const linkDemoSlug = c => new URL("../../demo/?demo=" + c.slug, location.href).href;
// só a tela do celular do cliente (app de agendamento ou orçamento), com a marca e dados de exemplo
const soCliente = url => { try { const u = new URL(url); u.searchParams.set("tela", "cliente"); return u.href; } catch (e) { return url; } };
const linkAppDemo = c => soCliente(DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c));
const fmtTempo = s => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");

/* ---------------- mensagens prontas ---------------- */
function preencher(t, c, extra) {
  const v = Object.assign({ dono: donoDe(c), loja: c.nome, vencimento: c.vencimento ? U.dataCurta(c.vencimento) : "", valor: brl(c.mensalidade),
    link_cliente: linkCliente(c) || "", link_painel: linkPainel(c), link_demo: linkDemoSlug(c), link_app: soCliente(linkDemoSlug(c)) }, extra || {});
  return String(t).replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m);
}
const MSG = {
  cobrar: "Olá, {dono}! Aqui é o Eduardo, da EF Criações. A mensalidade do sistema da {loja} ({valor}) venceu em {vencimento}. Consegue acertar hoje? Se já pagou, me manda o comprovante que eu dou baixa. Obrigado!",
  teste_fim: "Olá, {dono}! Aqui é o Eduardo, da EF Criações. Seu teste grátis do sistema da {loja} vai até {vencimento}. Tá gostando? Para continuar é só {valor} por mês, sem fidelidade. Posso deixar ativo?",
  demo_aberta: "Olá, {dono}! Vi que você abriu a demonstração da {loja}. O que achou? Quer que eu deixe o seu pronto para usar? São 30 dias grátis, sem cartão.",
  demo_lembrar: "Olá, {dono}! Conseguiu ver a demonstração do sistema com a marca da {loja}? Segue o link de novo: {link_demo}",
  parado: "Olá, {dono}! Aqui é o Eduardo, da EF Criações. Vi que o sistema da {loja} ainda está paradinho. Quer que eu te ajude a começar? Em 10 minutos por chamada eu te mostro tudo.",
  geral: "Olá, {dono}! Aqui é o Eduardo, da EF Criações. "
};
// WhatsApp da EF (config.js › EF_WHATSAPP): "Enviar para mim" para checar os links antes do dono ver
const zapEF = () => String((window.EF_SAAS || {}).EF_WHATSAPP || "").replace(/\D/g, "");
const zapMim = txt => "https://wa.me/" + (zapEF() ? BB.foneZap(zapEF()) : "") + "?text=" + encodeURIComponent(txt);
const zapHref = (c, txt) => "https://wa.me/" + (zapDe(c) ? BB.foneZap(zapDe(c)) : "") + "?text=" + encodeURIComponent(txt);

/* ---------------- tela ---------------- */
function tudo() { kpis(); pendencias(); filtros(); lista(); }
function kpis() {
  const pag = clientes.filter(c => c.situacao === "pagante"), teste = clientes.filter(c => c.situacao === "teste");
  const mrr = pag.reduce((s, c) => s + (+c.mensalidade || 0), 0);
  const vencendo = teste.filter(c => c.vencimento && diasAte(c.vencimento) <= 3).length;
  const funil = clientes.filter(c => ["lead", "demo"].includes(c.situacao));
  const atras = pag.filter(c => c.vencimento && diasAte(c.vencimento) < 0);
  const tempos = clientes.filter(c => c.onboarding && c.onboarding.segundos > 0).sort((a, b) => String(b.onboarding.fim).localeCompare(String(a.onboarding.fim))).slice(0, 10).map(c => c.onboarding.segundos);
  const media = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : 0;
  const ofis = clientes.filter(ofi), exced = ofis.reduce((s, c) => s + Math.max(0, (c.notas_mes || 0) - (c.notas_incluidas || 100)), 0);
  $("#kpis").innerHTML = `
   <div class="kpi"><small>Receita mensal</small><b>${brl(mrr)}</b><span>${pag.length} pagante${pag.length === 1 ? "" : "s"}${exced ? " · +" + brl(exced * .25) + " notas extras" : ""}</span></div>
   <div class="kpi"><small>Em teste grátis</small><b>${teste.length}</b><span>${vencendo ? vencendo + " acabam em até 3 dias" : "nenhum acabando"}</span></div>
   <div class="kpi"><small>No funil</small><b>${funil.length}</b><span>${funil.filter(c => c.situacao === "demo").length} com demo · ${funil.filter(c => c.demo_visto_em).length} abriram</span></div>
   <div class="kpi"><small>Pagamento atrasado</small><b class="${atras.length ? "neg" : ""}">${atras.length}</b><span>${atras.length ? brl(atras.reduce((s, c) => s + (+c.mensalidade || 0), 0)) + " a receber" : "tudo em dia"}</span></div>
   <div class="kpi ${media ? (media <= 300 ? "meta-ok" : "meta-ruim") : ""}"><small>Tempo por cadastro</small><b>${media ? fmtTempo(media) : "—"}</b><span>média dos últimos ${tempos.length || 0} · meta 5:00</span></div>
   <div class="kpi"><small>Usando o sistema</small><b>${clientes.filter(c => ["teste", "pagante"].includes(c.situacao) && uso(c) > 0).length}/${pag.length + teste.length}</b><span>com agendamento ou OS em 30 dias</span></div>`;
}

function pendencias() {
  const G = [], btn = (cls, txt, attrs) => `<button class="btn mini ${cls}" ${attrs}>${txt}</button>`;
  const zap = (c, k, txt) => `<a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(MSG[k], c)))}">${txt}</a>`;
  const linha = (c, det, acts) => `<div class="pend-i"><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || "../exemplo/favicon.png")}" alt=""><div class="txt"><b>${esc(c.nome)}</b><div>${det}</div></div><div class="acts">${acts}</div></div>`;
  const hj = hoje(), contatoRecente = c => c.ultimo_contato && Date.now() - Date.parse(c.ultimo_contato) < 2 * 864e5;
  const add = (tit, dica, itens) => { if (itens.length) G.push(`<div class="pend-g"><h3>${tit} <span class="n">${itens.length}</span><small>${dica}</small></h3>${itens.join("")}</div>`); };

  add("Pagamento vencido", "cobre e dê baixa quando pagar", clientes.filter(c => c.situacao === "pagante" && c.vencimento && c.vencimento < hj).map(c =>
    linha(c, `venceu ${U.dataCurta(c.vencimento)} (${-diasAte(c.vencimento)} dias) · ${brl(c.mensalidade)}${contatoRecente(c) ? " · cobrado " + quando(c.ultimo_contato) : ""}`,
      zap(c, "cobrar", "Cobrar") + btn("ok", "Pagou (+30 dias)", `data-acao="renovar" data-id="${c.id}"`) + btn("bad", "Suspender", `data-acao="suspender" data-id="${c.id}"`))));
  add("Teste grátis acabando", "hora de fechar", clientes.filter(c => c.situacao === "teste" && c.vencimento && diasAte(c.vencimento) <= 3).map(c =>
    linha(c, `${diasAte(c.vencimento) < 0 ? "acabou há " + -diasAte(c.vencimento) + " dias" : diasAte(c.vencimento) === 0 ? "acaba hoje" : "acaba em " + diasAte(c.vencimento) + " dias"} · uso: ${uso(c)} ${ofi(c) ? "OS" : "agendamentos"}`,
      zap(c, "teste_fim", "Chamar para fechar") + btn("ok", "Virou pagante", `data-acao="renovar" data-id="${c.id}"`) + btn("ghost", "+7 dias", `data-acao="estender_teste" data-id="${c.id}"`))));
  add("Abriu a demonstração", "chame enquanto está quente", clientes.filter(c => ["lead", "demo"].includes(c.situacao) && c.demo_visto_em && Date.now() - Date.parse(c.demo_visto_em) < 3 * 864e5
    && !(c.ultimo_contato && c.ultimo_contato > c.demo_visto_em)).map(c =>
    linha(c, `abriu ${quando(c.demo_visto_em)} · ${c.demo_visitas || 1} visita${(c.demo_visitas || 1) > 1 ? "s" : ""}`,
      zap(c, "demo_aberta", "Chamar agora") + btn("prim", "Fechou: teste grátis", `data-acao="virar_teste" data-id="${c.id}"`) + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`))));
  add("Demo sem retorno", "mais de 2 dias sem conversa", clientes.filter(c => c.situacao === "demo" && !c.demo_visto_em && Date.now() - Date.parse(c.criado_em) > 2 * 864e5 && !contatoRecente(c)).map(c =>
    linha(c, `demo criada ${quando(c.criado_em)} · ainda não abriu`, zap(c, "demo_lembrar", "Lembrar") + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`))));
  add("Sem dono com acesso", "mande o convite", clientes.filter(c => ["teste", "pagante"].includes(c.situacao) && !(c.donos || []).length).map(c =>
    linha(c, "ninguém entra no painel ainda", btn("prim", "Gerar convite", `data-convite="${c.id}"`))));
  add("Parado", "teste ou pagante sem uso em 7 dias", clientes.filter(c => ["teste", "pagante"].includes(c.situacao) && Date.now() - Date.parse(c.criado_em) > 7 * 864e5 && uso(c) === 0
    && (!c.ultimo_uso || Date.now() - Date.parse(c.ultimo_uso) > 7 * 864e5) && !contatoRecente(c)).map(c =>
    linha(c, `último uso: ${quando(c.ultimo_uso)} · último acesso: ${quando(c.ultimo_login)}`, zap(c, "parado", "Oferecer ajuda") + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`))));
  $("#pends").innerHTML = G.join("") || `<div class="card tudo-ok">Nada pendente. Bom momento para prospectar: “+ Demo para prospect”.</div>`;
}

function filtros() {
  const cont = k => clientes.filter(c => k === "todos" ? c.situacao !== "cancelado" : c.situacao === k).length;   // "Todos" esconde os cancelados
  $("#segSit").innerHTML = ORDEM_SIT.filter(k => k === "todos" || cont(k)).map(k => `<button data-s="${k}" class="${filtroSit === k ? "on" : ""}">${k === "todos" ? "Todos" : SIT[k]}<span class="c">${cont(k)}</span></button>`).join("");
}
$("#segSit").onclick = e => { const b = e.target.closest("[data-s]"); if (!b) return; filtroSit = b.dataset.s; filtros(); lista(); };
$("#segNicho").onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; filtroNicho = b.dataset.n; document.querySelectorAll("#segNicho button").forEach(x => x.classList.toggle("on", x === b)); lista(); };
$("#busca").oninput = e => { busca = e.target.value.trim().toLowerCase(); lista(); };

function venc(c) {
  if (!c.vencimento || !["teste", "pagante"].includes(c.situacao)) return "—";
  const d = diasAte(c.vencimento), cls = d < 0 ? "atraso" : d <= 3 ? "logo" : "";
  return `<span class="venc ${cls}">${U.dataCurta(c.vencimento)}<small>${d < 0 ? "vencido há " + -d + " d" : d === 0 ? "hoje" : "em " + d + " d"}</small></span>`;
}
function lista() {
  const l = clientes.filter(c => (filtroSit === "todos" ? c.situacao !== "cancelado" : c.situacao === filtroSit) && (filtroNicho === "todos" || (c.nicho || "barbearia") === filtroNicho)
    && (!busca || [c.nome, c.slug, c.cidade, (c.contato || {}).responsavel].join(" ").toLowerCase().includes(busca)));
  $("#lista").innerHTML = l.map(c => `<tr><td><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || "../exemplo/favicon.png")}" alt=""></td>
    <td><b>${esc(c.nome)}</b><div class="muted" style="font-size:12px">${ofi(c) ? "Oficina" : "Barbearia"}${c.cidade ? " · " + esc(c.cidade) : ""}${(c.contato || {}).responsavel ? " · " + esc(c.contato.responsavel) : ""}</div></td>
    <td><span class="sit ${c.situacao}">${SIT[c.situacao] || c.situacao}</span></td><td>${venc(c)}</td>
    <td class="num"><a class="val-link" href="${esc(linkValores(c))}" title="Valores e cobrança">${c.mensalidade ? brl(c.mensalidade) : "—"}</a></td>
    <td class="num">${["lead", "demo"].includes(c.situacao) ? (c.demo_visitas ? c.demo_visitas + " visita(s) na demo" : "—") : uso(c) + (ofi(c) ? " OS" : " agend.")}${ofi(c) && c.notas_mes ? `<div class="muted" style="font-size:11.5px">${c.notas_mes}/${c.notas_incluidas || 100} notas</div>` : ""}</td>
    <td style="font-size:13px">${["lead", "demo"].includes(c.situacao) ? (c.demo_visto_em ? "demo " + quando(c.demo_visto_em) : "—") : (c.donos || []).length ? quando(c.ultimo_login) : '<span class="neg">sem dono</span>'}</td>
    <td><div class="acts"><a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(MSG.geral, c)))}" title="Abrir conversa no WhatsApp">WhatsApp</a>
      <a class="btn mini" href="${esc(linkFicha(c))}">Ficha</a><button class="btn mini ghost" data-menu="${c.id}" title="Mais ações">⋯</button></div></td></tr>`).join("")
    || `<tr><td colspan="8" class="livre">Nenhum cliente aqui. Toque em “+ Cliente novo” ou “+ Demo para prospect”.</td></tr>`;
  // no celular: cartões no lugar da tabela
  $("#cartoes").innerHTML = l.map(c => `<div class="cc"><div class="cc-top"><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || "../exemplo/favicon.png")}" alt="">
      <div class="cc-nome"><b>${esc(c.nome)}</b><small>${ofi(c) ? "Oficina" : "Barbearia"}${c.cidade ? " · " + esc(c.cidade) : ""}</small></div><span class="sit ${c.situacao}">${SIT[c.situacao] || c.situacao}</span></div>
    <div class="cc-info"><span>Vence ${venc(c)}</span><span><a class="val-link" href="${esc(linkValores(c))}">${c.mensalidade ? brl(c.mensalidade) : "—"}/mês</a></span>
      <span>${["lead", "demo"].includes(c.situacao) ? (c.demo_visto_em ? "abriu a demo " + quando(c.demo_visto_em) : "demo não aberta") : uso(c) + (ofi(c) ? " OS" : " agend.") + " em 30 dias"}</span></div>
    <div class="cc-acts"><a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(MSG.geral, c)))}">WhatsApp</a>
      <a class="btn mini" href="${esc(linkFicha(c))}">Ficha</a><button class="btn mini ghost" data-menu="${c.id}">Mais ações</button></div></div>`).join("")
    || `<div class="card livre">Nenhum cliente aqui. Toque em “+ Cliente novo”.</div>`;
}

/* ---------------- ações rápidas ---------------- */
async function acao(id, a, dias) {
  const { error } = await sb.rpc("ef_acao_cliente", { p_id: id, p_acao: a, p_dias: dias || null });
  if (error) { toast(BB.erroAmigavel(error)); return false; }
  const nomes = { renovar: "Pagamento registrado: +30 dias.", estender_teste: "Teste estendido.", virar_teste: "Virou cliente: teste grátis de 30 dias.", suspender: "Suspenso: link e painel pararam.",
    reativar: "Reativado.", cancelar: "Cancelado.", contato: "Contato registrado." };
  toast(nomes[a] || "Feito."); await carregar(); tudo(); return true;
}
// escuta antes de tudo (fase de captura na janela), para valer também no modo treino
window.addEventListener("click", async e => {
  if (!e.target.closest) return;
  const z = e.target.closest("[data-contato]"); if (z) { sb.rpc("ef_acao_cliente", { p_id: z.dataset.contato, p_acao: "contato" }).then(() => carregar().then(tudo)); return; }
  const a = e.target.closest("[data-acao]"); if (a) { a.disabled = true; await acao(a.dataset.id, a.dataset.acao); return; }
  const cv = e.target.closest("[data-convite]"); if (cv) { convite(clientes.find(c => c.id === cv.dataset.convite)); return; }
  const m = e.target.closest("[data-menu]"); if (m) { menu(m, clientes.find(c => c.id === m.dataset.menu)); return; }
  if (!e.target.closest(".menu-pop")) fecharMenu();
}, true);
function fecharMenu() { document.querySelectorAll(".menu-pop").forEach(x => x.remove()); }
function copiar(t, msg) { navigator.clipboard.writeText(t).then(() => toast(msg || "Copiado."), () => prompt("Copie:", t)); }
function menu(el, c) {
  fecharMenu();
  const d = document.createElement("div"); d.className = "menu-pop";
  const it = [];
  if (["lead", "demo"].includes(c.situacao)) it.push(["Copiar link da demo", () => copiar(DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c), "Link da demonstração copiado.")]);
  else if (linkCliente(c)) it.push(["Copiar link do cliente", () => copiar(linkCliente(c), "Link do cliente copiado.")]);
  it.push(["Copiar link do painel", () => copiar(linkPainel(c), "Link do painel copiado.")]);
  if (["lead", "demo", "teste"].includes(c.situacao)) it.push(["Copiar link só do celular do cliente", () => copiar(linkAppDemo(c), "Link do celular do cliente copiado.")],
    ["Mandar o celular do cliente no WhatsApp", () => window.open(zapHref(c, preencher(MOD.demoApp[c.nicho] || MOD.demoApp.barbearia, c, { link_app: linkAppDemo(c) })), "_blank")]);
  if (["lead", "demo", "teste"].includes(c.situacao)) it.push(["Mandar os 2 links para mim (checar)", () => window.open(zapMim("Checar antes de mandar · " + c.nome + "\nDemonstração (painel + celular):\n" + (DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c)) + "\n\nSó o celular do cliente:\n" + linkAppDemo(c)), "_blank")]);
  if (["lead", "demo", "teste"].includes(c.situacao)) it.push(["Abrir a demonstração", () => window.open(DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c), "_blank")], ["Mandar a demo no WhatsApp", () => window.open(zapHref(c, preencher(MOD.demo[c.nicho] || MOD.demo.barbearia, c)), "_blank")]);
  if (["teste", "pagante"].includes(c.situacao)) it.push(["Gerar convite do dono", () => convite(c)]);
  it.push(null);
  if (["lead", "demo", "teste"].includes(c.situacao)) it.push(["Zerar esta demo neste aparelho", () => zerarDemo(c)]);
  it.push(["Limpar dados de teste desta barbearia", () => limparTeste(c)]);
  if (["lead", "demo"].includes(c.situacao)) it.push(["Virou cliente (teste grátis 30 dias)", () => acao(c.id, "virar_teste", 30)]);
  if (["teste", "pagante", "suspenso"].includes(c.situacao)) it.push(["Pagou: +30 dias", () => acao(c.id, "renovar", 30)], ["Pagou o ano: +365 dias", () => acao(c.id, "renovar", 365)]);
  if (c.situacao === "teste") it.push(["Estender teste: +7 dias", () => acao(c.id, "estender_teste", 7)]);
  if (c.situacao === "demo" || c.situacao === "lead") it.push(["Marcar contato feito", () => acao(c.id, "contato")]);
  it.push(["Valores e cobrança", () => { location.href = linkValores(c); }]);
  it.push(null);
  if (["suspenso", "cancelado"].includes(c.situacao)) it.push(["Reativar", () => acao(c.id, "reativar")]);
  else if (["teste", "pagante"].includes(c.situacao)) it.push(["Suspender (para link e painel)", () => acao(c.id, "suspender"), "perigo"]);
  const prospect = ["lead", "demo"].includes(c.situacao);
  if (c.situacao !== "cancelado") it.push([prospect ? "Cancelar link (não vai seguir)" : "Cancelar cliente", () => {
    if (confirm("Cancelar " + c.nome + "? " + (prospect ? "O link da demo para de abrir e sai da lista (fica em Cancelado)." : "O link e o painel param.") + " Dá para reativar depois.")) acao(c.id, "cancelar"); }, "perigo"]);
  if (prospect || c.situacao === "cancelado") it.push(["Excluir de vez", () => excluir(c), "perigo"]);
  it.forEach(x => { if (!x) { d.appendChild(document.createElement("hr")); return; } const b = document.createElement("button"); b.textContent = x[0]; if (x[2]) b.className = x[2]; b.onclick = () => { fecharMenu(); x[1](); }; d.appendChild(b); });
  document.body.appendChild(d);
  const r = el.getBoundingClientRect(); d.style.top = Math.min(innerHeight - d.offsetHeight - 8, r.bottom + 6) + "px"; d.style.left = Math.max(8, r.right - d.offsetWidth) + "px";
}

async function excluir(c) {
  if (!confirm("Excluir " + c.nome + " de vez? Apaga o cadastro e tudo dele. Não tem volta.")) return;
  const { error } = await sb.rpc("ef_excluir_cliente", { p_id: c.id });
  if (error) { toast(/ef_excluir_cliente|function|PGRST202/i.test(error.message || "") ? "Falta rodar o 021_excluir_cliente.sql no Supabase. Por ora, use Cancelar." : BB.erroAmigavel(error)); return; }
  toast(c.nome + " excluído."); await carregar(); tudo();
}

/* ---------------- convite do dono (sem abrir o Supabase) ---------------- */
async function convidar(c, email) {
  const redirect = linkPainel(c);
  const { data, error } = await sb.functions.invoke("ef-convite", { body: { loja_id: c.id, email, redirect } });
  if (!error && data && data.link) {
    // em vez do link de uso único do Supabase (que a prévia do WhatsApp pode "abrir" e queimar),
    // manda o link do painel com o código; ele só é usado quando o dono toca em "Salvar senha"
    try { const u = new URL(data.link), th = u.searchParams.get("token"), tp = u.searchParams.get("type");
      if (th) return { link: redirect + "?convite=" + encodeURIComponent(th) + "&tipo=" + encodeURIComponent(tp || "invite") }; } catch (e) {}
    return { link: data.link };
  }
  // função ainda não publicada: tenta só vincular (se o e-mail já foi convidado no Supabase)
  const r = await sb.rpc("ef_vincular_dono", { p_barbearia: c.id, p_email: email, p_papel: "dono" });
  if (!r.error) return { vinculado: true };
  return { falhou: true };
}
function convite(c) {
  modal(`<h2>Acesso do dono</h2><div class="campos"><div><label>E-mail do dono</label><input id="cvEmail" type="email" placeholder="dono@email.com" value="${esc((c.contato || {}).email || "")}"></div>
    <p class="muted" style="font-size:13px;margin:0">Gera o link para ele criar a senha e já vincula ao painel de ${esc(c.nome)}. O link vai pronto no WhatsApp.</p></div>
    <div class="fim"><button class="btn ghost" data-fechar>Fechar</button><button class="btn prim" id="cvOk">Gerar convite</button></div>`, () => {
    $("#cvOk").onclick = async () => {
      const email = $("#cvEmail").value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast("Confira o e-mail."); return; }
      $("#cvOk").disabled = true; const r = await convidar(c, email);
      const acesso = r.link ? preencher(MOD.boasVindas.acesso_convite, c, { link_convite: r.link }) : r.vinculado ? preencher(MOD.boasVindas.acesso_email, c, { email }) : null;
      if (!acesso) { $("#cvOk").disabled = false; toast("Não deu. Publique a função ef-convite ou convide o e-mail no Supabase (Authentication › Users › Invite)."); return; }
      const txt = preencher(MSG.geral, c) + "Seu acesso ao painel da " + c.nome + ": " + linkPainel(c) + "\n" + acesso;
      // botão de verdade (o Safari do iPhone bloqueia abrir o WhatsApp sozinho depois de esperar o servidor)
      $("#modal .modal").innerHTML = `<h2>Convite pronto</h2><p class="muted" style="font-size:13.5px">Mande para ${esc(c.contato && c.contato.responsavel || "o dono")}:</p>
        <textarea readonly style="min-height:150px;font-size:13.5px">${esc(txt)}</textarea>
        <div class="fim"><button class="btn ghost" data-fechar>Fechar</button><a class="btn zap" target="_blank" rel="noopener" href="${esc(zapHref(c, txt))}" data-fechar>Enviar no WhatsApp</a></div>`;
      carregar().then(tudo);
    };
  });
}

/* ---------------- modal ---------------- */
function modal(html, depois, classe) {
  fecharModal(); const d = document.createElement("div"); d.className = "modal-bg"; d.id = "modal"; d.innerHTML = `<div class="modal ${classe || ""}">${html}</div>`;
  d.addEventListener("click", e => { if (e.target.closest("[data-fechar]")) fecharModal(); }); document.body.appendChild(d); depois && depois();
}
function fecharModal() { const m = $("#modal"); if (m) { if (m._parar) m._parar(); m.remove(); } }

/* =========================================================
   ASSISTENTE: cliente novo / demo para prospect, com cronômetro
   ========================================================= */
$("#btnNovo").onclick = () => assistente("cliente");
$("#btnDemo").onclick = () => assistente("demo");
// zera as demos de teste deste aparelho (o mesmo navegador): a próxima abertura começa do zero
$("#btnResetDemo").onclick = () => {
  if (!confirm("Zerar as demos de teste deste aparelho? As alterações feitas nelas somem.")) return;
  try { Object.keys(localStorage).filter(k => k.startsWith("ef-demo:")).forEach(k => localStorage.removeItem(k)); toast("Demos zeradas. Ao abrir de novo, começam do zero."); }
  catch (e) { toast("Não consegui zerar neste navegador."); }
};
// LIMPEZA DE DADOS DE TESTE (sql/037): prévia sem apagar nada, depois confirmação digitada e um segundo toque
const ROTULO_LIMPEZA = { fidelidade_eventos: "Fidelidade (histórico)", assinatura_pagamentos: "Pagamentos de assinatura", assinaturas: "Assinaturas", ocupacoes: "Horários ocupados", reservas: "Reservas (5 min)", agendamentos: "Agendamentos", movimentos: "Caixa (movimentos)", ofi_os: "Ordens de serviço", ofi_veiculos: "Veículos", ofi_clientes: "Clientes da oficina", clientes: "Clientes da barbearia" };
async function limparTeste(c) {
  const { data, error } = await sb.rpc("ef_previa_limpeza", { p_barbearia: c.id });
  if (error) { toast(BB.erroAmigavel(error)); return; }
  mostrarLimpeza(data, c.id, c.nome);
}
async function limparTudo() {
  const { data, error } = await sb.rpc("ef_previa_limpeza", { p_barbearia: null });
  if (error) { toast(BB.erroAmigavel(error)); return; }
  mostrarLimpeza(data, null, "todas as barbearias");
}
function mostrarLimpeza(previa, id, nome) {
  const linhas = Object.keys(ROTULO_LIMPEZA).map(k => `<tr><td>${ROTULO_LIMPEZA[k]}</td><td style="text-align:right">${previa.contagens[k] || 0}</td></tr>`).join("");
  modal(`<h2>Limpar dados de teste</h2>
    <p class="muted" style="font-size:13.5px">${id ? "Barbearia: <b>" + esc(nome) + "</b>." : "Todas as barbearias (" + previa.lojas.length + ")."} Apaga o movimento de teste. <b>Não apaga</b> a configuração da barbearia (logo, cores, horários, serviços, equipe, produtos, planos, chave Pix, contato), nem os valores e a situação da EF, nem as notas fiscais, nem os avisos no celular.</p>
    <table class="t" style="width:100%;margin:10px 0"><tbody>${linhas}</tbody></table>
    <p><b>Total: ${previa.total} registro(s).</b> Não tem volta.</p>
    <label>Para confirmar, digite ${id ? "o nome da barbearia" : "<b>LIMPAR TUDO</b>"}</label>
    <input id="limpaConf" autocomplete="off" placeholder="${esc(id ? nome : "LIMPAR TUDO")}" style="width:100%">
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn bad" id="limpaGo" disabled>Apagar dados de teste</button></div>`, () => {
    const i = $("#limpaConf"), b = $("#limpaGo");
    const confere = () => id ? i.value.trim().toLowerCase() === nome.trim().toLowerCase() : i.value.trim().toUpperCase() === "LIMPAR TUDO";
    i.oninput = () => { b.disabled = !confere(); };
    b.onclick = async () => {
      if (!confere()) return;
      b.disabled = true; b.textContent = "Apagando…";
      const { data, error } = await sb.rpc("ef_limpar_dados_teste", { p_barbearia: id, p_confirmacao: i.value });
      if (error) { toast(BB.erroAmigavel(error)); b.disabled = false; b.textContent = "Apagar dados de teste"; return; }
      fecharModal(); toast("Apagado: " + data.total + " registro(s) de " + data.alvo + "."); carregar();
    };
  });
}
$("#btnLimpar").onclick = () => limparTudo();
// zera só a demo desta loja neste aparelho (a demo começa de novo com os dados de exemplo)
function zerarDemo(c) {
  if (!confirm("Zerar a demo de " + c.nome + " neste aparelho? As alterações feitas nela somem. Os clientes e dados reais não são tocados.")) return;
  try { localStorage.removeItem("ef-demo:s-" + String(c.slug).toLowerCase()); toast("Demo de " + c.nome + " zerada. Ao abrir, começa do zero."); }
  catch (e) { toast("Não consegui zerar neste navegador."); }
}
const slugDe = n => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
function slugLivre(base) { let s = base || "cliente", i = 2; while (clientes.some(c => c.slug === s)) s = (base.slice(0, 36) + "-" + i++); return s; }
async function enviarArq(lojaId, arq, nome) {
  const ext = arq.type === "image/webp" ? "webp" : "png", caminho = lojaId + "/" + nome + "-" + Date.now().toString(36) + "." + ext;
  const { error } = await sb.storage.from("logos").upload(caminho, arq, { contentType: arq.type, upsert: false, cacheControl: "31536000" });
  if (error) throw error;
  return sb.storage.from("logos").getPublicUrl(caminho).data.publicUrl;
}
// link de demo que funciona sem banco: a marca vai dentro do link
async function linkDemoEmbutido(x) {
  const json = JSON.stringify(x), bytes = new TextEncoder().encode(json);
  let tipo = "j", dados = bytes;
  if (window.CompressionStream) { tipo = "z"; dados = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); }
  let bin = ""; dados.forEach(b => { bin += String.fromCharCode(b); });
  const d = tipo + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return new URL("../../demo/?demo=1#d=" + d, location.href).href;
}

function assistente(tipo) {
  // o cronômetro só começa no primeiro toque ou digitação dentro do cadastro (não ao abrir)
  let t0 = null; const marcas = {};
  const comecar = () => { if (t0 == null) t0 = Date.now(); };
  const decorrido = () => t0 == null ? 0 : (Date.now() - t0) / 1000;
  let nicho = "barbearia", logo = null, analise = null, img = null, tema = null, modoForcado = null, criado = null, timer = null;
  let previaOk = false, concluido = false, original = null, ajuste = null, limpeza = null;
  // produtos do app (só barbearia): começa com os da base do nicho que não são "só no caixa"
  let prods = (MOD.barbearia.produtos || []).filter(p => p.situacao !== "caixa").map(p => ({ id: p.id, nome: p.nome, preco: p.preco, desc: p.desc || "", arq: null, url: "" }));
  let vendeMexido = false;
  const ehDemo = () => tipo === "demo";
  modal(`<div class="wiz"><div>
    <h2><span id="wTit"></span><span class="cron" id="wCron">0:00</span><button type="button" class="btn ghost wfechar" id="wFechar" aria-label="Fechar" title="Fechar">✕</button></h2>
    <div id="wForm" class="campos">
      <div class="seg" id="wTipo" style="width:100%"><button data-t="cliente" style="flex:1">Cliente novo (teste grátis)</button><button data-t="demo" style="flex:1">Demo para prospect</button></div>
      <div class="seg" id="wNicho" style="width:100%"><button data-n="barbearia" class="on" style="flex:1">Barbearia</button><button data-n="oficina" style="flex:1">Oficina</button></div>
      <div class="grid2"><div><label>Nome do negócio</label><input id="wNome" maxlength="80" placeholder="Barbearia do João" autocomplete="off"><small id="wDup" class="neg" hidden></small></div>
        <div><label>WhatsApp do dono (com DDD)</label><input id="wZap" type="tel" inputmode="tel" placeholder="42 99999-9999" autocomplete="off"></div></div>
      <div class="drop" id="wDrop" tabindex="0"><div class="prev" id="wPrev">Logo</div><div><b>Logo</b> <span class="so-pc">(arraste, clique ou cole com Ctrl+V)</span><span class="so-cel">(toque: galeria, câmera ou Arquivos)</span><small>Pode ser print do Instagram. Sem logo? Deixe em branco: sai um monograma com as iniciais.</small>
        <div class="paleta" id="wPaleta" style="margin-top:8px"></div></div><input type="file" id="wArq" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>
      <div class="wmodo"><div class="seg" id="wModo"><button data-m="">Fundo automático</button><button data-m="escuro">Escuro</button><button data-m="claro">Claro</button></div>
        <button type="button" class="btn ghost so-cel" id="wVerPrevia">Ver prévia</button></div>
      <div class="wprod" id="wProdBox"><label class="chk"><input type="checkbox" id="wVende"> <span><b>Vende produtos</b> (pomada, óleo…): mostra o botão “Produtos” no app do cliente</span></label>
        <div id="wProds" hidden><div id="wProdLista"></div><button type="button" class="btn mini" id="wProdMais">+ produto</button><small class="muted">Foto é opcional (dá para pôr depois). O dono também edita tudo no painel, na tela Produtos.</small></div></div>
      <details id="wMais"><summary>Mais opções (opcional)</summary><div class="campos" style="margin-top:10px">
        <div class="grid2"><div><label>Nome do dono</label><input id="wDono" maxlength="60" placeholder="João"></div><div><label>Cidade</label><input id="wCid" maxlength="80" placeholder="Ponta Grossa-PR"></div></div>
        <div class="grid2"><div><label>Endereço curto (vira o link)</label><input id="wSlug" maxlength="40"></div><div><label>Instagram (sem @)</label><input id="wInsta" maxlength="30"></div></div>
        <div class="grid2" id="wSoCliente"><div><label>E-mail do dono (para o acesso)</label><input id="wEmail" type="email" placeholder="dono@email.com"></div>
          <div class="grid2"><div><label>Mensalidade</label><input id="wMens" inputmode="decimal"></div><div><label>Dias de teste</label><input id="wDias" inputmode="numeric"></div></div></div>
        <div><label>Origem</label><select id="wOrig"><option>Indicação</option><option>Instagram</option><option>Visita</option><option>Escola/parceiro</option><option>Google</option><option>Outro</option></select></div>
      </div></details>
      <div class="fim" style="margin-top:4px"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn prim" id="wOk"></button></div>
    </div>
    <div id="wProc" hidden><div class="passos" id="wPassos"></div></div>
    <div id="wFim" hidden></div>
  </div>
  <div class="lado"><button type="button" class="btn so-cel fechar-previa" id="wFechaPrevia">Voltar ao cadastro</button><p class="leg" id="wLeg">Prévia do que o cliente vê no celular</p><div class="tel"><iframe id="wIf" title="Prévia"></iframe></div></div></div>`, () => {
    const box = $("#modal .modal"); box.style.width = "min(1080px,100%)"; box.style.padding = "0"; $("#modal").classList.add("tela-cheia");
    $("#modal")._parar = () => clearInterval(timer);
    // começa a contar no primeiro toque/digitação no formulário (o ✕ não conta)
    ["pointerdown", "input", "keydown"].forEach(ev => $("#wForm").addEventListener(ev, comecar, { passive: true }));
    $("#wFechar").onclick = () => { if (!criado && t0 != null && ($("#wNome").value.trim() || logo) && !confirm("Fechar e descartar este cadastro?")) return; fecharModal(); };
    timer = setInterval(() => { const s = decorrido(); const c = $("#wCron"); if (!c) return; c.textContent = fmtTempo(s); c.title = t0 == null ? "Começa quando você tocar ou digitar" : ""; c.classList.toggle("passou", s > 300); }, 500);
    const setTipo = t => { tipo = t; document.querySelectorAll("#wTipo button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
      $("#wTit").textContent = ehDemo() ? "Demo para prospect" : "Cliente novo"; $("#wOk").textContent = ehDemo() ? "Gerar demo e mensagem" : "Criar e montar a mensagem";
      $("#wSoCliente").hidden = ehDemo();
      if (!vendeMexido) { $("#wVende").checked = ehDemo(); pintarProds(); } };
    const setNicho = n => { nicho = n; document.querySelectorAll("#wNicho button").forEach(b => b.classList.toggle("on", b.dataset.n === n));
      const cm = MOD.comercial[n]; $("#wMens").value = cm.mensalidade.toFixed(2).replace(".", ","); $("#wDias").value = cm.dias_teste;
      $("#wNome").placeholder = n === "oficina" ? "Auto Center do João" : "Barbearia do João"; $("#wProdBox").hidden = n !== "barbearia"; recalcular(); carregarPrevia(); };
    $("#wTipo").onclick = e => { const b = e.target.closest("[data-t]"); if (b) setTipo(b.dataset.t); };
    $("#wNicho").onclick = e => { const b = e.target.closest("[data-n]"); if (b) setNicho(b.dataset.n); };
    $("#wModo").onclick = e => { const b = e.target.closest("[data-m]"); if (!b) return; modoForcado = b.dataset.m || null; marcarModo(); recalcular(); };
    const marcarModo = () => document.querySelectorAll("#wModo button").forEach(b => b.classList.toggle("on", (b.dataset.m || null) === modoForcado));
    let slugMexido = false;
    const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const checarDup = () => { const n = norm($("#wNome").value), d = n.length > 2 && clientes.find(c => norm(c.nome) === n);
      $("#wDup").hidden = !d; if (d) $("#wDup").textContent = "Já existe “" + d.nome + "” (" + (SIT[d.situacao] || d.situacao) + "). Confira para não duplicar."; };
    $("#wNome").addEventListener("input", checarDup);
    $("#wNome").oninput = () => { if (!slugMexido) $("#wSlug").value = slugLivre(slugDe($("#wNome").value)); if (!logo) recalcular(); else postarPrevia(); };
    $("#wSlug").oninput = () => { slugMexido = true; $("#wSlug").value = slugDe($("#wSlug").value); };
    // logo: clique, arrastar ou colar
    const drop = $("#wDrop");
    drop.onclick = () => $("#wArq").click();
    $("#wArq").onchange = e => { const f = e.target.files[0]; if (f) usarLogo(f); };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); }; drop.ondragleave = () => drop.classList.remove("on");
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); const f = [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (f) usarLogo(f); };
    const colar = e => { if (!$("#wForm") || $("#wForm").hidden) return; const f = [...(e.clipboardData || {}).files || []].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); usarLogo(f); } };
    document.addEventListener("paste", colar); const pararAntes = $("#modal")._parar; $("#modal")._parar = () => { pararAntes(); document.removeEventListener("paste", colar); };
    $("#wOk").onclick = criar;
    $("#wVende").onchange = () => { vendeMexido = true; pintarProds(); postarPrevia(); };
    $("#wProdMais").onclick = () => { prods.push({ id: "p" + U.uid(), nome: "", preco: 0, desc: "", arq: null, url: "" }); pintarProds(); const i = document.querySelectorAll("#wProdLista [data-pn]"); i[i.length - 1].focus(); };
    $("#wProdLista").oninput = e => { const t = e.target, k = +(t.dataset.pn || t.dataset.pp); if (isNaN(k) || !prods[k]) return;
      if (t.dataset.pn != null) prods[k].nome = t.value; else prods[k].preco = Math.max(0, parseFloat(t.value.replace(/[^\d,.]/g, "").replace(",", ".")) || 0); postarPrevia(); };
    $("#wProdLista").onclick = e => { const r = e.target.closest("[data-prm]"); if (r) { prods.splice(+r.dataset.prm, 1); pintarProds(); postarPrevia(); } };
    $("#wProdLista").onchange = e => { const t = e.target; if (t.dataset.pf == null) return; const f = t.files[0]; t.value = ""; if (!f) return;
      const k = +t.dataset.pf; prods[k].arq = f; if (prods[k].url) URL.revokeObjectURL(prods[k].url); prods[k].url = URL.createObjectURL(f); pintarProds(); postarPrevia(); };
    $("#wVerPrevia").onclick = () => { document.querySelector(".wiz").classList.add("com-previa"); postarPrevia(); };
    $("#wFechaPrevia").onclick = () => document.querySelector(".wiz").classList.remove("com-previa");
    marcarModo(); setTipo(tipo); setNicho("barbearia"); setTimeout(() => $("#wNome").focus(), 50);
  }, "wiz-modal");

  // a logo chega como veio (print do Instagram, JPG com fundo): limpa sozinho; "Ajustar" abre recorte/apagar com prévia
  async function usarLogo(f) {
    if (f.size > 15 * 1024 * 1024) { toast("Imagem muito grande."); return; }
    try { original = await EFMarca.carregar(f); ajuste = null; const r = EFMarca.limpar(original); await aplicarLogo(r.cv, r.info); comecar(); marcas.logo = decorrido(); }
    catch (e) { toast(e.message); return; }
  }
  async function aplicarLogo(cv, info) {
    img = cv; analise = EFMarca.analisar(cv); limpeza = info; logo = await EFMarca.arquivoDeTela(cv, "logo"); recalcular();
  }
  async function ajustarLogo() {
    if (!original) return;
    const r = await EFMarca.ajustar(original, ajuste || undefined); if (!r) return;
    ajuste = r.op; await aplicarLogo(r.cv, r.info);
  }
  function recalcular() {
    if (!logo) {      // sem logo: monograma na cor do tema padrão do nicho
      const base = Object.assign({}, MOD[nicho].tema); if (modoForcado) base.modo = modoForcado;
      const p = BB.PRESETS.find(x => x[0] === base.preset) || BB.PRESETS[0];
      const cv = EFMarca.monograma($("#wNome").value || "?", p[2], base.modo === "claro" ? "#FFFFFF" : p[3]);
      img = cv; analise = EFMarca.analisar(cv);
    }
    tema = Object.assign({}, MOD[nicho].tema, EFMarca.temaDaLogo(analise, nicho, modoForcado || undefined));
    if (!logo && !modoForcado) tema.modo = MOD[nicho].tema.modo;
    if (!logo) { delete tema.cores; delete tema.cor1; delete tema.cor2; }
    if (tema.cores) { tema.cor1 = tema.cores[tema.modo].cor1; tema.cor2 = tema.cores[tema.modo].cor2; }
    const ic = EFMarca.icone(img, analise, tema, 256), arte = EFMarca.arteParaModo(img, analise, tema.modo, 600);
    marcas.icone = ic.toDataURL("image/png"); marcas.arte = arte.toDataURL("image/png");
    $("#wPrev").innerHTML = `<img src="${marcas.icone}" alt="">`;
    const cs = tema.cores ? [tema.cores[tema.modo].cor1, tema.cores[tema.modo].cor2] : [];
    const nomeP = (BB.PRESETS.find(x => x[0] === tema.preset) || [0, tema.preset])[1];
    const feito = limpeza && logo ? [limpeza.fundo && "fundo removido", limpeza.redonda && "recorte redondo"].filter(Boolean).join(", ") : "";
    $("#wPaleta").innerHTML = (logo ? "" : "<span>monograma · </span>") + cs.map(c => `<i style="background:${c}" title="${c}"></i>`).join("") + `<span>tema ${esc(nomeP)} · fundo ${tema.modo}${!modoForcado && logo ? " (pela logo)" : ""}${feito ? " · " + feito : ""}</span>`
      + (logo ? `<button type="button" class="btn mini ghost" id="wAjustar">Ajustar logo</button>` : "");
    const aj = $("#wAjustar"); if (aj) aj.onclick = e => { e.stopPropagation(); ajustarLogo(); };
    postarPrevia();
  }
  function pintarProds() {
    const on = $("#wVende").checked; $("#wProds").hidden = !on;
    $("#wProdLista").innerHTML = prods.map((p, i) => `<div class="wprod-l"><label class="wprod-ft" title="Foto">${p.url ? `<img src="${esc(p.url)}" alt="">` : "+ foto"}<input type="file" accept="image/*" data-pf="${i}" hidden></label>
      <input data-pn="${i}" value="${esc(p.nome)}" placeholder="Nome do produto" maxlength="60"><input data-pp="${i}" value="${p.preco ? String(p.preco).replace(".", ",") : ""}" placeholder="R$" inputmode="decimal" class="wprod-pr">
      <button type="button" class="btn mini ghost" data-prm="${i}" aria-label="Tirar">✕</button></div>`).join("");
  }
  // o que vai para o cadastro: os do app + os "só no caixa" da base (bebidas)
  function produtosDoCadastro() {
    const app = prods.filter(p => p.nome.trim()).map(p => ({ id: p.id, nome: p.nome.trim(), preco: +p.preco || 0, desc: p.desc || "", foto: "", situacao: "" }));
    return app.concat((MOD.barbearia.produtos || []).filter(p => p.situacao === "caixa").map(p => Object.assign({}, p)));
  }
  function lojaPrevia() {
    const m = JSON.parse(JSON.stringify(MOD[nicho]));
    return Object.assign({ id: "previa", slug: "previa", nome: $("#wNome").value.trim() || ($("#wNome").placeholder), slogan: "", cidade: $("#wCid").value.trim(), endereco: "", mapa: "", telefone: "",
      whatsapp: "", instagram: "", logo_url: marcas.icone || "", logo_arte_url: marcas.arte || "", textos: {}, modulos: {}, intervalo_min: 30, dias_agenda: 21, antecedencia_min: 15,
      barbeiros: [{ id: "b1", nome: "Barbeiro 1", dias: [1, 2, 3, 4, 5, 6], especialidade: "" }], especiais: [], folgas: [] }, m, { tema: tema || m.tema, logo_url: marcas.icone || "", logo_arte_url: marcas.arte || "" },
      nicho === "barbearia" ? { modulos: Object.assign({}, m.modulos, { vende_produtos: $("#wVende").checked }), whatsapp: $("#wVende").checked ? "5500000000000" : "",
        produtos: produtosDoCadastro().map(p => { const o = prods.find(x => x.id === p.id); return Object.assign(p, { foto: o && o.url || "" }); }) } : {});
  }
  function carregarPrevia() {
    previaOk = false; const f = $("#wIf"); if (!f) return;
    $("#wLeg").textContent = nicho === "oficina" ? "Prévia do link da OS que o cliente recebe" : "Prévia do link de agendamento do cliente";
    f.src = nicho === "oficina" ? "../../oficina/os/?previa=1" : "../?previa=1";
  }
  function postarPrevia() { const f = $("#wIf"); if (f && previaOk && f.contentWindow) f.contentWindow.postMessage({ tipo: "ef-previa", loja: lojaPrevia() }, location.origin); }
  const ouvir = e => { if (e.origin === location.origin && e.data && e.data.tipo === "ef-previa-pronta") { previaOk = true; postarPrevia(); } };
  window.addEventListener("message", ouvir);

  async function criar() {
    const nome = $("#wNome").value.trim(), zap = BB.foneZap($("#wZap").value), slug = $("#wSlug").value.trim() || slugLivre(slugDe(nome));
    if (nome.length < 2) { toast("Digite o nome do negócio."); $("#wNome").focus(); return; }
    if (zap.length < 12) { toast("Confira o WhatsApp do dono (com DDD)."); $("#wZap").focus(); return; }
    if (!/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(slug) || clientes.some(c => c.slug === slug)) { toast("Esse endereço curto já existe ou está inválido. Ajuste em “Mais opções”."); $("#wMais").open = true; return; }
    const email = ehDemo() ? "" : $("#wEmail").value.trim().toLowerCase();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast("Confira o e-mail do dono."); return; }
    $("#wForm").hidden = true; $("#wProc").hidden = false;
    const P = [["base", "Cadastro com a base do nicho (serviços, horários, textos)"], ["visual", "Visual pela logo: ícone, capa clara e escura, cores legíveis"]];
    if (!ehDemo()) P.push(["acesso", "Acesso do dono ao painel"]);
    P.push(["msg", ehDemo() ? "Link da demonstração e mensagem pronta" : "Mensagem de boas-vindas com os links"]);
    const est = {}, seg = {};
    const pintar = () => { $("#wPassos").innerHTML = P.map(([k, t]) => `<div class="${est[k] || ""}"><i>${est[k] === "ok" ? "✓" : est[k] === "av" ? "!" : ""}</i><span>${t}</span><small>${seg[k] != null ? seg[k].toFixed(1) + " s" : ""}</small></div>`).join(""); };
    const passo = async (k, f) => { est[k] = "rod"; pintar(); const a = performance.now(); try { const r = await f(); est[k] = r === "aviso" ? "av" : "ok"; return r; } finally { seg[k] = (performance.now() - a) / 1000; pintar(); } };
    pintar();
    try {
      const m = JSON.parse(JSON.stringify(MOD[nicho])), cm = MOD.comercial[nicho];
      const dias = Math.max(0, parseInt($("#wDias").value, 10) || cm.dias_teste), mens = parseFloat(String($("#wMens").value).replace(",", ".")) || cm.mensalidade;
      const contato = { responsavel: $("#wDono").value.trim(), whatsapp: zap, email, origem: $("#wOrig").value };
      // 1. cadastro
      await passo("base", async () => {
        const p = Object.assign({}, m, { nicho, nome, slug, whatsapp: zap, cidade: $("#wCid").value.trim(), instagram: $("#wInsta").value.trim().replace(/^@/, ""),
          situacao: ehDemo() ? "demo" : "teste", vencimento: ehDemo() ? null : U.addDias(hoje(), dias), mensalidade: mens, contato, logo_url: "", logo_arte_url: "" },
          nicho === "barbearia" ? { modulos: Object.assign({}, m.modulos, { vende_produtos: $("#wVende").checked }), produtos: $("#wVende").checked ? produtosDoCadastro() : m.produtos } : {});
        const { data: id, error } = await sb.rpc("ef_salvar_barbearia", { p }); if (error) throw error;
        criado = { id, nicho, nome, slug, whatsapp: zap, contato, situacao: p.situacao, vencimento: p.vencimento, mensalidade: mens, dominio: null };
      });
      // 2. visual
      let tm = tema;
      await passo("visual", async () => {
        const fonte = logo || await EFMarca.arquivoDeTela(img, "monograma");
        const r = await EFMarca.montarPelaLogo(fonte, { limpar: false, fundoLogo: logo && limpeza ? limpeza.corFundo : null, nicho, temaAtual: MOD[nicho].tema, modo: modoForcado || (logo ? undefined : tema.modo), enviar: (f, n) => enviarArq(criado.id, f, n) });
        tm = r.tema; if (!logo) { delete tm.cores; delete tm.cor1; delete tm.cor2; }
        const extra = {};
        // fotos dos produtos marcados no cadastro (reduzidas para JPG antes de subir)
        if (nicho === "barbearia" && $("#wVende").checked && prods.some(p => p.arq && p.nome.trim())) {
          const lista = produtosDoCadastro();
          for (const p of prods) { if (!p.arq || !p.nome.trim()) continue; const it = lista.find(x => x.id === p.id);
            try { it.foto = await enviarArq(criado.id, await BB.reduzirFoto(p.arq), "produto-" + p.id); } catch (e) { console.warn(e); } }
          extra.produtos = lista;
        }
        const { error } = await sb.rpc("ef_salvar_barbearia", { p: Object.assign({ id: criado.id, tema: tm, logo_url: r.logo_url, logo_arte_url: r.logo_arte_url }, extra) }); if (error) throw error;
        criado.logo_url = r.logo_url;
      });
      // 3. acesso do dono
      let acesso = MOD.boasVindas.acesso_depois;
      if (!ehDemo()) await passo("acesso", async () => {
        if (!email) return "aviso";
        const r = await convidar(criado, email);
        if (r.link) { acesso = preencher(MOD.boasVindas.acesso_convite, criado, { link_convite: r.link }); return; }
        if (r.vinculado) { acesso = preencher(MOD.boasVindas.acesso_email, criado, { email }); return; }
        return "aviso";
      });
      // 4. mensagem
      let txt = "", linkDemo = "";
      await passo("msg", async () => {
        if (ehDemo()) {
          linkDemo = DEMO ? await linkDemoEmbutido({ n: nome, h: nicho, s: slug, c: $("#wCid").value.trim(), t: Object.assign({}, tm, { artes: undefined }),
            l: EFMarca.dataUrl(EFMarca.icone(img, analise, tm, 160), 160, .8), a: EFMarca.dataUrl(EFMarca.arteParaModo(img, analise, tm.modo, 360), 360, .8),
            v: nicho === "barbearia" && $("#wVende").checked ? 1 : 0, p: nicho === "barbearia" && $("#wVende").checked ? produtosDoCadastro().map(x => [x.nome, x.preco, x.desc, x.situacao]) : undefined }) : linkDemoSlug(criado);
          txt = preencher(MOD.demo[nicho], criado, { link_demo: linkDemo, link_app: soCliente(linkDemo) });
        } else txt = preencher(MOD.boasVindas[nicho], criado, { acesso });
      });
      const parcial = decorrido();
      await carregar(); tudo();
      mostrarFim(txt, linkDemo, parcial, email);
    } catch (e) {
      console.error(e); toast(e.message && !e.code ? e.message : BB.erroAmigavel(e));
      $("#wProc").hidden = true; $("#wForm").hidden = false;
      if (criado) { $("#wOk").textContent = "Tentar de novo"; toast("O cadastro foi criado, mas algo falhou depois. Abra a ficha para terminar."); }
    }
  }

  function mostrarFim(txt, linkDemo, parcial, email) {
    const c = criado, ln = [];
    if (ehDemo()) ln.push(["Demonstração (painel + celular)", linkDemo], ["Só o celular do cliente (para o barbeiro ver como fica)", soCliente(linkDemo), true]);
    else { if (linkCliente(c)) ln.push(["Link do cliente (agendamento)", linkCliente(c)]); ln.push(["Painel do dono", linkPainel(c)]); }
    $("#wFim").hidden = false;
    $("#wFim").innerHTML = `<div class="links">${ln.map(([r, u], i) => `<div><label>${r}</label><div class="linkbox"><input readonly value="${esc(u)}"><button class="btn" data-cp="${i}">Copiar</button><a class="btn" target="_blank" rel="noopener" href="${esc(u)}">Abrir</a></div>${ehDemo() ? `<div class="linkbox" style="margin-top:6px"><a class="btn" target="_blank" rel="noopener" href="${esc(zapMim("Checar antes de mandar · " + c.nome + "\n" + r + ":\n" + u))}">Enviar para mim</a><a class="btn zap" target="_blank" rel="noopener" href="${esc(zapHref(c, ln[i][2] ? preencher(MOD.demoApp[c.nicho] || MOD.demoApp.barbearia, c, { link_app: u }) : preencher(MOD.demo[c.nicho] || MOD.demo.barbearia, c, { link_demo: u, link_app: soCliente(u) })))}">Enviar ao ${ofi(c) ? "dono" : "barbeiro"}</a></div>` : ""}</div>`).join("")}</div>
      <label style="margin-top:12px">Mensagem para ${esc(c.contato.responsavel || "o dono")} (pode editar)</label><textarea id="wMsg">${esc(txt)}</textarea>
      ${!ehDemo() && !email ? `<p class="muted" style="font-size:12.5px;margin:6px 0 0">Sem e-mail do dono: o acesso fica para depois (“Sem dono com acesso” em O que precisa de você).</p>` : ""}
      <div class="fim" style="flex-wrap:wrap"><a class="btn ghost" href="${esc(linkFicha(c))}">Abrir ficha (ajuste fino)</a><button class="btn" id="wCopiar">Copiar mensagem</button>
        <a class="btn" id="wMim" target="_blank" rel="noopener">Enviar para mim (checar)</a>
        <a class="btn zap" id="wEnviar" target="_blank" rel="noopener">Enviar no WhatsApp ${c.contato.responsavel ? "de " + esc(c.contato.responsavel) : "do dono"}</a></div>
      <div id="wTempo" style="margin-top:12px"></div>`;
    $("#wFim").querySelectorAll("[data-cp]").forEach(b => b.onclick = () => copiar(ln[+b.dataset.cp][1], "Link copiado."));
    $("#wCopiar").onclick = () => { copiar($("#wMsg").value, "Mensagem copiada."); concluir(); };
    const atualizarZap = () => { $("#wEnviar").href = "https://wa.me/" + BB.foneZap(c.whatsapp) + "?text=" + encodeURIComponent($("#wMsg").value); $("#wMim").href = zapMim($("#wMsg").value); };
    $("#wMsg").oninput = atualizarZap; atualizarZap();
    const aoEnviar = e => { if (e.target.closest && e.target.closest("#wEnviar")) setTimeout(concluir, 0); };
    window.addEventListener("click", aoEnviar, true); const pa = $("#modal")._parar; $("#modal")._parar = () => { pa && pa(); window.removeEventListener("click", aoEnviar, true); };
    $("#wTempo").innerHTML = `<div class="muted" style="font-size:13px">Pronto para enviar em ${fmtTempo(parcial)}. O cronômetro para quando você enviar ou copiar a mensagem.</div>`;
  }
  async function concluir() {
    if (concluido || !criado) return; concluido = true; clearInterval(timer);
    comecar(); const s = Math.round(decorrido());
    const onboarding = { inicio: new Date(t0).toISOString(), fim: new Date().toISOString(), segundos: s, tipo, com_logo: !!logo };
    await sb.rpc("ef_salvar_barbearia", { p: { id: criado.id, onboarding, ultimo_contato: new Date().toISOString() } });
    const ok = s <= 300;
    $("#wTempo").innerHTML = `<div class="pronto-tempo ${ok ? "" : "ruim"}">${ok ? "✓" : "!"} ${ehDemo() ? "Demo pronta" : "Cliente no ar"} em ${fmtTempo(s)} ${ok ? "(dentro da meta de 5 min)" : "(passou da meta de 5 min)"}</div>`;
    const c = $("#wCron"); if (c) { c.textContent = fmtTempo(s); c.classList.toggle("passou", !ok); }
    await carregar(); tudo();
  }
}
})();
