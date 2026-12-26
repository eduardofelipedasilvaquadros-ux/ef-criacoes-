# WhatsApp automático (plano Com WhatsApp, R$ 109,90)

Dois planos para a barbearia:

| Plano | Mensalidade | O que tem |
|---|---|---|
| Básico | R$ 69,00 | Tudo o que já existe: lembrete pelo WhatsApp do dono (um toque por cliente, link wa.me), lembrete no celular do cliente (push), link para confirmar/remarcar/cancelar. |
| Com WhatsApp | R$ 109,90 | Tudo do Básico + mensagens automáticas no WhatsApp do cliente: confirmação ao agendar, lembrete antes do horário (1 a 24 h, padrão 3 h) e aviso quando a barbearia cancela. |

O cliente só recebe se marcar “Quero receber a confirmação e o lembrete no WhatsApp” ao agendar pelo link (caixinha desmarcada, guarda a data do aceite).

## Como funciona

- Sai de **um número só, da Fenrir Digital**, com o nome da barbearia dentro da mensagem e um botão que abre o link do horário (confirmar, remarcar, cancelar).
- Banco (`sql/044_whatsapp_automatico.sql`): coluna `barbearias.plano_ef` (`basico`/`whatsapp`, só a EF muda), fila `wpp_envios`, gatilho nos agendamentos, lembretes a cada 10 min (pg_cron `ef-wpp`).
- Função `supabase/functions/wpp-enviar`: pega a fila e manda os modelos aprovados pela Meta. Com `WPP_MODO` diferente de `real`, **não manda nada** (só marca como teste).
- Cliente: `whatsapp-cliente.js` + 2 linhas no `index.html`.
- Painel: `painel/whatsapp.js` (cartão em Configurações, só no plano Com WhatsApp).
- Fenrir Clientes: `ef/ef.js` mostra o plano e as mensagens do mês na ficha, e tem “Ligar o WhatsApp automático” / “Voltar para o plano Básico” em Cobrança (pergunta se muda a mensalidade junto).

## Custo (tabela da Meta para o Brasil, mensagem de utilidade)

R$ 0,035 por mensagem entregue (impostos podem ser somados). Média de ~2 mensagens por horário (confirmação + lembrete):

| Horários no mês | Mensagens | Custo |
|---|---|---|
| 300 | 600 | ~R$ 21 |
| 600 | 1.200 | ~R$ 42 |
| 1.200 | 2.400 | ~R$ 84 |

A diferença entre os planos é R$ 40,90. Sugestão: franquia de 1.000 mensagens por mês no plano; acima disso, cobrar à parte. O lembrete não sai se o cliente agendou já dentro da janela; o cancelamento só sai quando a barbearia cancela.

## Modelos para aprovar na Meta (categoria Utilidade, português do Brasil)

Botão de URL dinâmica em todos: `https://eduardofelipedasilvaquadros-ux.github.io/ef-criacoes-/saas/barbearia/{{1}}` (o sistema completa com `?b=loja&c=código`).

**ef_confirmacao_horario**
> Olá, {{1}}! Seu horário na {{2}} está confirmado para {{3}} às {{4}}. {{5}}. Se precisar remarcar ou cancelar, use o botão abaixo.
Botão: “Ver meu horário”

**ef_lembrete_horario**
> Olá, {{1}}! Lembrete: seu horário na {{2}} é {{3}} às {{4}}. {{5}}. Até já! Se não puder ir, avise pelo botão abaixo.
Botão: “Confirmar ou remarcar”

**ef_horario_cancelado**
> Olá, {{1}}. A {{2}} precisou cancelar seu horário de {{3}} às {{4}}. Toque no botão para escolher outro horário.
Botão: “Escolher outro horário”

Exemplos para a Meta: {{1}} Maria, {{2}} Barbearia do Zé, {{3}} amanhã, {{4}} 10:00, {{5}} Corte com Pedro.

## O que só o Eduardo faz na Meta

1. **Portfólio empresarial** (business.facebook.com): CNPJ, endereço, site e e-mail da Fenrir Digital.
2. **App de desenvolvedor** (developers.facebook.com) com o produto WhatsApp: cria a conta do WhatsApp Business.
3. **Número**: um chip que **não** esteja em uso no WhatsApp, recebe código por SMS ou ligação. Nome de exibição “Fenrir Digital” (passa por aprovação).
4. **Verificação da empresa**: documento do CNPJ, comprovante de endereço ou telefone, domínio.
5. **Forma de pagamento** em Faturamento (cobrança em reais).
6. **Enviar os 3 modelos** acima para aprovação.
7. **Usuário do sistema** com token permanente e permissão `whatsapp_business_messaging`.
8. Gravar como segredos no Supabase (ele mesmo, nunca no chat): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, opcional `WHATSAPP_API_VERSION` (padrão v25.0) e, por último, `WPP_MODO=real`.

## Como colocar no ar (com o sim do Eduardo)

1. Rodar `sql/044_whatsapp_automatico.sql` no banco (cria a fila, o gatilho e o cron; todas as barbearias começam no Básico).
2. Publicar a função: `supabase functions deploy wpp-enviar --no-verify-jwt` (sem segredos = modo teste, nada sai).
3. Publicar o site: `whatsapp-cliente.js`, `index.html`, `painel/whatsapp.js`, `painel/painel.js`, `painel/index.html`, `ef/ef.js`.
4. Ligar uma barbearia de teste em Fenrir Clientes, agendar com o próprio celular, conferir no painel que aparece “Teste (não saiu)”.
5. Com a Meta pronta e os modelos aprovados: gravar os segredos e `WPP_MODO=real`.

Para desligar tudo de uma vez: `WPP_MODO=simulado` (ou apagar o segredo).
