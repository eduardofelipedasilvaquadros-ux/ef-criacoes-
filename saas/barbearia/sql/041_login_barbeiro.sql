-- =====================================================================
-- 041 · Login do barbeiro (agenda dele e comissão do dia e do mês)
-- Rode no SQL Editor do Supabase DEPOIS do 040 (pode rodar mais de uma vez).
-- Depois publique de novo a função ef-convite (agora o dono convida barbeiro).
--
-- Regras:
--  - O barbeiro entra no mesmo painel com e-mail e senha, mas vê SÓ a
--    própria agenda e a própria comissão. Não vê caixa, financeiro,
--    clientes, telefones nem configurações.
--  - Para isso o papel 'barbeiro' deixa de contar como membro comum
--    (e_membro): todas as regras de acesso das tabelas continuam fechadas
--    para ele. O que ele vê vem só da função painel_barbeiro().
--  - Tirar o barbeiro da equipe (ativo = false) corta o acesso na hora.
-- =====================================================================

alter table public.membros add column if not exists barbeiro_id text;
alter table public.membros drop constraint if exists membros_papel_check;
alter table public.membros add constraint membros_papel_check
  check (papel in ('dono', 'equipe', 'barbeiro') and (papel <> 'barbeiro' or barbeiro_id is not null));

-- usada só pela função ef-convite (servidor): acha a conta que já existe pelo e-mail
create or replace function public._ef_usuario_por_email(p_email text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public._ef_usuario_por_email(text) from public, anon, authenticated;
grant execute on function public._ef_usuario_por_email(text) to service_role;

-- barbeiro NÃO é membro comum: não lê nem grava nenhuma tabela da loja
create or replace function public.e_membro(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where barbearia_id = b and user_id = auth.uid() and papel <> 'barbeiro')
      or exists (select 1 from ef_admins where user_id = auth.uid());
$$;

-- tela do barbeiro: loja, ele mesmo, a agenda dele (hoje + 6 dias) e a comissão
create or replace function public.painel_barbeiro(p_loja uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m membros; b barbearias; eu jsonb; hoje date; ini_mes date; pct numeric; r jsonb;
begin
  if auth.uid() is null then return null; end if;
  select x.* into m from membros x join barbearias y on y.id = x.barbearia_id
    where x.user_id = auth.uid() and x.papel = 'barbeiro' and y.ativo and (p_loja is null or x.barbearia_id = p_loja)
    order by y.nome limit 1;
  if not found then return null; end if;
  select * into b from barbearias where id = m.barbearia_id;
  select x into eu from jsonb_array_elements(b.barbeiros) x where x->>'id' = m.barbeiro_id limit 1;
  if eu is null or coalesce((eu->>'ativo')::boolean, true) = false then return null; end if;   -- saiu da equipe
  hoje := (now() at time zone b.fuso)::date; ini_mes := date_trunc('month', hoje)::date;
  pct := case when coalesce((b.modulos->>'comissao')::boolean, true) then coalesce((eu->>'comissao')::numeric, 0) else null end;
  with vendas as (
    select mv.data, coalesce((select sum((i->>'preco')::numeric * coalesce((i->>'qtd')::numeric, 1)) from jsonb_array_elements(mv.itens) i where i->>'tipo' = 'servico'), 0) - coalesce(mv.desconto, 0) as serv
    from movimentos mv
    where mv.barbearia_id = b.id and mv.tipo = 'entrada' and mv.itens is not null and mv.barbeiro_id = m.barbeiro_id and mv.data >= ini_mes and mv.data <= hoje
  )
  select jsonb_build_object(
    'loja', jsonb_build_object('id', b.id, 'nome', b.nome, 'slug', b.slug, 'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema),
    'barbeiro', jsonb_build_object('id', m.barbeiro_id, 'nome', eu->>'nome', 'comissao', pct),
    'hoje', hoje,
    'agenda', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'duracao', a.duracao,
        'cliente', a.cliente, 'servico', a.servico_nome, 'status', a.status, 'produtos', a.produtos) order by a.data, a.hora)
      from agendamentos a where a.barbearia_id = b.id and a.barbeiro_id = m.barbeiro_id and a.data between hoje and hoje + 6
        and a.status not in ('cancelado')), '[]'),
    'comissao', jsonb_build_object(
      'atendimentos_hoje', (select count(*) from vendas where data = hoje),
      'atendimentos_mes', (select count(*) from vendas),
      'servicos_hoje', (select coalesce(sum(serv), 0) from vendas where data = hoje),
      'servicos_mes', (select coalesce(sum(serv), 0) from vendas),
      'hoje', case when pct is null then null else round((select coalesce(sum(serv), 0) from vendas where data = hoje) * pct / 100, 2) end,
      'mes', case when pct is null then null else round((select coalesce(sum(serv), 0) from vendas) * pct / 100, 2) end))
  into r;
  return r;
end $$;

-- dono: quem da equipe já tem acesso (e com qual e-mail)
create or replace function public.acessos_barbeiros(p_loja uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('barbeiro_id', m.barbeiro_id, 'email', u.email, 'ultimo_login', u.last_sign_in_at)), '[]')
  from membros m join auth.users u on u.id = m.user_id
  where m.barbearia_id = p_loja and m.papel = 'barbeiro' and e_dono(p_loja);
$$;

-- dono: tira o acesso de um barbeiro (a conta continua existindo, só perde o vínculo)
create or replace function public.remover_acesso_barbeiro(p_loja uuid, p_barbeiro text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not e_dono(p_loja) then raise exception 'SEM_PERMISSAO'; end if;
  delete from membros where barbearia_id = p_loja and papel = 'barbeiro' and barbeiro_id = p_barbeiro;
  return found;
end $$;

revoke execute on function public.painel_barbeiro(uuid), public.acessos_barbeiros(uuid), public.remover_acesso_barbeiro(uuid, text) from public, anon;
grant execute on function public.painel_barbeiro(uuid), public.acessos_barbeiros(uuid), public.remover_acesso_barbeiro(uuid, text) to authenticated;
