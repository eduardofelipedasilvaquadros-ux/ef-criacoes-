-- =====================================================================
-- EF Criações · SaaS Oficina · módulo do mesmo banco da barbearia
-- Rode DEPOIS de saas/barbearia/sql/001_estrutura.sql e 002_logos.sql.
--
-- Uma plataforma só: a tabela "barbearias" guarda TODOS os clientes da EF
-- (coluna nicho = 'barbearia' ou 'oficina'). Login, donos (membros), admins
-- da EF, logos (Storage), tema, caixa (movimentos) e a ficha de produção
-- são os mesmos. Aqui entram só as tabelas próprias da oficina:
-- clientes, veículos, ordens de serviço (OS) e notas fiscais.
-- Pode rodar de novo sem perder dados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Ajustes na base comum
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists nicho text not null default 'barbearia';
do $$ begin
  alter table public.barbearias add constraint barbearias_nicho_check check (nicho in ('barbearia', 'oficina'));
exception when duplicate_object then null; end $$;

-- dados fiscais da oficina (razão social, CNPJ, inscrição municipal, código do serviço, alíquota de ISS...)
alter table public.barbearias add column if not exists fiscal jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_fiscal_obj check (jsonb_typeof(fiscal) = 'object');
exception when duplicate_object then null; end $$;
grant update (fiscal) on public.barbearias to authenticated;

-- ---------------------------------------------------------------------
-- 1. Clientes e veículos da oficina
-- ---------------------------------------------------------------------
create table if not exists public.ofi_clientes (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  nome         text not null check (char_length(nome) between 1 and 100),
  telefone     text not null default '' check (char_length(telefone) <= 25),
  documento    text not null default '' check (documento ~ '^([0-9]{11}|[0-9]{14})?$'),   -- CPF ou CNPJ, só números
  email        text not null default '' check (char_length(email) <= 120),
  endereco     jsonb not null default '{}' check (jsonb_typeof(endereco) = 'object'),     -- logradouro, numero, bairro, cidade, uf, cep
  obs          text not null default '' check (char_length(obs) <= 500),
  criado_em    timestamptz not null default now()
);
create index if not exists ofi_clientes_loja on public.ofi_clientes(barbearia_id);

create table if not exists public.ofi_veiculos (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  cliente_id   uuid references public.ofi_clientes(id) on delete set null,
  placa        text not null check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),            -- ABC1234 ou Mercosul ABC1D23
  marca        text not null default '' check (char_length(marca) <= 40),
  modelo       text not null default '' check (char_length(modelo) <= 60),
  ano          text not null default '' check (char_length(ano) <= 9),
  cor          text not null default '' check (char_length(cor) <= 30),
  km           int check (km between 0 and 3000000),
  obs          text not null default '' check (char_length(obs) <= 500),
  criado_em    timestamptz not null default now(),
  unique (barbearia_id, placa)
);
create index if not exists ofi_veiculos_cliente on public.ofi_veiculos(cliente_id);

-- ---------------------------------------------------------------------
-- 2. Ordens de serviço
--    Fluxo: orcamento -> aguardando (enviado ao cliente) -> aprovada | recusada
--           -> em_servico -> aguardando_peca -> pronto -> entregue
--    (cancelada a qualquer momento)
-- ---------------------------------------------------------------------
create table if not exists public.ofi_contadores (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  ultima_os    int not null default 0
);

