-- =====================================================================
-- 027 · Aviso no celular do barbeiro quando entra agendamento pelo link
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez), depois do 026.
-- Antes do uso, publique a função push-agendamento e ponha as chaves
-- (ver saas/barbearia/PUSH-CELULAR.md).
--
-- Como funciona:
--  1. Cliente agenda pelo link: entra uma linha em agendamentos (origem 'app').
--  2. Este gatilho avisa a função push-agendamento (só depois do commit).
--  3. A função manda uma notificação para cada aparelho do dono que
--     ativou o aviso (tabela push_inscricoes).
-- O celular do barbeiro toca mesmo com o painel fechado (iPhone: painel
-- instalado na Tela de Início, iOS 16.4 ou mais novo).
-- =====================================================================

create extension if not exists pg_net;

create table if not exists public.push_inscricoes (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  aparelho     text not null default '',
  criado_em    timestamptz not null default now()
);

alter table public.push_inscricoes enable row level security;

drop policy if exists "dono ve os proprios avisos" on public.push_inscricoes;
create policy "dono ve os proprios avisos" on public.push_inscricoes
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "dono ativa aviso do celular" on public.push_inscricoes;
create policy "dono ativa aviso do celular" on public.push_inscricoes
  for insert to authenticated with check (user_id = auth.uid() and e_dono(barbearia_id));

drop policy if exists "dono atualiza o proprio aviso" on public.push_inscricoes;
create policy "dono atualiza o proprio aviso" on public.push_inscricoes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and e_dono(barbearia_id));

drop policy if exists "dono desativa o proprio aviso" on public.push_inscricoes;
create policy "dono desativa o proprio aviso" on public.push_inscricoes
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.push_inscricoes to authenticated;

-- Gatilho: a cada agendamento novo vindo do link do cliente, chama a função.
-- A URL é a do projeto (a mesma de config.js). A função confere o id no banco.
create or replace function public.agendamento_avisa_celular() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.origem = 'app' then
    perform net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/push-agendamento',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := jsonb_build_object('agendamento_id', new.id)
    );
  end if;
  return new;
end $$;

drop trigger if exists agendamento_celular on public.agendamentos;
create trigger agendamento_celular after insert on public.agendamentos
  for each row execute function public.agendamento_avisa_celular();
