-- =====================================================================
-- EF Criações · Excluir de vez um cadastro que não vai seguir
-- Rode DEPOIS do 020. Pode rodar de novo sem estragar nada.
--
-- Só apaga lead, demo ou cliente já cancelado (pagante/teste: cancele antes).
-- Apaga junto tudo que é dele (serviços, agenda, caixa, OS...): não tem volta.
-- Para só tirar o link do ar e poder voltar atrás, use "Cancelar" (ef_acao_cliente).
-- =====================================================================
create or replace function public.ef_excluir_cliente(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b barbearias;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select * into b from barbearias where id = p_id for update;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  if b.situacao not in ('lead', 'demo', 'cancelado') then raise exception 'CANCELE_ANTES'; end if;
  delete from barbearias where id = p_id;
  return jsonb_build_object('id', b.id, 'nome', b.nome, 'excluido', true);
end $$;
revoke all on function public.ef_excluir_cliente(uuid) from public, anon;
grant execute on function public.ef_excluir_cliente(uuid) to authenticated;
