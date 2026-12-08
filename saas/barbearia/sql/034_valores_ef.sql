-- =====================================================================
-- EF Criações · Valores de venda por cliente (só a EF vê)
-- Rode DEPOIS de 020 e 021. Pode rodar de novo sem estragar nada.
--
-- O que acrescenta:
--  - ef_valores: mensalidade, adesão, desconto (+ motivo), adicionais por mês,
--    dia de vencimento e observações de CADA cliente. Sem política de leitura:
--    o dono não consegue ler, só as funções de admin EF.
--  - ef_valores_historico: quem mudou, quando e o valor anterior/novo.
--  - ef_salvar_barbearia passa a gravar a mensalidade em ef_valores
--    (a coluna barbearias.mensalidade fica zerada, pois o dono consegue ler a tabela barbearias).
-- =====================================================================

create table if not exists public.ef_valores (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  mensalidade numeric(10,2) not null default 0 check (mensalidade >= 0),
  adesao numeric(10,2) not null default 0 check (adesao >= 0),          -- implantação/adesão (paga uma vez)
  desconto numeric(10,2) not null default 0 check (desconto >= 0),      -- R$ por mês, sobre a mensalidade
  desconto_motivo text not null default '',
  adicionais jsonb not null default '[]',                                -- [{nome, valor, obs}] por mês
  dia_vencimento int check (dia_vencimento between 1 and 28),
  obs text not null default '',
  atualizado_em timestamptz not null default now(),
  atualizado_por text not null default ''
);
alter table public.ef_valores enable row level security;   -- sem política = ninguém lê direto
revoke all on public.ef_valores from anon, authenticated;
do $$ begin
  alter table public.ef_valores add constraint ef_valores_adicionais_array check (jsonb_typeof(adicionais) = 'array');
exception when duplicate_object then null; end $$;

create table if not exists public.ef_valores_historico (
  id bigint generated always as identity primary key,
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  em timestamptz not null default now(),
  por text not null default '',
  antes jsonb not null default '{}',
  depois jsonb not null default '{}'
);
alter table public.ef_valores_historico enable row level security;
revoke all on public.ef_valores_historico from anon, authenticated;
create index if not exists ef_valores_hist_idx on public.ef_valores_historico (barbearia_id, em desc);

-- quem já tinha mensalidade na tabela barbearias: copia uma vez e zera a coluna antiga
insert into public.ef_valores (barbearia_id, mensalidade)
select id, mensalidade from public.barbearias where mensalidade > 0
on conflict (barbearia_id) do nothing;
update public.barbearias set mensalidade = 0 where mensalidade <> 0;

