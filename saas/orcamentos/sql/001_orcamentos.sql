-- App de orçamentos de serviços (prestador). Tabelas com dono por prestador (RLS).
-- Não rodar em produção sem ok do Eduardo. Testado em Postgres local: teste.sql

create table if not exists orc_prestadores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,                       -- auth.users.id do prestador
  nome text not null,
  telefone text,
  areas text[] not null default '{}',          -- eletrica, pintura, encanamento, obra
  criado_em timestamptz not null default now(),
  unique (user_id)
);

create table if not exists orc_clientes (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references orc_prestadores(id) on delete cascade,
  nome text not null,
  telefone text,
  endereco text,
  criado_em timestamptz not null default now()
);

create table if not exists orcamentos (
  id uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references orc_prestadores(id) on delete cascade,
  cliente_id uuid references orc_clientes(id) on delete set null,
  area text not null check (area in ('eletrica','pintura','encanamento','obra')),
  titulo text not null,
  versao int not null default 1,
  status text not null default 'rascunho'
    check (status in ('rascunho','enviado','aprovado','pediu_mudanca','recusado')),
  desconto_reais numeric(12,2) not null default 0 check (desconto_reais >= 0),
  token_aprovacao uuid not null default gen_random_uuid() unique, -- link público do cliente
  valido_ate date,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references orcamentos(id) on delete cascade,
  etapa text,                                  -- nome da etapa (obra) ou null
  descricao text not null,
  tipo text not null default 'material' check (tipo in ('material','mao_de_obra')),
  qtd numeric(12,2) not null default 1 check (qtd >= 0),
  valor_unitario numeric(12,2) not null default 0 check (valor_unitario >= 0),
  ordem int not null default 0
);

create table if not exists orcamento_aprovacoes (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references orcamentos(id) on delete cascade,
  versao int not null,
  total numeric(12,2) not null,
  acao text not null check (acao in ('aprovou','pediu_mudanca','recusou')),
  observacao text,
  criado_em timestamptz not null default now()
);

create index if not exists orc_clientes_prest on orc_clientes(prestador_id);
create index if not exists orcamentos_prest on orcamentos(prestador_id, status);
create index if not exists orc_itens_orc on orcamento_itens(orcamento_id);

alter table orc_prestadores enable row level security;
alter table orc_clientes enable row level security;
alter table orcamentos enable row level security;
alter table orcamento_itens enable row level security;
alter table orcamento_aprovacoes enable row level security;

-- Cada prestador vê e mexe só no que é seu.
drop policy if exists orc_prest_dono on orc_prestadores;
create policy orc_prest_dono on orc_prestadores for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists orc_cli_dono on orc_clientes;
create policy orc_cli_dono on orc_clientes for all
  using (prestador_id in (select id from orc_prestadores where user_id = auth.uid()))
  with check (prestador_id in (select id from orc_prestadores where user_id = auth.uid()));

drop policy if exists orcamentos_dono on orcamentos;
create policy orcamentos_dono on orcamentos for all
  using (prestador_id in (select id from orc_prestadores where user_id = auth.uid()))
  with check (prestador_id in (select id from orc_prestadores where user_id = auth.uid()));

drop policy if exists orc_itens_dono on orcamento_itens;
create policy orc_itens_dono on orcamento_itens for all
  using (orcamento_id in (select o.id from orcamentos o join orc_prestadores p on p.id = o.prestador_id where p.user_id = auth.uid()))
  with check (orcamento_id in (select o.id from orcamentos o join orc_prestadores p on p.id = o.prestador_id where p.user_id = auth.uid()));

drop policy if exists orc_aprov_dono on orcamento_aprovacoes;
create policy orc_aprov_dono on orcamento_aprovacoes for select
  using (orcamento_id in (select o.id from orcamentos o join orc_prestadores p on p.id = o.prestador_id where p.user_id = auth.uid()));

-- Total de um orçamento (sem desconto negativo).
create or replace function orc_total(p_orcamento uuid) returns numeric
language sql stable as $$
  select greatest(
    coalesce((select sum(round(qtd * valor_unitario, 2)) from orcamento_itens where orcamento_id = p_orcamento), 0)
    - coalesce((select desconto_reais from orcamentos where id = p_orcamento), 0), 0)
$$;

-- Cliente abre o link: lê o orçamento pelo token (sem login, sem listar nada mais).
create or replace function orc_ver_por_token(p_token uuid)
returns table (titulo text, area text, versao int, status text, total numeric, itens jsonb)
language sql stable security definer set search_path = public as $$
  select o.titulo, o.area, o.versao, o.status, orc_total(o.id),
    coalesce((select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'tipo', i.tipo,
        'qtd', i.qtd, 'valor_unitario', i.valor_unitario, 'etapa', i.etapa) order by i.ordem)
      from orcamento_itens i where i.orcamento_id = o.id), '[]'::jsonb)
  from orcamentos o where o.token_aprovacao = p_token
$$;

-- Cliente aprova ou pede mudança. Aprovação vale só para a versão e o total que o cliente viu.
create or replace function orc_responder_token(p_token uuid, p_acao text, p_versao int, p_total numeric, p_obs text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare o orcamentos%rowtype; t numeric;
begin
  if p_acao not in ('aprovou','pediu_mudanca','recusou') then raise exception 'acao invalida'; end if;
  select * into o from orcamentos where token_aprovacao = p_token for update;
  if not found then raise exception 'orcamento nao encontrado'; end if;
  if o.status in ('aprovado','recusado') then raise exception 'orcamento ja respondido'; end if;
  if o.versao <> p_versao then raise exception 'versao mudou, veja o orcamento atual'; end if;
  t := orc_total(o.id);
  if t <> p_total then raise exception 'valor mudou, veja o orcamento atual'; end if;
  insert into orcamento_aprovacoes(orcamento_id, versao, total, acao, observacao)
    values (o.id, o.versao, t, p_acao, p_obs);
  update orcamentos set
    status = case p_acao when 'aprovou' then 'aprovado' when 'pediu_mudanca' then 'pediu_mudanca' else 'recusado' end,
    atualizado_em = now()
  where id = o.id;
  return 'ok';
end $$;

-- Permissões: anon só usa as duas funções pelo token; prestador logado mexe nas próprias tabelas (RLS acima).
revoke all on orcamentos, orc_prestadores, orc_clientes, orcamento_itens, orcamento_aprovacoes from anon;
grant select, insert, update, delete on orc_prestadores, orc_clientes, orcamentos, orcamento_itens to authenticated;
grant select on orcamento_aprovacoes to authenticated;
grant execute on function orc_ver_por_token(uuid) to anon, authenticated;
grant execute on function orc_responder_token(uuid, text, int, numeric, text) to anon, authenticated;

-- Mudou o orçamento depois que o cliente viu? Vira nova versão e volta para "enviado":
-- a aprovação antiga deixa de valer (orc_responder_token compara versão e total).
create or replace function orc_nova_versao_se_mudou() returns trigger
language plpgsql as $$
declare oid uuid := coalesce(new.orcamento_id, old.orcamento_id);
begin
  update orcamentos
     set versao = versao + 1, status = 'enviado', atualizado_em = now()
   where id = oid and status in ('enviado','aprovado','pediu_mudanca');
  return null;
end $$;

drop trigger if exists orc_itens_versao on orcamento_itens;
create trigger orc_itens_versao after insert or update or delete on orcamento_itens
  for each row execute function orc_nova_versao_se_mudou();
