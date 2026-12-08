# Sinal por Pix para agendar

Opção do barbeiro em **Painel › Configurações › Sinal por Pix para agendar**.
Liga e desliga para todos os clientes que agendam pelo link. No balcão nunca pede sinal.

## Como funciona hoje (confirmação manual, custo zero)

1. O barbeiro marca **Pedir sinal para agendar pelo link**, escolhe o tipo da chave Pix, digita a chave,
   o nome do titular, a cidade, o valor (fixo em R$ ou % do serviço) e o prazo para pagar (10 min a 2 h).
   O botão **Testar o Pix (R$ 1,00)** gera um QR para ele conferir se o nome e a conta estão certos.
2. O cliente escolhe o horário. Antes de confirmar, aparece "Sinal de R$ X por Pix".
3. Ao confirmar, o agendamento nasce como **Aguardando sinal** e o horário fica segurado até o prazo.
   O app mostra o **Pix copia e cola** (botão Copiar) e o **QR Code**, gerados no próprio navegador
   (BR Code estático do Banco Central, sem API paga). O dinheiro cai direto na conta do barbeiro.
4. O cliente toca **Já paguei**: o horário fica segurado até o barbeiro conferir. Ele pode mandar o
   comprovante pelo WhatsApp da barbearia (botão pronto).
5. No painel, em **Início › Sinais por Pix para conferir** (em tempo real, com bipe), o barbeiro vê o
   valor e o código do Pix (ex.: `SINALDC2325A5` no extrato) e toca:
   - **Pix chegou: confirmar** → o horário vira Agendado, o valor entra no caixa como **Sinal (Pix)** e
     abre a mensagem pronta para avisar o cliente no WhatsApp.
   - **Não chegou** → cancela e o horário volta para a agenda (mensagem pronta para avisar o cliente).
6. Sem pagamento e sem "Já paguei" até o prazo, o horário volta sozinho para a agenda.
   Se o Pix cair depois, o barbeiro toca **Pix chegou depois** e o horário volta (se ainda estiver livre).
7. Na hora de cobrar, a comanda já mostra **Sinal já pago (Pix) − R$ X** e cobra só o resto.

Regras: serviço com preço zero (ou coberto pela assinatura) não pede sinal; no máximo 2 horários
esperando sinal por WhatsApp; o cliente pode cancelar enquanto espera.

Banco: `sql/023_sinal_pix.sql` (rodar no SQL Editor depois do 022). Código: `pix.js` (gerador do
Pix), `sinal.js` (app do cliente), `painel/sinal.js` (painel).

## Avaliação: confirmação automática do Pix (não implementado)

Para o sistema saber sozinho que o Pix chegou, o QR precisa ser **dinâmico** (uma cobrança por
agendamento criada na API de um banco/gateway) e o banco avisa por **webhook**.

Como ficaria:
- Edge Function `pix-cobranca`: ao confirmar o agendamento, cria a cobrança (valor + vencimento = prazo)
  e devolve o copia e cola/QR.
- Edge Function `pix-webhook`: recebe o aviso de pagamento, confere a assinatura do gateway e roda a
  mesma regra de `confirmar_sinal` (horário confirmado + lançamento no caixa). O botão "Já paguei" some.
- Credenciais: cada barbearia teria a própria conta no gateway (o dinheiro cai para ela) e a chave de API
  guardada no banco como a chave da Notaas da oficina, ou a EF abre **subcontas** no Asaas para cada
  cliente (o Asaas tem subconta e split).

Custos publicados (conferidos em 12/2026, podem mudar):

| Gateway | Taxa por Pix recebido | Observação |
|---|---|---|
| AbacatePay | R$ 0,80 fixo | API e webhook de confirmação |
| Asaas | R$ 1,99 fixo (R$ 0,99 nos 3 primeiros meses) | sem mensalidade; tem subcontas |
| Efí (Gerencianet) | 1,19% | 30 Pix grátis/mês, mas não vale para cobranças pela API |
| Mercado Pago, PagBank | não publicado na página pública | |

Num sinal de R$ 10, a taxa fica entre R$ 0,12 (Efí) e R$ 1,99 (Asaas). Sem contar o trabalho de abrir
conta/subconta e configurar a chave de API para cada barbearia.

**Recomendação:** começar com a confirmação manual (custo zero, já pronta). Se algum cliente pedir
automação, oferecer como adicional pago (ex.: R$ 9,90/mês + taxa do gateway) usando subcontas Asaas
ou AbacatePay.

Fontes: [AbacatePay – comparativo de plataformas Pix](https://www.abacatepay.com/blog/melhores-plataformas-para-receber-pix),
[Asaas – preços e taxas](https://www.asaas.com:443/precos-e-taxas).
