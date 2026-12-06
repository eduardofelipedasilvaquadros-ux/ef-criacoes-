-- =====================================================================
-- EF Criações · Gestão dos clientes do SaaS (funil, cobrança, onboarding)
-- Rode DEPOIS de 001, 002 e ../oficina/sql/010_oficina.sql.
-- Pode rodar de novo sem estragar nada.
--
-- O que acrescenta:
--  - situação de cada cliente no funil: lead > demo > teste > pagante
--    (e suspenso / cancelado), com vencimento e mensalidade
--  - "ativo" passa a acompanhar a situação sozinho: só teste e pagante ficam no ar
--    (lead/demo ainda não têm link público; suspenso/cancelado param na hora)
--  - tempo que a EF levou para cadastrar cada cliente (meta: menos de 5 min)
--  - ações rápidas da área da EF (renovar +30 dias, estender teste, suspender...)
--  - link de demonstração por prospect (demo/?demo=slug), que avisa quando o prospect abre
-- =====================================================================

alter table public.barbearias add column if not exists situacao text not null default 'teste';
do $$ begin
  alter table public.barbearias add constraint barbearias_situacao_check
    check (situacao in ('lead', 'demo', 'teste', 'pagante', 'suspenso', 'cancelado'));
exception when duplicate_object then null; end $$;
alter table public.barbearias add column if not exists vencimento date;                      -- fim do teste ou da mensalidade paga
alter table public.barbearias add column if not exists mensalidade numeric(8,2) not null default 0 check (mensalidade >= 0);
alter table public.barbearias add column if not exists contato jsonb not null default '{}';   -- {responsavel, whatsapp, email, origem, obs}
alter table public.barbearias add column if not exists onboarding jsonb not null default '{}';-- {inicio, fim, segundos, passos}
alter table public.barbearias add column if not exists ultimo_contato timestamptz;
alter table public.barbearias add column if not exists demo_visto_em timestamptz;
alter table public.barbearias add column if not exists demo_visitas int not null default 0;
do $$ begin
  alter table public.barbearias add constraint barbearias_contato_obj check (jsonb_typeof(contato) = 'object');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.barbearias add constraint barbearias_onboarding_obj check (jsonb_typeof(onboarding) = 'object');
exception when duplicate_object then null; end $$;

-- quem já existia antes desta etapa: ativo = pagante, desativado = suspenso (só na primeira vez)
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'barbearias_situacao_ativo') then
    update public.barbearias set situacao = case when ativo then 'pagante' else 'suspenso' end;
  end if;
end $$;

-- "ativo" segue a situação; quem mexer só no "ativo" (ficha antiga) também muda a situação
create or replace function public._situacao_ativo() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.situacao is distinct from old.situacao then
    new.ativo := new.situacao in ('teste', 'pagante');
  elsif new.ativo is distinct from old.ativo then
    new.situacao := case when new.ativo then (case when old.situacao in ('suspenso', 'cancelado') then 'pagante'
                                                   when old.situacao in ('lead', 'demo') then 'teste' else old.situacao end)
                         else 'suspenso' end;
  end if;
  return new;
end $$;
drop trigger if exists barbearias_situacao_ativo on public.barbearias;
create trigger barbearias_situacao_ativo before insert or update on public.barbearias
  for each row execute function public._situacao_ativo();

-- dono não mexe em nada disso (a lista de colunas que ele pode alterar fica a mesma do 001)
revoke update (situacao, vencimento, mensalidade, contato, onboarding, ultimo_contato, demo_visto_em, demo_visitas)
  on public.barbearias from authenticated;

-- ---------------------------------------------------------------------
-- Ficha completa (criar/alterar) pela área da EF, agora com os campos do funil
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
    mensalidade = coalesce((p->>'mensalidade')::numeric, mensalidade),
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
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Ações rápidas da lista de clientes
--   renovar (+N dias, vira pagante) · estender_teste (+N dias) · virar_teste (lead/demo fechou)
--   suspender · reativar · cancelar · contato (marca que a EF falou com ele hoje)
-- ---------------------------------------------------------------------
create or replace function public.ef_acao_cliente(p_id uuid, p_acao text, p_dias int default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b barbearias; hoje date := (now() at time zone 'America/Sao_Paulo')::date; base date;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select * into b from barbearias where id = p_id for update;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  base := greatest(coalesce(b.vencimento, hoje), hoje);
  if p_acao = 'renovar' then
    update barbearias set situacao = 'pagante', vencimento = base + coalesce(p_dias, 30) where id = p_id;
  elsif p_acao = 'estender_teste' then
    update barbearias set situacao = case when situacao = 'pagante' then 'pagante' else 'teste' end,
      vencimento = base + coalesce(p_dias, 7) where id = p_id;
  elsif p_acao = 'virar_teste' then
    update barbearias set situacao = 'teste', vencimento = hoje + coalesce(p_dias, 30) where id = p_id;
  elsif p_acao = 'suspender' then
    update barbearias set situacao = 'suspenso' where id = p_id;
  elsif p_acao = 'reativar' then
    update barbearias set situacao = case when vencimento >= hoje then 'pagante' else 'teste' end,
      vencimento = case when vencimento >= hoje then vencimento else hoje + 7 end where id = p_id;
  elsif p_acao = 'cancelar' then
    update barbearias set situacao = 'cancelado' where id = p_id;
  elsif p_acao = 'contato' then
    update barbearias set ultimo_contato = now() where id = p_id;
  else
    raise exception 'ACAO_INVALIDA';
  end if;
  return (select jsonb_build_object('id', id, 'situacao', situacao, 'vencimento', vencimento, 'ativo', ativo) from barbearias where id = p_id);
end $$;

-- ---------------------------------------------------------------------
-- Lista da EF: tudo que a gestão precisa numa chamada
-- ---------------------------------------------------------------------
create or replace function public.ef_resumo_clientes() returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'ativo', b.ativo, 'dominio', b.dominio, 'criado_em', b.criado_em,
    'logo_url', b.logo_url, 'tema', b.tema, 'nicho', b.nicho, 'whatsapp', b.whatsapp, 'cidade', b.cidade,
    'situacao', b.situacao, 'vencimento', b.vencimento, 'mensalidade', b.mensalidade, 'contato', b.contato,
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
  from barbearias b;
$$;

-- ---------------------------------------------------------------------
-- Demonstração para vendas: demo/?demo=SLUG
-- Devolve só a vitrine (nome, logo, cores, serviços) de um lead/demo,
-- e conta a visita para a EF ver "abriu a demo" na hora.
-- ---------------------------------------------------------------------
create or replace function public.demo_publica(p_slug text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b barbearias;
begin
  select * into b from barbearias where slug = lower(p_slug) and situacao in ('lead', 'demo', 'teste') limit 1;
  if not found then return null; end if;
  if b.demo_visto_em is null or b.demo_visto_em < now() - interval '2 minutes' then   -- não conta cada recarga
    update barbearias set demo_visto_em = now(), demo_visitas = demo_visitas + 1 where id = b.id;
  end if;
  return jsonb_build_object('slug', b.slug, 'nome', b.nome, 'nicho', b.nicho, 'slogan', b.slogan, 'cidade', b.cidade,
    'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema, 'textos', b.textos,
    'servicos', b.servicos, 'produtos', b.produtos, 'expediente', b.expediente, 'intervalo_min', b.intervalo_min);
end $$;

revoke execute on function public.ef_acao_cliente(uuid, text, int), public.demo_publica(text) from public, anon;
grant execute on function public.ef_acao_cliente(uuid, text, int) to authenticated;
grant execute on function public.demo_publica(text) to anon, authenticated;