create table if not exists public.ofi_os (
  id               uuid primary key default gen_random_uuid(),
  barbearia_id     uuid not null references public.barbearias(id) on delete cascade,
  numero           int,
  cliente_id       uuid references public.ofi_clientes(id) on delete set null,
  veiculo_id       uuid references public.ofi_veiculos(id) on delete set null,
  -- cópia do que estava na OS (o histórico não muda se o cadastro mudar)
  cliente_nome     text not null default '' check (char_length(cliente_nome) <= 100),
  cliente_telefone text not null default '' check (char_length(cliente_telefone) <= 25),
  placa            text not null default '' check (char_length(placa) <= 8),
  veiculo_desc     text not null default '' check (char_length(veiculo_desc) <= 120),
  km               int check (km between 0 and 3000000),
  defeito          text not null default '' check (char_length(defeito) <= 1000),    -- o que o cliente relatou
  diagnostico      text not null default '' check (char_length(diagnostico) <= 2000), -- o que a oficina achou (vai para o cliente)
  obs_interna      text not null default '' check (char_length(obs_interna) <= 1000), -- só a oficina vê
  itens            jsonb not null default '[]' check (jsonb_typeof(itens) = 'array'),  -- [{id,tipo:'servico'|'peca',descricao,qtd,valor}]
  desconto         numeric(10,2) not null default 0 check (desconto >= 0),
  total_servicos   numeric(10,2) not null default 0,
  total_pecas      numeric(10,2) not null default 0,
  total            numeric(10,2) not null default 0,
  status           text not null default 'orcamento'
                   check (status in ('orcamento','aguardando','aprovada','recusada','em_servico','aguardando_peca','pronto','entregue','cancelada')),
  mecanico         text not null default '' check (char_length(mecanico) <= 60),
  previsao         date,
  garantia_dias    int not null default 90 check (garantia_dias between 0 and 3650),
  link_token       text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  enviado_em       timestamptz,        -- orçamento mandado ao cliente (WhatsApp)
  respondido_em    timestamptz,        -- cliente aprovou ou recusou pelo link
  respondido_por   text not null default '' check (char_length(respondido_por) <= 100),
  motivo_recusa    text not null default '' check (char_length(motivo_recusa) <= 500),
  pronto_em        timestamptz,
  avisado_pronto_em timestamptz,       -- dono mandou o "carro pronto" no WhatsApp
  entregue_em      timestamptz,
  pago_valor       numeric(10,2) not null default 0,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (barbearia_id, numero)
);
create index if not exists ofi_os_loja_status on public.ofi_os(barbearia_id, status);
create index if not exists ofi_os_loja_criado on public.ofi_os(barbearia_id, criado_em);
create index if not exists ofi_os_veiculo on public.ofi_os(veiculo_id);

-- número sequencial por oficina, totais calculados no banco e datas de cada etapa
create or replace function public._ofi_os_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb; q numeric; v numeric; serv numeric := 0; pec numeric := 0;
begin
  if tg_op = 'INSERT' then
    insert into ofi_contadores (barbearia_id, ultima_os) values (new.barbearia_id, 1)
    on conflict (barbearia_id) do update set ultima_os = ofi_contadores.ultima_os + 1
    returning ultima_os into new.numero;
    new.link_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    new.criado_em := now(); new.pago_valor := 0;
  else
    new.numero := old.numero; new.barbearia_id := old.barbearia_id; new.link_token := old.link_token;
    new.criado_em := old.criado_em; new.criado_por := old.criado_por; new.pago_valor := case when current_setting('ofi.pago', true) = '1' then new.pago_valor else old.pago_valor end;
  end if;
  if jsonb_array_length(new.itens) > 200 then raise exception 'MUITOS_ITENS'; end if;
  for it in select * from jsonb_array_elements(new.itens) loop
    q := coalesce((it->>'qtd')::numeric, 1); v := coalesce((it->>'valor')::numeric, 0);
    if q <= 0 or q > 100000 or v < 0 or v > 1000000 then raise exception 'ITEM_INVALIDO'; end if;
    if it->>'tipo' = 'peca' then pec := pec + q * v; else serv := serv + q * v; end if;
  end loop;
  new.total_servicos := round(serv, 2); new.total_pecas := round(pec, 2);
  new.desconto := least(new.desconto, new.total_servicos + new.total_pecas);
  new.total := round(serv + pec - new.desconto, 2);
  new.placa := upper(regexp_replace(new.placa, '[^A-Za-z0-9]', '', 'g'));
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'aguardando' and new.enviado_em is null then new.enviado_em := now(); end if;
    if new.status = 'pronto' then new.pronto_em := coalesce(new.pronto_em, now()); end if;
    if new.status = 'entregue' then new.entregue_em := coalesce(new.entregue_em, now()); new.pronto_em := coalesce(new.pronto_em, now()); end if;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists ofi_os_antes on public.ofi_os;
create trigger ofi_os_antes before insert or update on public.ofi_os
  for each row execute function public._ofi_os_antes();

-- pagamentos da OS caem no mesmo caixa (tabela movimentos) da plataforma
alter table public.movimentos add column if not exists os_id uuid references public.ofi_os(id) on delete set null;
create index if not exists movimentos_os on public.movimentos(os_id) where os_id is not null;
do $$ begin
  alter table public.movimentos drop constraint if exists movimentos_forma_check;
  alter table public.movimentos add constraint movimentos_forma_check
    check (forma in ('pix','dinheiro','debito','credito','boleto','transferencia'));
end $$;

-- soma o que já foi recebido de cada OS (o painel mostra "a receber")
create or replace function public._ofi_pago() returns trigger
language plpgsql security definer set search_path = public as $$
declare alvo uuid;
begin
  perform set_config('ofi.pago', '1', true);
  for alvo in select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.os_id end,
      case when tg_op <> 'DELETE' then new.os_id end]) x where x is not null loop
    update ofi_os set pago_valor = coalesce((select sum(valor) from movimentos
      where os_id = alvo and tipo = 'entrada'), 0) where id = alvo;
  end loop;
  perform set_config('ofi.pago', '', true);
  return null;
