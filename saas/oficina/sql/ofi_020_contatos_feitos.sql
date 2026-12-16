-- ofi_020: caixa "Importante" do painel
-- Contatos que a oficina marcou como feitos ("Falei"). O item só sai da lista depois desse check.
-- chave: o que foi feito, ex. "pronto:<os_id>", "orc:<os_id>:<enviado_em>", "cob:<cliente>".
create table if not exists public.ofi_contatos_feitos (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  chave        text not null check (char_length(chave) between 1 and 200),
  feito_em     timestamptz not null default now(),
  feito_por    uuid default auth.uid(),
  unique (barbearia_id, chave)
);
alter table public.ofi_contatos_feitos enable row level security;
drop policy if exists "membro le" on public.ofi_contatos_feitos;
create policy "membro le" on public.ofi_contatos_feitos for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro cria" on public.ofi_contatos_feitos;
create policy "membro cria" on public.ofi_contatos_feitos for insert to authenticated with check (e_membro(barbearia_id));
drop policy if exists "membro altera" on public.ofi_contatos_feitos;
create policy "membro altera" on public.ofi_contatos_feitos for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
drop policy if exists "membro apaga" on public.ofi_contatos_feitos;
create policy "membro apaga" on public.ofi_contatos_feitos for delete to authenticated using (e_membro(barbearia_id));
revoke all on public.ofi_contatos_feitos from anon;
grant select, insert, update, delete on public.ofi_contatos_feitos to authenticated;
