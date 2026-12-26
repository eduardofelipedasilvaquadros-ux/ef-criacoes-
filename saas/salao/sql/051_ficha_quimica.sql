-- =========================================================
-- 051 · Ficha da cliente: alergias e histórico de química (app do salão)
-- Só a equipe da loja vê e escreve. O cliente final não lê esta ficha.
-- 1) clientes.alergias: texto livre (ex.: "fenilenodiamina").
-- 2) cliente_quimica: cada coloração, alisamento, descoloração ou permanente feito.
--    Guarda produto, tom, tempo de pausa, teste de mecha e observação.
-- NÃO aplicar no banco ef-saas sem o ok do Eduardo.
-- =========================================================

alter table public.clientes add column if not exists alergias text not null default ''
  check (char_length(alergias) <= 300);

create table if not exists public.cliente_quimica (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  cliente_id     uuid not null references public.clientes(id) on delete cascade,
  data           date not null default current_date,
  tipo           text not null check (tipo in ('coloracao', 'alisamento', 'descoloracao', 'permanente', 'outro')),
  produto        text not null default '' check (char_length(produto) <= 80),
  tom            text not null default '' check (char_length(tom) <= 20),
  tempo_pausa_min int check (tempo_pausa_min is null or tempo_pausa_min between 0 and 240),
  teste_mecha    text not null default 'nao' check (teste_mecha in ('nao', 'ok', 'reacao')),
  observacao     text not null default '' check (char_length(observacao) <= 300),
  barbeiro_id    text,
  criado_em      timestamptz not null default now(),
  criado_por     uuid default auth.uid()
);
create index if not exists cliente_quimica_ficha on public.cliente_quimica(barbearia_id, cliente_id, data desc);

-- a cliente tem que ser da mesma loja do registro
create or replace function public._quimica_mesma_loja() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from clientes c where c.id = new.cliente_id and c.barbearia_id = new.barbearia_id) then
    raise exception 'CLIENTE_DE_OUTRA_LOJA';
  end if;
  return new;
end $$;

drop trigger if exists cliente_quimica_loja on public.cliente_quimica;
create trigger cliente_quimica_loja before insert or update on public.cliente_quimica
  for each row execute function public._quimica_mesma_loja();

alter table public.cliente_quimica enable row level security;
revoke all on public.cliente_quimica from anon;
grant select, insert, update, delete on public.cliente_quimica to authenticated;

drop policy if exists "equipe le ficha de quimica" on public.cliente_quimica;
create policy "equipe le ficha de quimica" on public.cliente_quimica for select to authenticated
  using (e_membro(barbearia_id));
drop policy if exists "equipe registra quimica" on public.cliente_quimica;
create policy "equipe registra quimica" on public.cliente_quimica for insert to authenticated
  with check (e_membro(barbearia_id));
drop policy if exists "equipe corrige quimica" on public.cliente_quimica;
create policy "equipe corrige quimica" on public.cliente_quimica for update to authenticated
  using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
drop policy if exists "dono apaga quimica" on public.cliente_quimica;
create policy "dono apaga quimica" on public.cliente_quimica for delete to authenticated
  using (e_dono(barbearia_id));