end $$;
drop trigger if exists movimentos_ofi_pago on public.movimentos;
create trigger movimentos_ofi_pago after insert or update or delete on public.movimentos
  for each row execute function public._ofi_pago();

-- ---------------------------------------------------------------------
-- 3. Notas fiscais (emitidas pela função "nota-fiscal" no servidor)
--    O navegador NUNCA grava aqui nem lê a chave da API.
-- ---------------------------------------------------------------------
create table if not exists public.ofi_notas (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  os_id         uuid references public.ofi_os(id) on delete set null,
  tipo          text not null default 'nfse' check (tipo in ('nfse','nfe')),
  status        text not null default 'processando' check (status in ('processando','autorizada','erro','cancelada')),
  provedor      text not null default 'notaas',
  ambiente      text not null default 'homologacao',
  externo_id    text,                      -- id da nota no provedor (Notaas: invoiceId)
  numero        text,
  chave         text,
  pdf_url       text,
  xml_url       text,
  valor         numeric(10,2) not null default 0,
  tomador_nome  text not null default '',
  erro          text,
  mes           date not null default date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date,
  criado_por    uuid,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ofi_notas_loja_mes on public.ofi_notas(barbearia_id, mes);
create unique index if not exists ofi_notas_externo on public.ofi_notas(provedor, externo_id) where externo_id is not null;

-- chave da API de notas de cada oficina (Notaas: 1 projeto por CNPJ).
-- Sem nenhuma regra de leitura: só o servidor (service role) enxerga.
create table if not exists public.ofi_nota_chaves (
  barbearia_id  uuid primary key references public.barbearias(id) on delete cascade,
  provedor      text not null default 'notaas',
  api_key       text not null,
  atualizado_em timestamptz not null default now()
);

-- uso do mês: notas incluídas no plano (padrão 100) e excedente cobrado à parte
create or replace function public.ofi_uso_notas(p_loja uuid, p_mes date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m date := date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date))::date;
  inc int; usadas int; preco numeric := 0.25;
begin
  if not e_membro(p_loja) then raise exception 'SEM_PERMISSAO'; end if;
  select coalesce((modulos->>'notas_incluidas')::int, 100), coalesce((modulos->>'preco_nota_extra')::numeric, 0.25)
    into inc, preco from barbearias where id = p_loja;
  select count(*) into usadas from ofi_notas
    where barbearia_id = p_loja and mes = m and status in ('processando','autorizada','cancelada');
  return jsonb_build_object('mes', m, 'usadas', usadas, 'incluidas', inc,
    'excedente', greatest(0, usadas - inc), 'valor_excedente', round(greatest(0, usadas - inc) * preco, 2),
    'preco_extra', preco, 'configurada', exists (select 1 from ofi_nota_chaves where barbearia_id = p_loja));
end $$;

-- a EF grava a chave da API (uma vez por oficina); ninguém consegue ler de volta pela tela
create or replace function public.ef_definir_chave_nota(p_loja uuid, p_chave text, p_provedor text default 'notaas')
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if p_chave is null or btrim(p_chave) = '' then
    delete from ofi_nota_chaves where barbearia_id = p_loja; return true;
  end if;
  if char_length(p_chave) > 300 then raise exception 'CHAVE_INVALIDA'; end if;
  insert into ofi_nota_chaves (barbearia_id, provedor, api_key) values (p_loja, p_provedor, btrim(p_chave))
  on conflict (barbearia_id) do update set api_key = excluded.api_key, provedor = excluded.provedor, atualizado_em = now();
  return true;
end $$;

-- ---------------------------------------------------------------------
-- 4. Link do cliente da oficina (público, sem login)
--    O cliente abre o link da OS que recebeu no WhatsApp, vê o orçamento,
--    aprova ou recusa e acompanha o status. O token tem 64 caracteres.
-- ---------------------------------------------------------------------
create or replace function public.os_publica(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'loja', jsonb_build_object('id', b.id, 'slug', b.slug, 'nome', b.nome, 'slogan', b.slogan, 'cidade', b.cidade,
      'endereco', b.endereco, 'mapa', b.mapa, 'telefone', b.telefone, 'whatsapp', b.whatsapp, 'instagram', b.instagram,
      'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema, 'textos', b.textos),
    'os', jsonb_build_object('numero', o.numero, 'status', o.status, 'cliente', split_part(o.cliente_nome, ' ', 1),
      'placa', o.placa, 'veiculo', o.veiculo_desc, 'km', o.km, 'defeito', o.defeito, 'diagnostico', o.diagnostico,
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('tipo', i->>'tipo', 'descricao', i->>'descricao',
                 'qtd', (i->>'qtd')::numeric, 'valor', (i->>'valor')::numeric)), '[]') from jsonb_array_elements(o.itens) i),
      'desconto', o.desconto, 'total_servicos', o.total_servicos, 'total_pecas', o.total_pecas, 'total', o.total,
      'previsao', o.previsao, 'garantia_dias', o.garantia_dias, 'criado_em', o.criado_em, 'enviado_em', o.enviado_em,
      'respondido_em', o.respondido_em, 'pronto_em', o.pronto_em, 'entregue_em', o.entregue_em, 'atualizado_em', o.atualizado_em,
      'pago', o.pago_valor >= o.total and o.total > 0)
  )
  from ofi_os o join barbearias b on b.id = o.barbearia_id
  where p_token is not null and char_length(p_token) = 64 and o.link_token = p_token and b.ativo and b.nicho = 'oficina'
  limit 1;
