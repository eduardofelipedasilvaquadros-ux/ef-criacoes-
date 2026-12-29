/* =========================================================
   Área da Fenrir Digital: gestão dos clientes do SaaS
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
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const FORMAS = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", transferencia: "Transferência", boleto: "Boleto", outro: "Outro" };
const SIT = { lead: "Lead", demo: "Demo", teste: "Teste grátis", pagante: "Pagante", suspenso: "Suspenso", cancelado: "Cancelado" };
const ORDEM_SIT = ["todos", "lead", "demo", "teste", "pagante", "suspenso", "cancelado"];
let clientes = [], pagamentos = null, conta = { email: "" }, filtroSit = "todos", filtroNicho = "todos", busca = "", ordem = "urgente", verTodas = false, fichaId = null;
// valor mensal de um cliente = mensalidade + adicionais por mês - desconto (valores da tabela ef_valores)
const totalMes = v => Math.max(0, (+v.mensalidade || 0) + (v.adicionais || []).reduce((s, a) => s + (+a.valor || 0), 0) - (+v.desconto || 0));

/* ---------------- entrada ---------------- */
async function carregar() {
  const { data, error } = await sb.rpc("ef_resumo_clientes");
  if (error || data === null) throw error || new Error("SEM_PERMISSAO");
  clientes = data.map(c => { const o = Object.assign({ situacao: c.ativo ? "pagante" : "suspenso", contato: {}, onboarding: {}, mensalidade: 0 }, c);
    if (o.valores) o.mensalidade = totalMes(o.valores); return o; });
  await carregarPagamentos();
  await carregarWpp();
  await carregarMapa();
}

