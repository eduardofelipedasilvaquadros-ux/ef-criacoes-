/* =========================================================
   Demonstração C&M Autopeças · dados de exemplo
   Peças, fotos e preços: catálogo da C&M (pecas.js do site, 09/12/2026).
   Clientes, caminhões, OS, estoque e preços de mão de obra: EXEMPLO.
   Nada aqui fala com banco nenhum.
   ========================================================= */
(function () {
  "use strict";
  window.EF_DEMO_CHAVE = window.EF_DEMO_CHAVE || "cm-autopecas";
  const LG = window.CM_LOGOS || {};
  // [código, título curto, nome completo, marca, modelo, preço (do site cmautopecaspg.com.br, 11/12/2026), estoque de exemplo, foto]
  const PECAS = [
    ["1465288", "Balancin unidade", "Balancin Unidade Scania S4/S5 1465288 Original Usado", "Scania", "Série 4 / Série 5", 280, 4, "balancin-unidade-1465288"],
    ["1438755", "Balancin escape", "Balancin Escape Scania S4/S5 1438755 Original Usado", "Scania", "Série 4 / Série 5", 220, 6, "balancin-escape-1438755"],
    ["1438757", "Balancin admissão", "Balancin Admissao Scania S4/S5 1438757 Original Usado", "Scania", "Série 4 / Série 5", 180, 6, "balancin-admissao-1438757"],
    ["1540120", "Rolete unidade comando", "Rolete Unidade Comando Scania S5 1540120 Original Usado", "Scania", "Série 5", 250, 3, "rolete-unidade-1540120"],
    ["1891692", "Rolete válvula comando", "Rolete Valvula Comando Scania S4/S5 1891692 Original Usado", "Scania", "Série 4 / Série 5", 180, 8, "rolete-valvula-1891692"],
    ["2092020", "Pistão DSC13 antigo", "Pistão Scania DSC13 S5 Antigo 2092020 Original Usado", "Scania", "DSC13 · Série 5", 800, 6, "pistao-antigo-2092020"],
    ["1783535", "Pistão DSC13 moderno", "Pistão Scania DSC13 Moderno 1783535 Original Usado", "Scania", "DSC13", 800, 12, "pistao-moderno-1783535"],
    ["1538038", "Biela", "Biela Scania R380/R420 1538038 Original Usada", "Scania", "R380 / R420", 750, 5, "biela-1538038"],
    ["1763438", "Engrenagem comando", "Engrenagem Comando Scania S5 1763438 Original Usada", "Scania", "Série 5", 1000, 2, "engrenagem-comando-1763438"],
    ["1466704", "Engrenagem virabrequim", "Engrenagem Virabrequim Scania DSC12 1466704 Original Usada", "Scania", "DSC12", 700, 1, "engrenagem-virabrequim-1466704"],
    ["21041800", "Pistão D12", "Pistão Volvo D12 21041800 Original Usado", "Volvo", "D12", 700, 6, "pistao-21041800"],
    ["21161901", "Pistão D13", "Pistão Volvo D13 21161901 Original Usado", "Volvo", "D13", 800, 6, "pistao-21161901"],
    ["8170193", "Engrenagem intermediária menor", "Engrenagem Intermediaria Menor Volvo D12 8170193 Original Usada", "Volvo", "D12", 1000, 2, "engrenagem-intermediaria-menor-8170193"],
    ["20850724", "Engrenagem intermediária", "Engrenagem Intermediaria Volvo D13 20850724 Original Usada", "Volvo", "D13", 1200, 2, "engrenagem-intermediaria-20850724"],
    ["8170197", "Engrenagem intermediária maior", "Engrenagem Intermediaria Maior Volvo D12 8170197 Original Usada", "Volvo", "D12", 1500, 1, "engrenagem-intermediaria-maior-8170197"],
    ["8131386", "Engrenagem comando", "Engrenagem Comando Volvo D13 8131386 Original Usada", "Volvo", "D13", 2200, 2, "engrenagem-comando-8131386"],
    ["2080197", "Engrenagem virabrequim", "Engrenagem Virabrequim Volvo D13 2080197 Original Usada", "Volvo", "D13", 2300, 1, "engrenagem-virabrequim-2080197"],
    ["3184824", "Biela D12", "Biela Volvo D12 3184824 Original Usada", "Volvo", "D12", 600, 4, "biela-3184824"],
    ["20876840", "Biela D13 antiga", "Biela Volvo D13 Antiga 20876840 Original Usada", "Volvo", "D13", 800, 3, "biela-antiga-20876840"],
    ["23101404", "Biela D13 moderna", "Biela Volvo D13 Moderna 23101404 Original Usada", "Volvo", "D13", 800, 5, "biela-moderna-23101404"]
  ];
  const produtos = PECAS.map(([codigo, titulo, nome, marca, modelo, preco, estoque, foto]) => ({
    id: "p-" + codigo, nome, titulo, codigo, marca, modelo, estado: "Usada", tipo: "Motor", preco, estoque, foto: "fotos/" + foto + ".jpg"
  }));
  // mão de obra de caminhão: valores de EXEMPLO (a C&M ajusta em Configurações)
  const servicos = [
    { id: "s-diag", nome: "Diagnóstico do motor (scanner)", preco: 250 },
    { id: "s-valv", nome: "Regulagem de válvulas e balancins", preco: 450 },
    { id: "s-comando", nome: "Troca da engrenagem do comando", preco: 900 },
    { id: "s-motor", nome: "Desmontagem e montagem do motor", preco: 3500 },
    { id: "s-embr", nome: "Troca da embreagem", preco: 1200 },
    { id: "s-cambio", nome: "Revisão do câmbio", preco: 1800 },
    { id: "s-dif", nome: "Revisão do diferencial", preco: 1500 }
  ];
  const clientes = ["Antônio Kowalski", "José Carlos Ribas", "Marcos Wolff", "Luiz Fernando Bueno", "Sérgio Andrade", "Paulo Kluppel", "Valdir Machado",
    "Renato Schmidt", "Edson Taques", "Gilmar Szymanski", "Adriano Mendes", "Clóvis Martins", "Rogério Lopes", "Jair Silveira", "Nelson Prestes", "Ivo Carneiro"];
  const caminhoes = [["Scania", "R 440 6x2", "2013"], ["Volvo", "FH 460 6x2", "2016"], ["Scania", "G 420", "2011"], ["Mercedes-Benz", "Actros 2546", "2019"],
    ["Scania", "124 420", "2006"], ["Volvo", "FH12 380", "2005"], ["Scania", "R 450", "2017"], ["Mercedes-Benz", "Axor 2544", "2014"],
    ["Scania", "P 360", "2010"], ["Volvo", "FH 540", "2018"], ["Scania", "R 380", "2008"], ["Mercedes-Benz", "Atego 2426", "2015"]];
  // [relato, diagnóstico, serviços, peças, quantidades, marca ("*" = qualquer)]
  const defeitos = [
    ["Barulho no cabeçote, motor batendo", "Balancins de escape e admissão com folga. Troca e regulagem das válvulas.", ["s-valv"], ["p-1438755", "p-1438757"], { "p-1438755": 2, "p-1438757": 2 }, "Scania"],
    ["Motor engasgando e falhando", "Balancin da unidade injetora gasto. Troca e regulagem.", ["s-diag", "s-valv"], ["p-1465288"], {}, "Scania"],
    ["Perda de força e fumaça azul", "Pistões do DSC13 com desgaste. Montagem do motor.", ["s-motor"], ["p-1783535"], { "p-1783535": 6 }, "Scania"],
    ["Batida no motor em baixa rotação", "Biela com folga no mancal.", ["s-motor"], ["p-1538038"], {}, "Scania"],
    ["Ruído na distribuição", "Engrenagem do comando com dentes gastos.", ["s-comando"], ["p-1763438"], {}, "Scania"],
    ["Ruído no comando de válvulas", "Roletes da unidade e da válvula com desgaste.", ["s-valv"], ["p-1540120", "p-1891692"], { "p-1891692": 2 }, "Scania"],
    ["Câmbio arranhando nas trocas", "Sincronizados gastos. Revisão do câmbio.", ["s-cambio"], [], {}, "*"],
    ["Barulho no diferencial carregado", "Folga na coroa e pinhão. Revisão do diferencial.", ["s-dif"], [], {}, "*"],
    ["Embreagem patinando na subida", "Disco no fim. Troca da embreagem.", ["s-embr"], [], {}, "*"],
    ["Luz do motor acesa no painel", "Leitura no scanner: sensor com falha.", ["s-diag"], [], {}, "*"]
  ];
  window.CM_DEMO = {
    clientes, caminhoes, defeitos,
    loja: {
      slug: "cm-autopecas", nome: "C&M Autopeças", slogan: "Motor, câmbio e diferencial para caminhão", cidade: "Ponta Grossa-PR",
      endereco: "Av. Souza Naves, 3083", whatsapp: "", logo_url: LG.icone || "", logo_arte_url: LG.arte || LG.icone || "",
      tema: { preset: "azul-marinho", modo: "escuro", fonte: "forte", cor1: "#3d8bff", cor2: "#0b4fff" },
      servicos, produtos
    }
  };
})();
