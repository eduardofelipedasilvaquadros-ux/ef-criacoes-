-- ofi_019: contas a receber e a pagar (aba do Financeiro)
-- Uma linha por parcela. Ao receber/pagar, o painel lança no caixa (movimentos) e guarda o id aqui.
-- ref_externa: chave da linha no sistema antigo (reenviar a planilha não duplica).
create table if not exists public.ofi_contas (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  tipo         text not null check (tipo in ('receber','pagar')),
  descricao    text not null check (char_length(descricao) between 1 and 300),
  entidade     text not null default '' check (char_length(entidade) <= 150),
  categoria    text not null default '' check (char_length(categoria) <= 80),
  forma        text not null default '' check (char_length(forma) <= 30),
  vencimento   date not null,
  valor        numeric(12,2) not null check (valor > 0),
  pago_em      date,
  movimento_id uuid references public.movimentos(id) on delete set null,
  obs          text not null default '' check (char_length(obs) <= 500),
  ref_externa  text,
  criado_em    timestamptz not null default now()
);
create index if not exists ofi_contas_loja on public.ofi_contas(barbearia_id, tipo, vencimento);
create unique index if not exists ofi_contas_ref on public.ofi_contas(barbearia_id, ref_externa) where ref_externa is not null;
alter table public.ofi_contas enable row level security;
drop policy if exists "membro le" on public.ofi_contas;
create policy "membro le" on public.ofi_contas for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro cria" on public.ofi_contas;
create policy "membro cria" on public.ofi_contas for insert to authenticated with check (e_membro(barbearia_id));
drop policy if exists "membro altera" on public.ofi_contas;
create policy "membro altera" on public.ofi_contas for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
drop policy if exists "dono apaga" on public.ofi_contas;
create policy "dono apaga" on public.ofi_contas for delete to authenticated using (e_dono(barbearia_id));
revoke all on public.ofi_contas from anon;
grant select, insert, update, delete on public.ofi_contas to authenticated;