/* ---------------- Mapa da Empresa (SQL 045): resumo dentro desta tela ---------------- */
// caixa da própria EF (mapa_caixa) é separado da "Receita mensal" dos clientes do SaaS: não soma nem duplica
let mapa = null;
async function carregarMapa() {
  try {
    const [cx, ld, ap] = await Promise.all([
      sb.from("mapa_caixa").select("tipo,data,centavos,situacao"),
      sb.from("mapa_leads").select("etapa"),
      sb.from("mapa_aprovacoes").select("status"),
    ]);
    if (cx.error || ld.error || ap.error) { mapa = null; return; }
    const m = hoje().slice(0, 7);
    const doMes = cx.data.filter(l => String(l.data).slice(0, 7) === m && l.situacao !== "cancelada");
    const soma = f => doMes.filter(f).reduce((s, l) => s + (+l.centavos || 0), 0) / 100;
    const etapas = {};
    ld.data.forEach(l => { etapas[l.etapa || "novo"] = (etapas[l.etapa || "novo"] || 0) + 1; });
    mapa = {
      recebido: soma(l => l.tipo === "entrada" && l.situacao !== "prevista"),
      previsto: soma(l => l.tipo === "entrada" && l.situacao === "prevista"),
      leads: ld.data.length, etapas,
      pendentes: ap.data.filter(a => a.status === "pendente").length,
    };
  } catch (_) { mapa = null; }
}
function mapaCard() {
  if (!mapa) return "";
  const top = Object.entries(mapa.etapas).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${esc(k)} ${n}`).join(" · ");
  return `<div class="card ef-rec mapa-resumo"><small>Mapa da Empresa (caixa e vendas da EF)</small>
    <div class="leg"><span>Recebido no mês: <em>${brl(mapa.recebido)}</em></span><span>Previsto: <em>${brl(mapa.previsto)}</em></span></div>
    <div class="leg"><span>${mapa.leads} leads${top ? " · " + top : ""}</span><span class="${mapa.pendentes ? "neg" : ""}">${mapa.pendentes} para aprovar</span></div>
    <div class="leg"><a class="btn mini" href="mapa/">Abrir Mapa da Empresa</a></div></div>`;
}
// plano da barbearia (SQL 044): básico R$ 69,00 ou com WhatsApp automático R$ 109,90. Sem o SQL ainda: nada muda na tela
const PLANOS = { basico: { nome: "Básico", valor: 69 }, whatsapp: { nome: "Com WhatsApp", valor: 109.9 } };
const CUSTO_MSG = 0.035; // tabela da Meta para o Brasil (mensagem de utilidade), sem impostos
async function carregarWpp() {
  try { const { data, error } = await sb.rpc("ef_wpp_resumo"); if (error || !data) return; clientes.forEach(c => { if (data[c.id]) c.wpp = data[c.id]; }); }
  catch (_) { /* SQL 044 ainda não aplicado */ }
}
const planoDe = c => (c.wpp && PLANOS[c.wpp.plano]) ? c.wpp.plano : "basico";
async function mudarPlano(c) {
  const novo = planoDe(c) === "whatsapp" ? "basico" : "whatsapp", P = PLANOS[novo];
  if (!confirm(novo === "whatsapp"
    ? `Ligar o WhatsApp automático para ${c.nome}?\nO plano passa a ser ${P.nome} (${brl(P.valor)} por mês). Os clientes que pedirem recebem confirmação e lembrete no WhatsApp.`
    : `Voltar ${c.nome} para o plano ${P.nome} (${brl(P.valor)} por mês)?\nAs mensagens que ainda estão na fila deixam de sair.`)) return;
  const { error } = await sb.rpc("ef_definir_plano", { p_id: c.id, p_plano: novo });
  if (error) { toast(BB.erroAmigavel(error)); return; }
  const base = c.valores ? +c.valores.mensalidade || 0 : 0;
  if (base !== P.valor && confirm(`Plano mudado. Mudar também a mensalidade de ${brl(base)} para ${brl(P.valor)}?`)) {
    const { error: e2 } = await sb.rpc("ef_salvar_valores", { p_id: c.id, p: { mensalidade: P.valor } });
    toast(e2 ? (/DESCONTO_MAIOR/.test(e2.message || "") ? "Plano mudado, mas o desconto ficou maior que a mensalidade. Ajuste em Valores." : BB.erroAmigavel(e2)) : "Plano e mensalidade atualizados.");
  } else toast("Plano mudado para " + P.nome + ".");
  await carregar(); tudo();
}
// pagamentos guardados um a um (SQL 043). Sem a tabela ainda: pagamentos = null e a tela usa o "Pagou" antigo
async function carregarPagamentos() {
  const desde = U.addDias ? U.addDias(hoje(), -400) : new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  try {
    const { data, error } = await sb.from("ef_pagamentos").select("id,barbearia_id,valor,dias,forma,pago_em,obs,criado_em").gte("pago_em", desde).order("pago_em", { ascending: false }).order("criado_em", { ascending: false });
    pagamentos = error ? null : (data || []);
  } catch (e) { pagamentos = null; }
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
  // este aparelho é da EF: as demos abertas aqui não contam visita nem mandam aviso (SQL 043)
  try { localStorage.setItem("ef_aparelho_ef", "1"); } catch (e) {}
  abrirDoAviso();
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
const svc = c => c.nicho === "servicos";      // orçamentos de serviços (saas/orcamentos)
const nomeNicho = c => ofi(c) ? "Oficina" : svc(c) ? "Orçamentos" : "Barbearia";
const uso = c => svc(c) ? "—" : ofi(c) ? (c.os_30d || 0) : (c.agend_30d || 0);
const zapDe = c => String((c.contato && c.contato.whatsapp) || c.whatsapp || "").replace(/\D/g, "");
const donoDe = c => ((c.contato && c.contato.responsavel) || "").split(" ")[0] || "tudo bem";
function quando(iso) {
  if (!iso) return "—";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return "agora"; if (m < 60) return "há " + m + " min"; const h = Math.round(m / 60); if (h < 24) return "há " + h + " h";
  const d = Math.round(h / 24); return d === 1 ? "ontem" : "há " + d + " dias";
}
// marcos da demo (SQL 043): quando o prospect agendou / aprovou um orçamento / tocou em "Quero"
const marcoDe = (c, m) => { const t = (c.demo_marcos || {})[m]; return t && !isNaN(Date.parse(t)) ? t : null; };
const ultimoSinal = c => [c.demo_visto_em, marcoDe(c, "agendou"), marcoDe(c, "aprovou"), marcoDe(c, "quero")].filter(Boolean).sort().pop() || c.demo_visto_em;
function marcosTxt(c, semQuero) {
  const t = []; const a = marcoDe(c, "agendou"), o = marcoDe(c, "aprovou"), q = marcoDe(c, "quero");
  if (a) t.push("agendou " + quando(a)); if (o) t.push("aprovou um orçamento " + quando(o)); if (q && !semQuero) t.push("tocou em “Quero” " + quando(q));
  return t.join(" · ");
}
function linkCliente(c) {
  if (ofi(c) || svc(c)) return null;
  const base = (window.EF_SAAS || {}).DOMINIO_BASE;
  if (c.dominio) return "https://" + c.dominio + "/"; if (base && !DEMO) return "https://" + c.slug + "." + base + "/";
  return new URL("../?b=" + c.slug, location.href).href;
}
const linkPainel = c => new URL(svc(c) ? "../../orcamentos/painel/" : ofi(c) ? "../../oficina/painel/" : "../painel/", location.href).href;
const linkFicha = c => svc(c) ? "../../orcamentos/painel/?loja=" + c.id + "#conta" : (ofi(c) ? "../../oficina/painel/" : "../painel/") + "?loja=" + c.id + "&v=config";
// valores de venda: página só da EF (o dono não vê), não fica dentro do painel dele
const linkValores = c => new URL("valores.html?id=" + c.id, location.href).href;
const linkDemoSlug = c => svc(c) ? new URL("../../orcamentos/painel/?demo=1&nome=" + encodeURIComponent(c.nome || ""), location.href).href : new URL("../../demo/?demo=" + c.slug, location.href).href;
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
  cobrar: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. A mensalidade do sistema da {loja} ({valor}) venceu em {vencimento}. Consegue acertar hoje? Se já pagou, me manda o comprovante que eu dou baixa. Obrigado!",
  teste_fim: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. Seu teste grátis do sistema da {loja} vai até {vencimento}. Tá gostando? Para continuar é só {valor} por mês, sem fidelidade. Posso deixar ativo?",
  demo_aberta: "Olá, {dono}! Vi que você abriu a demonstração da {loja}. O que achou? Quer que eu deixe o seu pronto para usar? São 30 dias grátis, sem cartão.",
  demo_lembrar: "Olá, {dono}! Conseguiu ver a demonstração do sistema com a marca da {loja}? Segue o link de novo: {link_demo}",
  parado: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. Vi que o sistema da {loja} ainda está paradinho. Quer que eu te ajude a começar? Em 10 minutos por chamada eu te mostro tudo.",
  geral: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. "
};
// mensagens prontas editáveis (Ajustes › Mensagens prontas): o texto editado fica salvo neste aparelho
const MSG_NOMES = { cobrar: "Cobrança", teste_fim: "Fim do teste", demo_aberta: "Demo aberta", demo_lembrar: "Lembrar a demo", parado: "Cliente parado", geral: "Conversa geral" };
let msgsProprias = {}; try { msgsProprias = JSON.parse(localStorage.getItem("ef_msgs") || "{}") || {}; } catch (e) {}
const msg = k => typeof msgsProprias[k] === "string" && msgsProprias[k].trim() ? msgsProprias[k] : MSG[k];
// saúde do cliente pelo uso dos últimos 30 dias (agendamentos na barbearia, OS na oficina)
const SAUDE = { ok: "Usando bem", meio: "Uso baixo", ruim: "Não está usando", novo: "Começando agora" };
function saude(c) {
  if (svc(c) || !["teste", "pagante"].includes(c.situacao)) return "";
  const u = uso(c), [bom, pouco] = ofi(c) ? [8, 2] : [30, 5];
  if (u >= bom) return "ok"; if (u >= pouco) return "meio";
  return Date.now() - Date.parse(c.criado_em) < 7 * 864e5 ? "novo" : "ruim";
}
const bolinha = c => { const k = saude(c); return k ? `<span class="saude s-${k}" title="${SAUDE[k]}"></span>` : ""; };
// WhatsApp da EF (config.js › EF_WHATSAPP): "Enviar para mim" para checar os links antes do dono ver
const zapEF = () => String((window.EF_SAAS || {}).EF_WHATSAPP || "").replace(/\D/g, "");
const zapMim = txt => "https://wa.me/" + (zapEF() ? BB.foneZap(zapEF()) : "") + "?text=" + encodeURIComponent(txt);
const zapHref = (c, txt) => "https://wa.me/" + (zapDe(c) ? BB.foneZap(zapDe(c)) : "") + "?text=" + encodeURIComponent(txt);

/* ---------------- tela ---------------- */
function tudo() { kpis(); pendencias(); filtros(); lista(); if (fichaId) pintarFicha(); }
function kpis() {
  const cont = k => clientes.filter(c => c.situacao === k).length;
  const pag = clientes.filter(c => c.situacao === "pagante"), teste = clientes.filter(c => c.situacao === "teste");
  const mrr = pag.reduce((s, c) => s + (+c.mensalidade || 0), 0), prev = teste.reduce((s, c) => s + (+c.mensalidade || 0), 0), tot = mrr + prev;
  const atras = pag.filter(c => c.vencimento && diasAte(c.vencimento) < 0), aReceber = atras.reduce((s, c) => s + (+c.mensalidade || 0), 0);
  const ofis = clientes.filter(ofi), exced = ofis.reduce((s, c) => s + Math.max(0, (c.notas_mes || 0) - (c.notas_incluidas || 100)), 0);
  const pct = v => (tot ? v / tot * 100 : 0).toFixed(1) + "%";
  $("#kpis").innerHTML = `<div class="card ef-rec"><small>Receita mensal</small>
    <div class="val">${brl(mrr)}<span> por mês · ${pag.length} pagante${pag.length === 1 ? "" : "s"}</span></div>
    ${tot ? `<div class="meta" title="Pagantes e testes grátis"><b style="width:${pct(mrr)}"></b><i style="width:${pct(prev)}"></i></div>` : ""}
    <div class="leg"><span>${prev ? `Se ${teste.length === 1 ? "o teste fechar" : "os " + teste.length + " testes fecharem"}: <em>${brl(tot)}</em>` : "Nenhum teste grátis agora"}</span>
      <span class="${atras.length ? "neg" : ""}">${atras.length ? brl(aReceber) + " atrasado" + (atras.length > 1 ? " (" + atras.length + ")" : "") : "tudo em dia"}</span></div>
    ${exced ? `<div class="leg"><span>+ ${brl(exced * .25)} de notas extras neste mês</span></div>` : ""}
    ${pagamentos ? (() => { const m = hoje().slice(0, 7), doMes = pagamentos.filter(p => String(p.pago_em).slice(0, 7) === m), soma = doMes.reduce((t, p) => t + (+p.valor || 0), 0);
      return `<div class="leg rec-mes"><span>Recebido em ${MESES[+m.slice(5, 7) - 1]}: <em>${brl(soma)}</em>${doMes.length ? " · " + doMes.length + " pagamento" + (doMes.length > 1 ? "s" : "") : ""}</span></div>`; })() : ""}</div>
  ${mapaCard()}
  <div class="funil">${["lead", "demo", "teste", "pagante"].map(k => `<button data-funil="${k}" class="${filtroSit === k ? "on" : ""} ${k === "pagante" ? "ok" : ""}" title="Mostrar só ${SIT[k]}"><b>${cont(k)}</b><small>${k === "teste" ? "Teste" : SIT[k]}</small></button>`).join("")}</div>`;
}
// funil: um toque filtra a lista (outro toque no mesmo volta para Todos)
$("#kpis").onclick = e => { const b = e.target.closest("[data-funil]"); if (!b) return; filtroSit = filtroSit === b.dataset.funil ? "todos" : b.dataset.funil; kpis(); filtros(); lista();
  const f = document.querySelector(".ef-filtros"); if (f && f.scrollIntoView) f.scrollIntoView({ behavior: "smooth", block: "start" }); };

function pendencias() {
  const P = [], btn = (cls, txt, attrs) => `<button class="btn mini ${cls}" ${attrs}>${txt}</button>`;
  const zap = (c, k, txt) => `<a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg(k), c)))}">${txt}</a>`;
  const fichaBt = c => btn("ghost", "Abrir", `data-ficha="${c.id}"`);
  const hj = hoje(), contatoRecente = c => c.ultimo_contato && Date.now() - Date.parse(c.ultimo_contato) < 2 * 864e5;
  // ordem: dinheiro e urgência (quem deve > quem abriu a demo > teste acabando > acesso > demo parada > cliente parado)
  const add = (rank, peso, cls, c, motivo, det, acts) => P.push({ id: c.id, rank, peso, html: `<div class="pc ${cls}"><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || BB.urlArq(c.logo_arte_url) || "icones/ef-192.png")}" alt="">
    <div class="pc-txt"><div class="q">${motivo}</div><h3>${esc(c.nome)}</h3><p>${det}</p></div><div class="bts">${acts}</div></div>` });
  clientes.filter(c => c.situacao === "pagante" && c.vencimento && c.vencimento < hj).forEach(c => { const d = -diasAte(c.vencimento);
    add(0, -(+c.mensalidade || 1) * d, "bad", c, `<b>Pagamento vencido</b> há ${d} dia${d > 1 ? "s" : ""}`, `${brl(c.mensalidade)} · venceu ${U.dataCurta(c.vencimento)}${contatoRecente(c) ? " · cobrado " + quando(c.ultimo_contato) : ""}`,
      zap(c, "cobrar", "Cobrar") + btn("ok", "Pagou", `data-pagar="${c.id}" data-dias="30"`) + fichaBt(c)); });
  clientes.filter(c => ["lead", "demo"].includes(c.situacao) && c.demo_visto_em && Date.now() - Date.parse(c.demo_visto_em) < 3 * 864e5
    && !(c.ultimo_contato && c.ultimo_contato > ultimoSinal(c))).forEach(c => { const mq = marcoDe(c, "quero"), ma = marcoDe(c, "agendou") || marcoDe(c, "aprovou");
    add(mq ? .5 : 1, -Date.parse(ultimoSinal(c)), "quente", c, mq ? `<b>Tocou em “Quero no meu negócio”</b> ${quando(mq)}` : ma ? `<b>${marcoDe(c, "aprovou") ? "Aprovou um orçamento" : "Agendou"} na demo</b> ${quando(ma)}` : `<b>Abriu a demonstração</b> ${quando(c.demo_visto_em)}`,
      `${c.demo_visitas || 1} visita${(c.demo_visitas || 1) > 1 ? "s" : ""}${ma && mq ? " · também " + (marcoDe(c, "aprovou") ? "aprovou um orçamento" : "agendou") : ""} · chame enquanto está quente`,
      zap(c, "demo_aberta", "Chamar agora") + btn("prim", "Fechou: teste grátis", `data-acao="virar_teste" data-id="${c.id}"`) + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`)); });
  clientes.filter(c => c.situacao === "teste" && c.vencimento && diasAte(c.vencimento) <= 3).forEach(c => { const d = diasAte(c.vencimento);
    add(2, d, "quente", c, `<b>Teste grátis</b> ${d < 0 ? "acabou há " + -d + " dia" + (d < -1 ? "s" : "") : d === 0 ? "acaba hoje" : "acaba em " + d + " dia" + (d > 1 ? "s" : "")}`,
      `${bolinha(c)}uso: ${uso(c)} ${ofi(c) ? "OS" : "agendamentos"} em 30 dias · hora de fechar`,
      zap(c, "teste_fim", "Chamar para fechar") + btn("ok", "Virou pagante", `data-pagar="${c.id}" data-dias="30"`) + btn("ghost", "+7 dias", `data-acao="estender_teste" data-id="${c.id}"`)); });
  clientes.filter(c => ["teste", "pagante"].includes(c.situacao) && !(c.donos || []).length).forEach(c =>
    add(3, Date.parse(c.criado_em) || 0, "info", c, "<b>Sem dono com acesso</b>", "ninguém entra no painel ainda: mande o convite", btn("prim", "Gerar convite", `data-convite="${c.id}"`) + fichaBt(c)));
  clientes.filter(c => c.situacao === "demo" && !svc(c) && !c.demo_visto_em && Date.now() - Date.parse(c.criado_em) > 2 * 864e5 && !contatoRecente(c)).forEach(c =>
    add(4, Date.parse(c.criado_em) || 0, "info", c, "<b>Demo sem retorno</b>", `demo criada ${quando(c.criado_em)} e ainda não aberta`, zap(c, "demo_lembrar", "Lembrar") + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`)));
  clientes.filter(c => ["teste", "pagante"].includes(c.situacao) && Date.now() - Date.parse(c.criado_em) > 7 * 864e5 && uso(c) === 0
    && (!c.ultimo_uso || Date.now() - Date.parse(c.ultimo_uso) > 7 * 864e5) && !contatoRecente(c)).forEach(c =>
    add(5, -(+c.mensalidade || 0), "info", c, "<b>Parado</b> há mais de 7 dias", `último uso: ${quando(c.ultimo_uso)} · último acesso: ${quando(c.ultimo_login)}`, zap(c, "parado", "Oferecer ajuda") + btn("ghost", "Já falei", `data-acao="contato" data-id="${c.id}"`)));
  P.sort((a, b) => a.rank - b.rank || a.peso - b.peso);
  // um cartão por cliente: fica o motivo mais urgente
  const vistos = new Set();
  const unicos = P.filter(x => !vistos.has(x.id) && vistos.add(x.id)); P.length = 0; P.push(...unicos);
  const LIM = 6, mostra = verTodas ? P : P.slice(0, LIM);
  $("#nPend").textContent = P.length || "";
  $("#pends").innerHTML = P.length ? mostra.map(x => x.html).join("") + (P.length > LIM ? `<button class="btn ghost ver-mais" id="verMais">${verTodas ? "Mostrar menos" : "Ver mais " + (P.length - LIM)}</button>` : "")
    : `<div class="card tudo-ok">Nada pendente. Bom momento para prospectar: “+ Demo para prospect”.</div>`;
  const vm = $("#verMais"); if (vm) vm.onclick = () => { verTodas = !verTodas; pendencias(); };
}

