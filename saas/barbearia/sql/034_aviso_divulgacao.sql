-- =====================================================================
-- 034 · Aviso diário "Divulgação de hoje pronta" no celular do barbeiro
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez (idempotente).
-- Antes: a função push-divulgacao precisa estar publicada (ver PUSH-CELULAR.md),
-- com as mesmas chaves VAPID da push-agendamento.
--
-- Como funciona:
--  1. Cada barbearia liga (ou não) o aviso e escolhe a hora em Configurações.
--     Padrão: desligado, às 8h.
--  2. Um job do pg_cron chama a função push-divulgacao de hora em hora.
--  3. A função avisa só quem tem o aviso ligado, na hora certa, em dia de
--     funcionamento, e só uma vez por dia (aviso_divulgacao_em).
-- =====================================================================

alter table public.barbearias add column if not exists aviso_divulgacao jsonb not null default '{"ativo": false, "hora": 8}'::jsonb;
alter table public.barbearias add column if not exists aviso_divulgacao_em date;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- recria o job sempre do mesmo jeito (pode rodar de novo sem duplicar)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'ef-aviso-divulgacao') then
    perform cron.unschedule('ef-aviso-divulgacao');
  end if;
end $$;

select cron.schedule(
  'ef-aviso-divulgacao',
  '0 * * * *',
  $job$
    select net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/push-divulgacao',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := '{}'::jsonb
    );
  $job$
);