-- ---------------------------------------------------------------------
-- Gravar os valores (só admin EF). Guarda o histórico quando algo muda.
-- ---------------------------------------------------------------------
create or replace function public.ef_salvar_valores(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, auth as $$
declare v_antes jsonb; v_depois jsonb; v_row ef_valores; v_quem text;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if not exists (select 1 from barbearias where id = p_id) then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  if p ? 'adicionais' and jsonb_typeof(p->'adicionais') <> 'array' then raise exception 'ADICIONAIS_INVALIDOS'; end if;
  select to_jsonb(v) - 'barbearia_id' - 'atualizado_em' - 'atualizado_por' into v_antes from ef_valores v where v.barbearia_id = p_id;
  select email into v_quem from auth.users where id = auth.uid();
  insert into ef_valores (barbearia_id) values (p_id) on conflict (barbearia_id) do nothing;
  update ef_valores v set
    mensalidade = coalesce((p->>'mensalidade')::numeric, v.mensalidade),
    adesao = coalesce((p->>'adesao')::numeric, v.adesao),
    desconto = coalesce((p->>'desconto')::numeric, v.desconto),
    desconto_motivo = coalesce(p->>'desconto_motivo', v.desconto_motivo),
    adicionais = coalesce(p->'adicionais', v.adicionais),
    dia_vencimento = case when p ? 'dia_vencimento' then nullif(p->>'dia_vencimento', '')::int else v.dia_vencimento end,
    obs = coalesce(p->>'obs', v.obs),
    atualizado_em = now(), atualizado_por = coalesce(v_quem, '')
  where v.barbearia_id = p_id
  returning v.* into v_row;
  if v_row.desconto > v_row.mensalidade then raise exception 'DESCONTO_MAIOR_QUE_MENSALIDADE'; end if;
  v_depois := to_jsonb(v_row) - 'barbearia_id' - 'atualizado_em' - 'atualizado_por';
  if v_antes is distinct from v_depois then
    insert into ef_valores_historico (barbearia_id, por, antes, depois)
    values (p_id, coalesce(v_quem, ''), coalesce(v_antes, '{}'), v_depois);
  end if;
  return to_jsonb(v_row) - 'barbearia_id';
end $$;

-- ---------------------------------------------------------------------
-- Ficha de valores de um cliente: valores + cliente + últimas 30 alterações
-- ---------------------------------------------------------------------
create or replace function public.ef_ver_valores(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b barbearias;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select * into b from barbearias where id = p_id;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  return jsonb_build_object(
    'cliente', jsonb_build_object('id', b.id, 'nome', b.nome, 'nicho', b.nicho, 'situacao', b.situacao,
                                  'vencimento', b.vencimento, 'criado_em', b.criado_em),
    'valores', (select to_jsonb(v) - 'barbearia_id' from ef_valores v where v.barbearia_id = p_id),
    'historico', coalesce((select jsonb_agg(to_jsonb(h) order by h.em desc) from
                   (select em, por, antes, depois from ef_valores_historico where barbearia_id = p_id
                    order by em desc limit 30) h), '[]'));
end $$;

-- ---------------------------------------------------------------------
-- Ficha da barbearia (criar/alterar): mensalidade agora vai para ef_valores
-- ---------------------------------------------------------------------
create or replace function public.ef_salvar_barbearia(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if v_id is null then
    insert into barbearias (slug, nome, nicho, situacao)
    values (lower(p->>'slug'), p->>'nome', coalesce(p->>'nicho', 'barbearia'), coalesce(p->>'situacao', 'teste'))
    returning id into v_id;
  end if;
  update barbearias set
    slug = coalesce(lower(p->>'slug'), slug),
    dominio = case when p ? 'dominio' then nullif(lower(p->>'dominio'), '') else dominio end,
    ativo = coalesce((p->>'ativo')::boolean, ativo),
    situacao = coalesce(p->>'situacao', situacao),
    vencimento = case when p ? 'vencimento' then nullif(p->>'vencimento', '')::date else vencimento end,
    contato = coalesce(p->'contato', contato),
    onboarding = coalesce(p->'onboarding', onboarding),
    ultimo_contato = case when p ? 'ultimo_contato' then nullif(p->>'ultimo_contato', '')::timestamptz else ultimo_contato end,
    plano = coalesce(p->>'plano', plano),
    nome = coalesce(p->>'nome', nome), slogan = coalesce(p->>'slogan', slogan),
    cidade = coalesce(p->>'cidade', cidade), endereco = coalesce(p->>'endereco', endereco),
    mapa = coalesce(p->>'mapa', mapa), telefone = coalesce(p->>'telefone', telefone),
    whatsapp = coalesce(p->>'whatsapp', whatsapp), instagram = coalesce(p->>'instagram', instagram),
    logo_url = coalesce(p->>'logo_url', logo_url), logo_arte_url = coalesce(p->>'logo_arte_url', logo_arte_url),
    tema = coalesce(p->'tema', tema), textos = coalesce(p->'textos', textos), modulos = coalesce(p->'modulos', modulos),
    intervalo_min = coalesce((p->>'intervalo_min')::int, intervalo_min),
    dias_agenda = coalesce((p->>'dias_agenda')::int, dias_agenda),
    servicos = coalesce(p->'servicos', servicos), produtos = coalesce(p->'produtos', produtos),
    barbeiros = coalesce(p->'barbeiros', barbeiros), expediente = coalesce(p->'expediente', expediente)
  where id = v_id;
  if p ? 'mensalidade' then
    perform ef_salvar_valores(v_id, jsonb_build_object('mensalidade', p->'mensalidade'));
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Lista da EF: a coluna "mensal" já sai do ef_valores (valor do cliente)
-- ---------------------------------------------------------------------
create or replace function public.ef_resumo_clientes() returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'ativo', b.ativo, 'dominio', b.dominio, 'criado_em', b.criado_em,
    'logo_url', b.logo_url, 'tema', b.tema, 'nicho', b.nicho, 'whatsapp', b.whatsapp, 'cidade', b.cidade,
    'situacao', b.situacao, 'vencimento', b.vencimento, 'mensalidade', coalesce(v.mensalidade, 0),
    'valores', case when v.barbearia_id is null then null else to_jsonb(v) - 'barbearia_id' end,
    'contato', b.contato,
    'onboarding', b.onboarding, 'ultimo_contato', b.ultimo_contato, 'demo_visto_em', b.demo_visto_em, 'demo_visitas', b.demo_visitas,
    'donos', (select coalesce(jsonb_agg(u.email), '[]') from membros m join auth.users u on u.id = m.user_id where m.barbearia_id = b.id),
    'ultimo_login', (select max(u.last_sign_in_at) from membros m join auth.users u on u.id = m.user_id where m.barbearia_id = b.id),
    'agend_30d', (select count(*) from agendamentos a where a.barbearia_id = b.id and a.criado_em > now() - interval '30 days'),
    'os_30d', (select count(*) from ofi_os o where o.barbearia_id = b.id and o.criado_em > now() - interval '30 days'),
    'notas_mes', (select count(*) from ofi_notas n where n.barbearia_id = b.id
                  and n.mes = date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date
                  and n.status in ('processando','autorizada','cancelada')),
    'notas_incluidas', coalesce((b.modulos->>'notas_incluidas')::int, 100),
    'nota_configurada', exists (select 1 from ofi_nota_chaves k where k.barbearia_id = b.id),
    'ultimo_uso', (select max(criado_em) from movimentos mv where mv.barbearia_id = b.id)
  ) order by b.criado_em desc), '[]') end
  from barbearias b left join public.ef_valores v on v.barbearia_id = b.id;
$$;

revoke execute on function public.ef_salvar_valores(uuid, jsonb), public.ef_ver_valores(uuid) from public, anon;
grant execute on function public.ef_salvar_valores(uuid, jsonb), public.ef_ver_valores(uuid) to authenticated;