function filtros() {
  const cont = k => clientes.filter(c => k === "todos" ? c.situacao !== "cancelado" : c.situacao === k).length;   // "Todos" esconde os cancelados
  $("#segSit").innerHTML = ORDEM_SIT.filter(k => k === "todos" || cont(k)).map(k => `<button data-s="${k}" class="${filtroSit === k ? "on" : ""}">${k === "todos" ? "Todos" : SIT[k]}<span class="c">${cont(k)}</span></button>`).join("");
}
$("#segSit").onclick = e => { const b = e.target.closest("[data-s]"); if (!b) return; filtroSit = b.dataset.s; kpis(); filtros(); lista(); };
$("#segNicho").onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; filtroNicho = b.dataset.n; document.querySelectorAll("#segNicho button").forEach(x => x.classList.toggle("on", x === b)); lista(); };
$("#busca").oninput = e => { busca = e.target.value.trim().toLowerCase(); lista(); };
$("#ordem").onchange = e => { ordem = e.target.value; lista(); };

function venc(c) {
  if (!c.vencimento || !["teste", "pagante"].includes(c.situacao)) return "—";
  const d = diasAte(c.vencimento), cls = d < 0 ? "atraso" : d <= 3 ? "logo" : "";
  return `<span class="venc ${cls}">${U.dataCurta(c.vencimento)}<small>${d < 0 ? "vencido há " + -d + " d" : d === 0 ? "hoje" : "em " + d + " d"}</small></span>`;
}
// urgência para ordenar: vencido > demo aberta > teste acabando > resto por vencimento > prospects
function urgencia(c) {
  const d = c.vencimento ? diasAte(c.vencimento) : null, ativo = ["teste", "pagante"].includes(c.situacao);
  if (ativo && d != null && d < 0) return -10000 + d;
  if (["lead", "demo"].includes(c.situacao) && c.demo_visto_em && Date.now() - Date.parse(c.demo_visto_em) < 3 * 864e5) return -5000;
  if (ativo && d != null) return d;
  return ["lead", "demo"].includes(c.situacao) ? 50000 : 90000;
}
const ORDENS = {
  urgente: (a, b) => urgencia(a) - urgencia(b),
  venc: (a, b) => (a.vencimento || "9999") < (b.vencimento || "9999") ? -1 : (a.vencimento || "9999") > (b.vencimento || "9999") ? 1 : 0,
  nome: (a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"),
  uso: (a, b) => { const k = c => ["teste", "pagante"].includes(c.situacao) ? uso(c) : 1e9; return k(a) - k(b); }
};
function achou(c) {
  if (!busca) return true;
  const txt = [c.nome, c.slug, c.cidade, (c.contato || {}).responsavel, (c.contato || {}).email].join(" ").toLowerCase();
  if (txt.includes(busca)) return true;
  const dig = busca.replace(/\D/g, ""); return dig.length >= 3 && zapDe(c).includes(dig);
}
function lista() {
  const l = clientes.filter(c => (filtroSit === "todos" ? c.situacao !== "cancelado" : c.situacao === filtroSit) && (filtroNicho === "todos" || (c.nicho || "barbearia") === filtroNicho) && achou(c))
    .sort((a, b) => ORDENS[ordem](a, b) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  const usoTx = c => ["lead", "demo"].includes(c.situacao) ? (c.demo_visitas ? c.demo_visitas + " visita(s) na demo" + (marcoDe(c, "quero") ? " · quer" : marcoDe(c, "agendou") || marcoDe(c, "aprovou") ? " · testou" : "") : "—") : bolinha(c) + (svc(c) ? "" : uso(c) + (ofi(c) ? " OS" : " agend."));
  $("#lista").innerHTML = l.map(c => `<tr><td><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || BB.urlArq(c.logo_arte_url) || "icones/ef-192.png")}" alt=""></td>
    <td><button class="nome-bt" data-ficha="${c.id}"><b>${esc(c.nome)}</b></button><div class="muted" style="font-size:12px">${nomeNicho(c)}${c.cidade ? " · " + esc(c.cidade) : ""}${(c.contato || {}).responsavel ? " · " + esc(c.contato.responsavel) : ""}</div></td>
    <td><span class="sit ${c.situacao}">${SIT[c.situacao] || c.situacao}</span></td><td>${venc(c)}</td>
    <td class="num"><a class="val-link" href="${esc(linkValores(c))}" title="Valores e cobrança">${c.mensalidade ? brl(c.mensalidade) : "—"}</a></td>
    <td class="num"${saude(c) ? ` title="${SAUDE[saude(c)]}"` : ""}>${usoTx(c)}${ofi(c) && c.notas_mes ? `<div class="muted" style="font-size:11.5px">${c.notas_mes}/${c.notas_incluidas || 100} notas</div>` : ""}</td>
    <td style="font-size:13px">${["lead", "demo"].includes(c.situacao) ? (c.demo_visto_em ? "demo " + quando(c.demo_visto_em) : "—") : (c.donos || []).length ? quando(c.ultimo_login) : '<span class="neg">sem dono</span>'}</td>
    <td><div class="acts"><a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg("geral"), c)))}" title="Abrir conversa no WhatsApp">WhatsApp</a>
      <button class="btn mini" data-ficha="${c.id}">Abrir</button></div></td></tr>`).join("")
    || `<tr><td colspan="8" class="livre">Nenhum cliente aqui. Toque em “+ Cliente novo” ou “+ Demo para prospect”.</td></tr>`;
  // no celular: cartões no lugar da tabela (o cartão todo abre a ficha)
  $("#cartoes").innerHTML = l.map(c => `<div class="cc"><div class="cc-top" data-ficha="${c.id}" role="button" tabindex="0"><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || BB.urlArq(c.logo_arte_url) || "icones/ef-192.png")}" alt="">
      <div class="cc-nome"><b>${esc(c.nome)}</b><small>${nomeNicho(c)}${c.cidade ? " · " + esc(c.cidade) : ""}</small></div><span class="sit ${c.situacao}">${SIT[c.situacao] || c.situacao}</span></div>
    <div class="cc-info"><span>Vence ${venc(c)}</span><span><a class="val-link" href="${esc(linkValores(c))}">${c.mensalidade ? brl(c.mensalidade) : "—"}/mês</a></span>
      <span>${["lead", "demo"].includes(c.situacao) ? (c.demo_visto_em ? "abriu a demo " + quando(c.demo_visto_em) : "demo não aberta") : bolinha(c) + (svc(c) ? "sem medida de uso" : uso(c) + (ofi(c) ? " OS" : " agend.") + " em 30 dias")}</span></div>
    <div class="cc-acts"><a class="btn mini zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg("geral"), c)))}">WhatsApp</a>
      <button class="btn mini" data-ficha="${c.id}">Abrir ficha</button></div></div>`).join("")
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
  // WhatsApp: só abre a conversa; o contato fica registrado quando você confirma que mandou (pergunta “Mandou?” na volta)
  const z = e.target.closest("[data-contato]"); if (z) { const c = clientes.find(x => x.id === z.dataset.contato); if (c) esperarVolta(c); return; }
  const dz = e.target.closest("[data-desfaz]"); if (dz) { desfazerPag(dz.dataset.desfaz); return; }
  const pg = e.target.closest("[data-pagar]"); if (pg) { const c = clientes.find(x => x.id === pg.dataset.pagar); if (c) pagar(c, +pg.dataset.dias || 30); return; }
  const a = e.target.closest("[data-acao]"); if (a) { a.disabled = true; await acao(a.dataset.id, a.dataset.acao, +a.dataset.dias || undefined); return; }
  const f = e.target.closest("[data-ficha]"); if (f && !e.target.closest("a,input")) { ficha(f.dataset.ficha); return; }
  const cv = e.target.closest("[data-convite]"); if (cv) { convite(clientes.find(c => c.id === cv.dataset.convite)); return; }
}, true);
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".cc-top[data-ficha]")) { e.preventDefault(); ficha(e.target.dataset.ficha); } });

