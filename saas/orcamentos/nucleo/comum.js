/* =========================================================
   Orçamentos de serviços · regras, contas e acesso aos dados
   Dois jeitos de guardar, com as MESMAS regras:
   - banco (Supabase), no app de verdade;
   - no próprio aparelho, na demonstração (?demo=1).
   Quem manda é o banco (sql/060): aqui a conta serve para mostrar o total
   enquanto a pessoa digita.
   ========================================================= */
window.ORC = (() => {
  "use strict";
  const qs = new URLSearchParams(location.search);
  const DEMO = !!window.ORC_DEMO || qs.has("demo");
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  // multiplica como o banco (decimal exato): 1,005 × 100 = 100,50
  const vezes = (q, v) => { const f = 1e6; return Math.round(Math.round(q * f) * Math.round(v * 100) / f + 1e-7) / 100; };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
  const num = n => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  // aceita 1.234,56 e 1234.56
  const lerNum = t => { let s = String(t ?? "").trim().replace(/[^\d,.-]/g, ""); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); const n = parseFloat(s); return isFinite(n) ? n : NaN; };
  const digitos = t => String(t || "").replace(/\D/g, "").slice(0, 15);
  const foneZap = t => { const d = digitos(t); return d.length === 10 || d.length === 11 ? "55" + d : d; };
  const foneTela = t => { let d = digitos(t); if (d.length > 11 && d.startsWith("55")) d = d.slice(2); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  const linkZap = (fone, texto) => "https://wa.me/" + foneZap(fone) + "?text=" + encodeURIComponent(texto);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const isoHoje = (mais = 0) => { const d = new Date(); d.setDate(d.getDate() + mais); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dataTela = iso => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
  const quando = iso => { if (!iso) return ""; const d = new Date(iso), h = new Date(), hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), df = Math.round((dia(h) - dia(d)) / 864e5);
    return (df === 0 ? "hoje" : df === 1 ? "ontem" : "em " + d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })) + " às " + hm; };

  const AREAS = {
    eletrica: { nome: "Elétrica", quem: "Eletricista" },
    pintura: { nome: "Pintura", quem: "Pintura" },
    encanamento: { nome: "Encanamento", quem: "Encanador" },
    obra: { nome: "Obra e reforma", quem: "Pedreiro e obra" }
  };
  // itens de um toque por área: [nome, tipo, unidade]. Sem preço: cada prestador põe o seu, e o app lembra.
  const CATALOGO = {
    eletrica: [["Ponto de tomada", "mao", "ponto"], ["Ponto de luz", "mao", "ponto"], ["Interruptor", "mao", "un"], ["Chuveiro", "mao", "un"], ["Disjuntor", "mao", "un"], ["Quadro de distribuição", "mao", "un"],
      ["Passagem de fio", "mao", "m"], ["Visita e diagnóstico", "mao", "un"], ["Cabo", "material", "m"], ["Eletroduto", "material", "m"], ["Tomada e espelho", "material", "un"], ["Material elétrico", "material", "vb"]],
    pintura: [["Pintura de parede", "mao", "m²"], ["Pintura de teto", "mao", "m²"], ["Massa corrida", "mao", "m²"], ["Lixamento", "mao", "m²"], ["Porta", "mao", "un"], ["Janela ou grade", "mao", "un"],
      ["Textura", "mao", "m²"], ["Tinta", "material", "L"], ["Massa", "material", "un"], ["Lixa, fita e lona", "material", "vb"]],
    encanamento: [["Ponto de água", "mao", "ponto"], ["Ponto de esgoto", "mao", "ponto"], ["Conserto de vazamento", "mao", "un"], ["Troca de torneira", "mao", "un"], ["Vaso sanitário", "mao", "un"], ["Desentupimento", "mao", "un"],
      ["Caixa d’água", "mao", "un"], ["Registro", "mao", "un"], ["Visita e diagnóstico", "mao", "un"], ["Tubos e conexões", "material", "vb"], ["Torneira", "material", "un"], ["Sifão", "material", "un"]],
    obra: [["Mão de obra da etapa", "mao", "vb"], ["Diária de pedreiro", "mao", "dia"], ["Diária de ajudante", "mao", "dia"], ["Assentamento de piso", "mao", "m²"], ["Reboco", "mao", "m²"], ["Levantar parede", "mao", "m²"],
      ["Cimento", "material", "saco"], ["Areia", "material", "m³"], ["Brita", "material", "m³"], ["Tijolo ou bloco", "material", "un"], ["Piso ou azulejo", "material", "m²"], ["Argamassa", "material", "saco"], ["Caçamba", "material", "un"]]
  };
  const ETAPAS = ["Demolição", "Fundação", "Alvenaria", "Telhado", "Elétrica", "Hidráulica", "Reboco", "Contrapiso", "Piso e revestimento", "Pintura", "Acabamento", "Limpeza final"];
  const UNIDADES = ["un", "ponto", "m", "m²", "m³", "L", "kg", "saco", "hora", "dia", "vb"];
  const medida = (q, u) => num(q) + " " + (+q > 1 ? ({ ponto: "pontos", saco: "sacos", hora: "horas", dia: "dias" }[u] || u || "un") : u || "un");
  const STATUS = { rascunho: "Rascunho", enviado: "Esperando resposta", mudanca: "Pediu mudança", aprovado: "Aprovado", recusado: "Não aprovado", concluido: "Concluído" };

  const totalItem = i => vezes(+i.qtd || 0, +i.valor || 0);
  function contas(itens, desconto) {
    let mao = 0, material = 0; const areas = [];
    for (const i of itens || []) { if (i.tipo === "material") material = r2(material + totalItem(i)); else mao = r2(mao + totalItem(i)); if (!areas.includes(i.area)) areas.push(i.area); }
    const bruto = r2(mao + material), desc = Math.min(Math.max(+desconto || 0, 0), bruto);
    return { mao, material, bruto, desconto: desc, total: r2(bruto - desc), areas };
  }
  // agrupa na ordem em que aparecem: obra por etapa, o resto por área
  function grupos(itens) {
    const g = new Map();
    (itens || []).forEach((i, n) => { const et = i.etapa || "", k = i.area + "|" + et;
      if (!g.has(k)) g.set(k, { area: i.area, etapa: et, nome: et || (AREAS[i.area] || {}).nome || "Serviço", itens: [], mao: 0, material: 0, total: 0 });
      const x = g.get(k), t = totalItem(i); x.itens.push(Object.assign({ n }, i)); x[i.tipo === "material" ? "material" : "mao"] = r2(x[i.tipo === "material" ? "material" : "mao"] + t); x.total = r2(x.total + t); });
    return [...g.values()];
  }

  const ERROS = { ORCAMENTO_MUDOU: "O orçamento mudou agora há pouco. Confira a versão nova antes de responder.", JA_RESPONDIDO: "Este orçamento já foi respondido.", ORCAMENTO_VENCIDO: "A validade deste orçamento passou. Peça a atualização.",
    NOME_INVALIDO: "Escreva seu nome.", MENSAGEM_VAZIA: "Escreva ou escolha o que você quer mudar.", MUITAS_TENTATIVAS: "Muitas tentativas seguidas. Espere alguns minutos.", ORCAMENTO_NAO_ENCONTRADO: "Não encontramos este orçamento. Peça o link de novo.",
    ORCAMENTO_VAZIO: "O total está zerado. Ponha o preço dos itens antes de mandar.", JA_CONCLUIDO: "Este serviço já foi concluído. Duplique para fazer um novo.", ITEM_INVALIDO: "Confira os itens: falta descrição, quantidade ou preço.",
    SO_O_CLIENTE_RESPONDE: "Só o cliente pode dar essa resposta.", MUITOS_ITENS: "Orçamento com itens demais. Divida em dois.", RESPONDEU_ANTES: "O cliente respondeu enquanto você editava. Abra o orçamento de novo para ver a resposta." };
  function erro(e) {
    const m = String((e && e.message) || e || ""); for (const k in ERROS) if (m.includes(k)) return ERROS[k];
    if (/fetch|network|load failed/i.test(m)) return "Sem internet agora. Tente de novo em instantes.";
    if (/jwt|row-level/i.test(m)) return "Sua entrada venceu. Saia e entre de novo.";
    return "Não deu certo agora. Tente de novo.";
  }

  /* =========================================================
     DEMONSTRAÇÃO: tudo no aparelho, com as regras do sql/060
     ========================================================= */
  function dadosDemo() {
    const K = "orc-demo-v2", CAMPOS = ["cliente_id", "cliente_nome", "cliente_telefone", "endereco", "titulo", "itens", "desconto", "validade", "prazo", "pagamento", "obs", "obs_interna"];
    const VISIVEL = ["itens", "desconto", "titulo", "endereco", "validade", "prazo", "pagamento", "obs", "cliente_nome"];
    let mem = null; const agora = () => new Date().toISOString(), copia = x => JSON.parse(JSON.stringify(x));
    const ler = () => { try { const t = localStorage.getItem(K); if (t) return JSON.parse(t); } catch (e) { } if (!mem) gravar(semente()); return mem; };
    const gravar = d => { mem = d; try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) { } };
    const falha = c => { throw new Error(c); };
    const token = () => (uid() + uid()).replace(/-/g, "").padEnd(64, "0").slice(0, 64);
    const hist = (d, o, acao) => d.historico.push({ id: d.historico.length + 1, orcamento_id: o.id, versao: o.versao, acao, total: o.total, nome: ["aprovou", "mudanca", "recusou"].includes(acao) ? o.respondido_por : "", mensagem: ["mudanca", "recusou"].includes(acao) ? o.mensagem_cliente : "", criado_em: agora() });
    const somar = o => { const c = contas(o.itens, o.desconto); Object.assign(o, { total_mao: c.mao, total_material: c.material, total: c.total, desconto: c.desconto, areas: c.areas, atualizado_em: agora() }); };
    function semente() {
      const d = { conta: { id: "demo", nome: (qs.get("nome") || "").slice(0, 80) || "Prestador Exemplo", cidade: "Cidade Exemplo", whatsapp: "5500000000000", logo_url: "", orc: { areas: [], precos: [] } }, clientes: [], orcs: [], historico: [], num: 0 };
      const c = (nome, endereco) => { const x = { id: uid(), nome, telefone: "", endereco, obs: "", criado_em: agora() }; d.clientes.push(x); return x; };
      const it = (area, tipo, descricao, unidade, qtd, valor, etapa) => ({ id: uid(), area, tipo, descricao, unidade, qtd, valor, etapa: etapa || "" });
      const o = (cl, titulo, itens, x, dias) => { const t = new Date(Date.now() - dias * 864e5).toISOString(); const n = Object.assign({ id: uid(), numero: ++d.num, cliente_id: cl.id, cliente_nome: cl.nome, cliente_telefone: "", endereco: cl.endereco, titulo, itens, desconto: 0, validade: isoHoje(12), prazo: "", pagamento: "", obs: "", obs_interna: "",
        status: "rascunho", versao: 1, link_token: token(), enviado_em: null, visto_em: null, respondido_em: null, respondido_por: "", mensagem_cliente: "", concluido_em: null, criado_em: t }, x); somar(n); n.enviado_em = n.enviado_em && t;
        if (n.enviado_em) { hist(d, n, "enviou"); if (n.respondido_por) { n.respondido_em = t; hist(d, n, n.status === "mudanca" ? "mudanca" : "aprovou"); } } d.orcs.push(n); };
      const a = c("Cliente Exemplo", "Rua Exemplo, 100"), b = c("Família Modelo", "Avenida Modelo, 250"), e = c("Loja Fictícia", "Rua Inventada, 12");
      o(b, "Reforma do banheiro", [it("obra", "mao", "Retirada do piso antigo", "vb", 1, 480, "Demolição"), it("obra", "material", "Caçamba", "un", 1, 350, "Demolição"), it("obra", "mao", "Assentamento de piso", "m²", 18, 70, "Piso e revestimento"), it("obra", "material", "Piso ou azulejo", "m²", 20, 62, "Piso e revestimento"), it("obra", "material", "Argamassa", "saco", 6, 32, "Piso e revestimento"), it("encanamento", "mao", "Ponto de água", "ponto", 3, 120)],
        { status: "mudanca", enviado_em: 1, visto_em: agora(), respondido_por: "Família Modelo", mensagem_cliente: "Quero mais um ponto. Um perto da máquina de lavar.", prazo: "12 dias de serviço", pagamento: "Metade no início e metade na entrega" }, 1);
      o(a, "Pontos da sala e da cozinha", [it("eletrica", "mao", "Ponto de tomada", "ponto", 8, 50), it("eletrica", "mao", "Ponto de luz", "ponto", 4, 60), it("eletrica", "material", "Cabo", "m", 60, 3.2)], { status: "enviado", enviado_em: 1, visto_em: agora(), prazo: "2 dias", pagamento: "Pix na entrega" }, 0);
      o(e, "Pintura da fachada", [it("pintura", "mao", "Pintura de parede", "m²", 85, 14), it("pintura", "material", "Tinta", "L", 18, 29)], { status: "aprovado", enviado_em: 1, visto_em: agora(), respondido_por: "Loja Fictícia", prazo: "4 dias" }, 4);
      return d;
    }
    const acha = (d, id) => d.orcs.find(o => o.id === id) || falha("ORCAMENTO_NAO_ENCONTRADO");
    const conferir = o => { for (const i of o.itens) if (!(i.qtd > 0) || !(i.valor >= 0) || !String(i.descricao).trim()) falha("ITEM_INVALIDO"); };
    function publico(d, o, marcar, meu) {
      if (o.status === "rascunho" && !meu) return { rascunho: true, loja: { nome: d.conta.nome, whatsapp: d.conta.whatsapp, visual: d.conta.orc.visual } };
      if (marcar && !meu && o.status === "enviado" && !o.visto_em) { o.visto_em = agora(); gravar(d); }
      return copia({ meu, loja: Object.assign({}, d.conta, { orc: undefined, visual: d.conta.orc.visual }), orc: Object.assign({}, o, { cliente: o.cliente_nome, mensagem: o.mensagem_cliente, obs_interna: undefined, vencido: !!o.validade && o.validade < isoHoje() && ["enviado", "mudanca"].includes(o.status) }) });
    }
    return {
      demo: true,
      async conta() { return copia(ler().conta); },
      async salvarConta(p) { const d = ler(); Object.assign(d.conta, p); gravar(d); return copia(d.conta); },
      async tudo() { const d = ler(); return copia({ orcs: d.orcs.slice().sort((a, b) => b.criado_em < a.criado_em ? -1 : 1), clientes: d.clientes }); },
      async salvarCliente(c) { const d = ler(); let x = c.id && d.clientes.find(y => y.id === c.id); if (x) Object.assign(x, c); else { x = Object.assign({ telefone: "", endereco: "", obs: "", criado_em: agora() }, c, { id: uid() }); d.clientes.push(x); } gravar(d); return copia(x); },
      async salvarOrc(p, base) {
        const d = ler(); let o;
        if (!p.id) { o = { id: uid(), numero: ++d.num, link_token: token(), versao: 1, status: "rascunho", enviado_em: null, visto_em: null, respondido_em: null, respondido_por: "", mensagem_cliente: "", concluido_em: null, criado_em: agora() }; CAMPOS.forEach(k => o[k] = p[k] ?? (k === "itens" ? [] : k === "desconto" ? 0 : ["validade", "cliente_id"].includes(k) ? null : "")); conferir(o); somar(o); d.orcs.push(o); }
        else { o = acha(d, p.id); if (base && (o.versao !== base.versao || o.status !== base.status)) falha("RESPONDEU_ANTES");
          const v = copia(o); CAMPOS.forEach(k => { if (k in p) v[k] = p[k]; }); conferir(v); somar(v);
          const mudou = VISIVEL.some(k => JSON.stringify(v[k]) !== JSON.stringify(o[k]));
          if (mudou && o.status === "concluido") falha("JA_CONCLUIDO"); if (o.status !== "rascunho" && v.total <= 0) falha("ORCAMENTO_VAZIO");
          Object.assign(o, v);
          if (mudou && o.status !== "rascunho") { o.versao++; Object.assign(o, { status: "enviado", enviado_em: agora(), visto_em: null, respondido_em: null, respondido_por: "", mensagem_cliente: "" }); hist(d, o, "alterou"); } }
        gravar(d); return copia(o);
      },
      async mudarStatus(id, s) { const d = ler(), o = acha(d, id), ok = { enviado: ["rascunho"], concluido: ["aprovado"], aprovado: ["concluido"] }[s] || []; if (!ok.includes(o.status)) falha("SO_O_CLIENTE_RESPONDE"); if (o.total <= 0) falha("ORCAMENTO_VAZIO");
        const era = o.status; o.status = s; if (s === "enviado") { o.enviado_em = agora(); hist(d, o, "enviou"); } if (s === "concluido") { o.concluido_em = agora(); hist(d, o, "concluiu"); } if (era === "concluido") o.concluido_em = null; gravar(d); return copia(o); },
      async apagar(id) { const d = ler(); if (acha(d, id).status !== "rascunho") falha("SO_RASCUNHO"); d.orcs = d.orcs.filter(o => o.id !== id); gravar(d); },
      async historico(id) { return copia(ler().historico.filter(h => h.orcamento_id === id)); },
      async abrir(t, meu) { const d = ler(), o = d.orcs.find(x => x.link_token === t); return o ? publico(d, o, true, !!meu) : null; },
      async responder(t, acao, versao, total, nome, msg) { const d = ler(), o = d.orcs.find(x => x.link_token === t) || falha("ORCAMENTO_NAO_ENCONTRADO");
        if (String(nome || "").trim().length < 2) falha("NOME_INVALIDO"); if (acao === "mudanca" && String(msg || "").trim().length < 2) falha("MENSAGEM_VAZIA");
        if (o.versao !== versao || o.total !== total) falha("ORCAMENTO_MUDOU"); if (!["enviado", "mudanca"].includes(o.status)) falha("JA_RESPONDIDO"); if (acao === "aprovar" && o.validade && o.validade < isoHoje()) falha("ORCAMENTO_VENCIDO");
        Object.assign(o, { status: { aprovar: "aprovado", mudanca: "mudanca", recusar: "recusado" }[acao], respondido_em: agora(), respondido_por: nome.trim(), mensagem_cliente: acao === "aprovar" ? "" : String(msg || "").trim() });
        hist(d, o, { aprovar: "aprovou", mudanca: "mudanca", recusar: "recusou" }[acao]); gravar(d); return publico(d, o, false, false); },
      aoVivo(cb) { window.addEventListener("storage", e => { if (e.key === K) cb(); }); },
      recomecar() { gravar(semente()); }
    };
  }

  /* =========================================================
     BANCO DE VERDADE
     ========================================================= */
  function dadosBanco() {
    const C = window.EF_SAAS || {}, ch = C.SUPABASE_CHAVE_PUBLICA || "";
    if (!C.SUPABASE_URL || !ch || /^sb_secret_/.test(ch) || !window.supabase) return { erroConfig: "O endereço do sistema não está configurado." };
    const sb = window.supabase.createClient(C.SUPABASE_URL, ch, { auth: { flowType: "implicit", storageKey: "ef-saas-auth" } }), ok = ({ data, error }) => { if (error) throw error; return data; };
    let loja = null;
    const CONTA = "id,slug,nome,cidade,whatsapp,logo_url,orc,ativo";
    return {
      sb,
      async contas() {
        const { data: s } = await sb.auth.getUser(); if (!s.user) return [];
        const ef = await sb.from("ef_admins").select("user_id").eq("user_id", s.user.id).maybeSingle();
        const l = ef.data ? ok(await sb.from("barbearias").select("id,slug,nome,ativo,nicho").eq("nicho", "servicos").order("nome"))
          : ok(await sb.from("membros").select("papel,barbearias(id,slug,nome,ativo,nicho)").eq("user_id", s.user.id)).map(m => m.barbearias).filter(b => b && b.nicho === "servicos");
        return l;
      },
      usar(id) { loja = id; },
      async conta() { const b = ok(await sb.rpc("loja_do_painel", { p_id: loja })); if (!b) throw new Error("SEM_CONTA"); b.orc = Object.assign({ areas: [], precos: [] }, b.orc); return b; },
      async salvarConta(p) { const x = {}; ["nome", "cidade", "whatsapp", "orc"].forEach(k => { if (k in p) x[k] = p[k]; }); const r = ok(await sb.from("barbearias").update(x).eq("id", loja).select("id")); if (!r.length) throw new Error("row-level"); return this.conta(); },
      async tudo() { const [o, c] = await Promise.all([sb.from("orc_orcamentos").select("*").eq("barbearia_id", loja).order("criado_em", { ascending: false }).limit(1000), sb.from("orc_clientes").select("*").eq("barbearia_id", loja).order("nome").limit(1000)]);
        const orcs = ok(o); orcs.forEach(x => ["total", "total_mao", "total_material", "desconto"].forEach(k => x[k] = +x[k])); return { orcs, clientes: ok(c) }; },
      async salvarCliente(c) { const x = { nome: c.nome, telefone: c.telefone || "", endereco: c.endereco || "" }; return ok(c.id ? await sb.from("orc_clientes").update(x).eq("id", c.id).select().single() : await sb.from("orc_clientes").insert(Object.assign({ barbearia_id: loja }, x)).select().single()); },
      async salvarOrc(p, base) {
        const x = {}; ["cliente_id", "cliente_nome", "cliente_telefone", "endereco", "titulo", "itens", "desconto", "validade", "prazo", "pagamento", "obs", "obs_interna"].forEach(k => { if (k in p) x[k] = p[k]; });
        if (!p.id) return ok(await sb.from("orc_orcamentos").insert(Object.assign({ barbearia_id: loja }, x)).select().single());
        let q = sb.from("orc_orcamentos").update(x).eq("id", p.id); if (base) q = q.eq("versao", base.versao).eq("status", base.status);
        const r = ok(await q.select()); if (!r.length) throw new Error("RESPONDEU_ANTES"); return r[0];
      },
      async mudarStatus(id, s) { return ok(await sb.from("orc_orcamentos").update({ status: s }).eq("id", id).select().single()); },
      async apagar(id) { const r = ok(await sb.from("orc_orcamentos").delete().eq("id", id).select("id")); if (!r.length) throw new Error("SO_RASCUNHO"); },
      async historico(id) { return ok(await sb.from("orc_historico").select("id,versao,acao,total,nome,mensagem,criado_em").eq("orcamento_id", id).order("id")); },
      async abrir(t) { return ok(await sb.rpc("orc_abrir", { p_token: t })); },
      async responder(t, acao, versao, total, nome, msg) { return ok(await sb.rpc("orc_responder", { p_token: t, p_acao: acao, p_versao: versao, p_total: total, p_nome: nome, p_mensagem: msg || "" })); },
      aoVivo(cb) { sb.channel("orc-" + loja).on("postgres_changes", { event: "*", schema: "public", table: "orc_orcamentos", filter: "barbearia_id=eq." + loja }, cb).subscribe(); }
    };
  }

  const dados = DEMO ? dadosDemo() : dadosBanco();
  // link que o cliente abre no celular dele
  const linkCliente = o => window.ORC_UMA_PAGINA ? location.href.split("#")[0] + "#ver-" + o.link_token : new URL("../ver/?" + (DEMO ? "demo=1&" : "") + "t=" + o.link_token, location.href).href;

  /* ---------- peças de tela usadas pelo painel e pelo cliente ---------- */
  const VISUAIS = { trena: "Trena", canteiro: "Canteiro", placa: "Placa" };
  const aplicarVisual = v => document.documentElement.setAttribute("data-visual", VISUAIS[v] ? v : "trena");
  const foto = a => (window.ORC_FOTOS || {})[a] || "../nucleo/fotos/" + a + ".jpg";
  // a trena: cada trecho tem o tamanho do valor
  function trena(partes, rotulo) {
    const soma = partes.reduce((s, p) => s + p.v, 0);
    return `<div class="trena" role="img" aria-label="${esc(rotulo || partes.map(p => p.nome + " " + brl(p.v)).join(", "))}"><div class="fita">${partes.map(p => `<i class="${p.c}" style="flex-grow:${soma ? (p.v / soma).toFixed(4) : 0}"></i>`).join("")}</div></div>`;
  }
  let tToast;
  function toast(t) { let e = document.getElementById("toast"); if (!e) { e = document.createElement("div"); e.id = "toast"; e.setAttribute("role", "status"); document.body.appendChild(e); } e.textContent = t; e.classList.add("on"); clearTimeout(tToast); tToast = setTimeout(() => e.classList.remove("on"), 3600); }
  // folha que sobe de baixo. Devolve o elemento; fecha no fundo, no X e no Esc.
  function folha(html, aoFechar) {
    fecharFolha(); const antes = document.activeElement, f = document.createElement("div"); f.className = "folha-bg"; f.id = "folha";
    f.innerHTML = `<div class="folha" role="dialog" aria-modal="true"><button type="button" class="folha-x" data-fechar aria-label="Fechar">×</button>${html}</div>`;
    f.addEventListener("click", e => { if (e.target === f || e.target.closest("[data-fechar]")) fecharFolha(); });
    f.fechou = () => { aoFechar && aoFechar(); if (antes && antes.isConnected) antes.focus({ preventScroll: true }); };
    document.body.appendChild(f); document.documentElement.classList.add("com-folha"); return f;
  }
  function fecharFolha() { const f = document.getElementById("folha"); if (!f) return; f.remove(); document.documentElement.classList.remove("com-folha"); f.fechou(); }
  addEventListener("keydown", e => { if (e.key === "Escape") fecharFolha(); });
  async function copiar(t) { try { await navigator.clipboard.writeText(t); toast("Link copiado."); } catch (e) { const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove(); toast(ok ? "Link copiado." : "Segure o link para copiar."); } }

  return { DEMO, qs, dados, AREAS, CATALOGO, ETAPAS, UNIDADES, STATUS, VISUAIS, r2, vezes, esc, brl, num, medida, lerNum, digitos, foneZap, foneTela, linkZap, uid, isoHoje, dataTela, quando, totalItem, contas, grupos, erro, linkCliente, aplicarVisual, foto, trena, toast, folha, fecharFolha, copiar };
})();
