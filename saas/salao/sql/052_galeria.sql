-- =========================================================
-- 052 · Galeria de trabalhos prontos (app do salão)
-- Fotos de trabalhos já feitos, visíveis no link público da loja.
-- Regra do Eduardo (25/12): antes e depois fica FORA por enquanto.
-- Só aparece foto com autorização da cliente confirmada pela dona.
-- 1) galeria_trabalhos: foto, legenda, autorização e publicação.
-- 2) trava: não publica sem autorização confirmada.
-- 3) anon lê só as publicadas, com autorização, de loja ativa.
-- NÃO aplicar no banco ef-saas sem o ok do Eduardo.
-- =========================================================

create table if not exists public.galeria_trabalhos (
  id                    uuid primary key default gen_random_uuid(),
  barbearia_id          uuid not null references public.barbearias(id) on delete cascade,
  foto_url              text not null check (foto_url ~ '^https://' and char_length(foto_url) <= 400),
  legenda               text not null default '' check (char_length(legenda) <= 120),
  servico_nome          text not null default '' check (char_length(servico_nome) <= 80),
  autorizacao_confirmada boolean not null default false,   -- a dona confirma que a cliente autorizou
  autorizacao_em        timestamptz,
  publicada             boolean not null default false,
  ordem                 int not null default 0,
  criado_em             timestamptz not null default now(),
  constraint so_publica_com_autorizacao check (not publicada or autorizacao_confirmada)
);
create index if not exists galeria_loja on public.galeria_trabalhos(barbearia_id, publicada, ordem);

alter table public.galeria_trabalhos enable row level security;
revoke all on public.galeria_trabalhos from anon, authenticated;
grant select, insert, update, delete on public.galeria_trabalhos to authenticated;
grant select on public.galeria_trabalhos to anon;

-- quando a dona confirma a autorização, guarda a hora
create or replace function public._galeria_autorizacao() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.autorizacao_confirmada and (tg_op = 'INSERT' or not coalesce(old.autorizacao_confirmada, false)) then
    new.autorizacao_em := now();
  end if;
  if not new.autorizacao_confirmada then
    new.autorizacao_em := null;
  end if;
  return new;
end $$;

drop trigger if exists galeria_autorizacao on public.galeria_trabalhos;
create trigger galeria_autorizacao before insert or update on public.galeria_trabalhos
  for each row execute function public._galeria_autorizacao();

drop policy if exists "publico le galeria publicada" on public.galeria_trabalhos;
create policy "publico le galeria publicada" on public.galeria_trabalhos for select to anon, authenticated
  using (publicada and autorizacao_confirmada and barbearia_ativa(barbearia_id));
drop policy if exists "equipe gerencia galeria" on public.galeria_trabalhos;
create policy "equipe gerencia galeria" on public.galeria_trabalhos for all to authenticated
  using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