/* ---------------- “Mandou?” depois do WhatsApp ---------------- */
let pendZap = null;
function esperarVolta(c) {
  if (pendZap) clearTimeout(pendZap.timer);
  // se o navegador não sair da tela (WhatsApp de computador), pergunta depois de alguns segundos
  pendZap = { id: c.id, nome: c.nome, t: Date.now(), timer: setTimeout(() => perguntarMandou(true), 9000) };
}
function perguntarMandou(forcar) {
  if (!pendZap || (!forcar && Date.now() - pendZap.t < 1200)) return;
  const p = pendZap; pendZap = null; clearTimeout(p.timer);
  document.querySelectorAll(".mandou").forEach(x => x.remove());
  const d = document.createElement("div"); d.className = "mandou"; d.setAttribute("role", "dialog");
  d.innerHTML = `<span>Mandou a mensagem para <b>${esc(p.nome)}</b>?</span><div><button class="btn mini ok" data-m="1">Sim, mandei</button><button class="btn mini ghost" data-m="0">Não</button></div>`;
  d.onclick = e => { const b = e.target.closest("[data-m]"); if (!b) return; d.remove(); if (b.dataset.m === "1") acao(p.id, "contato"); };
  document.body.appendChild(d); setTimeout(() => d.remove(), 120000);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(() => perguntarMandou(), 300); });
