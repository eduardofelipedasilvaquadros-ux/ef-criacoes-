-- 035_loja_painel_sem_teste.sql (Supabase ef-saas). Idempotente.
-- O dono da barbearia não pode ver nem ler a situação do teste grátis, o vencimento,
-- a mensalidade nem os dados de contato/cobrança da EF. Só a EF (e_admin_ef) vê.
-- Antes: o painel lia a linha inteira da tabela barbearias (select *), e o dono recebia tudo.
-- Agora: o painel carrega a loja pela função loja_do_painel, que tira esses campos para o dono.

create or replace function public.loja_do_painel(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b barbearias; v jsonb;
begin
  if not (e_membro(p_id) or e_admin_ef()) then raise exception 'SEM_PERMISSAO'; end if;
  select * into b from barbearias where id = p_id;
  if not found then return null; end if;
  v := to_jsonb(b);
  if not e_admin_ef() then
    v := v - 'situacao' - 'vencimento' - 'mensalidade' - 'contato' - 'onboarding'
           - 'ultimo_contato' - 'demo_visto_em' - 'demo_visitas';
  end if;
  return v;
end $$;

revoke execute on function public.loja_do_painel(uuid) from public, anon;
grant execute on function public.loja_do_painel(uuid) to authenticated;

-- Quem entra como dono não consegue mais ler essas colunas direto na tabela (nem por API).
revoke select (situacao, vencimento, mensalidade, contato, onboarding, ultimo_contato, demo_visto_em, demo_visitas)
  on public.barbearias from anon, authenticated;
