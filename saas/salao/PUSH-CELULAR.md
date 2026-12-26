# Aviso no celular do barbeiro (novo agendamento)

Quando o cliente agenda pelo link, o celular do barbeiro toca mesmo com o painel fechado.
Usa Web Push (padrão aberto). Sem API paga e sem custo por aviso.

## O que o barbeiro faz (uma vez por celular)

1. Abre o painel no Safari e toca em **Compartilhar › Adicionar à Tela de Início** (iPhone exige isso).
2. Abre o painel pelo ícone que apareceu na tela.
3. Entra com o e-mail e a senha (o login fica separado do Safari).
4. Vai em **Configurações › Aviso no celular** e toca em **Ativar neste aparelho**. Confirma a permissão de notificações.

Precisa de iPhone com iOS 16.4 ou mais novo. No Android funciona no Chrome, sem instalar nada.

## O que a EF faz (uma vez, no Supabase)

1. Gerar as chaves: no PC, `npx web-push generate-vapid-keys`.
2. Pôr a chave **pública** em `saas/barbearia/config.js` (`VAPID_PUBLIC_KEY`).
3. No Supabase, em Edge Functions › Secrets, criar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e
   `VAPID_SUBJECT` (um endereço `mailto:` seu, ex.: `mailto:contato@seudominio.com.br`).
   A chave privada nunca vai para o repositório nem para o chat.
4. Rodar `saas/barbearia/sql/027_aviso_celular.sql` no SQL Editor.
5. Publicar a função: `supabase functions deploy push-agendamento --no-verify-jwt`
   (a partir da pasta `saas/barbearia/`).

Sem o passo 2 e 3, o cartão mostra "ainda não foi ligado" e nada quebra.

## Limites conhecidos

- Só avisa agendamento que entra pelo link do cliente (origem `app`). Agendamento feito no balcão não avisa.
- No iPhone, o aviso só chega com o painel instalado na Tela de Início.
- Se o barbeiro apagar o aviso no aparelho, a inscrição é removida sozinha no próximo envio.
- O som do aviso é o do próprio celular (configurável em Ajustes › Notificações).

## Aviso diário de divulgação (todo dia, de manhã)

Opcional por barbearia: em **Configurações › Aviso de divulgação** o dono liga o aviso e escolhe a hora (6h a 11h, padrão 8h).
Nos dias de funcionamento, na hora escolhida, o celular recebe “Divulgação de hoje pronta”. Um toque abre a tela Divulgação.
A arte continua sendo montada no navegador, quando o barbeiro abre a tela. O aviso só chega aos aparelhos que ativaram o aviso.

Para a EF ligar (uma vez, além dos passos acima):
1. Rodar `saas/barbearia/sql/034_aviso_divulgacao.sql` no SQL Editor (cria as colunas e o job do pg_cron de hora em hora). Pode rodar mais de uma vez.
2. Publicar a função: `supabase functions deploy push-divulgacao --no-verify-jwt` (a partir da pasta `saas/barbearia/`). Usa as mesmas chaves VAPID.

O horário é o de São Paulo (UTC-3, sem horário de verão). O aviso sai uma vez por dia por barbearia.
