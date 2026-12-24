/* Ajuda do painel da oficina: o manual curto de cada página e o guia de primeiros passos.
   Só texto. O painel.js decide qual página está aberta e mostra o trecho certo. */
(function(){
const P={
inicio:{t:"Início",
  o:"É o resumo do dia. Mostra o que precisa da sua atenção agora, sem você ter que procurar.",
  partes:[["Números do topo","OS abertas, carros prontos para retirar, o que entrou no caixa hoje e o que falta receber das OS."],
    ["Carros que dependem de você","Um cartão para cada carro parado esperando uma decisão, com o botão do próximo passo. Arraste para o lado para ver todos."],["Na oficina agora","Os carros em serviço ou esperando peça. A barra de luz mostra em que etapa cada um está."],["Também para resolver","O resto do que está esperando alguém: orçamento para enviar, cliente que aprovou ou recusou, carro pronto sem aviso, parcela vencida, revisão e avaliação."],
    ["+ Nova OS","Abre uma ordem de serviço nova direto daqui."],
    ["Caixa Importante","Fica ao lado do título em todas as telas. Junta contas que vencem hoje, cobranças atrasadas, contas a pagar vencidas, OS entregues sem pagamento no caixa e contatos a fazer. Cada item sai da lista só depois do seu check."]],
  dicas:["Comece o dia por aqui: quando todas as listas ficam vazias, aparece \"Tudo em dia\".",
    "Clique em qualquer item da lista para abrir a OS dele.",
    "O número ao lado de Início, no menu, conta quantas pendências existem."]},
balcao:{t:"Balcão de OS",
  o:"É a lista de todas as ordens de serviço abertas, com a etapa em que cada carro está.",
  partes:[["Filtros","Orçamento, Aguardando cliente, Aprovada, Em serviço, Aguardando peça e Pronto. Cada cartão é uma OS, e a barra de luz avança junto com a etapa."],
    ["Busca","Ache uma OS pela placa, pelo nome do cliente ou pelo número."],
    ["Entregues e canceladas","No fim da página. Clique em Mostrar para ver as que já saíram da lista."]],
  dicas:["Toque no cartão para abrir a OS inteira.",
    "A OS muda de etapa sozinha quando o cliente aprova ou recusa pelo link.",
    "Quando a OS é entregue, ela sai da lista e vai para Entregues."]},
os:{t:"Ordem de serviço",
  o:"É a ficha de uma OS: cliente, carro, problema, orçamento e o andamento do serviço.",
  partes:[["Etapa","Em que ponto o carro está. Quando chega em Pronto, a lanterna da foto acende."],["Botão de baixo","Mostra o total e o próximo passo da OS: enviar o orçamento, começar, marcar pronto, avisar ou receber."],["Cliente e veículo","Nome, WhatsApp, placa e quilometragem. Se o cliente já existe, os dados vêm do cadastro."],
    ["Problema e diagnóstico","O que o cliente contou e o que a oficina encontrou."],
    ["Orçamento","Serviços e peças com preço. O total soma sozinho."],
    ["Execução","Mecânico, previsão de entrega e garantia."]],
  dicas:["Salve antes de enviar: o botão de enviar pelo WhatsApp manda o link para o cliente aprovar.",
    "Se mudar o orçamento depois de aprovado, o cliente precisa aprovar de novo.",
    "Use Receber quando o cliente pagar. Dá para dividir em parcelas com data."]},
recusados:{t:"Serviços recusados",
  o:"Junta os serviços que o cliente recusou no orçamento, para a oficina oferecer de novo mais tarde.",
  partes:[["Filtros","Todos, até 30 dias, de 30 a 90 dias e mais de 90."],
    ["Ainda não oferecidos","Serviços que ninguém voltou a oferecer ao cliente."],
    ["Já oferecidos","O que já foi lembrado ao cliente."]],
  dicas:["É uma boa fonte de venda: um freio recusado hoje pode virar serviço daqui a um mês.",
    "Marque como oferecido depois de mandar a mensagem, para não repetir."]},
clientes:{t:"Clientes e veículos",
  o:"É o cadastro de todos os clientes, com os carros e o histórico de serviços de cada um.",
  partes:[["Busca","Por nome, telefone ou placa."],
    ["Ficha do cliente","Clique no cliente: abre os dados, os veículos e as OS dele."],
    ["+ Cliente e Importar planilha","Cadastre um por um ou traga a lista do sistema antigo."]],
  dicas:["Mantenha o WhatsApp certo no cadastro: é ele que o painel usa para mandar orçamento e avisos.",
    "Use a quantidade por página no fim da lista para ver mais clientes de uma vez."]},
"pecas.pecas":{t:"Peças",
  o:"É o estoque de peças da oficina, com preço, quantidade e de qual fornecedor vem.",
  partes:[["Cartões e páginas","São 12 peças por página. Embaixo, toque no número ou escolha a página na lista para pular direto."],["Resumo do estoque","No fim da página. Clique em um quadro para filtrar a lista (em estoque, estoque negativo e outros)."],
    ["Filtros","Todas, Em estoque e Estoque negativo."],
    ["Editar peça","Clique na peça para mudar preço, quantidade, foto e fornecedor."]],
  dicas:["Estoque negativo quer dizer que saiu mais do que entrou: confira a contagem.",
    "Peças marcadas \"podem ser repetidas\" têm nome parecido com outra; vale juntar."]},
"pecas.fornecedores":{t:"Fornecedores",
  o:"É a lista de quem vende peças para a oficina, com contato e as peças de cada um.",
  partes:[["Lista","Nome, telefone e quantas peças vêm de cada fornecedor."],
    ["Ficha","Clique no fornecedor para editar os dados ou ver as peças dele."]],
  dicas:["Ligue a peça ao fornecedor certo: fica fácil saber de quem comprar quando acabar."]},
caixa:{t:"Caixa",
  o:"É o caixa do dia: tudo o que entrou e saiu hoje e quanto deve ter na gaveta.",
  partes:[["Números do topo","Saldo do dia, o que entrou, o que saiu e o dinheiro na gaveta."],["Últimos 14 dias","As barras comparam o que entrou e o que saiu em cada dia."],
    ["Por forma de pagamento","Quanto entrou em Pix, dinheiro, cartão e outras formas."],
    ["Lançamentos de hoje","Cada entrada e saída, com a hora."],
    ["A receber","OS prontas ou entregues que ainda têm saldo para pagar."]],
  dicas:["No fim do dia, confira se o dinheiro na gaveta bate com o valor mostrado.",
    "Uma despesa (como compra de peça ou almoço) entra pelo botão de saída."]},
"financeiro.visao":{t:"Financeiro · Visão geral",
  o:"Mostra como está o dinheiro da oficina no período escolhido: o que entrou, o que saiu e o resultado.",
  partes:[["Abas","Visão geral, Fluxo de caixa, A receber e A pagar."],
    ["Resumo do período","Entradas, saídas e saldo, com as categorias que mais pesam."]],
  dicas:["Para ver mês a mês ou o extrato completo, use a aba Fluxo de caixa."]},
"financeiro.fluxo":{t:"Financeiro · Fluxo de caixa",
  o:"Mostra o dinheiro ao longo do tempo: o que já entrou e saiu, e o que ainda vai entrar e sair.",
  partes:[["Saldo","Mês a mês do ano, com o saldo acumulado."],
    ["Resumo","O mês escolhido com recebimentos, pagamentos, saldo e saldo previsto, e o extrato com cada lançamento e parcela."],
    ["Diário","Dia a dia do mês; clique no dia para ver os lançamentos."],
    ["Estatísticas e Demonstrativo","Médias, categorias e o resultado do período."],
    ["Exportar","Baixa a planilha da tela que está aberta."]],
  dicas:["No Resumo, clique em Saldo anterior para somar o que sobrou dos meses de antes.",
    "Os anéis mostram quanto do total já foi recebido ou pago.",
    "Saldo previsto = o saldo de hoje mais o que falta receber, menos o que falta pagar."]},
"financeiro.receber":{t:"Financeiro · A receber",
  o:"É a lista de tudo o que clientes ainda devem para a oficina, com vencimento e valor.",
  partes:[["Cartões do topo","Vencido sem receber, a vencer, total em aberto e o que já foi recebido. Clique para filtrar."],
    ["Período","Escolha o mês ou as datas para ver só o que vence nesse intervalo."],
    ["Baixa","Quando o cliente pagar, dê baixa na conta: ela entra no caixa e sai da lista."]],
  dicas:["Parcelas aparecem uma por linha, com a marca 2/5, 3/5…",
    "Comece cobrando as vencidas mais antigas."]},
"financeiro.pagar":{t:"Financeiro · A pagar",
  o:"É a lista das contas da oficina: fornecedores, aluguel e outras despesas com vencimento.",
  partes:[["Cartões do topo","Vencido sem pagar, a vencer, total em aberto e o que já foi pago. Clique para filtrar."],
    ["Período","Escolha o mês ou as datas para ver só o que vence nesse intervalo."],
    ["Baixa","Quando pagar, dê baixa: a saída entra no caixa e a conta sai da lista."]],
  dicas:["Cadastre as contas fixas (como o aluguel) para o saldo previsto ficar certo."]},
relatorios:{t:"Relatórios",
  o:"Mostra como a oficina está indo: faturamento, serviços, peças, mecânicos e a nota dos clientes.",
  partes:[["Período","7 dias, este mês, mês passado, 90 dias ou este ano."],
    ["Cartões","Ticket médio, aprovação de orçamento, serviços e peças que mais vendem, mão de obra por mecânico, tempo em cada etapa e avaliações."]],
  dicas:["Se a aprovação de orçamento cair, vale rever preços ou a forma de explicar o serviço.",
    "Os relatórios aparecem só para o dono da oficina."]},
notas:{t:"Notas fiscais",
  o:"Mostra as notas emitidas e quantas o plano ainda permite no mês.",
  partes:[["Uso deste mês","Notas usadas, incluídas no plano e o valor de cada nota extra."],
    ["Como emitir","O passo a passo para emitir a nota de uma OS."],
    ["Lista","Cada nota com situação: autorizada, em processamento ou com erro."]],
  dicas:["Os dados fiscais ficam em Configurações; sem eles a nota não sai."]},
config:{t:"Configurações",
  o:"É onde a oficina ajusta tudo: dados, visual, catálogos, mensagens e acesso.",
  partes:[["Dados da oficina","Nome, endereço, telefone e WhatsApp que aparecem para o cliente."],
    ["Visual","Logo, cores e fonte do painel e do link que o cliente abre."],
    ["Catálogos e kits","Serviços e peças com preço, para montar o orçamento mais rápido."],
    ["Textos e WhatsApp","As mensagens que vão para o cliente e se o WhatsApp abre no app ou no navegador."],
    ["Dados fiscais","O que a nota de serviço precisa."],
    ["Trazer dados do sistema antigo","Importa planilhas de clientes, peças, serviços e OS."]],
  dicas:["Confira o WhatsApp da oficina: ele vai no rodapé das mensagens.",
    "Cada campo grava sozinho quando você sai dele."]},
importar:{t:"Importar planilha",
  o:"Traz os dados do sistema antigo a partir de uma planilha que a oficina mesma exportou.",
  partes:[["Escolher o arquivo","Clientes, veículos, peças, serviços, fornecedores ou OS."],
    ["Prévia","Antes de gravar, mostra o que vai entrar e o que ficou de fora, com o motivo."]],
  dicas:["Pode mandar o mesmo arquivo de novo: o que já existe não é duplicado.",
    "Linhas sem dado obrigatório ficam de fora e a tela diz por quê."]}
};
const G=[
  {t:"Deixe a oficina com a sua cara",v:"config",x:"Em Configurações, confira os dados da oficina, o WhatsApp, a logo e as cores. É isso que o cliente vê no link do orçamento."},
  {t:"Monte os catálogos",v:"config",x:"Cadastre os serviços de mão de obra e as peças com preço. Na OS, você só escolhe da lista e o total soma sozinho."},
  {t:"Traga o que já existe",v:"importar",x:"Se a oficina vem de outro sistema, importe clientes, peças e OS por planilha. O que já existe não duplica."},
  {t:"Abra a primeira OS",v:"balcao",x:"No Balcão de OS, clique em + Nova OS. Preencha cliente, carro, o problema e o orçamento, e salve."},
  {t:"Mande o orçamento pelo WhatsApp",v:"balcao",x:"Na OS, use Enviar orçamento. O cliente recebe um link, vê os itens e aprova ou recusa ali mesmo. O painel avisa na hora."},
  {t:"Faça o serviço e avise que ficou pronto",v:"balcao",x:"Mova a OS pelas etapas: em serviço, aguardando peça, pronto. Em Pronto, avise o cliente pelo WhatsApp."},
  {t:"Receba e controle o dinheiro",v:"caixa",x:"Na entrega, use Receber na OS. Dá para dividir em parcelas. O Caixa mostra o dia; o Financeiro mostra o mês, o que falta receber e o que falta pagar."},
  {t:"Comece cada dia pelo Início",v:"inicio",x:"O Início junta o que precisa de você: orçamentos para enviar, respostas de clientes, carros prontos e parcelas vencidas."}
];
/* detalhe completo de cada página: seções com cada campo, filtro, botão e ajuste */
const D={
inicio:[
 ["Números do topo",[["OS abertas","Conta as OS que ainda não foram entregues nem canceladas."],["Prontos para retirar","Carros com a OS na etapa Pronto."],["Recebido hoje","Soma das entradas do caixa de hoje (suprimento de troco não entra)."],["A receber","Saldo das OS prontas ou entregues que ainda não foram pagas por inteiro."]]],
 ["Listas de pendências",[["Orçamento mudou: falta nova aprovação","O orçamento foi alterado depois de aprovado. Botão Pedir nova aprovação manda o link de novo."],["Cliente aprovou o orçamento","Botões Começar serviço (muda a etapa) e Avisar (manda mensagem ao cliente)."],["Cliente recusou","Recusas dos últimos 7 dias, com o motivo. Ajustar orçamento abre a OS."],["Orçamentos prontos para enviar","OS em Orçamento com valor. Enviar orçamento abre o WhatsApp com o link."],["Sem resposta há mais de 1 dia","Orçamento enviado e o cliente não respondeu. Lembrar cliente manda de novo."],["Carro pronto, cliente não avisado","Avisar carro pronto manda a mensagem e tira o carro da lista."],["Previsão de entrega vencida","OS em andamento com a data de entrega já passada. Abra a OS para trocar a data."],["Parcelas vencidas e que vencem hoje","Parcelas combinadas no balcão. Dá para receber ou lembrar o cliente pelo WhatsApp."],["A receber sem data combinada","OS com saldo sem parcelas. Receber abre o pagamento."],["Avaliações","Cliente que deu nota baixa (ligar para resolver) e entregues dos últimos 7 dias para pedir avaliação. Aparece só com a pesquisa ligada."],["Recusados e revisão","Serviços recusados há 30 dias ou mais para oferecer de novo, e carros na época de voltar para a revisão."]]],
 ["Caixa Importante",[["Onde fica","Ao lado do título, em todas as telas. O número fica vermelho enquanto houver algo e verde quando zera. Ao rolar a página, ela fica presa no canto."],["Vence hoje","Contas a receber e a pagar e parcelas de OS com vencimento hoje."],["Cobranças atrasadas","Contas a receber vencidas, juntas por cliente, das maiores para as menores, e parcelas de OS vencidas. ✓ Entrou dá baixa e lança no caixa. ✓ Cobrei marca que o cliente foi cobrado; a conta continua até entrar."],["Contas a pagar vencidas","✓ Pagou dá baixa e lança a saída no caixa. Mudar data troca o vencimento."],["Pagamentos não lançados","OS entregue com saldo e sem data combinada. ✓ Lançar no caixa abre o recebimento; Combinar data cria as parcelas."],["Contatos a fazer","Carro pronto, orçamento sem resposta, recusa recente e nota baixa. O WhatsApp abre com a mensagem pronta, mas o item só sai com ✓ Falei. Desfazer aparece por alguns segundos."],["Novo","Marca o que apareceu desde a última vez que a lista foi aberta."]]],
 ["Como usar",[["Abrir a OS","Clique em qualquer linha da lista. Os botões da linha fazem só a ação deles."],["+ Nova OS","Abre uma OS em branco."],["Tudo em dia","Quando não há nada pendente, as listas somem."]]]
],
balcao:[
 ["Lista",[["Filtros","Orçamento (inclui as recusadas), Aguardando cliente, Aprovada, Em serviço, Aguardando peça e Pronto. O número ao lado do nome conta as OS da etapa."],["Barra de luz","Cada pedaço é uma etapa. O mais aceso é onde o carro está."],["Cartão","Mostra nº, placa, data de entrada, veículo, cliente, mecânico, selos (retorno de garantia, recusada, falta nova aprovação) e o valor."],["Rodapé do cartão","Previsão de entrega (em vermelho quando atrasada) ou o valor a receber quando o carro está pronto."]]],
 ["Busca e botões",[["Buscar placa, cliente ou nº","Filtra a lista enquanto você digita. Aceita placa com ou sem traço, nome, veículo ou o número da OS."],["+ Nova OS","Abre uma OS em branco."],["Entregues e canceladas","Mostrar abre a tabela com as últimas 200, com situação, data de entrega, total e saldo. Esconder fecha."]]],
 ["Como mudar a etapa",[["Na OS","Abra o cartão e clique na etapa. A lista atualiza na hora."],["Pelo cliente","Quando o cliente aprova ou recusa pelo link, a OS muda de etapa sozinha."]]]
],
os:[
 ["Cliente e veículo",[["Placa","Digite ABC1234 ou ABC1D23. Se o carro já existe, puxa o cliente e o carro. O botão Buscar, quando ligado, preenche marca e modelo pela placa."],["Nome do cliente e WhatsApp","Ao digitar, sugere clientes já cadastrados. O WhatsApp é para onde vão o orçamento e os avisos."],["CPF/CNPJ e e-mail","Opcionais. O CPF/CNPJ vai na nota de serviço."],["Marca, modelo, ano, cor, combustível e KM","Dados do carro. O KM fica no histórico do veículo."],["Avisos","Mostra se o carro está na garantia de outra OS e se tem serviços recusados antes, com botão para colocar de novo no orçamento."]]],
 ["Problema e diagnóstico",[["O que o cliente relatou","O defeito contado no balcão."],["Diagnóstico","O que a oficina encontrou. Aparece para o cliente no link."],["Observação interna","Só a oficina vê."]]],
 ["Orçamento: serviços e peças",[["Linha do item","Tipo (Serviço ou Peça), descrição, quantidade e valor unitário. O total da linha soma sozinho. O ✕ tira a linha."],["+ Serviço e + Peça","Criam uma linha em branco."],["Buscar no catálogo","Digite o nome ou código e escolha da lista: a linha vem com o preço do catálogo."],["Adicionar kit","Põe vários itens de uma vez (os kits ficam em Configurações)."],["Desconto (R$)","Tirado do total. Não passa do valor dos itens."],["Itens recusados","Ficam riscados e não somam. Desmarcar põe o item de volta."]]],
 ["Execução",[["Mecânico responsável","Nome de quem faz o serviço (usado nos relatórios)."],["Previsão de entrega","Data combinada. Vencida, aparece no Início."],["Garantia (dias)","Prazo de garantia do serviço, contado da entrega. Padrão de 90 dias."],["Etapa","Orçamento, Aguardando cliente, Aprovada, Em serviço, Aguardando peça, Pronto, Entregue ou Cancelada. O cliente vê a etapa no link na hora."],["Marcar como retorno de garantia","Liga esta OS a uma anterior do mesmo carro."]]],
 ["Botões do fim",[["Criar OS e Salvar alterações","Gravam a OS. Sem salvar, nada vai para o cliente."],["Enviar orçamento no WhatsApp","Manda o link do orçamento e passa a OS para Aguardando cliente."],["Pedir nova aprovação","Aparece quando o orçamento mudou depois de aprovado."],["Avisar carro pronto, pedir avaliação e lembrete de revisão","Mensagens prontas no WhatsApp. O ✓ mostra que já foi mandada."],["Receber pagamento","Lança o valor no caixa. Dá para dividir em parcelas com datas."],["Imprimir OS e Emitir nota de serviço","Folha para o cliente e a nota da mão de obra."],["Link da OS e Copiar","O endereço que o cliente abre para ver e aprovar."],["Apagar OS","Remove a OS. Pede confirmação."]]]
],
recusados:[
 ["Números do topo",[["Recusado em aberto","Soma do que foi recusado nos últimos 12 meses e ainda não foi vendido nem dispensado."],["Carros","Quantos carros têm algo para oferecer."],["Ainda não oferecidos e Já oferecidos","Divide a lista pelo que já foi lembrado ao cliente."]]],
 ["Filtros",[["Todos, Até 30 dias, 30 a 90 dias e Mais de 90","Separa pela idade da recusa."]]],
 ["Botões de cada cartão",[["Oferecer no WhatsApp","Manda a mensagem com os itens recusados. Depois o botão vira Oferecer de novo e mostra a data."],["Criar orçamento","Abre uma OS nova já com esses itens."],["Ver OS","Abre a OS original."],["Dispensar","Tira os itens desta lista para sempre. Pede confirmação."]]],
 ["Ajustes",[["Texto da mensagem","Em Configurações, no texto \"Oferecer de novo o que o cliente recusou\"."]]]
],
clientes:[
 ["Lista",[["Buscar nome, telefone ou placa","Filtra enquanto você digita."],["Colunas","Cliente, WhatsApp, placas dos carros, quantidade de OS e total gasto nas OS entregues."],["Por página","Escolha 25, 50, 100 ou 200. Fica gravado neste computador. As setas e números trocam de página."]]],
 ["Ficha do cliente",[["Abrir","Clique na linha: abre a ficha em uma janela."],["Editar","Muda nome, WhatsApp, CPF/CNPJ, e-mail e observações."],["WhatsApp","Abre a conversa com o cliente."],["Veículos","Cada carro com placa, marca, modelo e KM. Clique para editar."],["Histórico de serviços","As OS do cliente. Clique para abrir."],["+ Nova OS para este cliente","Abre uma OS já com o cliente."],["Área do cliente","Quando ligada: link fixo com os carros, as OS e as garantias. Copiar, Mandar no WhatsApp ou Gerar link novo (o antigo para de funcionar)."]]],
 ["Botões do topo",[["+ Cliente","Cadastro novo."],["Importar planilha","Traz clientes do sistema antigo. Só o dono vê."]]]
],
"pecas.pecas":[
 ["Resumo do estoque, no fim da página",[["Peças cadastradas","Total do catálogo."],["Estoque negativo","Peças em que saiu mais do que entrou."],["Sem preço de venda","Peças com preço zerado: não dá para orçar direito."],["Estoque a custo","Quanto vale o que está na prateleira pelo custo."],["Clique","Cada cartão filtra a lista."]]],
 ["Filtros e busca",[["Todas, Em estoque e Estoque negativo","Os filtros principais."],["Sem preço e Venda abaixo do custo","Peças para corrigir o preço."],["Podem ser repetidas","Nomes muito parecidos com outra peça. Aparece só quando existe."],["Buscar nome ou código","Filtra enquanto você digita."],["Páginas","São 12 peças por página. Ao buscar ou filtrar, as páginas contam só o que foi achado."]]],
 ["Editar peça",[["Nome e código","Como aparece na busca da OS."],["Código de barras e NCM","Para leitor e nota."],["Custo e venda (R$)","O preço de venda é o que entra no orçamento."],["Estoque","Quantidade na prateleira."],["Fornecedor","De quem a oficina compra."],["Foto da peça","Enviar ou Remover foto."],["Não é repetida","Tira o aviso de repetida."],["Remover","Tira do catálogo. OS antigas não mudam."]]],
 ["Botões do topo",[["+ Peça","Cadastro novo."],["Importar planilha","Traz a lista do sistema antigo. Só o dono vê."]]]
],
"pecas.fornecedores":[
 ["Lista",[["Buscar fornecedor, CNPJ ou telefone","Filtra enquanto você digita."],["Colunas","Fornecedor, CNPJ/CPF, telefone, e-mail, contato e quantas peças são dele."]]],
 ["Ficha do fornecedor",[["Campos","Nome, CNPJ/CPF, contato, telefone, e-mail e observações."],["Peças","Mostra as peças ligadas a ele."],["Apagar","Remove o fornecedor. Pede confirmação, e as peças dele ficam sem fornecedor."]]],
 ["Botões",[["+ Fornecedor","Cadastro novo."],["Ligar peça","Na ficha da peça, escolha o fornecedor."]]]
],
caixa:[
 ["Números do topo",[["Entradas e Saídas","Somas de hoje."],["Saldo do dia","Entradas menos saídas."],["Dinheiro na gaveta","Só o que entrou e saiu em espécie hoje."]]],
 ["Partes da tela",[["Por forma de pagamento","Quanto entrou em Pix, dinheiro, débito, crédito, boleto, transferência, cheque e outro."],["Lançamentos de hoje","Hora, descrição, categoria, forma e valor. O ✕ apaga um lançamento: só o dono vê e pede confirmação."],["A receber","OS com saldo. Receber lança o pagamento, Combinar data cria as parcelas, Lembrar manda a cobrança no WhatsApp."]]],
 ["Lançar entrada ou saída",[["Categoria","Entrada: ordem de serviço, venda de peça, suprimento (troco) ou outros. Saída: peças, aluguel, energia, água, internet, salários, impostos, ferramentas, combustível, sangria ou outros."],["Descrição, valor, forma e data","A data pode ser de hoje ou de antes."],["Suprimento e sangria","Mexem na gaveta, mas não contam como faturamento nem despesa."]]],
 ["Receber uma OS",[["Valor e forma","Pode ser parte do saldo."],["Combinar parcelas","Escolha quantas parcelas, intervalo (todo mês, a cada 15 dias ou toda semana), 1º vencimento e valor. Salvar datas grava. Tirar as datas volta ao saldo sem data."]]]
],
"financeiro.visao":[
 ["Período",[["Hoje, 7 dias, Este mês, Mês passado, 90 dias e Este ano","Troca tudo o que a aba mostra."]]],
 ["Partes da tela",[["Entradas, Saídas e Resultado","Somas do período. Suprimento e sangria não contam."],["Carros entregues","Quantas OS foram entregues no período."],["Gráfico","Mês a mês no ano, ou os últimos 14 dias nos períodos curtos."],["Faturamento das OS entregues","Serviços e peças das OS entregues."],["Despesas por categoria","Para onde foi o dinheiro."],["Movimentos","A lista de lançamentos do período."]]]
],
"financeiro.fluxo":[
 ["Topo",[["Saldo, Resumo, Diário, Estatísticas e Demonstrativo","As cinco formas de ver o fluxo."],["Ano e mês","Escolha o ano. No Resumo e no Diário, também o mês (o Resumo aceita Ano todo)."],["Exportar (Excel)","Baixa a tela aberta em planilha."]]],
 ["Saldo",[["Mês a mês","Entradas, saídas, saldo do mês e saldo acumulado do ano."]]],
 ["Resumo",[["Saldo anterior","Clique para somar ou não o que sobrou dos meses de antes."],["Recebimentos e Pagamentos","O total do mês com o anel de % já quitado."],["Saldo e Saldo previsto","O saldo de hoje e o que fica quando tudo for recebido e pago."],["Totais do período e categorias","Quanto entrou e saiu, por plano de contas."],["Extrato","Cada lançamento e cada parcela (2/5, 3/5…), com cliente, forma e situação: Pago, A vencer ou Atrasado."]]],
 ["Diário",[["Dia a dia","Entradas, saídas e saldo de cada dia do mês. Clique no dia para ver os lançamentos dele."]]],
 ["Estatísticas",[["Médias","Média por dia e por mês, maior entrada e valor médio recebido."],["Gráficos","Entradas por forma de pagamento e por dia da semana, clientes que mais pagaram e saídas por categoria."]]],
 ["Demonstrativo",[["Resultado do ano","Entradas e saídas por categoria, mês a mês, com resultado e margem."]]]
],
"financeiro.receber":[
 ["Período",[["Botão de período","Hoje, Esta semana, Mês passado, Este mês, Próximo mês, Todo o período ou Escolha o período (De e Até, depois Aplicar)."]]],
 ["Cartões do topo (clique para filtrar)",[["Vencido, sem receber","Parcelas com data passada."],["Vence nos próximos 7 dias","Ou A vencer no período, quando há período escolhido."],["Total em aberto","Tudo que falta receber."],["Recebido","No mês, ou no período escolhido."]]],
 ["Filtros e lista",[["Em aberto, Vencidas, Próximos 30 dias (ou A vencer), Recebidas e Todas","Separam a lista."],["Buscar","Por descrição ou cliente."],["Colunas","Vencimento, descrição e categoria, cliente, forma, valor e situação."],["Mostrar mais","A lista mostra 100 por vez."],["Parcelas das OS combinadas no balcão","No fim, as parcelas criadas pela OS."]]],
 ["Botões",[["+ Conta a receber","Descrição, cliente, categoria, forma, vencimento, valor e observação."],["Clique na linha","Abre para editar ou Apagar."],["Receber","Dá baixa: a entrada vai para o caixa com a data e a forma escolhidas."]]]
],
"financeiro.pagar":[
 ["Período",[["Botão de período","Hoje, Esta semana, Mês passado, Este mês, Próximo mês, Todo o período ou Escolha o período (De e Até, depois Aplicar)."]]],
 ["Cartões do topo (clique para filtrar)",[["Vencido, sem pagar","Contas com data passada."],["Vence nos próximos 7 dias","Ou A vencer no período."],["Total em aberto","Tudo que falta pagar."],["Pago","No mês, ou no período escolhido."]]],
 ["Filtros e lista",[["Em aberto, Vencidas, Próximos 30 dias (ou A vencer), Pagas e Todas","Separam a lista."],["Buscar","Por descrição ou fornecedor."],["Colunas","Vencimento, descrição e categoria, fornecedor, forma, valor e situação."]]],
 ["Botões",[["+ Conta a pagar","Descrição, fornecedor, categoria, forma, vencimento, valor e observação."],["Clique na linha","Abre para editar ou Apagar."],["Pagar","Dá baixa: a saída vai para o caixa com a data e a forma escolhidas."]]]
],
relatorios:[
 ["Período",[["7 dias, Este mês, Mês passado, 90 dias e Este ano","Troca todos os números da página."]]],
 ["Números do topo",[["Ticket médio","Valor médio das OS entregues, com quantos carros e o total."],["Orçamentos aprovados","Em % dos orçamentos que o cliente respondeu."],["Retornos de garantia","Carros que voltaram na garantia, em % das entregas."]]],
 ["Cartões",[["Aprovação de orçamento","Aprovados (total ou em parte) com o valor, e os recusados inteiros."],["Serviços e peças que mais vendem","Os itens campeões com quantidade e valor."],["Mão de obra por mecânico","Quanto de serviço cada mecânico fez."],["Tempo em cada etapa","Quanto as OS ficam paradas em cada etapa, até a entrega."],["Nota dos clientes e Últimas avaliações","Média das notas e os comentários. Aparece com a pesquisa ligada."]]]
],
notas:[
 ["Uso deste mês",[["Barra","Notas usadas contra as incluídas no plano e o preço da nota extra."]]],
 ["Lista",[["Colunas","Número, data, OS, cliente, valor e situação (autorizada, em processamento, com erro ou cancelada)."],["Atualizar","Pergunta à prefeitura a situação da nota."],["Cancelar","Pede o motivo, com pelo menos 15 letras."]]],
 ["Como emitir",[["Na OS","Botão Emitir nota de serviço. A nota sai com a mão de obra e o CPF/CNPJ do cliente."],["Peças","Peça vendida pede nota de produto, que depende do regime: combine com o contador."],["Antes de emitir","Preencha os dados fiscais em Configurações. A EF liga a emissão junto com o certificado digital."]]]
],
config:[
 ["Como salvar",[["Sozinho","Cada campo grava quando você sai dele, e aparece \"Salvo.\""]]],
 ["Visual (logo, cores e fonte)",[["Logo","Ícone quadrado (512×512) e logo grande, de fundo transparente, para o topo do link. Enviar logo ou Limpar a logo atual."],["Fundo","Escuro ou Claro."],["Fonte dos títulos","Forte, Moderna ou Clássica."],["Cores da marca","Escolha a principal e a secundária e clique em Usar estas cores, ou Pegar da logo. Voltar às cores do tema desfaz. Avisa se a cor ficar sem contraste."],["Prévia","O link da OS aparece ao lado com as mudanças."]]],
 ["Dados da oficina",[["Campos","Nome, frase de efeito, cidade, endereço, telefone, WhatsApp (só números com DDD), Instagram (sem @) e link do Google Maps. Aparecem no link do cliente."]]],
 ["Dados fiscais",[["Campos","Razão social, CNPJ, inscrição municipal, regime, código do serviço, alíquota do ISS e descrição padrão. Confirme com o contador."]]],
 ["Textos e WhatsApp",[["Enviar pelo","WhatsApp Web (abre aba nova a cada envio) ou App do WhatsApp instalado no computador (usa a mesma janela). Vale só para este computador."],["Textos do link","Título do documento, aviso e rodapé."],["Mensagens","Orçamento, aprovado, nova aprovação, carro pronto, revisão, oferta de recusados, cobrança de parcela, pedido de avaliação, nota baixa e área do cliente."],["Palavras trocadas","{cliente}, {veiculo}, {placa}, {numero}, {total}, {link}, {data_servico} e {loja} viram os dados de cada OS."]]],
 ["Catálogos, kits e Google",[["Catálogo de serviços","Nome e preço da mão de obra. + Adicionar e Remover."],["Catálogo de peças","Abrir peças leva para a página de peças."],["Kits de serviço","Vários itens de uma vez. + Novo kit, + Item, Remover kit ou Começar com 3 exemplos."],["Avaliação no Google","Link do Perfil da Empresa. Depois da nota no link, aparece o botão Avaliar no Google."]]],
 ["Outros",[["Trazer dados do sistema antigo","Importar planilha (só o dono)."],["Sua conta","Trocar senha, Trocar de oficina e Sair."]]]
],
importar:[
 ["Passo a passo",[["1. Tipo","Clientes e veículos, Peças e produtos, Serviços, Fornecedores ou Ordens de serviço antigas."],["2. Arquivo","A planilha que o sistema antigo exporta. Se tiver mais de uma aba, escolha a aba e a linha dos títulos."],["3. Colunas","Diga qual coluna é cada informação. O que não usar fica em \"(não usar)\"."],["4. Prévia","Mostra o que entra novo, o que já existe e as linhas que ficam de fora, com o motivo."]]],
 ["Como gravar",[["Completar quem já existe","Preenche só os campos vazios de clientes e carros já cadastrados."],["Importar também os que não parecem cliente","Inclui linhas como \"orçamento\" ou \"peças compradas\"."],["Atualizar o preço dos que já existem","Para peças e serviços."],["OS entregues entram como pagas","Não mexe no caixa de hoje, só evita que OS antigas virem \"a receber\"."],["Lembrete de revisão das OS antigas","Desligado, as OS antigas não entram na lista de revisão."]]],
 ["Depois",[["Importações feitas","Lista das importações. Desfazer esta importação apaga o que entrou."],["Importar outro arquivo e Recomeçar","Começam de novo."]]]
]
};
Object.keys(D).forEach(k=>{if(P[k])P[k].d=D[k];});
window.OFAJUDA={P,G};
})();
