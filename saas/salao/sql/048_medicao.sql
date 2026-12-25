-- 048_medicao.sql (Supabase ef-saas) — etapa 5 do roteiro: painel de medição do Eduardo.
-- NÃO APLICADO EM PRODUÇÃO: aguardando o ok do Eduardo.
-- Quem vê: só admin da EF (e_admin_ef), todas as barbearias juntas.
-- "Mensalidade" = o que cada barbearia paga à Fenrir (barbearias.situacao/vencimento e ef_pagamentos),
-- NÃO as assinaturas que os clientes fazem nas barbearias.
-- Guarda só contagens por dia/tipo. Não guarda nome nem telefone de cliente.

create table if not exists public.medicao_eventos (
  id bigint generated always as identity primary key,
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  tipo text not null check (tipo in ('abriu_link', 'abriu_painel')),
  criado_em timestamptz not null default now()
);
create index if not exists medicao_eventos_loja_data on public.medicao_eventos (barbearia_id, criado_em);
alter table public.medicao_eventos enable row level security;
revoke all on public.medicao_eventos from public, anon, authenticated;

-- Chamada pelo app do cliente (abriu o link) e pelo painel da barbearia (abriu o painel). Limite por IP.
create or replace function public.medir_abertura(p_loja text, p_tipo text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare b barbearias;
begin
  if p_tipo not in ('abriu_link', 'abriu_painel') then return; end if;
  perform _limitar('medir', 120, 10);
  select * into b from barbearias where ativo and (slug = lower(p_loja) or dominio = lower(p_loja)) limit 1;
  if not found then return; end if;
  insert into medicao_eventos (barbearia_id, tipo) values (b.id, p_tipo);
end $$;
grant execute on function public.medir_abertura(text, text) to anon, authenticated;

-- Painel da EF: uma linha por barbearia + totais. Janela em dias (padrão 30).
create or replace function public.medicao_painel_ef(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d int := greatest(1, least(365, coalesce(p_dias, 30))); hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        ini date := hoje - d; linhas jsonb; totais jsonb;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select coalesce(jsonb_agg(x order by x->>'nome'), '[]'::jsonb) into linhas from (
    select jsonb_build_object(
      'id', b.id, 'nome', b.nome, 'slug', b.slug, 'nicho', b.nicho,
      'situacao', b.situacao,
      'mensalidade', case
        when b.situacao = 'pagante' and b.vencimento < hoje then 'atrasada'
        when b.situacao = 'pagante' then 'em_dia'
        when b.situacao in ('cancelado') then 'cancelada'
        when b.situacao in ('suspenso') then 'suspensa'
        else b.situacao end,
      'vencimento', b.vencimento,
      'pagamentos_no_periodo', (select count(*) from ef_pagamentos p where p.barbearia_id = b.id and p.pago_em >= ini),
      'links_abertos', (select count(*) from medicao_eventos e where e.barbearia_id = b.id and e.tipo = 'abriu_link' and (e.criado_em at time zone 'America/Sao_Paulo')::date >= ini),
      'dias_com_painel', (select count(distinct (e.criado_em at time zone 'America/Sao_Paulo')::date) from medicao_eventos e where e.barbearia_id = b.id and e.tipo = 'abriu_painel' and (e.criado_em at time zone 'America/Sao_Paulo')::date >= ini),
      'agendamentos_concluidos', (select count(*) from agendamentos a where a.barbearia_id = b.id and a.status = 'concluido' and a.data >= ini and a.data <= hoje),
      'faltas_com_sinal', (select count(*) from agendamentos a where a.barbearia_id = b.id and a.status = 'falta' and a.sinal_pago_em is not null and a.data >= ini and a.data <= hoje),
      'faltas_sem_sinal', (select count(*) from agendamentos a where a.barbearia_id = b.id and a.status = 'falta' and a.sinal_pago_em is null and a.data >= ini and a.data <= hoje)
    ) as x
    from barbearias b
  ) t;
  select jsonb_build_object(
    'dias', d,
    'lojas', (select count(*) from jsonb_array_elements(linhas)),
    'pagantes', (select count(*) from jsonb_array_elements(linhas) e where e->>'situacao' = 'pagante'),
    'em_dia', (select count(*) from jsonb_array_elements(linhas) e where e->>'mensalidade' = 'em_dia'),
    'atrasadas', (select count(*) from jsonb_array_elements(linhas) e where e->>'mensalidade' = 'atrasada'),
    'canceladas', (select count(*) from jsonb_array_elements(linhas) e where e->>'mensalidade' = 'cancelada'),
    'links_abertos', (select coalesce(sum((e->>'links_abertos')::int), 0) from jsonb_array_elements(linhas) e),
    'agendamentos_concluidos', (select coalesce(sum((e->>'agendamentos_concluidos')::int), 0) from jsonb_array_elements(linhas) e),
    'faltas_com_sinal', (select coalesce(sum((e->>'faltas_com_sinal')::int), 0) from jsonb_array_elements(linhas) e),
    'faltas_sem_sinal', (select coalesce(sum((e->>'faltas_sem_sinal')::int), 0) from jsonb_array_elements(linhas) e)
  ) into totais;
  return jsonb_build_object('totais', totais, 'lojas', linhas);
end $$;
grant execute on function public.medicao_painel_ef(int) to authenticated;
