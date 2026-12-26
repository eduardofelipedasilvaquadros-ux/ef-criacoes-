/* =========================================================
   Fenrir Digital · Modelos padrão de cada nicho (a "base")
   Todo cliente novo nasce daqui: só muda nome, logo e cores.
   Usado pelo assistente de cliente novo (ef/) e pela demonstração.
   Mudou o padrão? Muda aqui e vale para os próximos clientes.
   ========================================================= */
window.EF_MODELOS = {
  // condições comerciais padrão (proposta do plano financeiro e de divulgação)
  comercial: {
    barbearia: { mensalidade: 49.90, dias_teste: 30 },
    oficina: { mensalidade: 79.90, dias_teste: 30 }
  },
  barbearia: {
    servicos: [
      { id: "corte", nome: "Corte feminino", duracao: 60, preco: 90, desc: "Lavagem, corte e finalização.", comprimentos: [{ id: "curto", nome: "Curto", preco: 90 }, { id: "medio", nome: "Médio", preco: 110 }, { id: "longo", nome: "Longo", preco: 130 }] },
      { id: "escova", nome: "Escova", duracao: 40, preco: 60, desc: "Escova modeladora com finalização." },
      { id: "coloracao", nome: "Coloração", duracao: 120, preco: 180, desc: "Cor com produto de linha e finalização.", trechos: [{ min: 60 }, { pausa: 40 }, { min: 20 }] },
      { id: "mechas", nome: "Mechas", duracao: 150, preco: 260, desc: "Mechas com descoloração em etapas.", trechos: [{ min: 70 }, { pausa: 45 }, { min: 35 }] },
      { id: "hidratacao", nome: "Hidratação", duracao: 45, preco: 75, desc: "Máscara nutritiva e finalização." },
      { id: "manicure", nome: "Manicure", duracao: 40, preco: 45, desc: "Cutilagem e esmaltação." }
    ],
    // situacao: "" = à venda no app e no caixa · "esgotado" · "caixa" = só no caixa (bebidas)
    produtos: [
      { id: "mascara", nome: "Máscara reparadora", preco: 85, desc: "Nutrição para cabelos com química.", foto: "", situacao: "" },
      { id: "oleo", nome: "Óleo capilar", preco: 58, desc: "Brilho e maciez sem pesar.", foto: "", situacao: "" },
      { id: "leave-in", nome: "Leave-in", preco: 49, desc: "Desembaraça e protege do calor.", foto: "", situacao: "" },
      { id: "shampoo", nome: "Shampoo sem sulfato", preco: 42, desc: "Limpeza suave para uso diário.", foto: "", situacao: "" },
      { id: "refri", nome: "Refrigerante lata", preco: 6, desc: "", foto: "", situacao: "caixa" },
      { id: "agua", nome: "Água mineral", preco: 4, desc: "", foto: "", situacao: "caixa" }
    ],
    barbeiros: [{ id: "b1", nome: "Profissional 1", especialidade: "", dias: [2, 3, 4, 5, 6], inicio: "", fim: "", comissao: 50 }],
    expediente: [
      { dia: 0, aberto: false, abre: "09:00", fecha: "12:00", pausaIni: "", pausaFim: "" },
      { dia: 1, aberto: false, abre: "09:00", fecha: "19:00", pausaIni: "", pausaFim: "" },
      { dia: 2, aberto: true, abre: "09:00", fecha: "19:00", pausaIni: "12:00", pausaFim: "13:00" },
      { dia: 3, aberto: true, abre: "09:00", fecha: "19:00", pausaIni: "12:00", pausaFim: "13:00" },
      { dia: 4, aberto: true, abre: "09:00", fecha: "19:00", pausaIni: "12:00", pausaFim: "13:00" },
      { dia: 5, aberto: true, abre: "09:00", fecha: "19:00", pausaIni: "12:00", pausaFim: "13:00" },
      { dia: 6, aberto: true, abre: "08:00", fecha: "17:00", pausaIni: "", pausaFim: "" }
    ],
    intervalo_min: 30, dias_agenda: 21,
    tema: { preset: "rose", modo: "claro", fonte: "classica" }, textos: {}, modulos: {}
  },
  oficina: {
    servicos: [
      { id: "s-oleo", nome: "Troca de óleo e filtro (mão de obra)", preco: 40 },
      { id: "s-revisao", nome: "Revisão completa", preco: 250 },
      { id: "s-diag", nome: "Diagnóstico eletrônico (scanner)", preco: 80 },
      { id: "s-freio", nome: "Troca de pastilhas (eixo)", preco: 90 },
      { id: "s-alinh", nome: "Alinhamento e balanceamento", preco: 120 },
      { id: "s-susp", nome: "Troca de amortecedores (par)", preco: 180 },
      { id: "s-embr", nome: "Troca do kit de embreagem", preco: 350 }
    ],
    produtos: [
      { id: "p-oleo", nome: "Óleo 5W30 sintético (litro)", preco: 45 },
      { id: "p-filtro", nome: "Filtro de óleo", preco: 35 },
      { id: "p-filtro-ar", nome: "Filtro de ar", preco: 48 },
      { id: "p-pastilha", nome: "Jogo de pastilhas dianteiras", preco: 140 },
      { id: "p-disco", nome: "Disco de freio ventilado", preco: 189 },
      { id: "p-amort", nome: "Amortecedor dianteiro", preco: 320 }
    ],
    tema: { preset: "grafite-laranja", modo: "escuro", fonte: "forte" }, textos: {},
    modulos: { caixa: true, financeiro: true, notas: true, link_os: true, notas_incluidas: 100, preco_nota_extra: 0.25 }
  },

  // mensagem de boas-vindas que a EF manda ao dono no WhatsApp (assistente de cliente novo)
  boasVindas: {
    barbearia: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. A {loja} já está no ar! 🎉\n\n" +
      "📲 Link para seus clientes agendarem (pode colocar na bio do Instagram e mandar no WhatsApp):\n{link_cliente}\n\n" +
      "💇‍♀️ Seu painel (agenda, caixa e financeiro):\n{link_painel}\n{acesso}\n\n" +
      "Seu teste grátis vai até {vencimento}. Qualquer dúvida é só chamar aqui.",
    oficina: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. O sistema da {loja} já está no ar! 🎉\n\n" +
      "🔧 Seu painel (ordens de serviço, caixa, financeiro e notas):\n{link_painel}\n{acesso}\n\n" +
      "Cada OS gera um link para o seu cliente aprovar o orçamento pelo celular.\n\n" +
      "Seu teste grátis vai até {vencimento}. Qualquer dúvida é só chamar aqui.",
    acesso_convite: "🔑 Para criar sua senha, toque aqui: {link_convite}\n(o link vale uma vez só e por tempo limitado; se vencer, me avise que mando outro)",
    acesso_email: "🔑 Entre com o e-mail {email}. O convite para criar a senha chega no seu e-mail.",
    acesso_depois: "🔑 Já já te mando o acesso para criar sua senha."
  },
  // mensagem que leva a demonstração para o prospect
  // só a tela que o cliente do barbeiro/da oficina vê
  demoApp: {
    barbearia: "Olá, {dono}! Olha como fica o agendamento da {loja} no celular dos seus clientes (pode testar, os dados são de exemplo):\n\n{link_app}",
    oficina: "Olá, {dono}! Olha como o seu cliente recebe e aprova o orçamento da {loja} pelo celular (pode testar, os dados são de exemplo):\n\n{link_app}"
  },
  demo: {
    barbearia: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. Montei uma demonstração do sistema com a marca do {loja} para você ver como fica:\n\n{link_demo}\n\n" +
      "Só a tela que o seu cliente vê no celular: {link_app}\n\n" +
      "Dá para testar o agendamento pelo celular como se fosse seu cliente e ver chegando na hora no painel. Os dados são de exemplo. " +
      "São 30 dias grátis, sem cartão e sem fidelidade, e eu deixo tudo configurado para você.",
    oficina: "Olá, {dono}! Aqui é o Eduardo, da Fenrir Digital. Montei uma demonstração do sistema com a marca do {loja} para você ver como fica:\n\n{link_demo}\n\n" +
      "Só a tela que o seu cliente vê no celular: {link_app}\n\n" +
      "Dá para abrir uma OS, mandar o orçamento e aprovar pelo celular como se fosse seu cliente. Os dados são de exemplo. " +
      "São 30 dias grátis, sem cartão e sem fidelidade, e eu deixo tudo configurado para você."
  }
};