window.addEventListener("focus", () => setTimeout(() => perguntarMandou(), 300));
function copiar(t, msg) { navigator.clipboard.writeText(t).then(() => toast(msg || "Copiado."), () => prompt("Copie:", t)); }
/* ---------------- ficha do cliente (no lugar do menu ⋯) ---------------- */
const dataBr = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", ""); };
function grupos(c) {
  const prospect = ["lead", "demo"].includes(c.situacao), comDemo = ["lead", "demo", "teste"].includes(c.situacao), ativo = ["teste", "pagante", "suspenso"].includes(c.situacao);
  const linkDemo = () => DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c);
  const G = { Links: [], Acesso: [], Cobrança: [], Conta: [] };
  if (prospect) G.Links.push(["Copiar link da demo", () => copiar(linkDemo(), "Link da demonstração copiado.")]);
  else if (linkCliente(c)) G.Links.push(["Copiar link do cliente", () => copiar(linkCliente(c), "Link do cliente copiado."), "", "agendamento"]);
  G.Links.push(["Copiar link do painel", () => copiar(linkPainel(c), "Link do painel copiado.")]);
  if (comDemo) G.Links.push(["Abrir a demonstração", () => window.open(linkDemo(), "_blank")],
    ["Mandar a demo no WhatsApp", () => { esperarVolta(c); window.open(zapHref(c, preencher(MOD.demo[c.nicho] || MOD.demo.barbearia, c)), "_blank"); }],
    ["Copiar link só do celular do cliente", () => copiar(linkAppDemo(c), "Link do celular do cliente copiado.")],
    ["Mandar o celular do cliente no WhatsApp", () => { esperarVolta(c); window.open(zapHref(c, preencher(MOD.demoApp[c.nicho] || MOD.demoApp.barbearia, c, { link_app: linkAppDemo(c) })), "_blank"); }],
    ["Mandar os 2 links para mim (checar)", () => window.open(zapMim("Checar antes de mandar · " + c.nome + "\nDemonstração (painel + celular):\n" + linkDemo() + "\n\nSó o celular do cliente:\n" + linkAppDemo(c)), "_blank")]);
  if (["teste", "pagante"].includes(c.situacao)) G.Acesso.push(["Gerar convite do dono", () => convite(c), "", (c.donos || []).length ? (c.donos.length === 1 ? "1 pessoa já entra" : c.donos.length + " pessoas já entram") : "ninguém entra ainda"]);
  G.Acesso.push(["Configurar a loja", () => irPara(linkFicha(c)), "", "serviços, preços, equipe e horários"]);
  if (ativo) G.Cobrança.push(["Registrar pagamento", () => pagar(c, 30), "", "valor, forma e período"], ["Pagou o ano", () => pagar(c, 365)]);
  if (c.situacao === "teste") G.Cobrança.push(["Estender teste: +7 dias", () => acao(c.id, "estender_teste", 7)]);
  if (prospect) G.Cobrança.push(["Virou cliente (teste grátis 30 dias)", () => acao(c.id, "virar_teste", 30)]);
  G.Cobrança.push(["Valores e cobrança", () => { location.href = linkValores(c); }, "", "mensalidade, adicionais e desconto"]);
  if (c.wpp && !ofi(c) && !svc(c)) G.Cobrança.push([planoDe(c) === "whatsapp" ? "Voltar para o plano Básico" : "Ligar o WhatsApp automático", () => mudarPlano(c), "",
    planoDe(c) === "whatsapp" ? "hoje: Com WhatsApp, " + brl(PLANOS.whatsapp.valor) : "hoje: Básico, " + brl(PLANOS.basico.valor)]);
  if (prospect) G.Conta.push(["Marcar contato feito", () => acao(c.id, "contato")]);
  if (comDemo) G.Conta.push(["Zerar esta demo neste aparelho", () => zerarDemo(c)]);
  G.Conta.push(["Limpar dados de teste desta loja", () => limparTeste(c), "", "pede para digitar o nome antes"]);
  if (["suspenso", "cancelado"].includes(c.situacao)) G.Conta.push(["Reativar", () => acao(c.id, "reativar")]);
  else if (["teste", "pagante"].includes(c.situacao)) G.Conta.push(["Suspender (para link e painel)", () => { if (confirm("Suspender " + c.nome + "? O link e o painel param até reativar.")) acao(c.id, "suspender"); }, "perigo"]);
  if (c.situacao !== "cancelado") G.Conta.push([prospect ? "Cancelar link (não vai seguir)" : "Cancelar cliente", () => {
    if (confirm("Cancelar " + c.nome + "? " + (prospect ? "O link da demo para de abrir e sai da lista (fica em Cancelado)." : "O link e o painel param.") + " Dá para reativar depois.")) acao(c.id, "cancelar"); }, "perigo"]);
  if (prospect || c.situacao === "cancelado") G.Conta.push(["Excluir de vez", () => excluir(c), "perigo"]);
  return G;
}
function historico(c) {
  const ev = [], add = (iso, t, sub) => { if (iso && !isNaN(Date.parse(iso))) ev.push([Date.parse(iso), t, sub || ""]); };
  add(c.criado_em, "Cadastrado", "");
  const ob = c.onboarding || {}; if (ob.fim && ob.segundos) add(ob.fim, (ob.tipo === "demo" ? "Demo montada" : "Cliente montado") + " em " + fmtTempo(ob.segundos), ob.com_logo ? "com a logo dele" : "sem logo (monograma)");
  add(c.demo_visto_em, "Abriu a demonstração", (c.demo_visitas || 1) + " visita" + ((c.demo_visitas || 1) > 1 ? "s" : "") + " no total");
  add(c.ultimo_contato, "Contato registrado", "");
  [["agendou", "Agendou na demo"], ["aprovou", "Aprovou um orçamento na demo"], ["quero", "Tocou em “Quero no meu negócio”"]].forEach(([m, t]) => add(marcoDe(c, m), t, ""));
  (pagamentos || []).filter(p => p.barbearia_id === c.id).slice(0, 6).forEach(p => add(p.pago_em + "T12:00:00", "Pagamento recebido", brl(p.valor) + " · " + (FORMAS[p.forma] || p.forma)));
  add(c.ultimo_login, "Dono entrou no painel", "");
  add(c.ultimo_uso, "Movimento no caixa", "o mais recente");
  if (c.vencimento && ["teste", "pagante", "suspenso"].includes(c.situacao)) { const d = diasAte(c.vencimento);
    add(c.vencimento + "T12:00:00", (c.situacao === "teste" ? "Teste " : "Mensalidade ") + (d < 0 ? "venceu" : d === 0 ? "vence hoje" : "vence"), brl(c.mensalidade)); }
  ev.sort((a, b) => b[0] - a[0]);
  return ev.map(([t, tit, sub]) => `<li><b>${esc(tit)}</b><small>${dataBr(t)}${t <= Date.now() ? " · " + quando(new Date(t).toISOString()) : ""}${sub ? " · " + esc(sub) : ""}</small></li>`).join("");
}
let fichaAcoes = [];
function ficha(id) {
  if (!clientes.some(c => c.id === id)) return;
  modal(`<div class="fl" id="fl"></div>`, () => {
    fichaId = id; $("#modal")._parar = () => { fichaId = null; };
    $("#fl").addEventListener("click", e => { const b = e.target.closest("[data-fa]"); if (!b) return; const f = fichaAcoes[+b.dataset.fa]; if (f) f(); });
    pintarFicha();
  }, "folha");
}
function pintarFicha() {
  const el = $("#fl"), c = clientes.find(x => x.id === fichaId); if (!el) return; if (!c) { fecharModal(); return; }
  const abertos = [...el.querySelectorAll("details[open]")].map(d => d.dataset.g);
  const prospect = ["lead", "demo"].includes(c.situacao), ativo = ["teste", "pagante", "suspenso"].includes(c.situacao), sd = saude(c);
  const d = c.vencimento ? diasAte(c.vencimento) : null, vencido = ativo && d != null && d < 0;
  const linkPrin = prospect ? (DEMO ? DEMO.marcarUrl(linkDemoSlug(c)) : linkDemoSlug(c)) : linkCliente(c);
  fichaAcoes = []; const fa = f => { fichaAcoes.push(f); return fichaAcoes.length - 1; };
  const G = grupos(c);
  const bloco = ativo ? `<div class="card fl-cob"><div class="cob"><div><b>${c.mensalidade ? brl(c.mensalidade) : "—"}</b><small>por mês</small></div>
      <div><b class="${vencido ? "neg" : ""}">${c.vencimento ? U.dataCurta(c.vencimento) : "—"}</b><small>${d == null ? "sem vencimento" : d < 0 ? "vencido há " + -d + " d" : d === 0 ? "vence hoje" : "vence em " + d + " d"}</small></div>
      ${svc(c) ? "" : `<div><b>${uso(c)}</b><small>${ofi(c) ? "OS" : "agend."} em 30 dias</small></div>`}${c.wpp && !ofi(c) && !svc(c) ? (planoDe(c) === "whatsapp"
        ? `<div><b>${+c.wpp.enviadas_mes || 0}</b><small>WhatsApp no mês · ~${brl((+c.wpp.enviadas_mes || 0) * CUSTO_MSG)}</small></div>`
        : `<div><b>Básico</b><small>sem WhatsApp automático</small></div>`) : ""}</div>
      <div class="bts">${vencido ? `<a class="btn zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg("cobrar"), c)))}">Cobrar</a>` : ""}
        ${c.situacao === "teste" ? `<a class="btn zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg("teste_fim"), c)))}">Chamar para fechar</a>` : ""}
        <button class="btn ok" data-pagar="${c.id}" data-dias="30">${c.situacao === "teste" ? "Virou pagante" : "Registrar pagamento"}</button>
        <button class="btn ghost" data-pagar="${c.id}" data-dias="365">Pagou o ano</button></div>${listaPag(c)}</div>`
    : prospect ? `<div class="card fl-cob"><b>${marcoDe(c, "quero") ? "Tocou em “Quero no meu negócio” " + quando(marcoDe(c, "quero")) : c.demo_visto_em ? "Abriu a demonstração " + quando(c.demo_visto_em) : "Ainda não abriu a demonstração"}</b>
      <p class="muted">${c.demo_visto_em ? (c.demo_visitas || 1) + " visita" + ((c.demo_visitas || 1) > 1 ? "s" : "") + " no link da demo" + (marcosTxt(c, true) ? " · " + marcosTxt(c, true) : "") + "." : "Mande a demo com a marca dele."}</p>
      <div class="bts"><button class="btn prim" data-acao="virar_teste" data-dias="30" data-id="${c.id}">Fechou: teste grátis</button>
        <a class="btn zap" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg(c.demo_visto_em ? "demo_aberta" : "demo_lembrar"), c)))}">${c.demo_visto_em ? "Chamar agora" : "Lembrar"}</a></div></div>` : "";
  el.innerHTML = `<div class="pega"></div><div class="fl-top"><img class="logo-mini" src="${esc(BB.urlArq(c.logo_url) || BB.urlArq(c.logo_arte_url) || "icones/ef-192.png")}" alt="">
    <div><h2>${esc(c.nome)}</h2><small>${nomeNicho(c)}${c.cidade ? " · " + esc(c.cidade) : ""}${(c.contato || {}).responsavel ? " · " + esc(c.contato.responsavel) : ""}</small>
      <div class="fl-sit"><span class="sit ${c.situacao}">${SIT[c.situacao] || c.situacao}</span>${sd ? `<small>${bolinha(c)}${SAUDE[sd]}</small>` : ""}</div></div>
    <button class="btn ghost fl-x" data-fechar aria-label="Fechar">✕</button></div>
  <div class="atal"><a class="zapb" target="_blank" rel="noopener" data-contato="${c.id}" href="${esc(zapHref(c, preencher(msg("geral"), c)))}"><i>✆</i>WhatsApp</a>
    <button data-fa="${fa(() => irPara(linkFicha(c)))}"><i>⚙</i>Configurar</button>
    ${linkPrin ? `<button data-fa="${fa(() => copiar(linkPrin, prospect ? "Link da demonstração copiado." : "Link do cliente copiado."))}"><i>⧉</i>${prospect ? "Link da demo" : "Link"}</button>` : ""}
    <button data-fa="${fa(() => { location.href = linkValores(c); })}"><i>$</i>Valores</button></div>
  ${bloco}
  <h3 class="fl-tit">Histórico</h3><ul class="lt">${historico(c)}</ul>
  ${pagamentos ? "" : `<p class="muted fl-nota">Os pagamentos ainda não ficam guardados um a um: “Pagou” só move o vencimento.</p>`}
  ${Object.keys(G).filter(g => G[g].length).map(g => `<details class="grupo" data-g="${g}"${abertos.includes(g) ? " open" : ""}><summary>${g}<small>${G[g].length}</small></summary><div class="it">
    ${G[g].map(x => `<button class="${x[2] || ""}" data-fa="${fa(x[1])}">${esc(x[0])}${x[3] ? `<small>${esc(x[3])}</small>` : ""}</button>`).join("")}</div></details>`).join("")}`;
}

