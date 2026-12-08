# Colocar o SaaS no ar (barbearia + oficina)

Ordem para sair do zero até o primeiro cliente usando. O que é conta ou chave do Eduardo está marcado com **(Eduardo)**.

## 1. Banco e login: Supabase (grátis no início)
1. **(Eduardo)** Criar conta em supabase.com e um projeto (região São Paulo). Guardar a senha do banco.
2. SQL Editor, nesta ordem: `barbearia/sql/001_estrutura.sql`, `barbearia/sql/002_logos.sql`,
   `oficina/sql/010_oficina.sql`, `barbearia/sql/020_gestao_ef.sql` (funil e gestão dos clientes), `barbearia/sql/021_excluir_cliente.sql` (botão Excluir de vez), `barbearia/sql/022_produtos_app.sql` (botão Produtos e carrinho no app do cliente), `barbearia/sql/023_sinal_pix.sql` (sinal por Pix para agendar)
   (e `barbearia/sql/003_cliente_exemplo.sql` só se quiser a Staizak de teste).
3. Authentication: desligar "Allow new users to sign up"; em URL Configuration colocar o endereço
   do painel da barbearia e do painel da oficina.
4. **(Eduardo)** Convidar o próprio e-mail (Users › Invite), criar a senha pelo link e rodar
   `insert into ef_admins (user_id) select id from auth.users where email = 'SEU_EMAIL';`
5. Copiar a URL do projeto e a chave **pública** (`sb_publishable_...`) para `barbearia/config.js`.
   Ali também vai `EF_WHATSAPP` (seu número, para o botão “Quero no meu negócio” das demonstrações).
6. Publicar a função de convite do dono (sem ela, o convite volta a ser pelo painel do Supabase):
   `supabase functions deploy ef-convite` a partir da pasta `barbearia/` (código em `barbearia/supabase/functions/ef-convite`).

Fluxo de cadastro de cliente novo (menos de 5 min): `FLUXO-NOVO-CLIENTE.md`.

## 2. Hospedagem das telas
- **Agora (R$ 0):** GitHub Pages, que já publica este repositório. Endereços:
  `.../ef-criacoes-/saas/barbearia/?b=slug`, `.../saas/barbearia/painel/`, `.../saas/oficina/painel/`, `.../saas/barbearia/ef/`.
- **Depois (domínio próprio, ~R$ 40/ano):** **(Eduardo)** registrar o domínio (registro.br) e importar o repositório
  na Vercel (plano grátis). Apontar `*.dominio.com.br` para a Vercel e preencher `DOMINIO_BASE` em `config.js`:
  cada barbearia ganha `nome.dominio.com.br`.

## 3. Nota fiscal das oficinas: Notaas
1. **(Eduardo)** Conta em platform.notaas.com.br (plano Free para testar; Dev R$ 99/mês com 500 notas quando passar de 20).
2. Publicar a função `nota-fiscal` (ver `oficina/README.md`, passo 2).
3. Por oficina: **(dono da oficina)** certificado digital A1 (.pfx + senha) e inscrição municipal.
   A EF cria o projeto do CNPJ na Notaas, envia o certificado, copia a chave e grava na ficha da oficina.
4. Primeiras notas em homologação (teste); quando sair certo, mudar o projeto para produção na Notaas.

## 4. Cobrança da mensalidade: Asaas
1. **(Eduardo)** Conta PJ no Asaas, cadastrar cada cliente com assinatura mensal (R$ 49,90 barbearia, R$ 79,90 oficina).
2. Excedente de notas: a lista da EF mostra o total do mês para somar na próxima cobrança.
3. Inadimplente: na ficha, Situação › Desativada (painel e links param na hora). Automatizar isso pelo
   webhook do Asaas é o próximo passo, quando houver chave de API.

## 5. Conferência antes do primeiro cliente
- Criar uma barbearia e uma oficina de teste pela área da EF, agendar pelo link, abrir uma OS, aprovar pelo link
  no celular, receber, emitir nota em homologação.
