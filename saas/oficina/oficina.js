/* =========================================================
   Fenrir Digital · SaaS Oficina · núcleo (dados + tempo real)
   Roda por cima do núcleo da plataforma (../barbearia/nucleo.js,
   objeto BB): mesma conexão Supabase, login, tema, logos e caixa.
   Aqui só o que é da oficina: clientes, veículos, OS e notas.
   ========================================================= */
(function () {
  "use strict";
  window.EF_NICHO = "oficina";
  const BB = window.BB, sb = BB.sb, U = BB.util;

  const TEXTOS_PADRAO = {
    titulo_os: "Ordem de serviço",
    rodape: "Sistema desenvolvido por Fenrir Digital",
    aviso_os: "Qualquer dúvida sobre o orçamento, chame a gente no WhatsApp.",
    msg_orcamento: "Olá, {cliente}! Aqui é da *{loja}*.\n\nO orçamento do seu *{veiculo}* ({placa}) está pronto.\nTotal: *{total}*\n\nVeja os detalhes e aprove pelo link:\n{link}",
    msg_pronto: "Olá, {cliente}! Aqui é da *{loja}*.\n\nSeu *{veiculo}* ({placa}) está pronto para retirar.\nTotal: *{total}*\n\nAcompanhe a OS pelo link:\n{link}",
    msg_aprovado: "Olá, {cliente}! Recebemos a aprovação do orçamento da OS {numero}. Já vamos começar o serviço no seu {veiculo}.",
    msg_reaprovar: "Olá, {cliente}! Aqui é da *{loja}*.\n\nPrecisamos mudar o orçamento do seu *{veiculo}* ({placa}).\nNovo total: *{total}*\n\nVeja o que mudou e aprove pelo link:\n{link}",
    msg_cliente_avisa: "Olá! Sobre a OS {numero} do {veiculo} ({placa}).",
    msg_revisao: "Olá, {cliente}! Aqui é da {loja}. Já está na hora da revisão do seu {veiculo} ({placa}): o último serviço aqui foi em {data_servico}. Quer agendar? É só responder esta mensagem.",
    msg_oferta: "Olá, {cliente}! Aqui é da {loja}. Na OS {numero} do seu {veiculo} ({placa}) ficou para depois: {itens}. Quer aproveitar e fazer agora? Posso mandar o orçamento atualizado.",
    msg_cobranca: "Olá, {cliente}! Aqui é da {loja}. Passando para lembrar da parcela {parcela} da OS {numero} ({placa}), no valor de {valor}, com vencimento em {vencimento}. Qualquer dúvida, é só chamar.",
    msg_pesquisa: "Olá, {cliente}! Obrigado por escolher a *{loja}*.\n\nComo foi o serviço no seu {veiculo}? Leva 10 segundos para dar sua nota:\n{link}",
    msg_area: "Olá, {cliente}! Este é o seu link na *{loja}*.\n\nLá você vê seus carros, as ordens de serviço, as garantias e a próxima revisão. Guarde nos favoritos:\n{link_area}",
    msg_nota_baixa: "Olá, {cliente}! Aqui é da {loja}. Vi sua nota sobre o serviço no seu {veiculo} e sinto muito que não ficou como você esperava. Pode me contar o que aconteceu? Quero resolver.",
    link_google: ""     // link "avaliar no Google" da oficina (aparece depois da nota do cliente)
  };
  const MODULOS_PADRAO = { caixa: true, financeiro: true, notas: true, link_os: true, notas_incluidas: 100, preco_nota_extra: 0.25,
    busca_placa: false, placas_incluidas: 300,      // busca de placa: adicional pago (sql/013)
    relatorios: true, area_cliente: true, pesquisa: true };   // sql/014
  const PRESETS = [
    ["grafite-laranja", "Grafite e laranja", "#F28C28", "#0E0F11"],
    ["vermelho-carbono", "Vermelho carbono", "#E5484D", "#0D0D0E"],
    ["azul-marinho", "Azul-marinho", "#5B9CF5", "#0D1420"],
    ["preto-prata", "Preto e prata", "#D4D7DE", "#0C0C0D"],
    ["verde-musgo", "Verde-musgo", "#8DBF6A", "#101510"]
  ];
  const STATUS = {
    orcamento: "Orçamento", aguardando: "Aguardando cliente", aprovada: "Aprovada", recusada: "Recusada",
    em_servico: "Em serviço", aguardando_peca: "Aguardando peça", pronto: "Pronto", entregue: "Entregue", cancelada: "Cancelada"
  };
  const ABERTAS = ["orcamento", "aguardando", "aprovada", "em_servico", "aguardando_peca", "pronto"];

  let L = null;
  const D = { os: [], clientes: [], veiculos: [], movimentos: [], notas: [], parcelas: [], avaliacoes: [] };
  let canal = null, aoVivo = false, carregado = false;
  const ouvintes = {};
  const emitir = (ev, x) => (ouvintes[ev] || []).forEach(f => { try { f(x); } catch (e) { console.error(e); } });
  const on = (ev, f) => { (ouvintes[ev] = ouvintes[ev] || []).push(f); };

  function normLoja(r) {
    const l = Object.assign({}, r);
    l.tema = Object.assign({ preset: "grafite-laranja", modo: "escuro", fonte: "forte" }, r.tema || {});
    l.textos = Object.assign({}, TEXTOS_PADRAO, r.textos || {});
    l.modulos = Object.assign({}, MODULOS_PADRAO, r.modulos || {});
    l.fiscal = Object.assign({}, r.fiscal || {});
    l.servicos = Array.isArray(r.servicos) ? r.servicos : [];    // catálogo de serviços (mão de obra)
    l.produtos = Array.isArray(r.produtos) ? r.produtos : [];    // catálogo de peças
    l.servicos.forEach(s => { s.preco = +s.preco || 0; });
    l.produtos.forEach(s => { s.preco = +s.preco || 0; });
    l.kits = Array.isArray(r.kits) ? r.kits : [];                // kits de serviço (sql/014)
    return l;
  }
  function setLoja(r) {
    L = normLoja(r);
    BB.aplicarTema(L.tema);
    emitir("loja", L);
    return L;
  }
  const logo = () => L ? (BB.urlArq(L.logo_url) || BB.urlArq(L.logo_arte_url)) : "";
  const logoArte = () => L ? (BB.urlArq(BB.arteDoModo(L)) || BB.urlArq(L.logo_url)) : "";

  /* ---------- conversões ---------- */
  const num = v => v == null ? 0 : Number(v);
  const osDe = r => Object.assign({}, r, {
    itens: Array.isArray(r.itens) ? r.itens : [], desconto: num(r.desconto), total: num(r.total),
    total_servicos: num(r.total_servicos), total_pecas: num(r.total_pecas), pago_valor: num(r.pago_valor)
  });
  const hm = h => String(h || "").slice(0, 5);
  const mvDe = r => ({
    id: r.id, data: r.data, hora: hm(r.hora), tipo: r.tipo, categoria: r.categoria, descricao: r.descricao, cliente: r.cliente,
    osId: r.os_id, valor: Number(r.valor), forma: r.forma, interno: r.interno, manual: r.manual
  });
  const parDe = r => Object.assign({}, r, { valor: num(r.valor) });
  const avDe = r => Object.assign({ id: r.os_id }, r);   // a avaliação não tem id próprio: usa o da OS
  function upsert(lista, item) { const i = lista.findIndex(x => x.id === item.id); if (i < 0) lista.push(item); else lista[i] = item; }
  async function todos(montar) {
    const out = []; let de = 0;
    for (;;) { const { data, error } = await montar().range(de, de + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; de += 1000; }
    return out;
  }
  function erroAmigavel(e) {
    const m = String((e && (e.message || e.msg)) || e || "");
    const T = {
      OS_JA_RESPONDIDA: "Este orçamento já foi respondido.", ORCAMENTO_VAZIO: "O orçamento ainda não tem valores.",
      OS_NAO_ENCONTRADA: "Ordem de serviço não encontrada.", NOME_INVALIDO: "Digite seu nome.",
      ITEM_INVALIDO: "Confira quantidade e valor dos itens.", NOTA_NAO_CONFIGURADA: "A emissão de notas desta oficina ainda não foi ligada pela Fenrir Digital.",
      FISCAL_INCOMPLETO: "Preencha os dados fiscais em Configurações (CNPJ, código do serviço e alíquota do ISS).",
      SEM_SERVICO: "A nota de serviço precisa de pelo menos um item de serviço (mão de obra).",
      NOTA_JA_EMITIDA: "Esta OS já tem nota emitida ou em processamento.", TOMADOR_INVALIDO: "Confira o CPF/CNPJ do cliente.",
      ofi_veiculos_barbearia_id_placa_key: "Já existe um veículo com essa placa.", ofi_veiculos_placa_check: "Placa inválida. Use ABC1234 ou ABC1D23.",
      NOTA_NAO_AUTORIZADA: "Só dá para cancelar nota autorizada.", MOTIVO_INVALIDO: "O motivo precisa ter entre 15 e 255 letras.",
      SEM_LOGIN: "Sua sessão expirou. Entre de novo.", LOJA_INDISPONIVEL: "Oficina desativada.",
      ofi_clientes_documento_check: "CPF/CNPJ inválido: use só números (11 ou 14 dígitos).",
      PASSA_DO_SALDO: "As parcelas passam do que falta receber desta OS.", PARCELA_JA_PAGA: "Esta parcela já foi recebida.",
      OS_JA_PAGA: "Esta OS já está paga.", DATA_INVALIDA: "Confira as datas de vencimento.", VALOR_INVALIDO: "Confira os valores das parcelas.",
      MUITAS_PARCELAS: "No máximo 48 parcelas.", OS_CANCELADA: "OS cancelada não tem cobrança.",
      GARANTIA_INVALIDA: "A OS de garantia precisa ser desta oficina.", CLIENTE_DE_OUTRA_LOJA: "Cliente não encontrado nesta oficina.",
      VEICULO_DE_OUTRA_LOJA: "Veículo não encontrado nesta oficina.", OS_DE_OUTRA_LOJA: "OS não encontrada nesta oficina."
    };
    for (const k in T) if (m.includes(k)) return T[k];
    if (e && e.daNota) return /^[A-Z_]+$/.test(m) ? "Não deu certo com a nota (" + m + "). Tente de novo." : "A nota voltou com erro: " + m;
    return BB.erroAmigavel(e);
  }

  /* ---------- tempo real ---------- */
  function ligarTempoReal() {
    if (!sb || !L) return;
    if (canal) sb.removeChannel(canal);
    const f = "barbearia_id=eq." + L.id;
    const tab = (tabela, lista, conv, ev) => canal.on("postgres_changes", { event: "DELETE", schema: "public", table: tabela }, p => {
      // o Supabase não entrega DELETE com filtro: vem sem filtro (só o id) e só vale se o id for desta oficina
      if (!D[lista].some(x => x.id === p.old.id)) return;
      D[lista] = D[lista].filter(x => x.id !== p.old.id); emitir(ev, { tipo: "apagado", id: p.old.id });
    }).on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: f }, p => {
      if (p.eventType === "DELETE") return;
      const antes = D[lista].find(x => x.id === p.new.id), novo = conv(p.new);
      upsert(D[lista], novo);
      emitir(ev, { tipo: p.eventType === "INSERT" ? "novo" : "mudou", item: novo, antes: antes && Object.assign({}, antes) });
    });
    canal = sb.channel("oficina-" + L.id + "-" + U.uid());
    tab("ofi_os", "os", osDe, "os");
    tab("ofi_clientes", "clientes", x => x, "cliente");
    tab("ofi_veiculos", "veiculos", x => x, "veiculo");
    tab("movimentos", "movimentos", mvDe, "movimento");
    tab("ofi_notas", "notas", x => x, "nota");
    tab("ofi_parcelas", "parcelas", parDe, "parcela");
    tab("ofi_avaliacoes", "avaliacoes", avDe, "avaliacao");
    canal.on("postgres_changes", { event: "UPDATE", schema: "public", table: "barbearias", filter: "id=eq." + L.id }, p => setLoja(Object.assign({}, L, p.new)));
    canal.subscribe(st => {
      const antes = aoVivo; aoVivo = st === "SUBSCRIBED";
      if (aoVivo && antes === false && carregado) recarregar();
      emitir("aovivo", aoVivo);
    });
  }
  async function recarregar() { try { await carregar(); emitir("recarregou"); } catch (e) { console.error(e); } }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && L) recarregar(); });
  setInterval(() => { if (L && !aoVivo && document.visibilityState === "visible") recarregar(); }, 20000);

  /* ---------- painel ---------- */
  async function iniciarPainel(lojaId) {
    // loja_do_painel (sql/035): sem situação, vencimento nem dados de cobrança da EF
    const { data, error } = await sb.rpc("loja_do_painel", { p_id: lojaId });
    if (!error && !data) throw new Error("LOJA_NAO_ENCONTRADA");
    if (error) throw error;
    setLoja(data);
    await carregar();
    carregado = true;
    ligarTempoReal();
    return L;
  }
  async function carregar() {
    const desde = U.addDias(U.hoje(), -400);
    const [os, cl, ve, mv, nf, pa, av] = await Promise.all([
      todos(() => sb.from("ofi_os").select("*").eq("barbearia_id", L.id).gte("criado_em", desde).order("numero")),
      todos(() => sb.from("ofi_clientes").select("*").eq("barbearia_id", L.id).order("nome")),
      todos(() => sb.from("ofi_veiculos").select("*").eq("barbearia_id", L.id).order("placa")),
      todos(() => sb.from("movimentos").select("*").eq("barbearia_id", L.id).gte("data", desde).order("data").order("hora")),
      todos(() => sb.from("ofi_notas").select("*").eq("barbearia_id", L.id).gte("criado_em", desde).order("criado_em")),
      // parcelas: todas as que faltam receber (mesmo de OS antigas) e as pagas do período
      todos(() => sb.from("ofi_parcelas").select("*").eq("barbearia_id", L.id).or("movimento_id.is.null,criado_em.gte." + desde).order("vencimento")),
      todos(() => sb.from("ofi_avaliacoes").select("*").eq("barbearia_id", L.id).gte("criado_em", desde).order("criado_em"))
    ]);
    D.os = os.map(osDe); D.clientes = cl; D.veiculos = ve; D.movimentos = mv.map(mvDe); D.notas = nf;
    D.parcelas = pa.map(parDe); D.avaliacoes = av.map(avDe);
    // OS antigas que ainda contam: em aberto, com saldo ou com parcela a receber (o painel carrega só 400 dias)
    const faltam = [...new Set(D.parcelas.filter(p => !p.movimento_id).map(p => p.os_id))].filter(id => !D.os.some(o => o.id === id));
    const velhas = await todos(() => sb.from("ofi_os").select("*").eq("barbearia_id", L.id).lt("criado_em", desde)
      .or("status.in.(" + ABERTAS.join(",") + ")" + (faltam.length ? ",id.in.(" + faltam.slice(0, 200).join(",") + ")" : "")).order("numero"));
    velhas.forEach(r => upsert(D.os, osDe(r)));
  }
  async function salvarLoja(campos) {
    const antes = {}; Object.keys(campos).forEach(k => { antes[k] = L[k]; L[k] = campos[k]; });
    setLoja(L);
    const { error } = await sb.from("barbearias").update(campos).eq("id", L.id);
    if (error) { Object.assign(L, antes); setLoja(L); throw error; }
  }
  async function inserir(tabela, lista, row, conv) {
    row.barbearia_id = L.id;
    const { data, error } = await sb.from(tabela).insert(row).select().single();
    if (error) throw error;
    const x = (conv || (y => y))(data); upsert(D[lista], x); return x;
  }
  async function alterar(tabela, lista, id, mud, conv) {
    const { data, error } = await sb.from(tabela).update(mud).eq("id", id).select().single();
    if (error) throw error;
    const x = (conv || (y => y))(data); upsert(D[lista], x); return x;
  }
  async function apagar(tabela, lista, id) {
    const { error } = await sb.from(tabela).delete().eq("id", id);
    if (error) throw error;
    D[lista] = D[lista].filter(x => x.id !== id);
  }
  const novaOS = row => inserir("ofi_os", "os", row, osDe);
  const salvarOS = (id, mud) => alterar("ofi_os", "os", id, mud, osDe);
  const novoCliente = row => inserir("ofi_clientes", "clientes", row);
  const salvarCliente = (id, mud) => alterar("ofi_clientes", "clientes", id, mud);
  const novoVeiculo = row => inserir("ofi_veiculos", "veiculos", row);
  const salvarVeiculo = (id, mud) => alterar("ofi_veiculos", "veiculos", id, mud);
  async function addMovimento(m) {
    const row = { data: m.data, hora: m.hora, tipo: m.tipo, categoria: m.categoria, descricao: m.descricao || "", cliente: m.cliente || "",
      valor: m.valor, forma: m.forma, interno: !!m.interno, manual: !!m.manual, os_id: m.osId || null };
    const mv = await inserir("movimentos", "movimentos", row, mvDe);
    if (m.osId) { const o = D.os.find(x => x.id === m.osId); if (o) o.pago_valor += m.valor; }
    return mv;
  }
  async function delMovimento(id) {
    const mv = D.movimentos.find(x => x.id === id);
    await apagar("movimentos", "movimentos", id);
    if (mv && mv.osId) { const o = D.os.find(x => x.id === mv.osId); if (o) o.pago_valor -= mv.valor; }
  }
  /* ---------- a receber: parcelas (funções no banco, sql/014) ---------- */
  async function rpc(nome, args) { const { data, error } = await sb.rpc(nome, args); if (error) throw error; return data; }
  async function parcelar(osId, lista) {
    const r = await rpc("ofi_parcelar", { p_os: osId, p_parcelas: lista });
    D.parcelas = D.parcelas.filter(p => p.os_id !== osId).concat((r || []).map(parDe));
    return r;
  }
  async function receberParcela(id, forma) {
    const r = await rpc("ofi_receber_parcela", { p_parcela: id, p_forma: forma });
    const p = D.parcelas.find(x => x.id === id); if (p) p.movimento_id = r.movimento_id;
    if (p) { const o = D.os.find(x => x.id === p.os_id); if (o) o.pago_valor += Number(r.valor); }
    return r;
  }
  async function parcelaLembrada(id) {
    await rpc("ofi_parcela_lembrada", { p_parcela: id });
    const p = D.parcelas.find(x => x.id === id); if (p) p.lembrado_em = new Date().toISOString();
  }
  async function novoLinkCliente(id) {
    const t = await rpc("ofi_novo_link_cliente", { p_cliente: id });
    const c = D.clientes.find(x => x.id === id); if (c) c.portal_token = t;
    return t;
  }

  async function enviarLogo(arquivo, nome) {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) throw new Error("Use uma imagem PNG, JPG, WEBP ou SVG.");
    if (arquivo.size > 1024 * 1024) throw new Error("A imagem passa de 1 MB. Diminua antes de enviar.");
    const ext = arquivo.type === "image/svg+xml" ? "svg" : arquivo.type.split("/")[1].replace("jpeg", "jpg");
    const caminho = L.id + "/" + (nome || "logo") + "-" + Date.now().toString(36) + "." + ext;
    const { error } = await sb.storage.from("logos").upload(caminho, arquivo, { contentType: arquivo.type, upsert: false, cacheControl: "31536000" });
    if (error) throw error;
    return sb.storage.from("logos").getPublicUrl(caminho).data.publicUrl;
  }

  /* ---------- nota fiscal (função no servidor; a chave da API nunca vem para o navegador) ---------- */
  async function chamarNota(corpo) {
    const { data, error } = await sb.functions.invoke("nota-fiscal", { body: corpo });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.erro || msg; } catch (e) {}
      const er = new Error(msg); er.daNota = true; throw er;
    }
    if (data && data.nota) upsert(D.notas, data.nota);
    return data;
  }
  const emitirNota = osId => chamarNota({ acao: "emitir", os_id: osId });
  const consultarNota = notaId => chamarNota({ acao: "consultar", nota_id: notaId });
  const cancelarNota = (notaId, motivo) => chamarNota({ acao: "cancelar", nota_id: notaId, motivo });
  async function usoNotas() {
    const { data, error } = await sb.rpc("ofi_uso_notas", { p_loja: L.id });
    if (error) throw error; return data;
  }

  /* ---------- busca dos dados do carro pela placa (função "placa" no servidor; a chave fica lá) ---------- */
  async function buscarPlaca(placa) {
    const { data, error } = await sb.functions.invoke("placa", { body: { loja_id: L.id, placa } });
    if (error) {
      let cod = error.message;
      try { const j = await error.context.json(); cod = j.erro || cod; } catch (e) {}
      const er = new Error(cod); er.codigo = cod; throw er;
    }
    return data;
  }
  async function usoPlacas() {
    const { data, error } = await sb.rpc("ofi_uso_placas", { p_loja: L.id });
    if (error) throw error; return data;
  }

  /* ---------- link da OS e WhatsApp ---------- */
  const RAIZ = (document.currentScript && document.currentScript.src || location.href).replace(/oficina\.js.*$/, "");
  const linkOS = o => RAIZ + "os/?t=" + encodeURIComponent(o.link_token);
  const linkArea = c => c && c.portal_token ? RAIZ + "cliente/?c=" + encodeURIComponent(c.portal_token) : "";
  // extra: campos a mais da mensagem ({itens}, {parcela}, {valor}, {vencimento}, {link_area}, {cliente} sem OS)
  function preencher(modelo, o, extra) {
    const v = Object.assign({ cliente: o ? String(o.cliente_nome || "").split(" ")[0] : "", loja: L ? L.nome : "", placa: o ? o.placa : "",
      veiculo: o ? (o.veiculo_desc || "carro") : "", numero: o ? String(o.numero) : "", total: o ? U.brl(o.total) : "", link: o ? linkOS(o) : "",
      data_servico: o && (o.entregue_em || o.pronto_em) ? U.dataCurta(String(o.entregue_em || o.pronto_em).slice(0, 10)) : "" }, extra || {});
    // campo vazio não deixa sobra na mensagem: "()", "**" ou "Olá, !"
    return String(modelo || "").replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m)
      .replace(/\*\s*\*/g, "").replace(/ ?\(\s*\)/g, "").replace(/, !/g, "!").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------- itens recusados e garantia (sql/014) ---------- */
  const chaveItem = (it, i) => it.id || "#" + (i + 1);
  // o que o cliente recusou nesta OS: tudo, se recusou o orçamento inteiro; senão os itens riscados
  function recusadosDe(o) {
    if (!o || o.status === "cancelada") return [];
    if (o.status === "recusada") return o.itens;
    const r = o.itens_recusados || [];
    return o.itens.filter((it, i) => r.includes(chaveItem(it, i)));
  }
  const DIA = 86400000;
  function garantiaAte(o) {
    if (!o || o.status !== "entregue" || !o.entregue_em || !(o.garantia_dias > 0)) return null;
    return new Date(new Date(o.entregue_em).getTime() + o.garantia_dias * DIA);
  }
  // OS entregue desta placa que ainda está na garantia (a mais recente)
  function emGarantia(placa, ignorarId) {
    const agora = Date.now();
    return D.os.filter(o => o.placa === placa && o.id !== ignorarId && garantiaAte(o) && garantiaAte(o).getTime() >= agora)
      .sort((a, b) => String(b.entregue_em).localeCompare(String(a.entregue_em)))[0] || null;
  }

  window.OF = {
    sb, U, D, STATUS, ABERTAS, PRESETS, TEXTOS_PADRAO, MODULOS_PADRAO, RAIZ,
    get loja() { return L; }, get aoVivo() { return aoVivo; },
    on, setLoja, normLoja, logo, logoArte, erroAmigavel, osDe,
    iniciarPainel, recarregar, salvarLoja, novaOS, salvarOS, apagarOS: id => apagar("ofi_os", "os", id),
    novoCliente, salvarCliente, novoVeiculo, salvarVeiculo, addMovimento, delMovimento, enviarLogo,
    emitirNota, consultarNota, cancelarNota, usoNotas, buscarPlaca, usoPlacas,
    parcelar, receberParcela, parcelaLembrada, novoLinkCliente, recusadosDe, garantiaAte, emGarantia, chaveItem,
    linkOS, linkArea, preencher, linkZap: BB.linkZap, foneZap: BB.foneZap
  };
})();