/* ---------------- pagamentos (SQL 043) ---------------- */
const PERIODOS = [[30, "1 mês"], [90, "3 meses"], [180, "6 meses"], [365, "1 ano"], [0, "Não muda o vencimento"]];
function listaPag(c) {
  if (!pagamentos) return "";
  const l = pagamentos.filter(p => p.barbearia_id === c.id);
  if (!l.length) return `<p class="muted pag-vazio">Nenhum pagamento registrado ainda.</p>`;
  const ano = hoje().slice(0, 4), noAno = l.filter(p => String(p.pago_em).slice(0, 4) === ano).reduce((t, p) => t + (+p.valor || 0), 0);
  return `<div class="pags"><div class="pags-tit"><b>Pagamentos</b><small>${brl(noAno)} em ${ano}</small></div>
    ${l.slice(0, 8).map((p, i) => `<div class="pag"><span class="d">${dataBr(p.pago_em + "T12:00:00")}</span><span class="v">${brl(p.valor)}</span>
      <span class="f">${esc(FORMAS[p.forma] || p.forma)}${p.dias ? " · +" + (p.dias % 30 === 0 && p.dias < 360 ? p.dias / 30 + (p.dias === 30 ? " mês" : " meses") : p.dias >= 365 ? "1 ano" : p.dias + " dias") : ""}${p.obs ? " · " + esc(p.obs) : ""}</span>
      ${i === 0 ? `<button class="btn mini ghost" data-desfaz="${p.id}" title="Apagar este pagamento">Desfazer</button>` : ""}</div>`).join("")}
    ${l.length > 8 ? `<small class="muted">e mais ${l.length - 8} antes</small>` : ""}</div>`;
}
function pagar(c, dias) {
  if (!pagamentos) { acao(c.id, "renovar", dias); return; }   // banco ainda sem o 043: só move o vencimento, como antes
  const voltaFicha = fichaId === c.id;   // o formulário fecha a ficha; ela volta depois de salvar
  const base0 = c.vencimento && c.vencimento > hoje() ? c.vencimento : hoje();
  const mens = +c.mensalidade || 0;
  let per = PERIODOS.some(x => x[0] === dias) ? dias : 30, forma = "pix", mexeu = false;
  const sugerido = d => d ? Math.round(mens * (d >= 365 ? 12 : d / 30) * 100) / 100 : 0;
  modal(`<h2>Registrar pagamento</h2><p class="muted" style="font-size:13.5px;margin-top:-4px">${esc(c.nome)}${mens ? " · " + brl(mens) + " por mês" : ""}</p>
    <div class="campos pg-form">
      <div><label for="pgValor">Valor recebido</label><input id="pgValor" inputmode="decimal" autocomplete="off"></div>
      <div><label>Período pago</label><div class="seg2" id="pgPer">${PERIODOS.map(x => `<button type="button" data-d="${x[0]}">${x[1]}</button>`).join("")}</div></div>
      <div><label>Forma</label><div class="seg2" id="pgForma">${["pix", "dinheiro", "cartao", "transferencia", "boleto"].map(k => `<button type="button" data-f="${k}">${FORMAS[k]}</button>`).join("")}</div></div>
      <div class="pg-2"><div><label for="pgData">Data do pagamento</label><input id="pgData" type="date" max="${hoje()}" value="${hoje()}"></div>
        <div><label for="pgObs">Observação</label><input id="pgObs" maxlength="200" placeholder="opcional"></div></div>
      <p class="pg-venc" id="pgVenc"></p></div>
    <div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn ok" id="pgOk">Salvar pagamento</button></div>`, () => {
    const v = $("#pgValor");
    const pinta = () => {
      document.querySelectorAll("#pgPer button").forEach(b => b.classList.toggle("on", +b.dataset.d === per));
      document.querySelectorAll("#pgForma button").forEach(b => b.classList.toggle("on", b.dataset.f === forma));
      if (!mexeu) v.value = sugerido(per) ? String(sugerido(per).toFixed(2)).replace(".", ",") : "";
      const novo = per ? U.addDias(base0, per) : c.vencimento;
      $("#pgVenc").innerHTML = per ? `Vencimento: ${c.vencimento ? U.dataCurta(c.vencimento) : "sem data"} <b>›</b> <b>${U.dataCurta(novo)}</b>${c.situacao !== "pagante" ? " · vira pagante" : ""}`
        : `O vencimento fica ${c.vencimento ? "em " + U.dataCurta(c.vencimento) : "como está"} (ex.: nota extra, ajuste).`;
    };
    v.oninput = () => { mexeu = true; };
    $("#pgPer").onclick = e => { const b = e.target.closest("[data-d]"); if (b) { per = +b.dataset.d; pinta(); } };
    $("#pgForma").onclick = e => { const b = e.target.closest("[data-f]"); if (b) { forma = b.dataset.f; pinta(); } };
    pinta(); setTimeout(() => v.focus(), 50);
    $("#pgOk").onclick = async () => {
      const valor = +String(v.value).replace(/\./g, "").replace(",", ".");
      if (!(valor >= 0) || String(v.value).trim() === "") { toast("Confira o valor."); v.focus(); return; }
      const ok = $("#pgOk"); ok.disabled = true;
      const { error } = await sb.rpc("ef_registrar_pagamento", { p_id: c.id, p_valor: valor, p_dias: per, p_forma: forma, p_pago_em: $("#pgData").value || null, p_obs: $("#pgObs").value.trim() });
      if (error) { ok.disabled = false; toast(BB.erroAmigavel(error)); return; }
      fecharModal();
      toast("Pagamento de " + brl(valor) + " registrado" + (per ? "." : " (vencimento igual)."));
      await carregar(); tudo(); if (voltaFicha) ficha(c.id);
    };
  });
}
async function desfazerPag(id) {
  const p = (pagamentos || []).find(x => x.id === id); if (!p) return;
  if (!confirm("Apagar o pagamento de " + brl(p.valor) + " de " + dataBr(p.pago_em + "T12:00:00") + "? " + (p.dias ? "O vencimento volta para a data de antes." : ""))) return;
  const { data, error } = await sb.rpc("ef_desfazer_pagamento", { p_pagamento: id });
  if (error) { toast(BB.erroAmigavel(error)); return; }
  toast(data && data.vencimento_voltou ? "Pagamento apagado e vencimento voltou." : "Pagamento apagado. O vencimento não mudou (já tinha outro lançamento depois).");
  await carregar(); tudo();
}

