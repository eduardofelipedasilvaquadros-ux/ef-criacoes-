/* =========================================================
   Fenrir Digital · Modo demonstração (para vender)
   Ligado só quando o endereço tem ?demo=...  Sem isso, não faz nada.

   Troca o Supabase por um banco de mentira no navegador, já com
   a marca do prospect e com dados de exemplo (agenda cheia, caixa,
   OS em andamento). Nada sai do aparelho.
   - ?demo=SLUG         marca vem do banco (prospect salvo na área da EF)
   - ?demo=1#d=...      marca vem no próprio link (funciona sem banco)
   Abas e quadros do mesmo navegador conversam entre si: agendou no
   "celular" e aparece na hora no "painel", como no sistema real.
   Carregar DEPOIS do vendor do Supabase e ANTES do nucleo.js.
   ========================================================= */
(function () {
  "use strict";
  const qs = new URLSearchParams(location.search);
  const chave = (qs.get("demo") || "").toLowerCase();
  if (!chave || !/^[a-z0-9-]{1,40}$/.test(chave)) return;
  // Segurança: o modo demo NUNCA abre as telas de administração direto. Só vale na página da demo
  // (saas/demo/) ou dentro dela (o painel aparece num quadro). Painel e área EF sem isso pedem senha.
  const ePaginaDemo = /\/demo\/(index\.html)?$/.test(location.pathname);
  const dentroDaDemo = (() => { try { return window.parent !== window && /\/demo\/(index\.html)?$/.test(window.parent.location.pathname); } catch (e) { return false; } })();
  if (!ePaginaDemo && !dentroDaDemo) return;
  const hashD = new URLSearchParams(location.hash.slice(1)).get("d") || "";
  const ehEF = false;
  // ?como=barbeiro no painel: mostra a tela do barbeiro (login do barbeiro, sql/041)
  const comoBarbeiro = new URLSearchParams(location.search).get("como") === "barbeiro";
  const ACESSOS = {};   // acessos dos barbeiros ao app na demonstração: loja -> [{barbeiro_id, email}]   // modo treino da área EF removido: a área EF só abre com login
  const REAL = window.EF_SAAS || {}, supabaseReal = window.supabase;
  const MOD = window.EF_MODELOS || {};
  const DIA = 864e5;

  /* ---------- utilitários ---------- */
  const pad = n => String(n).padStart(2, "0");
  const isoD = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const hoje = () => isoD(new Date());
  const addDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoD(d); };
  const cp = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const r2 = v => Math.round(v * 100) / 100;
  const agora = () => new Date().toISOString();
  const hex64 = () => { const a = new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a, x => pad(x.toString(16))).join(""); };
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : hex64().slice(0, 8) + "-" + hex64().slice(0, 4) + "-4" + hex64().slice(0, 3) + "-a" + hex64().slice(0, 3) + "-" + hex64().slice(0, 12);
  function h32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function rnd(seed) { let a = typeof seed === "number" ? seed : parseInt(h32(String(seed)), 36); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const minDe = h => { const [a, b] = String(h).split(":").map(Number); return a * 60 + b; };
  const hhmm = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);

  const ESPACO = ehEF ? "ef" : hashD ? "h" + h32(hashD) : "s-" + chave;
  const K = "ef-demo:" + ESPACO;
  const LS = (() => { try { localStorage.setItem("_ef", "1"); localStorage.removeItem("_ef"); return localStorage; } catch (e) { return null; } })();
  const sufixo = { demo: chave, d: hashD };

  // o resto do sistema vê um Supabase "configurado"
  window.EF_SAAS = Object.assign({}, REAL, { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_CHAVE_PUBLICA: "sb_publishable_demo" });

  /* ---------- marca do prospect ---------- */
  async function decodificar(d) {
    const b64 = d.slice(1).replace(/-/g, "+").replace(/_/g, "/");
    const bin = Uint8Array.from(atob(b64 + "===".slice((b64.length + 3) % 4)), c => c.charCodeAt(0));
    if (d[0] === "z" && window.DecompressionStream) {
      const s = new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return JSON.parse(await new Response(s).text());
    }
    return JSON.parse(new TextDecoder().decode(bin));
  }
  // demo de teste: todas as funções ligadas (o prospect vê tudo; a EF não precisa ligar módulo por módulo)
  const MODULOS_DEMO = { app_cliente: true, precos_no_app: true, equipe_no_app: true, escolher_barbeiro: true, caixa: true, financeiro: true, vendas: true, produtos: true, comissao: true, lembretes: true, vende_produtos: true, assinaturas: true };
  function lojaBase(nicho, x) {
    const m = cp(MOD[nicho] || MOD.barbearia || {});
    return Object.assign({
      id: uuid(), slug: x.slug || "demo", dominio: null, ativo: true, plano: nicho, nicho, criado_em: agora(),
      nome: "Sua empresa", slogan: "", cidade: "", endereco: "", mapa: "", telefone: "", whatsapp: "", instagram: "",
      logo_url: "", logo_arte_url: "", tema: {}, textos: {}, modulos: {}, fuso: "America/Sao_Paulo",
      intervalo_min: 30, dias_agenda: 21, antecedencia_min: 15, servicos: [], produtos: [], barbeiros: [],
      expediente: (MOD.barbearia || {}).expediente || [], especiais: [], folgas: [], fiscal: {},
      situacao: "demo", vencimento: null, mensalidade: 0, contato: {}, onboarding: {}
    }, m, x, {
      modulos: Object.assign({}, MODULOS_DEMO),
      // sinal por Pix e cartão fidelidade vêm ligados na demo (com chave e prêmios fictícios)
      sinal: Object.assign({ ativo: true, chave_tipo: "telefone", chave: "42999990000", titular: "Demonstracao", cidade: "Ponta Grossa", modo: "fixo", valor: 10, prazo_min: 15, prazo_aviso_min: 120 }, (x && x.sinal) || {}, { ativo: true }),
      fidelidade: Object.assign({ meta: 10, premios: ["Escova grátis", "Hidratação grátis", "Manicure grátis"], servicos: [] }, (x && x.fidelidade) || {}, { ativo: true })
    });
  }
  // cliente do banco real: só para abrir a demo e marcar o que o prospect fez nela
  let _real = null;
  const clienteReal = () => _real || (_real = supabaseReal.createClient(String(REAL.SUPABASE_URL).replace(/\/+$/, ""), REAL.SUPABASE_CHAVE_PUBLICA, { auth: { persistSession: false } }));
  const souEF = (() => { try { return localStorage.getItem("ef_aparelho_ef") === "1"; } catch (e) { return false; } })();
  // marcos da demo (SQL 043): agendou / aprovou / quero. Uma vez por aparelho; o banco também só aceita uma vez.
  // A EF recebe aviso no celular. Demo por link #d= (sem cadastro) e aparelho da EF não marcam.
  function marco(m) {
    if (hashD || souEF || !supabaseReal || !REAL.SUPABASE_URL || !REAL.SUPABASE_CHAVE_PUBLICA) return;
    const k = K + ":marco:" + m;
    try { if (LS && LS.getItem(k)) return; LS && LS.setItem(k, "1"); } catch (e) {}
    try { Promise.resolve(clienteReal().rpc("demo_marco", { p_slug: chave, p_marco: m })).catch(() => {}); } catch (e) {}
  }
  async function lojaDaDemo() {
    if (hashD) {
      const b = await decodificar(hashD);
      const nicho = b.h === "oficina" ? "oficina" : "barbearia";
      return lojaBase(nicho, { slug: (b.s || "demo").slice(0, 40), nome: b.n || "Sua empresa", whatsapp: "", cidade: b.c || "",
        logo_url: b.l || "../visual/logo-exemplo.svg", logo_arte_url: b.a || b.l || "../visual/logo-exemplo.svg", tema: Object.assign({}, (MOD[nicho] || {}).tema, b.t || {}),
        // "Vende produtos" marcado no cadastro: liga o botão Produtos (p = [nome, preço, descrição] sem foto, para o link ficar curto)
        modulos: b.v ? { vende_produtos: true } : {},
        produtos: Array.isArray(b.p) && b.p.length ? b.p.map((x, i) => ({ id: "p" + i, nome: String(x[0] || ""), preco: +x[1] || 0, desc: String(x[2] || ""), foto: "", situacao: x[3] || "" })) : cp((MOD[nicho] || {}).produtos || []) });
    }
    if (!supabaseReal || !REAL.SUPABASE_URL || !REAL.SUPABASE_CHAVE_PUBLICA) throw new Error("DEMO_SEM_BANCO");
    const c = clienteReal();
    // aparelho da EF (marcado ao entrar em Fenrir Clientes): a demo não conta visita nem avisa (SQL 043)
    let { data, error } = await c.rpc("demo_publica", souEF ? { p_slug: chave, p_sou_ef: true } : { p_slug: chave });
    if (error && souEF) ({ data, error } = await c.rpc("demo_publica", { p_slug: chave }));   // banco ainda sem o 043
    if (error || !data) throw new Error("DEMO_NAO_ENCONTRADA");
    const nicho = data.nicho === "oficina" ? "oficina" : "barbearia";
    const l = lojaBase(nicho, data);
    if (!l.servicos.length) l.servicos = cp((MOD[nicho] || {}).servicos || []);
    l.whatsapp = "";                         // na demo, os botões de WhatsApp não vão para o número real
    return l;
  }

  /* ---------- dados de exemplo ---------- */
  const NOMES = ["Mariana Souza", "Larissa Prado", "Patrícia Alves", "Beatriz Lima", "Camila Reis", "Fernanda Melo", "Juliana Henrique", "Amanda Costa", "Letícia Gomes", "Carla Ribeiro", "Renata Castro", "Tatiana Nunes", "Bruna Martins", "Gabriela Pinto", "Aline Freitas", "Vanessa Campos", "Priscila Rocha", "Daniela Araújo", "Simone Moreira", "Juliana Santos", "Paula Fernandes", "Carolina Dias", "Luana Barros", "Michele Teixeira"];
  const foneFake = r => "(42) 90000-" + String(1000 + Math.floor(r() * 8999));
  const pick = (r, l) => l[Math.floor(r() * l.length)];
  const FORMAS = ["pix", "pix", "pix", "debito", "credito", "dinheiro"];

  function semearBarbearia(T, l, r) {
    if (!l.barbeiros.length || l.barbeiros.every(b => /^Profissional \d/.test(b.nome))) {
      l.barbeiros = [["b1", "Ana Clara", "Cortes e escova"], ["b2", "Bia Ramos", "Coloração e mechas"], ["b3", "Júlia Menezes", "Tratamentos e manicure"]]
        .map(([id, nome, especialidade], i) => ({ id, nome, especialidade, dias: i === 2 ? [3, 4, 5, 6] : [2, 3, 4, 5, 6], inicio: "", fim: "", comissao: 50 }));
    }
    const servs = l.servicos.filter(s => s.ativo !== false), pesos = servs.map((s, i) => i === 0 ? 5 : i === 2 ? 3 : 2);
    const somaP = pesos.reduce((a, b) => a + b, 0);
    const servAleat = () => { let x = r() * somaP; for (let i = 0; i < servs.length; i++) { x -= pesos[i]; if (x <= 0) return servs[i]; } return servs[0]; };
    const hj = hoje(), agoraM = new Date().getHours() * 60 + new Date().getMinutes();
    for (let d = -30; d <= 7; d++) {
      const data = addDias(hj, d), dow = new Date(data + "T12:00:00").getDay(), ex = l.expediente[dow];
      if (!ex || !ex.aberto) continue;
      const ocup = d < 0 ? .62 : d === 0 ? .7 : Math.max(.12, .55 - d * .07);
      l.barbeiros.forEach(b => {
        if (!b.dias.includes(dow)) return;
        let t = minDe(ex.abre); const fim = minDe(ex.fecha), pI = ex.pausaIni ? minDe(ex.pausaIni) : null, pF = ex.pausaFim ? minDe(ex.pausaFim) : null;
        while (t < fim) {
          const s = servAleat(), dur = s.duracao || 30;
          if (t + dur > fim) break;
          if (pI != null && t < pF && t + dur > pI) { t = pF; continue; }
          if (r() < ocup) {
            const nome = pick(r, NOMES), app = r() < .55, passou = d < 0 || (d === 0 && t + dur <= agoraM);
            let status = "agendado";
            if (passou) { const x = r(); status = x < .88 ? "concluido" : x < .94 ? "falta" : "cancelado"; }
            else if (d === 0 && t <= agoraM) status = "atendendo";
            const forma = status === "concluido" ? pick(r, FORMAS) : null;
            const criado = new Date(new Date(data + "T12:00:00").getTime() - (1 + Math.floor(r() * 4)) * DIA).toISOString();
            const a = { id: uuid(), barbearia_id: l.id, cliente: nome, telefone: foneFake(r), servico_id: s.id, servico_nome: s.nome, duracao: dur, preco: s.preco,
              barbeiro_id: b.id, data, hora: hhmm(t) + ":00", status, origem: app ? "app" : "balcao", pago: status === "concluido", forma,
              token_hash: null, cancelado_pelo_cliente: status === "cancelado" && app,
              confirmado_em: !app || d < 0 || d > 3 || r() < .75 ? criado : null, lembrete_em: d < 1 || r() < .4 ? criado : null, criado_em: criado,
              link_codigo: hex64().slice(0, 20), cliente_confirmou_em: null };
            if (a.lembrete_em && d >= 0 && r() < .6) a.cliente_confirmou_em = criado;
            T.agendamentos.push(a);
            if (a.pago) {
              const itens = [{ tipo: "servico", id: s.id, nome: s.nome, preco: s.preco, qtd: 1 }];
              if (r() < .18 && l.produtos.length) { const p = pick(r, l.produtos); itens.push({ tipo: "produto", id: p.id, nome: p.nome, preco: p.preco, qtd: 1 }); }
              const sub = itens.reduce((x, i) => x + i.preco * i.qtd, 0);
              T.movimentos.push({ id: uuid(), barbearia_id: l.id, data, hora: hhmm(t + dur) + ":00", tipo: "entrada", categoria: "Atendimento",
                descricao: itens.map(i => i.nome).join(", ") + " - " + nome, cliente: nome, barbeiro_id: b.id, agendamento_id: a.id, itens, subtotal: sub, desconto: 0,
                valor: sub, forma, interno: false, manual: false, criado_em: criado });
            }
          }
          t += Math.max(l.intervalo_min || 30, Math.ceil(dur / (l.intervalo_min || 30)) * (l.intervalo_min || 30));
        }
      });
    }
    despesas(T, l, r, [["Aluguel", 1400, "Aluguel do ponto"], ["Contas", 260, "Energia elétrica"], ["Compras", 380, "Produtos (pomadas, lâminas)"], ["Contas", 120, "Internet"]]);
    semearAssinaturas(T, l, r);
  }
  function despesas(T, l, r, lista) {
    const hj = hoje();
    lista.forEach(([cat, v, desc], i) => {
      [-28, -2].forEach(off => {
        const data = addDias(hj, off - i * 2);
        T.movimentos.push({ id: uuid(), barbearia_id: l.id, data, hora: "10:00:00", tipo: "saida", categoria: cat, descricao: desc, cliente: "", barbeiro_id: null,
          agendamento_id: null, itens: null, subtotal: null, desconto: 0, valor: r2(v * (.9 + r() * .2)), forma: "pix", interno: false, manual: true, criado_em: data + "T13:00:00.000Z" });
      });
    });
  }
  const CARROS = [["VW", "Gol 1.6", "2016"], ["Fiat", "Strada 1.4", "2019"], ["Chevrolet", "Onix 1.0", "2020"], ["Ford", "Ka 1.5", "2018"], ["Toyota", "Corolla 2.0", "2017"],
    ["Hyundai", "HB20 1.0", "2021"], ["Renault", "Sandero 1.6", "2015"], ["Honda", "Civic 2.0", "2014"], ["Fiat", "Toro 2.0 diesel", "2022"], ["VW", "Saveiro 1.6", "2013"],
    ["Jeep", "Renegade 1.8", "2018"], ["Fiat", "Palio 1.0", "2012"]];
  const DEFEITOS = [["Barulho ao frear", "Pastilhas no limite e discos gastos.", ["s-freio"], ["p-pastilha", "p-disco"]],
    ["Revisão dos 60 mil", "Revisão completa, troca de óleo e filtros.", ["s-revisao", "s-oleo"], ["p-oleo", "p-filtro", "p-filtro-ar"]],
    ["Luz da injeção acesa", "Leitura no scanner: sensor com falha. Limpeza do corpo de borboleta.", ["s-diag"], []],
    ["Carro puxando para o lado", "Desalinhado, pneus com desgaste irregular.", ["s-alinh"], []],
    ["Barulho na suspensão em buraco", "Amortecedores dianteiros vazando.", ["s-susp"], ["p-amort"]],
    ["Troca de óleo", "Óleo vencido. Troca de óleo e filtro.", ["s-oleo"], ["p-oleo", "p-filtro"]],
    ["Embreagem patinando", "Kit de embreagem no fim.", ["s-embr"], []]];
  function itensOS(l, r, def) {
    const it = [];
    def[2].forEach(id => { const s = l.servicos.find(x => x.id === id) || pick(r, l.servicos); if (s) it.push({ id: uuid().slice(0, 12), tipo: "servico", descricao: s.nome, qtd: 1, valor: s.preco }); });
    def[3].forEach(id => { const p = l.produtos.find(x => x.id === id); if (p) it.push({ id: uuid().slice(0, 12), tipo: "peca", descricao: p.nome, qtd: id === "p-oleo" ? 4 : id === "p-disco" || id === "p-amort" ? 2 : 1, valor: p.preco }); });
    if (!it.length && l.servicos.length) { const s = pick(r, l.servicos); it.push({ id: uuid().slice(0, 12), tipo: "servico", descricao: s.nome, qtd: 1, valor: s.preco }); }
    return it;
  }
  function semearOficina(T, l, r) {
    const hj = hoje(), n = 14;
    const clientes = [], veiculos = [];
    for (let i = 0; i < n; i++) {
      const c = { id: uuid(), barbearia_id: l.id, nome: NOMES[i], telefone: foneFake(r), documento: "", email: "", endereco: {}, obs: "", portal_token: hex64(), criado_em: new Date(Date.now() - (40 + i) * DIA).toISOString() };
      const [ma, mo, an] = CARROS[i % CARROS.length];
      const placa = String.fromCharCode(65 + Math.floor(r() * 26), 65 + Math.floor(r() * 26), 65 + Math.floor(r() * 26)) + Math.floor(r() * 10) + String.fromCharCode(65 + Math.floor(r() * 10)) + Math.floor(10 + r() * 89);
      const v = { id: uuid(), barbearia_id: l.id, cliente_id: c.id, placa, marca: ma, modelo: mo, ano: an, cor: "", km: 20000 + Math.floor(r() * 120000), obs: "", criado_em: c.criado_em };
      clientes.push(c); veiculos.push(v);
    }
    T.ofi_clientes.push(...clientes); T.ofi_veiculos.push(...veiculos);
    const plano = ["orcamento", "aguardando", "aguardando", "aprovada", "em_servico", "em_servico", "aguardando_peca", "pronto"];
    for (let i = 0; i < 14; i++) plano.push("entregue");
    plano.push("recusada");
    let num = 0;
    plano.forEach((st, i) => {
      const c = clientes[i % n], v = veiculos[i % n], def = DEFEITOS[i % DEFEITOS.length];
      const dias = st === "entregue" ? -(2 + Math.floor(i * 2.2)) : st === "recusada" ? -6 : -Math.floor(r() * 3);
      const criado = new Date(new Date(addDias(hj, dias) + "T08:30:00").getTime() + Math.floor(r() * 5) * 3600e3).toISOString();
      const o = { id: uuid(), barbearia_id: l.id, numero: ++num, cliente_id: c.id, veiculo_id: v.id, cliente_nome: c.nome, cliente_telefone: c.telefone, placa: v.placa,
        veiculo_desc: [v.marca, v.modelo, v.ano].join(" "), km: v.km, defeito: def[0], diagnostico: st === "orcamento" ? "" : def[1], obs_interna: "", itens: itensOS(l, r, def),
        desconto: 0, total_servicos: 0, total_pecas: 0, total: 0, status: st, mecanico: pick(r, ["Zé", "Marcão", "Júnior"]), previsao: addDias(hj, st === "entregue" ? dias + 1 : 1),
        garantia_dias: 90, link_token: hex64(), enviado_em: null, respondido_em: null, respondido_por: "", motivo_recusa: st === "recusada" ? "Vou fazer mais pra frente" : "",
        pronto_em: null, avisado_pronto_em: null, entregue_em: null, pago_valor: 0, criado_por: null, criado_em: criado, atualizado_em: criado,
        itens_recusados: [], aprovacoes: [], reaprovar: false, reaprovar_desde: null, recusados_oferecidos_em: null, recusados_dispensados: false, pesquisa_enviada_em: null, garantia_de: null };
      calcOS(o, null);
      if (!["orcamento"].includes(o.status)) o.enviado_em = criado;
      if (["aprovada", "em_servico", "aguardando_peca", "pronto", "entregue", "recusada"].includes(st)) { o.respondido_em = criado; o.respondido_por = c.nome.split(" ")[0];
        o.aprovacoes = [registroAprov(o, st !== "recusada", o.respondido_por, criado, false, o.itens.map((x, k) => chaveIt(x, k)))]; }
      if (st === "pronto" || st === "entregue") o.pronto_em = criado;
      if (st === "entregue") o.entregue_em = new Date(Date.parse(criado) + DIA).toISOString();
      T.ofi_os.push(o);
      if (st === "entregue") {
        const data = o.entregue_em.slice(0, 10);
        T.movimentos.push({ id: uuid(), barbearia_id: l.id, data, hora: "17:30:00", tipo: "entrada", categoria: "Ordem de serviço", descricao: "OS #" + o.numero + " · " + o.placa,
          cliente: o.cliente_nome, barbeiro_id: null, agendamento_id: null, itens: null, subtotal: null, desconto: 0, valor: o.total, forma: pick(r, FORMAS), interno: false, manual: false,
          os_id: o.id, criado_em: o.entregue_em });
        o.pago_valor = o.total;
        // pesquisa de satisfação (sql/014): parte dos clientes já deu nota
        if (i % 2 === 0) { o.pesquisa_enviada_em = o.entregue_em; T.ofi_avaliacoes.push({ id: o.id, os_id: o.id, barbearia_id: l.id, nota: i % 6 === 0 ? 4 : 5, comentario: i % 4 === 0 ? "Atendimento rápido e preço justo." : "", criado_em: o.entregue_em, atualizado_em: o.entregue_em }); }
        if (i % 3 === 0 && o.total_servicos > 0) T.ofi_notas.push({ id: uuid(), barbearia_id: l.id, os_id: o.id, tipo: "nfse", status: "autorizada", provedor: "simulado", ambiente: "simulado",
          externo_id: "demo-" + o.numero, numero: String(1000 + o.numero), chave: null, pdf_url: null, xml_url: null, valor: o.total_servicos, tomador_nome: o.cliente_nome, erro: null,
          mes: data.slice(0, 8) + "01", criado_por: null, criado_em: o.entregue_em, atualizado_em: o.entregue_em });
      }
    });
    despesas(T, l, r, [["Peças (fornecedor)", 2400, "Compra de peças"], ["Aluguel", 2200, "Aluguel do barracão"], ["Energia", 480, "Energia elétrica"], ["Ferramentas", 350, "Ferramentas e insumos"]]);
    // contas a receber e a pagar (Financeiro, sql/ofi_019): exemplos fictícios
    [["receber", "Venda de peças (2/3)", "Transportes Exemplo Ltda", -6, 1850, "boleto", "Venda de peça"], ["receber", "OS 118 (1/2)", "Carlos Exemplo", 3, 940, "pix", "Ordem de serviço"],
     ["receber", "OS 121 (2/4)", "Frota Modelo", 12, 1275.5, "boleto", "Ordem de serviço"], ["receber", "Venda de peças (3/3)", "Transportes Exemplo Ltda", 24, 1850, "boleto", "Venda de peça"],
     ["pagar", "Boleto distribuidora de peças (1/2)", "Distribuidora Exemplo", -2, 1320.4, "boleto", "Peças (fornecedor)"], ["pagar", "Aluguel do barracão", "Imobiliária Exemplo", 8, 2200, "pix", "Aluguel"],
     ["pagar", "Boleto distribuidora de peças (2/2)", "Distribuidora Exemplo", 28, 1320.4, "boleto", "Peças (fornecedor)"]]
      .forEach(([tipo, descricao, entidade, d, valor, forma, categoria]) => T.ofi_contas.push({ id: uuid(), barbearia_id: l.id, tipo, descricao, entidade, categoria, forma, vencimento: addDias(hj, d), valor, pago_em: null, movimento_id: null, obs: "", ref_externa: null, criado_em: agora() }));
  }
  // aprovação item a item (SQL 011): chave = id do item, ou a posição para itens antigos
  function chaveIt(i, k) { return i.id || ("#" + (k + 1)); }
  function baseIt(it) { return JSON.stringify((it || []).map((i, k) => [chaveIt(i, k), i.tipo === "peca" ? "peca" : "servico", String(i.descricao || ""), +i.qtd || 1, +i.valor || 0])); }
  function registroAprov(o, aprovou, por, em, nova, aprovados) {
    return { por, em, aprovou, nova, total: aprovou ? o.total : 0, desconto: o.desconto,
      itens: o.itens.map((i, k) => ({ id: chaveIt(i, k), tipo: i.tipo, descricao: i.descricao, qtd: +i.qtd, valor: +i.valor, aprovado: aprovados.includes(chaveIt(i, k)) })) };
  }
  var modoCliente = false;
  function calcOS(n, velho) {
    let s = 0, p = 0;
    if (!Array.isArray(n.itens_recusados)) n.itens_recusados = []; if (!Array.isArray(n.aprovacoes)) n.aprovacoes = []; n.reaprovar = !!n.reaprovar;
    if (velho && !modoCliente) { n.aprovacoes = velho.aprovacoes || []; n.itens_recusados = velho.itens_recusados || []; n.reaprovar = !!velho.reaprovar; n.reaprovar_desde = velho.reaprovar_desde || null; }
    const chaves = (n.itens || []).map(chaveIt);
    n.itens_recusados = n.itens_recusados.filter(k => chaves.includes(k));
    (n.itens || []).forEach((i, k) => { if (n.itens_recusados.includes(chaveIt(i, k))) return; const t = (+i.qtd || 0) * (+i.valor || 0); if (i.tipo === "peca") p += t; else s += t; });
    n.total_servicos = r2(s); n.total_pecas = r2(p); n.desconto = Math.min(+n.desconto || 0, s + p); n.total = r2(s + p - n.desconto);
    n.placa = String(n.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (velho && velho.status !== n.status) {
      if (n.status === "aguardando" && !n.enviado_em) n.enviado_em = agora();
      if (n.status === "pronto" && !n.pronto_em) n.pronto_em = agora();
      if (n.status === "entregue") { n.entregue_em = n.entregue_em || agora(); n.pronto_em = n.pronto_em || agora(); }
    }
    if (velho && !modoCliente && (velho.aprovacoes || []).length && ["aprovada", "em_servico", "aguardando_peca", "pronto"].includes(n.status)
        && (baseIt(n.itens) !== baseIt(velho.itens) || +n.desconto !== +velho.desconto)) { n.reaprovar = true; n.reaprovar_desde = n.reaprovar_desde || agora(); }
    if (["orcamento", "aguardando", "recusada", "cancelada", "entregue"].includes(n.status)) { n.reaprovar = false; n.reaprovar_desde = null; }
    n.atualizado_em = agora();
    return n;
  }
  const TABELAS = ["barbearias", "membros", "agendamentos", "reservas", "movimentos", "ofi_clientes", "ofi_veiculos", "ofi_os", "ofi_notas", "ofi_parcelas", "ofi_avaliacoes", "ofi_contas", "ofi_contatos_feitos", "clientes", "planos", "assinaturas", "assinatura_pagamentos", "galeria_trabalhos"];
  function vazio() { const T = {}; TABELAS.forEach(t => { T[t] = []; }); return T; }
  function semear(T, l) {
    const r = rnd(l.slug + hoje());
    if (l.nicho === "oficina") semearOficina(T, l, r); else semearBarbearia(T, l, r);
    if (l.nicho !== "oficina") { semearPausa(T, l); semearGaleria(T, l); }
  }
  // trabalhos de exemplo: a frente do app do salão; os dois últimos esperam a dona publicar
  function semearGaleria(T, l) {
    [["cobre", "Cobre acetinado", "Coloração", 1, 1], ["liso", "Liso que cai reto", "Corte feminino", 1, 1], ["ondas", "Ondas soltas", "Escova", 1, 1], ["cachos", "Cachos no lugar", "Hidratação", 1, 1],
      ["escuro", "Castanho com luz", "Mechas", 1, 1], ["tranca", "Trança cheia", "", 1, 1], ["ondas", "Escova da Camila", "Escova", 1, 0], ["tranca", "Trança da Renata", "", 0, 0]]
      .forEach(([f, legenda, servico_nome, aut, pub], i) => T.galeria_trabalhos.push({ id: uuid(), barbearia_id: l.id, foto_url: "visual/capa-" + f + ".webp", legenda, servico_nome, autorizacao_confirmada: !!aut, publicada: !!pub, ordem: i, criado_em: agora() }));
  }
  // exemplo fixo da pausa livre (salão): amanhã, Ana faz coloração às 14h (aplicação, pausa, finalização)
  // e uma escova às 15h dentro da pausa; depois de amanhã, só a coloração (a pausa das 15h fica livre para a cliente)
  function semearPausa(T, l) {
    const serv = id => l.servicos.find(s => s.id === id);
    const colo = serv("coloracao"), esc = serv("escova"), ana = l.barbeiros[0];
    if (!colo || !esc || !ana) return;
    // os dois primeiros dias abertos da Ana a partir de amanhã (o salão fecha em alguns dias)
    const abertos = [];
    for (let k = 1; k < 15 && abertos.length < 2; k++) {
      const data = addDias(hoje(), k), dow = new Date(data + "T12:00:00").getDay(), ex = l.expediente[dow];
      if (ex && ex.aberto && (ana.dias || []).includes(dow)) abertos.push(data);
    }
    if (abertos.length < 2) return;
    const amanha = abertos[0], depois = abertos[1];
    const mk = (data, hora, s, extra) => Object.assign({ id: uuid(), barbearia_id: l.id, cliente: extra, telefone: "", servico_id: s.id, servico_nome: s.nome, duracao: s.duracao, preco: s.preco,
      barbeiro_id: ana.id, data, hora: hora + ":00", status: "agendado", origem: "app", pago: false, forma: null, token_hash: null, cancelado_pelo_cliente: false, criado_em: agora() });
    // limpa o que o acaso pôs na agenda da Ana nesses dois dias, para o exemplo ficar exato
    T.agendamentos = T.agendamentos.filter(a => !((a.data === amanha || a.data === depois) && a.barbeiro_id === ana.id && a.barbearia_id === l.id));
    T.agendamentos.push(mk(amanha, "14:00", colo, "Patrícia Alves"), mk(amanha, "15:00", esc, "Beatriz Lima"), mk(depois, "14:00", colo, "Mariana Souza"));
  }
  function exemplosEF() {
    const T = vazio(), hj = hoje();
    const ex = [
      ["barbearia", "Barbearia Navalha de Ouro", "navalha-de-ouro", "pagante", 18, 49.9, { preset: "preto-dourado", modo: "escuro", fonte: "classica" }, 240],
      ["barbearia", "Studio Bella Forma", "bella-forma", "teste", 3, 49.9, { preset: "azul-marinho", modo: "escuro", fonte: "moderna" }, 300],
      ["oficina", "Auto Center Rota 376", "rota-376", "pagante", -2, 79.9, { preset: "grafite-laranja", modo: "escuro", fonte: "forte" }, 200],
      ["barbearia", "Barbearia do Zé", "barbearia-do-ze", "demo", null, 49.9, { preset: "vermelho-carbono", modo: "escuro", fonte: "forte" }, 0],
      ["oficina", "Mecânica Boa Viagem", "boa-viagem", "lead", null, 79.9, { preset: "azul-marinho", modo: "claro", fonte: "forte" }, 0]
    ];
    ex.forEach(([nicho, nome, slug, sit, venc, mens, tema, seg], i) => {
      const l = lojaBase(nicho, { nome, slug, situacao: sit, ativo: ["teste", "pagante"].includes(sit), mensalidade: mens, tema, whatsapp: "", cidade: "Ponta Grossa-PR",
        vencimento: venc == null ? null : addDias(hj, venc), criado_em: new Date(Date.now() - (60 - i * 9) * DIA).toISOString(),
        contato: { responsavel: nome.split(" ").slice(-1)[0], whatsapp: "", origem: i % 2 ? "Instagram" : "Indicação" },
        onboarding: seg ? { segundos: seg, fim: new Date(Date.now() - (50 - i * 9) * DIA).toISOString() } : {} });
      l._donos = sit === "pagante" || sit === "teste" ? ["dono@" + slug + ".demo"] : []; l._exemplo = true;
      T.barbearias.push(l);
      if (sit !== "lead") semear(T, l);
    });
    return T;
  }

  /* ---------- o "banco": guardado neste navegador, conversa entre abas ---------- */
  let T = null, mapaArq = {};
  function gravar() { if (!LS) return; try { LS.setItem(K, JSON.stringify({ dia: hoje(), T, arq: mapaArq })); } catch (e) { console.warn("demo: sem espaço para guardar", e); } }
  const PRONTO = (async () => {
    let snap = null; try { snap = LS && JSON.parse(LS.getItem(K) || "null"); } catch (e) {}
    if (snap && snap.T && (ehEF || snap.dia === hoje())) {
      T = snap.T; mapaArq = snap.arq || {}; TABELAS.forEach(t => { T[t] = T[t] || []; });
      T.ofi_clientes.forEach(c => { c.portal_token = c.portal_token || hex64(); });   // demo guardada antes do SQL 014
      // demo guardada antes destas funções: liga tudo também (sinal, fidelidade e módulos)
      T.barbearias.forEach(b => {
        b.modulos = Object.assign({}, MODULOS_DEMO, b.modulos || {}, MODULOS_DEMO);
        b.sinal = Object.assign({ chave_tipo: "telefone", chave: "42999990000", titular: "Demonstracao", cidade: "Ponta Grossa", modo: "fixo", valor: 10, prazo_min: 15, prazo_aviso_min: 120 }, b.sinal || {}, { ativo: true });
        b.fidelidade = Object.assign({ meta: 10, premios: ["Escova grátis", "Hidratação grátis", "Manicure grátis"], servicos: [] }, b.fidelidade || {}, { ativo: true });
      });
      if (!ehEF && !T.galeria_trabalhos.length) T.barbearias.filter(b => b.nicho !== "oficina").forEach(b => semearGaleria(T, b));
      T.barbearias.filter(b => b.nicho !== "oficina" && !b._assinSemeado && (b.ativo || !ehEF)).forEach(b => { try { semearAssinaturas(T, b, rnd(b.slug)); } catch (e) { console.warn(e); } });
      // a EF mudou a ficha (produtos, logo, "Vende produtos")? a demo guardada no aparelho pega o que é novo
      if (!ehEF && !hashD && T.barbearias[0]) {
        try {
          const n = await lojaDaDemo(), l = T.barbearias[0];
          ["nome", "slogan", "cidade", "logo_url", "logo_arte_url", "tema", "textos", "produtos"].forEach(k => { if (n[k] != null) l[k] = n[k]; });
          l.modulos = Object.assign({}, MODULOS_DEMO);
          gravar();
        } catch (e) { console.warn(e); }
      }
      return;
    }
    if (ehEF) { T = exemplosEF(); gravar(); return; }
    const l = await lojaDaDemo(); T = vazio(); T.barbearias.push(l); semear(T, l); gravar();
  })();
  PRONTO.catch(e => { console.error(e); faixa(e.message === "DEMO_SEM_BANCO" ? "Este link de demonstração precisa do banco configurado. Gere um link novo na área da EF." : "Demonstração não encontrada. Peça um link novo."); });
  const lojaPrincipal = () => T.barbearias[0];

  const bc = "BroadcastChannel" in window ? new BroadcastChannel(K) : null;
  const ouvintes = [];
  const ATIVOS = ["aguardando_sinal", "agendado", "chegou", "atendendo", "concluido"];
  // igual ao SQL 023: esperando sinal segura o horário até o prazo (ou até o barbeiro conferir, se o cliente avisou que pagou)
  const prazoSinal = x => x.status === "aguardando_sinal" && !x.sinal_avisado_em ? x.sinal_expira_em : null;
  const ocupa = x => ATIVOS.includes(x.status) && !(prazoSinal(x) && prazoSinal(x) <= agora());
  // trechos de trabalho do serviço (igual ao nucleo.js): pausa livre não ocupa ninguém
  function trechosDemo(barbeariaId, servicoId, ini, dur) {
    const l = T.barbearias.find(b => b.id === barbeariaId), s = l && l.servicos.find(x => x.id === servicoId);
    const t = s && Array.isArray(s.trechos) ? s.trechos : [];
    const out = []; let o = ini;
    t.forEach(x => { const m = +x.min || 0, p = +x.pausa || 0; if (m > 0) out.push([o, o + m]); o += m + p; });
    return out.length ? out : [[ini, ini + (dur || 30)]];
  }
  function ocupacoesDe(t, x) {
    if (!x || !(t === "agendamentos" || t === "reservas")) return [];
    if (t === "agendamentos" && !ATIVOS.includes(x.status)) return [];
    const i = minDe(x.hora);
    return trechosDemo(x.barbearia_id, x.servico_id, i, x.duracao).map(([a, z], k) => ({ id: x.id + "#" + k, barbearia_id: x.barbearia_id, barbeiro_id: x.barbeiro_id, data: x.data, ini_min: a, fim_min: z, reserva_id: t === "reservas" ? x.id : null, agendamento_id: t === "agendamentos" ? x.id : null, expira_em: x.expira_em || null }));
  }
  function ocupacaoDe(t, x) {
    if (!x) return null;
    if (t === "agendamentos") { if (!ATIVOS.includes(x.status)) return null; const i = minDe(x.hora); return { id: x.id, barbearia_id: x.barbearia_id, barbeiro_id: x.barbeiro_id, data: x.data, ini_min: i, fim_min: i + x.duracao, reserva_id: null, expira_em: prazoSinal(x) }; }
    if (t === "reservas") { const i = minDe(x.hora); return { id: x.id, barbearia_id: x.barbearia_id, barbeiro_id: x.barbeiro_id, data: x.data, ini_min: i, fim_min: i + x.duracao, reserva_id: x.id, expira_em: x.expira_em }; }
    return null;
  }
  function disparar(t, tipo, novo, velho) {
    const um = (tab, tp, n, v) => ouvintes.forEach(o => {
      if (o.tabela !== tab || (o.evento !== "*" && o.evento !== tp)) return;
      if (o.filtro) { const [col, val] = o.filtro; const row = n || v || {}; if (row[col] != null && String(row[col]) !== val) return; }
      try { o.cb({ eventType: tp, new: n || {}, old: v || {} }); } catch (e) { console.error(e); }
    });
    um(t, tipo, novo, velho);
    if (t === "agendamentos" || t === "reservas") {
      ocupacoesDe(t, velho).forEach(r => um("ocupacoes", "DELETE", null, { id: r.id }));
      ocupacoesDe(t, novo).forEach(r => um("ocupacoes", "INSERT", r, null));
    }
  }
  function mudou(t, tipo, novo, velho) {
    gravar();
    const msg = { t, tipo, novo: cp(novo), velho: cp(velho) };
    if (bc) bc.postMessage(msg);
  }
  if (bc) bc.onmessage = async e => {
    await PRONTO;
    const { t, tipo, novo, velho } = e.data || {}; if (!T[t]) return;
    if (tipo === "DELETE") T[t] = T[t].filter(x => x.id !== (velho || {}).id);
    else { const i = T[t].findIndex(x => x.id === novo.id); if (i < 0) T[t].push(novo); else T[t][i] = novo; }
    disparar(t, tipo, novo, velho);
  };
  // outra aba recomeçou a demo
  window.addEventListener("storage", e => { if (e.key === K && e.newValue == null) location.reload(); });

  function pagoOS(osId) {
    const o = T.ofi_os.find(x => x.id === osId); if (!o) return;
    const velho = cp(o);
    o.pago_valor = r2(T.movimentos.filter(m => m.os_id === osId && m.tipo === "entrada").reduce((a, m) => a + Number(m.valor), 0));
    mudou("ofi_os", "UPDATE", o, velho);
  }
  function conflito(row, ignorar) {
    if (!ATIVOS.includes(row.status || "agendado")) return false;
    const i = minDe(row.hora), agoraIso = agora();
    const segs = trechosDemo(row.barbearia_id, row.servico_id, i, +row.duracao || 30);
    const bate = (a, z) => segs.some(([si, sf]) => si < z && sf > a);
    return T.agendamentos.some(a => a.id !== ignorar && a.barbearia_id === row.barbearia_id && a.barbeiro_id === row.barbeiro_id && a.data === row.data && ocupa(a) && trechosDemo(a.barbearia_id, a.servico_id, minDe(a.hora), a.duracao).some(([a1, z1]) => bate(a1, z1)))
      || T.reservas.some(x => x.barbearia_id === row.barbearia_id && x.barbeiro_id === row.barbeiro_id && x.data === row.data && x.expira_em > agoraIso && x.token !== row._token && trechosDemo(x.barbearia_id, x.servico_id, minDe(x.hora), x.duracao).some(([a1, z1]) => bate(a1, z1)));
  }
  const erro = (message, code) => ({ message, code: code || "P0001" });
  const x0 = v => v === undefined ? null : v;
  let portalLivre = false;
  function orPartes(txt) {
    const partes = []; let d = 0, ini = 0;
    for (let i = 0; i <= txt.length; i++) {
      const ch = txt[i];
      if (ch === "(") d++; else if (ch === ")") d--;
      else if ((ch === "," && !d) || i === txt.length) { partes.push(txt.slice(ini, i)); ini = i + 1; }
    }
    return partes.filter(Boolean).map(p => { const a = p.indexOf("."), b = p.indexOf(".", a + 1), c = p.slice(0, a), op = p.slice(a + 1, b), v = p.slice(b + 1);
      return [op, c, op === "in" ? v.replace(/^\(|\)$/g, "").split(",") : v]; });
  }

  function inserir(t, row) {
    const n = Object.assign({ id: uuid(), criado_em: agora() }, cp(row));
    if (t === "agendamentos") {
      Object.assign(n, Object.assign({ telefone: "", status: "agendado", origem: "app", pago: false, forma: null, token_hash: null, cancelado_pelo_cliente: false, confirmado_em: null, lembrete_em: null, cliente_confirmou_em: null, lembrete_auto: false, link_codigo: hex64().slice(0, 20) }, n));
      if (String(n.hora).length === 5) n.hora += ":00";
      assinNoAgendamento(n);                      // plano de assinatura (sql/025)
      if (conflito(n)) throw erro("conflicting key value violates exclusion constraint \"sem_horario_duplo\"", "23P01");
    }
    if (t === "ofi_os") {
      const ult = Math.max(0, ...T.ofi_os.filter(o => o.barbearia_id === n.barbearia_id).map(o => o.numero));
      Object.assign(n, { numero: ult + 1, link_token: hex64(), pago_valor: 0, respondido_por: "", motivo_recusa: "", obs_interna: n.obs_interna || "", itens: n.itens || [],
        desconto: n.desconto || 0, garantia_dias: n.garantia_dias ?? 90, status: n.status || "orcamento", criado_por: "demo", enviado_em: null, respondido_em: null, pronto_em: null, entregue_em: null,
        itens_recusados: [], aprovacoes: [], reaprovar: false, reaprovar_desde: null, recusados_oferecidos_em: null, recusados_dispensados: false, pesquisa_enviada_em: null, garantia_de: n.garantia_de || null });
      calcOS(n, null);
    }
    if (t === "ofi_clientes") Object.assign(n, { documento: n.documento || "", email: n.email || "", obs: n.obs || "", telefone: n.telefone || "", endereco: n.endereco || {}, portal_token: hex64() });
    if (t === "ofi_veiculos") Object.assign(n, { marca: n.marca || "", modelo: n.modelo || "", ano: n.ano || "", cor: n.cor || "", obs: n.obs || "" });
    if (t === "movimentos") { Object.assign(n, { descricao: n.descricao || "", cliente: n.cliente || "", desconto: n.desconto || 0, interno: !!n.interno, manual: !!n.manual }); if (String(n.hora).length === 5) n.hora += ":00"; }
    T[t].push(n);
    mudou(t, "INSERT", n, null);
    if (t === "movimentos" && n.os_id) pagoOS(n.os_id);
    return n;
  }
  function atualizar(t, r, mud) {
    const velho = cp(r);
    Object.assign(r, cp(mud));
    if (t === "agendamentos") { if (String(r.hora).length === 5) r.hora += ":00"; if (conflito(r, r.id)) { Object.assign(r, velho); throw erro("sem_horario_duplo", "23P01"); }
      // igual ao gatilho do SQL 026: mudou data/hora/barbeiro, a confirmação antiga não vale mais
      if (r.data !== velho.data || r.hora !== velho.hora || r.barbeiro_id !== velho.barbeiro_id) { r.cliente_confirmou_em = null; r.lembrete_em = null; }
      if (!r.link_codigo) r.link_codigo = hex64().slice(0, 20); }
    if (t === "ofi_os") { calcOS(r, velho); r.pago_valor = velho.pago_valor; }
    if (t === "ofi_clientes" && !portalLivre) r.portal_token = velho.portal_token;   // igual ao gatilho do SQL 014
    mudou(t, "UPDATE", r, velho);
    return r;
  }
  function apagar(t, ids) {
    const fora = T[t].filter(r => ids.includes(r.id));
    T[t] = T[t].filter(r => !ids.includes(r.id));
    fora.forEach(r => { mudou(t, "DELETE", null, r); if (t === "movimentos" && r.os_id) pagoOS(r.os_id);
      if (t === "movimentos") T.ofi_parcelas.filter(p => p.movimento_id === r.id).forEach(p => atualizar("ofi_parcelas", p, { movimento_id: null })); });
  }
  function filtra(t, f) {
    return T[t].filter(r => f.every(([op, c, v]) => {
      const x = r[c];
      if (op === "eq") return String(x) === String(v);
      if (op === "neq") return String(x) !== String(v);
      if (op === "in") return v.map(String).includes(String(x));
      if (op === "gte") return String(x) >= String(v);
      if (op === "lte") return String(x) <= String(v);
      if (op === "lt") return String(x) < String(v);
      if (op === "or") return v.some(([o2, c2, v2]) => o2 === "is" ? x0(r[c2]) === (v2 === "null" ? null : v2) : o2 === "in" ? v2.includes(String(r[c2])) : o2 === "eq" ? String(r[c2]) === v2 : o2 === "gte" ? String(r[c2]) >= v2 : o2 === "lt" ? String(r[c2]) < v2 : o2 === "lte" ? String(r[c2]) <= v2 : false);
      return true;
    }));
  }
  function ocupacoes() {
    const agoraIso = agora();
    return [...T.agendamentos.flatMap(a => ocupacoesDe("agendamentos", a)), ...T.reservas.filter(x => x.expira_em > agoraIso).flatMap(x => ocupacoesDe("reservas", x))];
  }
  class Q {
    constructor(t) { this.t = t; this.op = "select"; this.f = []; this.o = []; this.rg = null; this.um = 0; }
    select() { return this; } eq(c, v) { this.f.push(["eq", c, v]); return this; } neq(c, v) { this.f.push(["neq", c, v]); return this; }
    gte(c, v) { this.f.push(["gte", c, v]); return this; } lte(c, v) { this.f.push(["lte", c, v]); return this; } in(c, v) { this.f.push(["in", c, v]); return this; }
    lt(c, v) { this.f.push(["lt", c, v]); return this; }
    or(txt) { this.f.push(["or", null, orPartes(txt)]); return this; }   // forma simples do PostgREST: "col.op.valor,col.in.(a,b)"
    order(c, op) { this.o.push([c, op && op.ascending === false ? -1 : 1]); return this; } range(a, b) { this.rg = [a, b]; return this; } limit(n) { this.rg = [0, n - 1]; return this; }
    single() { this.um = 1; return this; } maybeSingle() { this.um = 2; return this; }
    insert(r) { this.op = "insert"; this.row = r; return this; } update(r) { this.op = "update"; this.row = r; return this; } delete() { this.op = "delete"; return this; }
    upsert(r) { this.op = "insert"; this.row = r; return this; }
    exec() {
      const t = this.t;
      if (t === "ef_admins") return ehEF ? [{ user_id: "demo" }] : [];
      if (t === "membros") { const l = lojaPrincipal(); return ehEF || comoBarbeiro || !l ? [] : [{ papel: "dono", barbearias: { id: l.id, slug: l.slug, nome: l.nome, ativo: true, nicho: l.nicho } }]; }
      if (t === "ocupacoes") return filtra2(ocupacoes(), this.f, this.o, this.rg);
      if (!T[t]) return [];
      if (this.op === "insert") return (Array.isArray(this.row) ? this.row : [this.row]).map(x => inserir(t, x));
      if (this.op === "delete") { apagar(t, filtra(t, this.f).map(r => r.id)); return []; }
      if (this.op === "update") return filtra(t, this.f).map(r => atualizar(t, r, this.row));
      return filtra2(filtra(t, this.f), [], this.o, this.rg);
    }
    then(ok, ko) {
      return PRONTO.then(() => {
        let d;
        try { d = cp(this.exec()); } catch (e) { return { data: null, error: e }; }
        if (this.um) { if (!d.length && this.um === 1) return { data: null, error: { message: "nenhuma linha", code: "PGRST116" } }; d = d[0] || null; }
        return { data: d, error: null };
      }).then(ok, ko);
    }
  }
  function filtra2(l, f, o, rg) {
    if (f.length) l = l.filter(r => f.every(([op, c, v]) => op === "eq" ? String(r[c]) === String(v) : op === "gte" ? String(r[c]) >= String(v) : op === "lte" ? String(r[c]) <= String(v) : true));
    if (o.length) l = l.slice().sort((a, b) => { for (const [k, s] of o) { if (a[k] < b[k]) return -s; if (a[k] > b[k]) return s; } return 0; });
    if (rg) l = l.slice(rg[0], rg[1] + 1);
    return l;
  }

  /* ---------- funções do banco (as mesmas regras do SQL, em versão simples) ---------- */
  function publica(l) {
    if (!l) return l;
    const vende = !!(l.modulos || {}).vende_produtos;   // igual ao SQL 022: só o que vai para o app, sem "Só no caixa"
    const produtos = vende ? (l.produtos || []).filter(p => p.situacao !== "caixa").map(p => ({ id: p.id, nome: p.nome, preco: +p.preco || 0, desc: p.desc || "", foto: p.foto || "", esgotado: p.situacao === "esgotado" })) : [];
    return Object.assign(cp(l), { servicos: l.servicos.filter(s => s.ativo !== false), barbeiros: l.barbeiros.filter(b => b.ativo !== false), produtos });
  }
  function osPublica(o) {
    const l = T.barbearias.find(b => b.id === o.barbearia_id);
    return { loja: cp(l), os: { numero: o.numero, status: o.status, cliente: o.cliente_nome.split(" ")[0], placa: o.placa, veiculo: o.veiculo_desc, km: o.km, defeito: o.defeito,
      diagnostico: o.diagnostico, itens: o.itens.map((i, k) => ({ id: chaveIt(i, k), tipo: i.tipo, descricao: i.descricao, qtd: +i.qtd, valor: +i.valor, recusado: (o.itens_recusados || []).includes(chaveIt(i, k)) })), desconto: o.desconto,
      total_servicos: o.total_servicos, total_pecas: o.total_pecas, total: o.total, previsao: o.previsao, garantia_dias: o.garantia_dias, criado_em: o.criado_em,
      enviado_em: o.enviado_em, respondido_em: o.respondido_em, pronto_em: o.pronto_em, entregue_em: o.entregue_em, atualizado_em: o.atualizado_em, pago: o.pago_valor >= o.total && o.total > 0,
      reaprovar: !!o.reaprovar, aprovacao: (o.aprovacoes || []).length ? cp(o.aprovacoes[o.aprovacoes.length - 1]) : null,
      garantia_ate: garantiaAte(o), retorno_garantia: !!o.garantia_de, pode_avaliar: o.status === "entregue" && Date.parse(o.entregue_em) > Date.now() - 60 * DIA,
      avaliacao: (a => a ? { nota: a.nota, comentario: a.comentario, em: a.criado_em } : null)(T.ofi_avaliacoes.find(a => a.os_id === o.id)) } };
  }
  function garantiaAte(o) {
    return o.status === "entregue" && +o.garantia_dias > 0 && o.entregue_em ? addDias(new Date(Date.parse(o.entregue_em) - 3 * 3600e3).toISOString().slice(0, 10), +o.garantia_dias) : null;
  }
  const tkHash = t => "h" + h32(String(t || ""));
  function linkPublico(a) {
    if (!a) return null;
    const l = T.barbearias.find(b => b.id === a.barbearia_id); if (!l) return null;
    return { id: a.id, barbearia_id: a.barbearia_id, slug: l.slug, cliente: String(a.cliente || "").trim().split(" ")[0], servico_id: a.servico_id, servico_nome: a.servico_nome,
      barbeiro_id: a.barbeiro_id, data: a.data, hora: String(a.hora).slice(0, 5), preco: a.preco, status: a.status, confirmado: !!a.cliente_confirmou_em,
      pode_mexer: a.status === "agendado" && new Date(a.data + "T" + String(a.hora).slice(0, 5) + ":00").getTime() > Date.now() };
  }
  function resumo(b) {
    const d30 = new Date(Date.now() - 30 * DIA).toISOString(), mes = hoje().slice(0, 8) + "01";
    const mv = T.movimentos.filter(m => m.barbearia_id === b.id);
    const ultMov = mv.reduce((x, m) => m.criado_em > x ? m.criado_em : x, "");
    return {
      id: b.id, slug: b.slug, nome: b.nome, ativo: b.ativo, dominio: b.dominio, criado_em: b.criado_em, logo_url: b.logo_url, tema: b.tema, nicho: b.nicho,
      situacao: b.situacao, vencimento: b.vencimento, mensalidade: b.mensalidade, contato: b.contato || {}, onboarding: b.onboarding || {}, whatsapp: b.whatsapp,
      ultimo_contato: b.ultimo_contato || null, demo_visto_em: b.demo_visto_em || null, demo_visitas: b.demo_visitas || 0,
      donos: (b._donos || []).slice(), ultimo_login: (b._donos || []).length && b._exemplo ? new Date(Date.now() - DIA * (b.situacao === "teste" ? 3 : .2)).toISOString() : null,
      agend_30d: T.agendamentos.filter(a => a.barbearia_id === b.id && a.criado_em > d30).length,
      os_30d: T.ofi_os.filter(o => o.barbearia_id === b.id && o.criado_em > d30).length,
      notas_mes: T.ofi_notas.filter(n => n.barbearia_id === b.id && n.mes === mes && n.status !== "erro").length,
      notas_incluidas: (b.modulos || {}).notas_incluidas || 100, nota_configurada: !!b._chave_nota, ultimo_uso: ultMov || null
    };
  }
  /* ---------- assinaturas (mesmas regras do SQL 025, em versão simples) ---------- */
  const fone = t => { const d = String(t || "").replace(/\D/g, ""); return (d.length === 12 || d.length === 13) && d.startsWith("55") ? d.slice(2) : d; };
  const diaNoMes = (ref, dia) => { const [y, m] = ref.split("-").map(Number), ult = new Date(y, m, 0).getDate(); return y + "-" + pad(m) + "-" + pad(Math.min(dia, ult)); };
  const addMes = (data, dia, n) => { const [y, m] = data.split("-").map(Number), d = new Date(y, m - 1 + (n == null ? 1 : n), 1); return diaNoMes(isoD(d), dia); };
  const primeiroVenc = (ini, dia) => diaNoMes(ini, dia) > ini ? diaNoMes(ini, dia) : addMes(ini, dia, 1);
  const cfgA = l => Object.assign({ tolerancia_dias: 3, aviso_dias: 3, lembrete: true, vencido_bloqueia: false, um_futuro_ilimitado: true, cliente_informa_pix: true }, (l && l.assinaturas) || {});
  function statusA(a) {
    const c = cfgA(T.barbearias.find(b => b.id === a.barbearia_id)), h = hoje(), v = a.proximo_vencimento;
    if (a.situacao === "pausada") return "pausada";
    if (a.situacao === "cancelada") return h < v ? "apto" : "cancelada";
    if (h < addDias(v, -(+c.aviso_dias || 0))) return "apto";
    if (h <= v) return "aviso";
    if (h <= addDias(v, +c.tolerancia_dias || 0)) return "tolerancia";
    return "inapto";
  }
  const usosA = a => T.agendamentos.filter(g => g.assinatura_id === a.id && ["agendado", "chegou", "atendendo", "concluido"].includes(g.status) && g.data >= addMes(a.proximo_vencimento, a.dia_vencimento, -1)).length;
  const assinDoCliente = cid => T.assinaturas.filter(a => a.cliente_id === cid && (a.situacao !== "cancelada" || a.proximo_vencimento > hoje())).sort((x, y) => (x.situacao === "cancelada") - (y.situacao === "cancelada"))[0] || null;
  function clienteDe(lojaId, nome, tel) {
    const f = fone(tel); if (f.length < 10) return null;
    let c = T.clientes.find(k => k.barbearia_id === lojaId && k.telefone === f);
    if (!c) { c = { id: uuid(), barbearia_id: lojaId, nome: nome || "Cliente", telefone: f, concluidos: 0, ultimo_em: null, fid_pontos: 0, fid_resgates: 0, criado_em: agora() }; T.clientes.push(c); }
    return c;
  }
  function assinNoAgendamento(n) {        // gatilho agendamentos_assinatura
    if (n.status === "cancelado" || n.assinatura_id) return;
    const c = clienteDe(n.barbearia_id, n.cliente, n.telefone); if (!c) return;
    n.cliente_id = c.id;
    const a = assinDoCliente(c.id); if (!a) return;
    const l = T.barbearias.find(b => b.id === n.barbearia_id), cf = cfgA(l), st = statusA(a);
    if (st === "inapto") { if (n.origem === "app" && cf.vencido_bloqueia) throw erro("ASSINATURA_VENCIDA"); return; }
    if (!["apto", "aviso", "tolerancia"].includes(st)) return;
    const p = T.planos.find(x => x.id === a.plano_id); if (!p || !p.servicos.includes(n.servico_id)) return;
    if (!p.dias_semana.includes(new Date(n.data + "T12:00:00").getDay())) return;
    if (n.data > addDias(a.proximo_vencimento, +cf.tolerancia_dias || 0)) return;
    const u = usosA(a);
    if (p.usos_por_ciclo && u >= p.usos_por_ciclo) return;
    if (!p.usos_por_ciclo && cf.um_futuro_ilimitado && T.agendamentos.some(g => g.assinatura_id === a.id && g.status === "agendado" && g.data >= hoje())) return;
    n.assinatura_id = a.id; n.preco = 0;
  }
  function cartaoA(cid) {
    const a = assinDoCliente(cid); if (!a) return null;
    const st = statusA(a); if (st === "cancelada") return null;
    const p = T.planos.find(x => x.id === a.plano_id) || {}, l = T.barbearias.find(b => b.id === a.barbearia_id), cf = cfgA(l), s = (l && l.sinal) || {};
    return { plano: p.nome, preco: a.preco, status: st, apto: ["apto", "aviso", "tolerancia"].includes(st), vence_em: a.proximo_vencimento,
      tolerancia_ate: addDias(a.proximo_vencimento, +cf.tolerancia_dias || 0), cancelada: a.situacao === "cancelada", usos: usosA(a), limite: p.usos_por_ciclo || null,
      servicos: p.servicos || [], dias_semana: p.dias_semana || [], informado: T.assinatura_pagamentos.some(x => x.assinatura_id === a.id && x.situacao === "informado"),
      vencido_bloqueia: !!cf.vencido_bloqueia, pode_informar: cf.cliente_informa_pix !== false && !!s.chave, telefone: (T.clientes.find(k => k.id === cid) || {}).telefone,
      pix: s.chave ? { chave: s.chave, tipo: s.chave_tipo, titular: s.titular || l.nome, cidade: s.cidade || l.cidade } : null };
  }
  function lancarA(a, valor, forma, pag, avanca) {
    const l = T.barbearias.find(b => b.id === a.barbearia_id), c = T.clientes.find(k => k.id === a.cliente_id) || {}, p = T.planos.find(x => x.id === a.plano_id) || {};
    let ref = a.proximo_vencimento;
    if (avanca) { let nv = addMes(a.proximo_vencimento, a.dia_vencimento, 1); if (nv <= hoje()) nv = primeiroVenc(hoje(), a.dia_vencimento); atualizar("assinaturas", a, { proximo_vencimento: nv, situacao: a.situacao === "pausada" ? "ativa" : a.situacao, pausada_em: null }); }
    else ref = addMes(a.proximo_vencimento, a.dia_vencimento, -1);
    let mv = null;
    if (valor > 0) mv = inserir("movimentos", { barbearia_id: l.id, data: hoje(), hora: hhmm(Math.min(1439, new Date().getHours() * 60 + new Date().getMinutes())), tipo: "entrada", categoria: "Assinatura",
      descricao: "Plano " + (p.nome || "") + " · mensalidade " + ref.slice(8) + "/" + ref.slice(5, 7), cliente: c.nome || "", valor, forma, manual: false });
    const dados = { valor, forma, situacao: "confirmado", referente: ref, movimento_id: mv && mv.id, confirmado_em: agora() };
    if (pag) atualizar("assinatura_pagamentos", pag, dados); else inserir("assinatura_pagamentos", Object.assign({ barbearia_id: l.id, assinatura_id: a.id, pelo_cliente: false }, dados));
  }
  function semearAssinaturas(T0, l, r) {
    const servs = l.servicos.filter(s => s.ativo !== false); if (!servs.length) return;
    const ids = pal => { const x = servs.filter(s => pal.some(p => (s.id + " " + s.nome).toLowerCase().includes(p))).map(s => s.id); return x.length ? x : [servs[0].id]; };
    const planos = [["Starter", "2 cortes por mês", 69.9, 2, ["corte"]], ["Silver", "4 cortes por mês", 109.9, 4, ["corte"]], ["Gold", "Corte e barba à vontade", 159.9, null, ["corte", "barba"]]]
      .map(([nome, descricao, preco, usos, so], i) => ({ id: uuid(), barbearia_id: l.id, nome, descricao, preco, servicos: ids(so), usos_por_ciclo: usos, dias_semana: [0, 1, 2, 3, 4, 5, 6], ativo: true, ordem: i, criado_em: agora() }));
    T0.planos.push(...planos);
    const hj = hoje(), gente = [["Mariana Souza", 1, 12], ["Larissa Prado", 2, -1], ["Patrícia Alves", 1, 1], ["Beatriz Lima", 0, 2], ["Camila Reis", 1, -6], ["Fernanda Melo", 0, -2], ["Juliana Henrique", 2, 20], ["Vitor Santos", 1, 8], ["Gabriel Nunes", 0, 25], ["Henrique Dias", 2, 15]];
    gente.forEach(([nome, pi, venc], i) => {
      const p = planos[pi], f = "4299" + String(1000000 + Math.floor(r() * 8999999)).slice(0, 7);
      let c = T0.clientes.find(k => k.barbearia_id === l.id && k.nome === nome);
      if (!c) { c = { id: uuid(), barbearia_id: l.id, nome, telefone: f, concluidos: 3 + i, ultimo_em: addDias(hj, -(i % 9)), fid_pontos: 0, fid_resgates: 0, criado_em: new Date(Date.now() - (90 + i * 7) * DIA).toISOString() }; T0.clientes.push(c); }
      const v = addDias(hj, venc), dia = +v.slice(8), ini = addMes(v, dia, -(2 + i % 4));
      const a = { id: uuid(), barbearia_id: l.id, cliente_id: c.id, plano_id: p.id, preco: p.preco, forma: i % 3 ? "pix" : "dinheiro", dia_vencimento: dia, inicio: ini, proximo_vencimento: v,
        situacao: i === 7 ? "pausada" : "ativa", pausada_em: i === 7 ? addDias(hj, -5) : null, cancelada_em: null, motivo: "", obs: "", lembrete_ciclo: venc === 2 ? v : null, criado_em: ini + "T12:00:00.000Z" };
      T0.assinaturas.push(a);
      for (let k = 1; k <= 3; k++) { const ref = addMes(v, dia, -k); if (ref < ini) break;
        T0.assinatura_pagamentos.push({ id: uuid(), barbearia_id: l.id, assinatura_id: a.id, valor: p.preco, forma: a.forma, situacao: "confirmado", referente: ref, movimento_id: null, pelo_cliente: false, criado_em: ref + "T13:00:00.000Z", confirmado_em: ref + "T13:00:00.000Z" }); }
      if (i === 1 || i === 3) T0.assinatura_pagamentos.push({ id: uuid(), barbearia_id: l.id, assinatura_id: a.id, valor: p.preco, forma: "pix", situacao: "informado", referente: null, movimento_id: null, pelo_cliente: true, criado_em: new Date(Date.now() - (i * 25) * 60e3).toISOString(), confirmado_em: null });
      // cortes pelo plano no ciclo (aparecem na agenda passada)
      const usos = Math.min(p.usos_por_ciclo || 5, 1 + i % 4), cicloIni = addMes(v, dia, -1);
      for (let k = 0; k < usos; k++) { const d = addDias(cicloIni, 2 + k * 6); if (d >= hj) break; const s = servs.find(x => x.id === p.servicos[0]) || servs[0], b = l.barbeiros[k % l.barbeiros.length] || { id: "b1" };
        T0.agendamentos.push({ id: uuid(), barbearia_id: l.id, cliente: nome, telefone: f, cliente_id: c.id, assinatura_id: a.id, servico_id: s.id, servico_nome: s.nome, duracao: s.duracao, preco: 0,
          barbeiro_id: b.id, data: d, hora: "0" + (8 + k) + ":30:00".slice(-8).replace(/^0(\d\d)/, "$1"), status: "concluido", origem: "balcao", pago: true, forma: null, token_hash: null, cancelado_pelo_cliente: false, confirmado_em: null, lembrete_em: null, produtos: [], criado_em: d + "T10:00:00.000Z" }); }
    });
    l._assinSemeado = true;
  }
  const ASSIN_RPC = {
    assinaturas_painel({ p_barbearia }) {
      return T.assinaturas.filter(a => a.barbearia_id === p_barbearia).map(a => {
        const c = T.clientes.find(k => k.id === a.cliente_id) || {}, p = T.planos.find(x => x.id === a.plano_id) || {}, inf = T.assinatura_pagamentos.find(x => x.assinatura_id === a.id && x.situacao === "informado");
        const cortes = T.agendamentos.filter(g => g.barbearia_id === a.barbearia_id && g.status === "concluido" && (g.assinatura_id === a.id || g.cliente_id === a.cliente_id)).map(g => g.data).sort();
        return Object.assign(cp(a), { cliente: c.nome, telefone: c.telefone, plano: p.nome, status: statusA(a), usos: usosA(a), limite: p.usos_por_ciclo || null,
          ultimo_corte: cortes[cortes.length - 1] || null, informado: inf ? { id: inf.id, valor: inf.valor, em: inf.criado_em } : null });
      }).sort((x, y) => x.proximo_vencimento.localeCompare(y.proximo_vencimento));
    },
    assinatura_criar({ p_barbearia, p_cliente, p_nome, p_telefone, p_plano, p_forma, p_inicio, p_dia, p_preco, p_pago, p_obs }) {
      const p = T.planos.find(x => x.id === p_plano && x.barbearia_id === p_barbearia); if (!p) throw erro("PLANO_INVALIDO");
      let c = p_cliente ? T.clientes.find(k => k.id === p_cliente) : null;
      if (!c) { if (String(p_nome || "").trim().length < 2) throw erro("NOME_INVALIDO"); const f = fone(p_telefone); if (f.length < 10 || f.length > 11) throw erro("TELEFONE_INVALIDO"); c = clienteDe(p_barbearia, String(p_nome).trim(), f); }
      if (T.assinaturas.some(a => a.cliente_id === c.id && a.situacao !== "cancelada")) throw erro("JA_ASSINANTE");
      const ini = p_inicio || hoje(), dia = p_dia || +ini.slice(8);
      const a = inserir("assinaturas", { barbearia_id: p_barbearia, cliente_id: c.id, plano_id: p.id, preco: p_preco == null ? p.preco : +p_preco, forma: p_forma || "pix", dia_vencimento: dia, inicio: ini,
        proximo_vencimento: p_pago ? primeiroVenc(ini, dia) : diaNoMes(ini, dia), situacao: "ativa", pausada_em: null, cancelada_em: null, motivo: "", obs: p_obs || "", lembrete_ciclo: null });
      if (p_pago) lancarA(a, a.preco, a.forma, null, false);
      return a.id;
    },
    assinatura_pagar({ p_assinatura, p_valor, p_forma, p_pagamento }) {
      const a = T.assinaturas.find(x => x.id === p_assinatura); if (!a) throw erro("SEM_PERMISSAO");
      let pag = null;
      if (p_pagamento) { pag = T.assinatura_pagamentos.find(x => x.id === p_pagamento && x.situacao === "informado"); if (!pag) throw erro("PAGAMENTO_JA_TRATADO"); }
      else apagar("assinatura_pagamentos", T.assinatura_pagamentos.filter(x => x.assinatura_id === a.id && x.situacao === "informado").map(x => x.id));
      lancarA(a, +p_valor, p_forma, pag, true);
      return { proximo_vencimento: a.proximo_vencimento, status: statusA(a) };
    },
    assinatura_recusar_pagamento({ p_pagamento }) { const x = T.assinatura_pagamentos.find(y => y.id === p_pagamento && y.situacao === "informado"); if (!x) throw erro("PAGAMENTO_JA_TRATADO"); atualizar("assinatura_pagamentos", x, { situacao: "recusado", confirmado_em: agora() }); return null; },
    assinatura_acao({ p_assinatura, p_acao, p_dados }) {
      const a = T.assinaturas.find(x => x.id === p_assinatura); if (!a) throw erro("SEM_PERMISSAO"); const d = p_dados || {}, h = hoje();
      if (p_acao === "pausar" && a.situacao === "ativa") atualizar("assinaturas", a, { situacao: "pausada", pausada_em: h });
      else if (p_acao === "retomar" && a.situacao === "pausada") atualizar("assinaturas", a, { situacao: "ativa", pausada_em: null, proximo_vencimento: addDias(a.proximo_vencimento, Math.max(0, Math.round((new Date(h) - new Date(a.pausada_em || h)) / DIA))) });
      else if (p_acao === "cancelar" && a.situacao !== "cancelada") atualizar("assinaturas", a, { situacao: "cancelada", cancelada_em: agora(), pausada_em: null, motivo: d.motivo || "" });
      else if (p_acao === "reativar" && a.situacao === "cancelada") atualizar("assinaturas", a, { situacao: "ativa", cancelada_em: null, motivo: "" });
      else if (p_acao === "editar") atualizar("assinaturas", a, Object.fromEntries(["plano_id", "preco", "forma", "dia_vencimento", "proximo_vencimento", "obs"].filter(k => d[k] != null).map(k => [k, k === "preco" || k === "dia_vencimento" ? +d[k] : d[k]])));
      else if (p_acao === "lembrete") atualizar("assinaturas", a, { lembrete_ciclo: a.proximo_vencimento });
      else throw erro("ACAO_INVALIDA");
      return { status: statusA(a), proximo_vencimento: a.proximo_vencimento };
    },
    assinatura_informar_pix({ p_loja, p_telefone }) {
      const c = T.clientes.find(k => k.barbearia_id === p_loja && k.telefone === fone(p_telefone)); const a = c && assinDoCliente(c.id);
      if (!a || a.situacao === "cancelada") throw erro("SEM_ASSINATURA");
      if (!T.assinatura_pagamentos.some(x => x.assinatura_id === a.id && x.situacao === "informado"))
        inserir("assinatura_pagamentos", { barbearia_id: p_loja, assinatura_id: a.id, valor: a.preco, forma: "pix", situacao: "informado", pelo_cliente: true, referente: null, movimento_id: null, confirmado_em: null });
      return cartaoA(c.id);
    }
  };

  const RPC = {
    barbearia_publica: ({ p_loja }) => publica(T.barbearias.find(b => b.nicho !== "oficina" && (b.slug === p_loja || b.dominio === p_loja))) || null,
    reservar_horario({ p_barbearia, p_servico, p_barbeiro, p_data, p_hora, p_token }) {
      const l = T.barbearias.find(b => b.id === p_barbearia); if (!l) throw erro("LOJA_INDISPONIVEL");
      const s = l.servicos.find(x => x.id === p_servico); if (!s) throw erro("SERVICO_INVALIDO");
      expirarSinais();                                           // igual ao _limpar_reservas do SQL 023
      const th = tkHash(p_token);
      T.reservas.filter(x => x.token === th).forEach(x => apagar("reservas", [x.id]));
      const cands = l.barbeiros.filter(b => b.ativo !== false && (!p_barbeiro || p_barbeiro === "qualquer" || b.id === p_barbeiro)
        && (!Array.isArray(b.servicos) || !b.servicos.length || b.servicos.includes(s.id))).sort(() => Math.random() - .5);   // igual ao SQL 042
      for (const b of cands) {
        const row = { barbearia_id: l.id, barbeiro_id: b.id, servico_id: s.id, data: p_data, hora: p_hora + ":00", duracao: s.duracao, _token: th };
        if (conflito(row)) continue;
        const r = inserir("reservas", { barbearia_id: l.id, barbeiro_id: b.id, servico_id: s.id, data: p_data, hora: p_hora + ":00", duracao: s.duracao, token: th, expira_em: new Date(Date.now() + 5 * 60e3).toISOString() });
        return { reserva_id: r.id, barbeiro_id: b.id, expira_em: r.expira_em };
      }
      throw erro("HORARIO_OCUPADO");
    },
    // 050 (cópia do salão): reserva com o comprimento escolhido
    reservar_com_comprimento(a) {
      const l = T.barbearias.find(b => b.id === a.p_barbearia), s = l && l.servicos.find(x => x.id === a.p_servico);
      if (s && Array.isArray(s.comprimentos) && s.comprimentos.length && !s.comprimentos.some(c => c.id === a.p_comprimento)) throw erro("COMPRIMENTO_INVALIDO");
      const r = RPC.reservar_horario(a);
      const row = T.reservas.find(x => x.id === r.reserva_id); if (row) row.comprimento = a.p_comprimento || null;
      return r;
    },
    liberar_reserva({ p_token }) { const th = tkHash(p_token); apagar("reservas", T.reservas.filter(x => x.token === th).map(x => x.id)); return null; },
    confirmar_agendamento({ p_reserva, p_token, p_nome, p_telefone, p_produtos }) {
      if (String(p_nome || "").trim().length < 2) throw erro("NOME_INVALIDO");
      const fone = String(p_telefone || "").replace(/\D/g, ""); if (fone.length < 10 || fone.length > 13) throw erro("TELEFONE_INVALIDO");
      const r = T.reservas.find(x => x.id === p_reserva && x.token === tkHash(p_token));
      if (!r || r.expira_em < agora()) throw erro("RESERVA_EXPIRADA");
      const l = T.barbearias.find(b => b.id === r.barbearia_id), s = l.servicos.find(x => x.id === r.servico_id);
      // carrinho: igual ao SQL 022 (preço da ficha, só o que está à venda, até 10 de cada)
      const itens = (l.modulos || {}).vende_produtos && Array.isArray(p_produtos) ? p_produtos.slice(0, 20).map(x => {
        const pr = (l.produtos || []).find(y => y.id === x.id && !y.situacao), q = Math.min(10, Math.max(0, parseInt(x.qtd, 10) || 1));
        return pr && q ? { id: pr.id, nome: pr.nome, preco: +pr.preco || 0, qtd: q } : null; }).filter(Boolean) : [];
      // sinal por Pix ligado (igual ao gatilho do SQL 023): nasce esperando o sinal
      // preço do barbeiro que ficou com o horário, ou o da barbearia (igual ao SQL 042)
      const bq = (l.barbeiros || []).find(b => b.id === r.barbeiro_id), pb = bq && bq.precos ? +bq.precos[s.id] : 0; let preco = pb > 0 ? pb : s.preco;
      const cc = r.comprimento && Array.isArray(s.comprimentos) ? s.comprimentos.find(c => c.id === r.comprimento) : null; if (cc) preco = +cc.preco;   // 050
      const vs = valorSinal(l.sinal, preco), extra = {};
      if (vs) {
        if (T.agendamentos.filter(a => a.barbearia_id === l.id && a.status === "aguardando_sinal" && String(a.telefone).replace(/\D/g, "") === fone).length >= 2) throw erro("LIMITE_SINAIS");
        const prazo = Math.min(120, Math.max(5, +(l.sinal || {}).prazo_min || 15)), ini = new Date(r.data + "T" + r.hora.slice(0, 5)).getTime();
        Object.assign(extra, { status: "aguardando_sinal", sinal_valor: vs, sinal_situacao: "aguardando", sinal_avisado_em: null, sinal_pago_em: null,
          sinal_expira_em: new Date(Math.min(Date.now() + prazo * 60e3, Math.max(ini, Date.now() + 5 * 60e3))).toISOString() });
      }
      apagar("reservas", [r.id]);
      const a = inserir("agendamentos", Object.assign({ barbearia_id: l.id, cliente: String(p_nome).trim().slice(0, 80), telefone: String(p_telefone).trim().slice(0, 25), servico_id: s.id, servico_nome: s.nome,
        duracao: r.duracao, preco, comprimento: r.comprimento || null, barbeiro_id: r.barbeiro_id, data: r.data, hora: r.hora, origem: "app", token_hash: r.token, produtos: itens }, extra));
      marco("agendou");
      return { id: a.id, servico_nome: a.servico_nome, barbeiro_id: a.barbeiro_id, data: a.data, hora: a.hora.slice(0, 5), preco: a.preco, status: a.status, produtos: cp(itens) };
    },
    meus_agendamentos: ({ p_token }) => T.agendamentos.filter(a => a.token_hash === tkHash(p_token)).sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora))
      .map(a => ({ id: a.id, servico_id: a.servico_id, servico_nome: a.servico_nome, barbeiro_id: a.barbeiro_id, data: a.data, hora: a.hora.slice(0, 5), preco: a.preco, status: a.status, barbearia_id: a.barbearia_id, produtos: a.produtos || [] })),
    cancelar_meu_agendamento({ p_id, p_token }) {
      const a = T.agendamentos.find(x => x.id === p_id && x.token_hash === tkHash(p_token) && ["agendado", "aguardando_sinal"].includes(x.status));
      if (!a) return false; atualizar("agendamentos", a, { status: "cancelado", cancelado_pelo_cliente: true }); return true;
    },
    // link do lembrete (SQL 026)
    agendamento_pelo_link: ({ p_codigo }) => linkPublico(T.agendamentos.find(a => /^[0-9a-f]{20}$/.test(p_codigo || "") && a.link_codigo === p_codigo)),
    responder_lembrete({ p_codigo, p_acao }) {
      const a = T.agendamentos.find(x => /^[0-9a-f]{20}$/.test(p_codigo || "") && x.link_codigo === p_codigo); if (!a) throw erro("LINK_INVALIDO");
      if (!["confirmar", "cancelar"].includes(p_acao)) throw erro("ACAO_INVALIDA");
      if (!linkPublico(a).pode_mexer) throw erro("NAO_DA_MAIS");
      atualizar("agendamentos", a, p_acao === "confirmar" ? { cliente_confirmou_em: a.cliente_confirmou_em || agora() } : { status: "cancelado", cancelado_pelo_cliente: true });
      return linkPublico(a);
    },
    // lembrete automático no celular (SQL 040): na demo vem sempre ligado e não manda aviso de verdade
    lembrete_config: ({ p_loja }) => { const l = T.barbearias.find(b => b.id === p_loja); const av = (l && l.avisos) || {};
      return { ativo: av.lembrete_auto !== false, horas: Math.max(1, Math.min(24, +av.lembrete_horas || 2)) }; },
    lembrete_ativar({ p_id, p_token }) {
      const a = T.agendamentos.find(x => x.id === p_id && x.token_hash === tkHash(p_token)); if (!a) throw erro("HORARIO_NAO_ENCONTRADO");
      atualizar("agendamentos", a, { lembrete_auto: true }); return true;
    },
    os_publica: ({ p_token }) => { const o = T.ofi_os.find(x => x.link_token === p_token); return o ? osPublica(o) : null; },
    os_responder({ p_token, p_aprovar, p_nome, p_motivo, p_itens }) {
      if (String(p_nome || "").trim().length < 2) throw erro("NOME_INVALIDO");
      const o = T.ofi_os.find(x => x.link_token === p_token); if (!o) throw erro("OS_NAO_ENCONTRADA");
      const nova = !!o.reaprovar && ["aprovada", "em_servico", "aguardando_peca", "pronto"].includes(o.status);
      if (!["orcamento", "aguardando"].includes(o.status) && !nova) throw erro("OS_JA_RESPONDIDA");
      if (nova && !p_aprovar) throw erro("MARQUE_OS_ITENS");
      const chaves = o.itens.map(chaveIt); if (!chaves.length) throw erro("ORCAMENTO_VAZIO");
      const aprov = p_aprovar ? (Array.isArray(p_itens) ? chaves.filter(k => p_itens.includes(k)) : chaves) : [];
      if (p_aprovar && !aprov.length) throw erro("NADA_APROVADO");
      const por = String(p_nome).trim().slice(0, 100), em = agora();
      // total só do que foi aprovado, já certo no registro que vai para o painel
      let soma = 0; o.itens.forEach((i, k) => { if (aprov.includes(chaveIt(i, k))) soma += (+i.qtd || 0) * (+i.valor || 0); });
      const totAprov = r2(soma - Math.min(+o.desconto || 0, soma));
      modoCliente = true;
      try {
        atualizar("ofi_os", o, { itens_recusados: p_aprovar ? chaves.filter(k => !aprov.includes(k)) : [], status: nova ? o.status : p_aprovar ? "aprovada" : "recusada",
          reaprovar: false, reaprovar_desde: null, respondido_em: em, respondido_por: por, motivo_recusa: p_aprovar ? "" : String(p_motivo || "").slice(0, 500),
          aprovacoes: (o.aprovacoes || []).concat([registroAprov(Object.assign({}, o, { total: totAprov }), p_aprovar, por, em, nova, aprov)]) });
      } finally { modoCliente = false; }
      if (p_aprovar) marco("aprovou");
      return osPublica(o);
    },
    // sql/014: parcelas, pesquisa de satisfação e área do cliente (as mesmas regras, em versão simples)
    ofi_parcelar({ p_os, p_parcelas }) {
      const o = T.ofi_os.find(x => x.id === p_os); if (!o) throw erro("SEM_PERMISSAO");
      if (o.status === "cancelada") throw erro("OS_CANCELADA");
      const lista = Array.isArray(p_parcelas) ? p_parcelas : []; if (lista.length > 48) throw erro("MUITAS_PARCELAS");
      let soma = 0; lista.forEach(p => { const v = r2(+p.valor); if (!(v > 0)) throw erro("VALOR_INVALIDO"); soma += v; });
      if (soma > o.total - o.pago_valor + .01) throw erro("PASSA_DO_SALDO");
      apagar("ofi_parcelas", T.ofi_parcelas.filter(p => p.os_id === o.id && !p.movimento_id).map(p => p.id));
      lista.forEach((p, i) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(p.vencimento || "")) throw erro("DATA_INVALIDA");
        inserir("ofi_parcelas", { barbearia_id: o.barbearia_id, os_id: o.id, numero: i + 1, de: lista.length, valor: r2(+p.valor), vencimento: p.vencimento, forma: p.forma || "", movimento_id: null, lembrado_em: null }); });
      return T.ofi_parcelas.filter(p => p.os_id === o.id).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero);
    },
    ofi_receber_parcela({ p_parcela, p_forma }) {
      const pa = T.ofi_parcelas.find(x => x.id === p_parcela); if (!pa) throw erro("SEM_PERMISSAO");
      if (pa.movimento_id) throw erro("PARCELA_JA_PAGA");
      if (!["pix", "dinheiro", "debito", "credito", "boleto", "transferencia"].includes(p_forma)) throw erro("FORMA_INVALIDA");
      const o = T.ofi_os.find(x => x.id === pa.os_id), v = r2(Math.min(pa.valor, o.total - o.pago_valor)); if (v <= 0) throw erro("OS_JA_PAGA");
      const ag = new Date(Date.now() - 3 * 3600e3).toISOString();
      const mv = inserir("movimentos", { barbearia_id: pa.barbearia_id, data: ag.slice(0, 10), hora: ag.slice(11, 19), tipo: "entrada", categoria: "Ordem de serviço",
        descricao: "OS #" + o.numero + " · " + o.placa + " · parcela " + pa.numero + "/" + pa.de, cliente: o.cliente_nome.slice(0, 80), valor: v, forma: p_forma, os_id: o.id,
        barbeiro_id: null, agendamento_id: null, itens: null, subtotal: null });
      atualizar("ofi_parcelas", pa, { movimento_id: mv.id });
      return { movimento_id: mv.id, valor: v };
    },
    ofi_parcela_lembrada({ p_parcela }) { const pa = T.ofi_parcelas.find(x => x.id === p_parcela); if (!pa) throw erro("SEM_PERMISSAO"); atualizar("ofi_parcelas", pa, { lembrado_em: agora() }); return null; },
    ofi_novo_link_cliente({ p_cliente }) {
      const c = T.ofi_clientes.find(x => x.id === p_cliente); if (!c) throw erro("SEM_PERMISSAO");
      portalLivre = true; try { atualizar("ofi_clientes", c, { portal_token: hex64() }); } finally { portalLivre = false; }
      return c.portal_token;
    },
    os_avaliar({ p_token, p_nota, p_comentario }) {
      if (!(p_nota >= 1 && p_nota <= 5)) throw erro("NOTA_INVALIDA");
      const o = T.ofi_os.find(x => x.link_token === p_token); if (!o) throw erro("OS_NAO_ENCONTRADA");
      if (o.status !== "entregue" || Date.parse(o.entregue_em) < Date.now() - 60 * DIA) throw erro("FORA_DO_PRAZO");
      const com = String(p_comentario || "").trim().slice(0, 500), a = T.ofi_avaliacoes.find(x => x.os_id === o.id);
      if (a) atualizar("ofi_avaliacoes", a, { nota: p_nota, comentario: com, atualizado_em: agora() });
      else inserir("ofi_avaliacoes", { os_id: o.id, id: o.id, barbearia_id: o.barbearia_id, nota: p_nota, comentario: com, atualizado_em: agora() });
      return osPublica(o);
    },
    cliente_portal({ p_token }) {
      const c = T.ofi_clientes.find(x => x.portal_token && x.portal_token === p_token); if (!c) return null;
      const l = T.barbearias.find(b => b.id === c.barbearia_id); if (!l) return null;
      const lim = Date.now() - 365 * DIA;
      const os = T.ofi_os.filter(o => o.cliente_id === c.id && o.status !== "cancelada").sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 60);
      const ultima = placa => os.filter(o => o.placa === placa && o.status === "entregue").map(o => o.entregue_em).sort().pop() || null;
      return { loja: { nome: l.nome, slogan: l.slogan, cidade: l.cidade, endereco: l.endereco, mapa: l.mapa, telefone: l.telefone, whatsapp: l.whatsapp, instagram: l.instagram, logo_url: l.logo_url, tema: l.tema, textos: l.textos },
        cliente: c.nome.split(" ")[0],
        veiculos: T.ofi_veiculos.filter(v => v.cliente_id === c.id).sort((a, b) => a.placa.localeCompare(b.placa)).map(v => { const u = ultima(v.placa);
          return { placa: v.placa, marca: v.marca, modelo: v.modelo, ano: v.ano, km: v.km, ultima_entrega: u, proxima_revisao: u ? (d => { d.setMonth(d.getMonth() + 6); return d.toISOString().slice(0, 10); })(new Date(new Date(Date.parse(u) - 3 * 3600e3).toISOString().slice(0, 10) + "T12:00:00Z")) : null }; }),
        os: os.map(o => ({ numero: o.numero, status: o.status, placa: o.placa, veiculo: o.veiculo_desc, total: o.total, criado_em: o.criado_em, entregue_em: o.entregue_em, link: o.link_token, garantia_ate: garantiaAte(o),
          recomendados: o.recusados_dispensados || Date.parse(o.criado_em) < lim ? [] : o.itens.filter((i, k) => (o.status === "recusada" && (o.aprovacoes || []).length) || (o.itens_recusados || []).includes(chaveIt(i, k))).map(i => i.descricao) })) };
    },
    ofi_uso_notas({ p_loja }) {
      const m = hoje().slice(0, 8) + "01", us = T.ofi_notas.filter(n => n.barbearia_id === p_loja && n.mes === m && n.status !== "erro").length;
      return { mes: m, usadas: us, incluidas: 100, excedente: Math.max(0, us - 100), valor_excedente: r2(Math.max(0, us - 100) * .25), preco_extra: .25, configurada: true };
    },
    ef_resumo_clientes: () => T.barbearias.slice().sort((a, b) => b.criado_em.localeCompare(a.criado_em)).map(resumo),
    ef_salvar_barbearia({ p }) {
      let l = p.id && T.barbearias.find(b => b.id === p.id);
      if (!l) {
        if (T.barbearias.some(b => b.slug === p.slug)) throw erro("duplicate key value violates unique constraint", "23505");
        l = lojaBase(p.nicho || "barbearia", { slug: p.slug, nome: p.nome, situacao: "teste" });
        l.servicos = []; l.produtos = []; l.barbeiros = []; l.tema = {}; l.textos = {}; l.modulos = {};
        T.barbearias.push(l); mudou("barbearias", "INSERT", l, null);
      }
      const velho = cp(l), k = ["slug", "ativo", "plano", "nome", "slogan", "cidade", "endereco", "mapa", "telefone", "whatsapp", "instagram", "logo_url", "logo_arte_url", "tema", "textos", "modulos",
        "intervalo_min", "dias_agenda", "servicos", "produtos", "barbeiros", "expediente", "situacao", "vencimento", "mensalidade", "contato", "onboarding", "ultimo_contato"];
      k.forEach(c => { if (p[c] !== undefined) l[c] = cp(p[c]); });
      if (p.dominio !== undefined) l.dominio = p.dominio || null;
      if (p.situacao !== undefined && p.ativo === undefined) l.ativo = ["teste", "pagante"].includes(p.situacao);
      else if (p.ativo !== undefined && p.situacao === undefined) l.situacao = p.ativo ? (["suspenso", "cancelado"].includes(l.situacao) ? "pagante" : ["lead", "demo"].includes(l.situacao) ? "teste" : l.situacao) : "suspenso";
      if (!velho.servicos.length && ["lead", "demo"].includes(l.situacao) && !T.agendamentos.some(a => a.barbearia_id === l.id) && !T.ofi_os.some(o => o.barbearia_id === l.id)) { semear(T, l); }
      mudou("barbearias", "UPDATE", l, velho);
      return l.id;
    },
    // sql/035: a ficha do painel (o dono não recebe situação, vencimento nem cobrança da EF)
    loja_do_painel({ p_id }) { const l = T.barbearias.find(b => b.id === p_id); if (!l) return null; const v = cp(l); ["situacao", "vencimento", "mensalidade", "contato", "onboarding", "ultimo_contato", "demo_visto_em", "demo_visitas"].forEach(k => delete v[k]); return v; },
    ef_vincular_dono({ p_barbearia, p_email }) { const l = T.barbearias.find(b => b.id === p_barbearia); if (!l) throw erro("SEM_PERMISSAO"); l._donos = Array.from(new Set([...(l._donos || []), String(p_email).toLowerCase()])); mudou("barbearias", "UPDATE", l, l); return true; },
    ef_acao_cliente({ p_id, p_acao, p_dias }) {
      const l = T.barbearias.find(b => b.id === p_id); if (!l) throw erro("SEM_PERMISSAO");
      const velho = cp(l), hj = hoje(), base = l.vencimento && l.vencimento > hj ? l.vencimento : hj;
      if (p_acao === "renovar") { l.vencimento = addDias(base, p_dias || 30); l.situacao = "pagante"; l.ativo = true; }
      else if (p_acao === "estender_teste") { l.vencimento = addDias(base, p_dias || 7); if (!["pagante"].includes(l.situacao)) l.situacao = "teste"; l.ativo = true; }
      else if (p_acao === "suspender") { l.situacao = "suspenso"; l.ativo = false; }
      else if (p_acao === "reativar") { l.situacao = l.vencimento && l.vencimento >= hj ? "pagante" : "teste"; if (!l.vencimento || l.vencimento < hj) l.vencimento = addDias(hj, 7); l.ativo = true; }
      else if (p_acao === "cancelar") { l.situacao = "cancelado"; l.ativo = false; }
      else if (p_acao === "virar_teste") { l.situacao = "teste"; l.ativo = true; l.vencimento = addDias(hj, p_dias || 30); }
      else if (p_acao === "contato") { l.ultimo_contato = agora(); }
      else throw erro("ACAO_INVALIDA");
      mudou("barbearias", "UPDATE", l, velho);
      return resumo(l);
    },
    ef_excluir_cliente({ p_id }) {
      const l = T.barbearias.find(b => b.id === p_id); if (!l) throw erro("CLIENTE_NAO_ENCONTRADO");
      if (!["lead", "demo", "cancelado"].includes(l.situacao)) throw erro("CANCELE_ANTES");
      TABELAS.forEach(t => { if (t !== "barbearias") T[t] = T[t].filter(r => r.barbearia_id !== p_id); });
      T.barbearias = T.barbearias.filter(b => b.id !== p_id);
      mudou("barbearias", "DELETE", null, l);
      return { id: l.id, nome: l.nome, excluido: true };
    },
    ef_definir_chave_nota({ p_loja }) { const l = T.barbearias.find(b => b.id === p_loja); if (l) l._chave_nota = true; gravar(); return true; },
    demo_publica: ({ p_slug }) => publica(T.barbearias.find(b => b.slug === p_slug)) || null,
    // ---- sinal por Pix (mesmas regras do SQL 023) ----
    sinal_publico({ p_loja }) {
      const l = T.barbearias.find(b => b.slug === p_loja || b.dominio === p_loja || b.id === p_loja), c = (l && l.sinal) || {};
      if (!l || valorSinal(c, 100) == null) return { ativo: false };
      return { ativo: true, modo: c.modo || "fixo", valor: +c.valor || 0, chave: String(c.chave).trim(), chave_tipo: c.chave_tipo || "", titular: c.titular || l.nome,
        cidade: c.cidade || l.cidade, prazo_min: Math.min(120, Math.max(5, +c.prazo_min || 15)), regra: c.regra || "" };
    },
    meus_sinais: ({ p_token }) => { expirarSinais(); return T.agendamentos.filter(a => a.token_hash === tkHash(p_token) && a.sinal_valor != null).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
      .map(a => ({ id: a.id, barbearia_id: a.barbearia_id, status: a.status, valor: a.sinal_valor, situacao: a.sinal_situacao, expira_em: a.sinal_expira_em, avisado_em: a.sinal_avisado_em,
        pago_em: a.sinal_pago_em, preco: a.preco, servico_nome: a.servico_nome, data: a.data, hora: a.hora.slice(0, 5) })); },
    avisar_sinal_pago({ p_id, p_token }) {
      const a = T.agendamentos.find(x => x.id === p_id && x.token_hash === tkHash(p_token)); if (!a) throw erro("AGENDAMENTO_NAO_ENCONTRADO");
      if (a.status !== "aguardando_sinal") { if (a.sinal_situacao === "pago") return { situacao: "pago" }; throw erro("SINAL_EXPIRADO"); }
      if (!a.sinal_avisado_em) { if (Date.parse(a.sinal_expira_em) < Date.now() - 120e3) throw erro("SINAL_EXPIRADO"); atualizar("agendamentos", a, { sinal_avisado_em: agora(), sinal_situacao: "avisado" }); }
      return { situacao: "avisado" };
    },
    confirmar_sinal({ p_id }) {
      const a = T.agendamentos.find(x => x.id === p_id); if (!a) throw erro("SEM_PERMISSAO");
      if (a.sinal_valor == null) throw erro("SEM_SINAL");
      if (a.sinal_situacao === "pago" || !["aguardando_sinal", "cancelado"].includes(a.status)) throw erro("SINAL_JA_CONFIRMADO");
      try { atualizar("agendamentos", a, { status: "agendado", sinal_situacao: "pago", sinal_pago_em: agora(), cancelado_pelo_cliente: false }); }
      catch (e) { throw erro("HORARIO_OCUPADO"); }
      const d = new Date(), mv = inserir("movimentos", { barbearia_id: a.barbearia_id, data: hoje(), hora: pad(d.getHours()) + ":" + pad(d.getMinutes()), tipo: "entrada", categoria: "Sinal",
        descricao: ("Sinal Pix · " + a.servico_nome + " " + a.data.slice(8, 10) + "/" + a.data.slice(5, 7) + " " + a.hora.slice(0, 5) + " - " + a.cliente).slice(0, 300),
        cliente: a.cliente, barbeiro_id: a.barbeiro_id, agendamento_id: a.id, valor: a.sinal_valor, forma: "pix", itens: null });
      return { id: a.id, status: "agendado", valor: a.sinal_valor, movimento_id: mv.id };
    },
    recusar_sinal({ p_id }) { const a = T.agendamentos.find(x => x.id === p_id); if (!a) throw erro("SEM_PERMISSAO"); if (a.status !== "aguardando_sinal") return false; atualizar("agendamentos", a, { status: "cancelado", sinal_situacao: "recusado" }); return true; },
    expirar_sinais: () => expirarSinais()
  };
  function valorSinal(c, preco) {
    c = c || {}; if (!c.ativo || !String(c.chave || "").trim()) return null;
    const v = +c.valor || 0;
    const r = c.modo === "percentual" ? Math.round((+preco || 0) * Math.min(100, Math.max(0, v))) / 100 : (+preco > 0 ? Math.min(+preco, Math.max(0, v)) : 0);
    return preco === 100 ? r : (r >= 1 ? r : null);
  }
  function expirarSinais() {
    let n = 0;
    T.agendamentos.filter(a => a.status === "aguardando_sinal" && !a.sinal_avisado_em && a.sinal_expira_em < agora()).forEach(a => { atualizar("agendamentos", a, { status: "cancelado", sinal_situacao: "expirado" }); n++; });
    return n;
  }
  Object.assign(RPC, ASSIN_RPC);
  // login do barbeiro (sql/041)
  Object.assign(RPC, {
    painel_barbeiro() {
      if (!comoBarbeiro) return null;
      const l = lojaPrincipal(); if (!l || l.nicho === "oficina") return null;
      const b = l.barbeiros.find(x => x.ativo !== false); if (!b) return null;
      const h = hoje(), ini = h.slice(0, 8) + "01", pct = (l.modulos || {}).comissao === false ? null : (b.comissao || 0);
      const vs = T.movimentos.filter(m => m.barbearia_id === l.id && m.tipo === "entrada" && m.itens && m.barbeiro_id === b.id && m.data >= ini && m.data <= h)
        .map(m => ({ data: m.data, serv: m.itens.filter(i => i.tipo === "servico").reduce((s, i) => s + i.preco * (i.qtd || 1), 0) - (m.desconto || 0) }));
      const soma = l => l.reduce((s, x) => s + x.serv, 0), vh = vs.filter(x => x.data === h);
      const ate = new Date(h + "T12:00:00"); ate.setDate(ate.getDate() + 6); const fim = ate.toISOString().slice(0, 10);
      return { loja: { id: l.id, nome: l.nome, slug: l.slug, logo_url: l.logo_url, logo_arte_url: l.logo_arte_url, tema: l.tema },
        barbeiro: { id: b.id, nome: b.nome, comissao: pct }, hoje: h,
        agenda: T.agendamentos.filter(a => a.barbearia_id === l.id && a.barbeiro_id === b.id && a.data >= h && a.data <= fim && a.status !== "cancelado")
          .sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora))
          .map(a => ({ id: a.id, data: a.data, hora: String(a.hora).slice(0, 5), duracao: a.duracao, cliente: a.cliente, servico: a.servico_nome, status: a.status, produtos: a.produtos || [] })),
        comissao: { atendimentos_hoje: vh.length, atendimentos_mes: vs.length, servicos_hoje: r2(soma(vh)), servicos_mes: r2(soma(vs)),
          hoje: pct == null ? null : r2(soma(vh) * pct / 100), mes: pct == null ? null : r2(soma(vs) * pct / 100) } };
    },
    acessos_barbeiros: ({ p_loja }) => cp(ACESSOS[p_loja] || []),
    remover_acesso_barbeiro({ p_loja, p_barbeiro }) { ACESSOS[p_loja] = (ACESSOS[p_loja] || []).filter(x => x.barbeiro_id !== p_barbeiro); return true; }
  });
  const FUNCOES = {
    "nota-fiscal": body => {
      let nota;
      if (body.acao === "emitir") {
        const o = T.ofi_os.find(x => x.id === body.os_id);
        const v = r2(o.total_servicos - (o.total_servicos + o.total_pecas ? o.desconto * o.total_servicos / (o.total_servicos + o.total_pecas) : 0));
        nota = inserir("ofi_notas", { barbearia_id: o.barbearia_id, os_id: o.id, tipo: "nfse", status: "autorizada", provedor: "simulado", ambiente: "simulado", externo_id: "demo-" + uuid(),
          numero: String(1000 + T.ofi_notas.length + 1), valor: v, tomador_nome: o.cliente_nome, mes: hoje().slice(0, 8) + "01", atualizado_em: agora(), chave: null, pdf_url: null, xml_url: null, erro: null });
      } else { nota = T.ofi_notas.find(n => n.id === body.nota_id); if (body.acao === "cancelar") atualizar("ofi_notas", nota, { status: "cancelada" }); }
      return { ok: true, nota: cp(nota) };
    },
    "ef-convite": body => {
      const l = T.barbearias.find(b => b.id === body.loja_id); if (!l) throw erro("SEM_PERMISSAO");
      if (body.papel === "barbeiro") {
        const b = l.barbeiros.find(x => x.id === body.barbeiro_id && x.ativo !== false); if (!b) throw erro("BARBEIRO_NAO_ENCONTRADO");
        ACESSOS[l.id] = (ACESSOS[l.id] || []).filter(x => x.barbeiro_id !== b.id).concat([{ barbeiro_id: b.id, email: String(body.email || "").toLowerCase(), ultimo_login: null }]);
        return { ok: true, link: new URL("../painel/?como=barbeiro", location.href).href, novo: true, existe: false };
      }
      RPC.ef_vincular_dono({ p_barbearia: l.id, p_email: body.email });
      return { ok: true, link: new URL((l.nicho === "oficina" ? "../../oficina/painel/" : "../painel/") + "?demo=ef#type=invite", location.href).href, novo: true };
    }
  };

  // logo enviada na demonstração: fica no navegador, reduzida
  function reduzir(arq) {
    return new Promise(ok => {
      const img = new Image();
      img.onload = () => { const k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k) || 1; c.height = Math.round(img.height * k) || 1;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); let u = c.toDataURL("image/webp", .82); if (!/^data:image\/webp/.test(u)) u = c.toDataURL("image/png"); ok(u); };
      img.onerror = () => ok(""); img.src = URL.createObjectURL(arq);
    });
  }

  const sessao = () => ({ user: { id: "demo", email: ehEF ? "eduardo@efcriacoes.demo" : "dono@" + ((T && lojaPrincipal()) ? lojaPrincipal().slug : "demo") + ".demo" }, access_token: "demo" });
  window.supabase = { createClient() { return {
    from: t => new Q(t),
    rpc: async (fn, a) => {
      await PRONTO;
      if (!RPC[fn]) return { data: null, error: erro("SEM_PERMISSAO") };
      try { return { data: cp(RPC[fn](a || {})), error: null }; } catch (e) { return { data: null, error: e }; }
    },
    auth: {
      getSession: async () => { await PRONTO; return { data: { session: sessao() } }; },
      getUser: async () => { await PRONTO; return { data: { user: sessao().user } }; },
      onAuthStateChange(f) { PRONTO.then(() => setTimeout(() => f(/type=invite/.test(location.hash) ? "SIGNED_IN" : "INITIAL_SESSION", sessao()), 0)); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => ({ error: null }), signOut: async () => { aviso("Isto é uma demonstração: não tem como sair."); return {}; },
      resetPasswordForEmail: async () => ({}), updateUser: async () => ({ error: null })
    },
    channel() {
      const c = { on(tipo, cfg, cb) { const m = /^(\w+)=eq\.(.+)$/.exec((cfg && cfg.filter) || ""); ouvintes.push({ tabela: cfg.table, evento: cfg.event || "*", filtro: m ? [m[1], m[2]] : null, cb, c }); return c; },
        subscribe(cb) { PRONTO.then(() => setTimeout(() => cb && cb("SUBSCRIBED"), 60)); return c; }, send: async () => "ok" };
      return c;
    },
    removeChannel(c) { for (let i = ouvintes.length - 1; i >= 0; i--) if (ouvintes[i].c === c) ouvintes.splice(i, 1); },
    functions: { invoke: async (n, op) => { await PRONTO; try { return { data: cp(FUNCOES[n](op && op.body || {})), error: null }; } catch (e) { return { data: null, error: e }; } } },
    storage: { from: () => ({
      upload: async (caminho, arq) => { const u = await reduzir(arq); if (!u) return { error: { message: "Não deu para ler a imagem." } }; mapaArq[caminho] = u; gravar(); return { error: null }; },
      getPublicUrl: caminho => ({ data: { publicUrl: mapaArq[caminho] || "" } })
    }) }
  }; } };

  /* ---------- na demonstração, ninguém recebe WhatsApp de verdade ---------- */
  function marcarUrl(url) {
    try {
      const u = new URL(url, location.href);
      if (u.origin !== location.origin || !/\/saas\//.test(u.pathname) || u.searchParams.has("demo")) return url;
      u.searchParams.set("demo", chave);
      if (hashD && !u.hash) u.hash = "d=" + hashD;
      return u.href;
    } catch (e) { return url; }
  }
  const reOrigem = () => new RegExp(location.origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/[^\\s\"'<>]*", "g");
  const marcarTexto = t => String(t || "").replace(reOrigem(), m => marcarUrl(m));
  function abrirZap(href) {
    const u = new URL(href), fone = (u.pathname.replace(/\D/g, "") || u.searchParams.get("phone") || "").replace(/\D/g, ""), txt = marcarTexto(u.searchParams.get("text") || "");
    if (!fone) { window.open("https://wa.me/?text=" + encodeURIComponent(txt), "_blank", "noopener"); return; }
    const d = document.createElement("div"); d.className = "modal-bg"; d.style.zIndex = 9999;
    d.innerHTML = `<div class="modal" style="width:min(460px,100%)"><h2>Mensagem pronta no WhatsApp</h2>
      <p class="muted" style="font-size:13.5px">No sistema de verdade, este botão abre o WhatsApp de quem usa o painel com esta mensagem já escrita. É só apertar enviar.</p>
      <div style="white-space:pre-wrap;background:#DCF8C6;color:#111;border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.45;max-height:46vh;overflow:auto"></div>
      <div class="fim" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-x>Fechar</button><a class="btn zap" target="_blank" rel="noopener">Testar no meu WhatsApp</a></div></div>`;
    d.querySelector("div[style*='DCF8C6']").textContent = txt;
    d.querySelector("a").href = "https://wa.me/?text=" + encodeURIComponent(txt);
    d.onclick = e => { if (e.target === d || e.target.closest("[data-x]") || e.target.closest("a")) d.remove(); };
    document.body.appendChild(d);
  }
  const ehZap = h => /^https:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//.test(h || "");
  // na área da EF (modo treino) os números são de verdade, digitados pelo Eduardo: abre o WhatsApp normal
  const zapLivre = ehEF && /\/ef\//.test(location.pathname);
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    // data-zap-ef: o botão "Quero no meu negócio" fala com a EF de verdade, não é simulação
    if (ehZap(a.href) && !zapLivre && !a.hasAttribute("data-zap-ef")) { e.preventDefault(); e.stopPropagation(); abrirZap(a.href); return; }
    const n = marcarUrl(a.getAttribute("href")); if (n !== a.getAttribute("href")) a.setAttribute("href", n);
  }, true);
  const abrirOrig = window.open;
  window.open = (u, ...r) => { if (ehZap(String(u)) && !zapLivre) { abrirZap(String(u)); return null; } return abrirOrig.call(window, marcarUrl(String(u || "")), ...r); };
  if (navigator.clipboard && navigator.clipboard.writeText) { const w = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = t => w(marcarTexto(t)); }
  // dispensa confirmações do navegador (num quadro dentro da página elas são bloqueadas)
  if (window.top !== window.self) { window.confirm = () => true; window.prompt = (m, d) => d || ""; }

  /* ---------- faixa de aviso ---------- */
  function aviso(t) { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); }
  function faixa(msgErro) {
    const pronto = () => {
      if (window.top !== window.self && !msgErro) return;              // dentro da página da demo: ela já tem a faixa
      if (/\/demo\/(index\.html)?$/.test(location.pathname) && !msgErro) return;   // a própria página da demo tem a faixa
      const d = document.createElement("div");
      d.style.cssText = "position:sticky;top:0;z-index:45;background:#111827;color:#fff;font:12.5px Inter,system-ui,sans-serif;text-align:center;padding:7px 10px;display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap";
      d.innerHTML = msgErro ? `<span></span>` : ehEF ? `<span>MODO TREINO (sem banco) · tudo fica só neste navegador</span><button style="all:unset;cursor:pointer;text-decoration:underline">Recomeçar do zero</button>`
        : `<span>DEMONSTRAÇÃO · nada é salvo de verdade · o que você faz aqui fica só neste aparelho e não aparece em outro celular</span><button style="all:unset;cursor:pointer;text-decoration:underline">Recomeçar a demo</button>`;
      d.querySelector("span").textContent = msgErro || d.querySelector("span").textContent;
      const b = d.querySelector("button"); if (b) b.onclick = recomecar;
      document.body.prepend(d);
    };
    if (document.body) pronto(); else document.addEventListener("DOMContentLoaded", pronto);
  }
  function recomecar() { try { LS && LS.removeItem(K); } catch (e) {} location.reload(); }
  faixa();

  window.EF_DEMO = { chave, ehEF, espaco: ESPACO, pronto: PRONTO, recomecar, marcarUrl, marcarTexto, marco, loja: () => T && lojaPrincipal(), dados: () => T, sufixo,
    // a página da demo (demo/index.html) pode pôr painel e celular lado a lado
    quadroPermitido: () => { try { return window.top.location.origin === location.origin; } catch (e) { return false; } } };
})();
