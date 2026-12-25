-- =====================================================================
-- 033 · E-mail e celular de contato do barbeiro (Configurações do painel)
-- Rode no SQL Editor de produção, uma vez. Idempotente.
--
-- A coluna barbearias.contato é da EF (sql/020 tirou o direito de update do
-- dono). Esta função deixa o DONO da loja gravar só os dois campos do
-- barbeiro: email e whatsapp (celular) dentro de contato. Os outros campos
-- de contato, da EF, não mudam.
-- O e-mail é usado como contato do aviso no celular (push-agendamento).
-- =====================================================================

create or replace function public.barbeiro_salvar_contato(p_barbearia uuid, p_email text, p_celular text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_fone  text := regexp_replace(coalesce(p_celular, ''), '\D', '', 'g');
begin
  if not e_dono(p_barbearia) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDO';
  end if;
  if v_fone <> '' and length(v_fone) not between 10 and 13 then
    raise exception 'CELULAR_INVALIDO';
  end if;
  update barbearias
     set contato = coalesce(contato, '{}'::jsonb) || jsonb_build_object('email', v_email, 'whatsapp', v_fone)
   where id = p_barbearia;
end $$;

revoke all on function public.barbeiro_salvar_contato(uuid, text, text) from public;
grant execute on function public.barbeiro_salvar_contato(uuid, text, text) to authenticated;