/* ---------------- aviso no celular da EF (SQL 043 + função ef-aviso) ---------------- */
const PushEF = (() => {
  const VAPID = (window.EF_SAAS && window.EF_SAAS.VAPID_PUBLIC_KEY) || "";
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const suportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const u8 = b => { const pad = "=".repeat((4 - (b.length % 4)) % 4), raw = atob((b + pad).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
  const registrar = async () => { await navigator.serviceWorker.register("sw.js", { scope: "./" }); return navigator.serviceWorker.ready; };
  const AVISOS = [["abriu", "Abriu a demo", "primeira vez, ou de novo depois de 6 horas"], ["agendou", "Testou na demo", "fez um agendamento ou aprovou um orçamento"], ["quero", "Tocou em “Quero no meu negócio”", ""]];
  async function situacao() {
    if (!VAPID) return { nivel: "desligado", msg: "Falta a chave do aviso (config.js)." };
    if (!suportado()) return { nivel: "nao", msg: "Este aparelho ou navegador não aceita aviso no celular." };
    if (iphone && !instalado()) return { nivel: "instalar", msg: "No iPhone: adicione o Fenrir Clientes à Tela de Início (Compartilhar › Adicionar à Tela de Início), abra por esse ícone e volte aqui." };
    if (Notification.permission === "denied") return { nivel: "negado", msg: "Notificações bloqueadas neste aparelho. Libere nos ajustes do aparelho e tente de novo." };
    const reg = await navigator.serviceWorker.getRegistration("./"), sub = reg && (await reg.pushManager.getSubscription());
    if (!sub) return { nivel: "inativo", msg: "Receba um aviso quando um prospect mexer na demonstração." };
    const { data, error } = await sb.from("ef_push_inscricoes").select("id,avisos").eq("endpoint", sub.endpoint).maybeSingle();
    if (error) return { nivel: "sembanco", msg: "Falta rodar o 043 no banco para guardar este aparelho." };
    return data ? { nivel: "ativo", msg: "Este aparelho recebe os avisos marcados abaixo.", sub, linha: data } : { nivel: "inativo", msg: "Receba um aviso quando um prospect mexer na demonstração." };
  }
  async function ativar() {
    if ((await Notification.requestPermission()) !== "granted") throw new Error("Permissão não liberada para notificações.");
    const reg = await registrar(), antiga = await reg.pushManager.getSubscription(); if (antiga) { try { await antiga.unsubscribe(); } catch (_) {} }
    const j = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) })).toJSON();
    const { error } = await sb.from("ef_push_inscricoes").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, aparelho: (navigator.userAgent || "").slice(0, 120) }, { onConflict: "endpoint" });
    if (error) throw error;
  }
  async function desenhar(el) {
    let s; try { s = await situacao(); } catch (e) { s = { nivel: "nao", msg: "Não deu para ver o aviso neste aparelho." }; }
    const av = (s.linha && s.linha.avisos) || {};
    el.innerHTML = `<h3>Aviso no celular</h3><p class="muted">${esc(s.msg)}</p>
      ${s.nivel === "ativo" ? `<div class="av-lista">${AVISOS.map(([k, t, sub]) => `<label class="avc"><input type="checkbox" data-av="${k}"${av[k] === false ? "" : " checked"}><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span></label>`).join("")}</div>` : ""}
      <div class="bts">${s.nivel === "inativo" ? `<button class="btn prim" id="avAtivar">Ativar neste aparelho</button>` : ""}
        ${s.nivel === "ativo" ? `<button class="btn ghost" id="avTestar">Testar aviso</button><button class="btn ghost" id="avDesligar">Desligar neste aparelho</button>` : ""}</div>
      <p class="muted" style="font-size:12.5px">Ative em cada aparelho que deve avisar. As demos que você abre num aparelho com o Fenrir Clientes não avisam nem contam visita.</p>`;
    const q = x => el.querySelector(x);
    if (q("#avAtivar")) q("#avAtivar").onclick = async e => { e.target.disabled = true; try { await ativar(); toast("Aviso ativado neste aparelho."); } catch (er) { console.error(er); toast(er.message || "Não deu para ativar o aviso."); } desenhar(el); };
    if (q("#avDesligar")) q("#avDesligar").onclick = async e => { e.target.disabled = true; try { await sb.from("ef_push_inscricoes").delete().eq("endpoint", s.sub.endpoint); await s.sub.unsubscribe(); toast("Aviso desligado neste aparelho."); } catch (er) { console.error(er); toast("Não deu para desligar agora."); } desenhar(el); };
    if (q("#avTestar")) q("#avTestar").onclick = async e => { e.target.disabled = true;
      try { const reg = await navigator.serviceWorker.getRegistration("./"); if (reg) await reg.showNotification("Demo aberta agora", { body: "Barbearia Exemplo · Ponta Grossa · 2ª visita. Bom momento para chamar.", tag: "teste-ef", icon: "icones/ef-192.png", vibrate: [200, 100, 200] }); toast("Teste enviado. Se não apareceu, veja as permissões de notificação."); }
      catch (er) { toast("Não deu para mandar o teste neste aparelho."); } e.target.disabled = false; };
    el.querySelectorAll("[data-av]").forEach(cb => cb.onchange = async () => {
      const novo = Object.assign({ abriu: true, agendou: true, quero: true }, av); el.querySelectorAll("[data-av]").forEach(x => { novo[x.dataset.av] = x.checked; });
      const { error } = await sb.from("ef_push_inscricoes").update({ avisos: novo }).eq("id", s.linha.id);
      if (error) { toast(BB.erroAmigavel(error)); cb.checked = !cb.checked; } else { Object.assign(av, novo); toast("Aviso salvo."); }
    });
  }
  // o service worker precisa existir mesmo com a tela fechada
  if (VAPID && suportado() && (!iphone || instalado())) registrar().catch(() => {});
  return { desenhar };
})();
// tocou no aviso: abre a ficha do cliente (?c=id na abertura, ou recado do service worker com o app já aberto)
function abrirDoAviso(id) {
  const c = id || new URLSearchParams(location.search).get("c");
  if (!c || !clientes.some(x => x.id === c)) return;
  if (!id) history.replaceState(null, "", location.pathname);
  ficha(c);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.ficha) abrirDoAviso(String(e.data.ficha)); });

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
      const txt = preencher(msg("geral"), c) + "Seu acesso ao painel da " + c.nome + ": " + linkPainel(c) + "\n" + acesso;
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
$("#btnAjustes").onclick = () => ajustes();
// zera as demos de teste deste aparelho (o mesmo navegador): a próxima abertura começa do zero. Pede para digitar LIMPAR.
function zerarDemos() {
  modal(`<h2>Zerar demos de teste</h2><p class="muted" style="font-size:13.5px">As alterações feitas nas demos <b>deste aparelho</b> somem e elas começam do zero. Clientes e dados reais não são tocados.</p>
    <label>Para confirmar, digite <b>LIMPAR</b></label><input id="zdConf" autocomplete="off" placeholder="LIMPAR" style="width:100%">
    <div class="fim"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn bad" id="zdGo" disabled>Zerar demos</button></div>`, () => {
    const i = $("#zdConf"), b = $("#zdGo"), ok = () => i.value.trim().toUpperCase() === "LIMPAR";
    i.oninput = () => { b.disabled = !ok(); }; setTimeout(() => i.focus(), 50);
    b.onclick = () => { if (!ok()) return; fecharModal();
      try { Object.keys(localStorage).filter(k => k.startsWith("ef-demo:")).forEach(k => localStorage.removeItem(k)); toast("Demos zeradas. Ao abrir de novo, começam do zero."); }
      catch (e) { toast("Não consegui zerar neste navegador."); } };
  });
}
/* ---------------- Ajustes: mensagens prontas, relatório e área de testes ---------------- */
function ajustes() {
  const feitos = clientes.filter(c => c.onboarding && c.onboarding.segundos > 0).sort((a, b) => String(b.onboarding.fim).localeCompare(String(a.onboarding.fim))).slice(0, 10).map(c => c.onboarding.segundos);
  const media = feitos.length ? feitos.reduce((a, b) => a + b, 0) / feitos.length : 0;
  const ativos = clientes.filter(c => ["teste", "pagante"].includes(c.situacao)), usando = ativos.filter(c => uso(c) > 0).length;
  const demos = clientes.filter(c => c.situacao === "demo"), abertas = demos.filter(c => c.demo_visto_em).length;
  const mes = hoje().slice(0, 7), novosMes = clientes.filter(c => String(c.criado_em || "").slice(0, 7) === mes).length;
  const chaves = Object.keys(MSG_NOMES);
  modal(`<h2>Ajustes</h2>
    <section class="aj"><h3>Mensagens prontas</h3><p class="muted">Campos que se preenchem sozinhos: {dono} {loja} {valor} {vencimento} {link_demo} {link_cliente} {link_painel}. O texto editado fica salvo neste aparelho.</p>
      <div class="seg2" id="ajTabs">${chaves.map((k, i) => `<button data-k="${k}" class="${i ? "" : "on"}">${MSG_NOMES[k]}${msgsProprias[k] ? " •" : ""}</button>`).join("")}</div>
      <textarea id="ajMsg" rows="5"></textarea>
      <div class="fim"><button class="btn ghost" id="ajPadrao">Voltar ao texto padrão</button><button class="btn prim" id="ajSalvar">Salvar mensagem</button></div></section>
    <section class="aj"><h3>Relatório</h3><div class="peq">
      <div class="card ${media ? (media <= 300 ? "meta-ok" : "meta-ruim") : ""}"><b>${media ? fmtTempo(media) : "—"}</b><small>tempo médio por cadastro (últimos ${feitos.length || 0}) · meta 5:00</small></div>
      <div class="card"><b>${usando} de ${ativos.length}</b><small>clientes usando o sistema (30 dias)</small></div>
      <div class="card"><b>${abertas} de ${demos.length}</b><small>demos já abertas pelo prospect</small></div>
      <div class="card"><b>${novosMes}</b><small>cadastros neste mês</small></div></div>
      ${pagamentos ? (() => { const meses = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); meses.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); }
        const tot = meses.map(m => pagamentos.filter(p => String(p.pago_em).slice(0, 7) === m).reduce((t, p) => t + (+p.valor || 0), 0)), max = Math.max(1, ...tot);
        return `<div class="rec6"><small class="muted">Recebido nos últimos 6 meses</small>${meses.map((m, i) => `<div class="r"><span>${MESES[+m.slice(5, 7) - 1].slice(0, 3)}</span><i style="width:${(tot[i] / max * 100).toFixed(1)}%"></i><b>${brl(tot[i])}</b></div>`).join("")}</div>`; })() : ""}</section>
    ${window.EFEntrarRosto ? `<section class="aj" id="ajRosto"></section>` : ""}
    <section class="aj" id="ajAviso"><h3>Aviso no celular</h3><p class="muted">Carregando…</p></section>
    <section class="aj zona"><h3>Área de testes</h3><p class="muted">Limpa só dados de teste. Cada botão pede para digitar a confirmação antes.</p>
      <div class="bts"><button class="btn ghost" id="ajZerar">Zerar demos deste aparelho</button><button class="btn bad" id="ajLimpar">Limpar dados de teste (todas)</button></div></section>
    <div class="fim"><button class="btn ghost" data-fechar>Fechar</button></div>`, () => {
    if (window.EFEntrarRosto) EFEntrarRosto.montar($("#ajRosto"));
    let atual = chaves[0];
    const mostra = () => { $("#ajMsg").value = msg(atual); document.querySelectorAll("#ajTabs button").forEach(b => b.classList.toggle("on", b.dataset.k === atual)); };
    const gravar = () => { try { localStorage.setItem("ef_msgs", JSON.stringify(msgsProprias)); return true; } catch (e) { toast("Não consegui salvar neste navegador."); return false; } };
    const marcar = () => document.querySelectorAll("#ajTabs button").forEach(b => { b.textContent = MSG_NOMES[b.dataset.k] + (msgsProprias[b.dataset.k] ? " •" : ""); });
    $("#ajTabs").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { atual = b.dataset.k; mostra(); } };
    $("#ajSalvar").onclick = () => { const t = $("#ajMsg").value; if (t.trim() && t !== MSG[atual]) msgsProprias[atual] = t; else delete msgsProprias[atual];
      if (gravar()) { marcar(); toast("Mensagem salva."); tudo(); } };
    $("#ajPadrao").onclick = () => { delete msgsProprias[atual]; if (gravar()) { marcar(); mostra(); toast("Voltou ao texto padrão."); tudo(); } };
    $("#ajZerar").onclick = zerarDemos; $("#ajLimpar").onclick = limparTudo;
    PushEF.desenhar($("#ajAviso"));
    mostra();
  }, "aj-modal");
}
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
    <h2><span id="wTit"></span><span class="anel" id="wAnel" title="Meta: 5 minutos"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="fundo"/><circle cx="22" cy="22" r="19" class="arco" id="wArco"/></svg><b class="cron" id="wCron">0:00</b></span><button type="button" class="btn ghost wfechar" id="wFechar" aria-label="Fechar" title="Fechar">✕</button></h2>
    <div id="wForm" class="campos">
      <div class="seg" id="wTipo" style="width:100%"><button data-t="cliente" style="flex:1">Cliente novo (teste grátis)</button><button data-t="demo" style="flex:1">Demo para prospect</button></div>
      <div class="seg" id="wNicho" style="width:100%"><button data-n="barbearia" class="on" style="flex:1">Barbearia</button><button data-n="oficina" style="flex:1">Oficina</button><button data-n="servicos" style="flex:1">Orçamentos</button></div>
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
      <details class="wajuda"><summary>Passo a passo (fluxo padrão)</summary><ol>
        <li><b>Demo (venda):</b> “Demo para prospect” com nome, WhatsApp e a logo (pode ser print do Instagram). Sai o link com a marca dele e a mensagem pronta. Em “Faça agora” você vê quando ele abrir.</li>
        <li><b>Fechou:</b> na ficha dele (Abrir), “Fechou: teste grátis”. Se for direto, “Cliente novo”.</li>
        <li><b>Cliente novo:</b> nicho, nome, WhatsApp e logo. O sistema cria com a base do nicho, monta o visual pela logo, convida o dono e escreve a mensagem com os links. Você só aperta “Enviar no WhatsApp”.</li>
        <li><b>Ajuste fino:</b> na ficha, “Configurar” para preços, equipe e horários. Pode ser o próprio dono, pelo painel dele.</li>
        <li><b>Cobrança:</b> quando pagar, “Pagou (+30 dias)”. Vencido aparece primeiro em “Faça agora” com a mensagem de cobrança pronta.</li></ol>
        <p class="muted">Meta: menos de 5 minutos. O anel fica verde até 4, amarelo perto de 5 e vermelho depois.</p></details>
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
    timer = setInterval(() => { const s = decorrido(); const c = $("#wCron"); if (!c) return; c.textContent = fmtTempo(s); c.title = t0 == null ? "Começa quando você tocar ou digitar" : ""; c.classList.toggle("passou", s > 300); pintarAnel(s); }, 500);
    const setTipo = t => { tipo = t; document.querySelectorAll("#wTipo button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
      $("#wTit").textContent = ehDemo() ? "Demo para prospect" : "Cliente novo"; $("#wOk").textContent = ehDemo() ? "Gerar demo e mensagem" : "Criar e montar a mensagem";
      $("#wSoCliente").hidden = ehDemo();
      if (!vendeMexido) { $("#wVende").checked = ehDemo(); pintarProds(); } };
    const setNicho = n => { nicho = n; document.querySelectorAll("#wNicho button").forEach(b => b.classList.toggle("on", b.dataset.n === n));
      const cm = MOD.comercial[n]; $("#wMens").value = cm.mensalidade == null ? "" : cm.mensalidade.toFixed(2).replace(".", ","); $("#wDias").value = cm.dias_teste;
      $("#wNome").placeholder = ({ oficina: "Auto Center do João", servicos: "João Reformas" })[n] || "Barbearia do João"; $("#wProdBox").hidden = n !== "barbearia"; recalcular(); carregarPrevia(); };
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

  // anel: verde até 4 min, amarelo perto da meta de 5, vermelho depois
  function pintarAnel(s) { const a = $("#wAnel"), arco = $("#wArco"); if (!a || !arco) return;
    const C = 2 * Math.PI * 19; arco.style.strokeDasharray = C.toFixed(2); arco.style.strokeDashoffset = (C * (1 - Math.min(s / 300, 1))).toFixed(2);
    a.classList.toggle("perto", s > 240 && s <= 300); a.classList.toggle("passou", s > 300); }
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
    $("#wLeg").textContent = nicho === "servicos" ? "Prévia do painel do prestador, com dados de exemplo" : nicho === "oficina" ? "Prévia do link da OS que o cliente recebe" : "Prévia do link de agendamento do cliente";
    f.src = nicho === "servicos" ? "../../orcamentos/painel/?demo=1" : nicho === "oficina" ? "../../oficina/os/?previa=1" : "../?previa=1";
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
      const dias = Math.max(0, parseInt($("#wDias").value, 10) || cm.dias_teste), mens = parseFloat(String($("#wMens").value).replace(",", ".")) || cm.mensalidade;   // servicos: sem preço definido, fica em branco
      const contato = { responsavel: $("#wDono").value.trim(), whatsapp: zap, email, origem: $("#wOrig").value };
      // 1. cadastro
      await passo("base", async () => {
        const p = Object.assign({}, m, { nicho, nome, slug, whatsapp: zap, cidade: $("#wCid").value.trim(), instagram: $("#wInsta").value.trim().replace(/^@/, ""),
          situacao: ehDemo() ? "demo" : "teste", vencimento: ehDemo() ? null : U.addDias(hoje(), dias), mensalidade: mens, contato, logo_url: "", logo_arte_url: "" },
          nicho === "barbearia" ? { modulos: Object.assign({}, m.modulos, { vende_produtos: $("#wVende").checked }), produtos: $("#wVende").checked ? produtosDoCadastro() : m.produtos } : {},
          // oficina cliente: começa limpa (sem peças e serviços de exemplo); a demo mantém os exemplos
          nicho === "oficina" && !ehDemo() ? { produtos: [], servicos: [] } : {});
        if (mens == null) delete p.mensalidade;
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
          linkDemo = nicho === "servicos" ? linkDemoSlug(criado) : DEMO ? await linkDemoEmbutido({ n: nome, h: nicho, s: slug, c: $("#wCid").value.trim(), t: Object.assign({}, tm, { artes: undefined }),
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
    if (ehDemo() && nicho === "servicos") ln.pop();   // a demonstração de orçamentos já tem a página do cliente dentro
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
    const c = $("#wCron"); if (c) { c.textContent = fmtTempo(s); c.classList.toggle("passou", !ok); } pintarAnel(s);
    await carregar(); tudo();
  }
}
})();