$$;

create or replace function public.os_responder(p_token text, p_aprovar boolean, p_nome text, p_motivo text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare o ofi_os;
begin
  if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'NOME_INVALIDO'; end if;
  select x.* into o from ofi_os x join barbearias b on b.id = x.barbearia_id
    where p_token is not null and char_length(p_token) = 64 and x.link_token = p_token and b.ativo for update of x;
  if not found then raise exception 'OS_NAO_ENCONTRADA'; end if;
  if o.status not in ('orcamento', 'aguardando') then raise exception 'OS_JA_RESPONDIDA'; end if;
  if o.total <= 0 then raise exception 'ORCAMENTO_VAZIO'; end if;
  update ofi_os set status = case when p_aprovar then 'aprovada' else 'recusada' end,
    respondido_em = now(), respondido_por = left(btrim(p_nome), 100),
    motivo_recusa = case when p_aprovar then '' else left(coalesce(btrim(p_motivo), ''), 500) end
  where id = o.id;
  return os_publica(p_token);
end $$;

-- ---------------------------------------------------------------------
-- 5. Painel da EF: resumo de todos os clientes, agora com os dois nichos
-- ---------------------------------------------------------------------
create or replace function public.ef_resumo_clientes() returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'ativo', b.ativo, 'dominio', b.dominio, 'criado_em', b.criado_em,
    'logo_url', b.logo_url, 'tema', b.tema, 'nicho', b.nicho,
    'donos', (select coalesce(jsonb_agg(u.email), '[]') from membros m join auth.users u on u.id = m.user_id where m.barbearia_id = b.id),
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
-- 6. Segurança (RLS)
-- ---------------------------------------------------------------------
alter table public.ofi_clientes    enable row level security;
alter table public.ofi_veiculos    enable row level security;
alter table public.ofi_contadores  enable row level security;
alter table public.ofi_os          enable row level security;
alter table public.ofi_notas       enable row level security;
alter table public.ofi_nota_chaves enable row level security;

do $$
declare t text;
begin
  foreach t in array array['ofi_clientes', 'ofi_veiculos', 'ofi_os'] loop
    execute format('drop policy if exists "membro le" on public.%I', t);
    execute format('create policy "membro le" on public.%I for select to authenticated using (e_membro(barbearia_id))', t);
    execute format('drop policy if exists "membro cria" on public.%I', t);
    execute format('create policy "membro cria" on public.%I for insert to authenticated with check (e_membro(barbearia_id))', t);
    execute format('drop policy if exists "membro altera" on public.%I', t);
    execute format('create policy "membro altera" on public.%I for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id))', t);
    execute format('drop policy if exists "dono apaga" on public.%I', t);
    execute format('create policy "dono apaga" on public.%I for delete to authenticated using (e_dono(barbearia_id))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

drop policy if exists "membro le notas" on public.ofi_notas;
create policy "membro le notas" on public.ofi_notas for select to authenticated using (e_membro(barbearia_id));
revoke insert, update, delete on public.ofi_notas from anon, authenticated;
revoke all on public.ofi_nota_chaves from anon, authenticated;
revoke all on public.ofi_contadores from anon, authenticated;

revoke execute on function public.ofi_uso_notas(uuid, date), public.ef_definir_chave_nota(uuid, text, text),
  public.os_publica(text), public.os_responder(text, boolean, text, text), public._ofi_os_antes(), public._ofi_pago()
  from public, anon;
grant execute on function public.os_publica(text), public.os_responder(text, boolean, text, text) to anon, authenticated;
grant execute on function public.ofi_uso_notas(uuid, date), public.ef_definir_chave_nota(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Tempo real: o balcão vê a OS mudar na hora (inclusive a aprovação do cliente)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.ofi_os;       exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ofi_clientes; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ofi_veiculos; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ofi_notas;    exception when duplicate_object then null; end;
  end if;
end $$;
