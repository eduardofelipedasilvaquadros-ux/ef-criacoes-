# Fluxo padrão: cliente novo no ar em menos de 5 minutos

Regra de ouro: **todo cliente nasce da base do nicho**. Muda só nome, logo e cores.
Nada de código, nada de painel do Supabase. Tudo acontece em `saas/barbearia/ef/` (área da EF).

## 1. Prospect (venda) · ~1 minuto
1. Área da EF › **+ Demo para prospect**.
2. Nicho, nome do negócio, WhatsApp do dono e a logo (arrastar, clicar ou **colar um print do Instagram com Ctrl+V**).
   Sem logo? Deixe em branco: sai um monograma com as iniciais.
   O sistema **tira sozinho o que não é logo**: fundo liso ou em degradê (quadrado cinza do print, fundo branco do JPG),
   a moldura da tela do app e os pedacinhos cortados na borda; se a logo é redonda, recorta em círculo.
   Sobrou algo? **Ajustar logo**: recortar com zoom, tocar em cima do que sobrou para apagar, ou usar a original.
3. **Gerar demo e mensagem**. Sai:
   - o link da demonstração com a marca dele (`demo/?demo=slug`): celular do cliente e painel lado a lado,
     com dados de exemplo e tempo real (agendou no celular, aparece no painel na hora);
   - a mensagem pronta. Toque em **Enviar no WhatsApp**.
4. Ele entra na lista como **Demo**. Quando abrir a demonstração, aparece em “O que precisa de você › Abriu a demonstração”
   com o botão **Chamar agora**.

## 2. Fechou · ~2 minutos
- Veio da demo: na lista, **⋯ › Virou cliente (teste grátis 30 dias)**. A logo, as cores e os dados já estão lá.
  Depois **⋯ › Gerar convite do dono** e mande a mensagem.
- Cliente direto: **+ Cliente novo** com nicho, nome, WhatsApp, logo e (em “Mais opções”) o e-mail do dono.
  O assistente faz sozinho, com o tempo de cada passo na tela:
  1. cadastro com a base do nicho (serviços, preços, horários, textos e módulos padrão);
  2. visual pela logo: recorta, gera o ícone 512×512, a capa para fundo escuro e para fundo claro,
     escolhe o tema mais parecido e ajusta as cores até ficarem legíveis;
  3. acesso do dono: cria a conta e gera o link para ele criar a senha (função `ef-convite`);
  4. mensagem de boas-vindas com link do cliente, link do painel e acesso.
  Você só confere e aperta **Enviar no WhatsApp**. O cronômetro para aí e o tempo fica salvo no cliente.

## 3. Ajuste fino (só se precisar) · 0 a 3 minutos
**Ficha** do cliente (painel › Configurações, com prévia do celular ao vivo): preços, equipe, horários, textos.
Se o dono quiser trocar a logo depois: **Logo única: monta tudo sozinho** refaz ícone, capa e cores com um arquivo
(abre a mesma tela de ajuste, com prévia, antes de salvar).

Link que não vai seguir: **Mais ações › Cancelar link (não vai seguir)**. O link para de abrir e o cadastro sai de “Todos”
(fica no filtro Cancelado, dá para reativar). Duplicado ou teste: **Mais ações › Excluir de vez** (só lead, demo ou cancelado).
O assistente avisa quando o nome já existe na lista.
Pode deixar o próprio dono fazer isso no painel dele.

## 4. Gestão do dia a dia (área da EF)
- **Topo:** receita mensal, clientes em teste, funil, atrasados, **tempo médio por cadastro (meta 5:00)** e quantos estão usando.
- **O que precisa de você:** pagamento vencido (Cobrar · Pagou +30 dias · Suspender), teste acabando
  (Chamar para fechar · Virou pagante · +7 dias), demo aberta, demo sem retorno, cliente sem dono com acesso
  e cliente parado. Cada um com a mensagem de WhatsApp pronta.
- **Lista:** filtro por situação (Lead, Demo, Teste, Pagante, Suspenso, Cancelado), nicho e busca.
  Ações em **⋯**: copiar links, demo, convite, pagou (+30 ou +365 dias), estender teste, mudar mensalidade, suspender, reativar, cancelar.
- Suspender ou cancelar para o link e o painel do cliente na hora. Lead e demo ainda não têm link público.
- Tudo em tempo real: cadastro, agendamento ou OS novos atualizam a tela sozinhos.

## Onde mudar o padrão
`saas/barbearia/modelos.js`: serviços, produtos, horários, tema, mensalidade, dias de teste e os textos das
mensagens (boas-vindas e demo). Mudou ali, vale para os próximos clientes.

## Modo treino (sem banco)
`saas/barbearia/ef/?demo=ef` abre a área da EF com clientes de exemplo, tudo guardado só no navegador.
Serve para treinar o fluxo e para gerar demonstrações antes de o Supabase estar no ar
(nesse caso o link da demo é longo porque leva a logo dentro dele).

Link só do celular do cliente (o barbeiro vê o app de agendamento como o cliente dele vê, em tela cheia): aparece logo depois de gerar a demo, com Copiar e WhatsApp, e em **Mais ações › Mandar o celular do cliente no WhatsApp**. É o link da demo com `&tela=cliente`.

## Produtos no app do cliente (barbearia)

- No cadastro, marque **Vende produtos**: o app do cliente ganha o botão **Produtos** (catálogo com foto e preço). Na demo já vem marcado; em cliente novo, desmarcado.
- Já dá para pôr nome, preço e foto ali mesmo. Depois, o dono cuida de tudo no painel, tela **Produtos**: adicionar, trocar foto/preço/descrição, marcar **Esgotado** ou **Só no caixa** (bebidas), remover. Muda no app na hora.
- Carrinho: o cliente adiciona produtos e agenda o horário; o total (serviço + produtos) aparece antes de confirmar. O banco confere o preço de cada produto pela ficha.
- No painel, o agendamento mostra "Separar: 2x Pomada…" e o **Cobrar** já leva serviço + produtos para a comanda.
- Para ligar num cliente que já existe: Ficha › Somente Fenrir Digital › Módulos › "Vende produtos", ou o botão na tela Produtos.
- Precisa do SQL `barbearia/sql/022_produtos_app.sql` rodado uma vez no Supabase.
