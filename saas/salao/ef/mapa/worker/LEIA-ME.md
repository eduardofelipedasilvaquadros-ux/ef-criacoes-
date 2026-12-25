# Worker do Mapa da Empresa (roda no PC da EF)

Faz a ponte entre a tela do SaaS (Mapa, no link) e o painel local do PC.
A tela grava um pedido na fila (`mapa_fila`). O worker pega o pedido, executa no painel
local (`localhost:4000`) e grava o resultado de volta, para a tela mostrar a resposta.

## Instalação (uma vez)
1. Aplique `saas/barbearia/sql/046_mapa_fila.sql` no Supabase (SQL Editor do ef-saas).
2. Copie `worker-saas.cjs` para `C:\Users\natal\EF-Vendas\equipe-ia\painel\`.
3. Crie `C:\Users\natal\EF-Vendas\equipe-ia\painel\worker-saas.env` com:
   ```
   SUPABASE_URL=https://tjvotfcozlxdnaathxfd.supabase.co
   SUPABASE_SERVICE_KEY=<chave service_role do projeto ef-saas>
   ```
   A chave fica só nesse arquivo, no PC. Nunca vai para o repositório nem para o navegador.
4. Dê duplo clique em `INICIAR-WORKER.cmd` na pasta do painel. Para iniciar junto com o painel, use a mesma tarefa do Windows que liga o painel.

## O que ele faz
- A cada 3 s: pega os pedidos pendentes e executa (pedir à equipe, rodar rotina, envio automático, QR etc.).
- A cada 20 s: publica a foto do painel (agentes, rotinas, envio, pedidos) em `mapa_pc_estado`.
