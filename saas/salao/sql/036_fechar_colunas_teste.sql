-- 036_fechar_colunas_teste.sql (Supabase ef-saas). Idempotente.
-- Passo 2 de 2: RODAR SOMENTE DEPOIS que a PR 82 estiver mesclada e publicada no gh-pages.
-- Até lá, o painel antigo ainda lê a tabela inteira (select *), e este passo quebraria esse painel.
-- Fecha para o dono a leitura direta das colunas de teste/cobrança da EF. Só a EF (e_admin_ef) continua lendo.
revoke select (situacao, vencimento, mensalidade, contato, onboarding, ultimo_contato, demo_visto_em, demo_visitas)
  on public.barbearias from anon, authenticated;
