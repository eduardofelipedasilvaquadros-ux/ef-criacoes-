-- =====================================================================
-- 060 · Orçamentos de serviços (elétrica, pintura, encanamento, obra)
-- Módulo do MESMO banco da barbearia e da oficina: a tabela "barbearias"
-- guarda todos os clientes da Fenrir, aqui com nicho = 'servicos'.
-- Login, donos (membros), logos e área da Fenrir são os que já existem.
-- Usa funções que já estão no ar: e_membro, e_dono, _limitar.
-- Só acrescenta: não altera nem apaga dados de barbearia ou oficina.
-- Pode rodar de novo sem perder dados.
-- Aplicação no ef-saas autorizada pelo Eduardo em 29/12/2026.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Base comum: novo nicho e as preferências do prestador
-- ---------------------------------------------------------------------
do $$
declare atual text;
begin
  select pg_get_constraintdef(oid) into atual from pg_constraint
    where conrelid = 'public.barbearias'::regclass and conname = 'barbearias_nicho_check';
  if atual is null then
    alter table public.barbearias add constraint barbearias_nicho_check check (nicho in ('barbearia', 'oficina', 'servicos'));
  elsif atual not like '%servicos%' then
    -- mantém os nichos que já existirem (inclusive os criados por outros módulos) e soma este
    alter table public.barbearias drop constraint barbearias_nicho_check;
    execute 'alter table public.barbearias add constraint barbearias_nicho_check check (nicho = ''servicos'' or '
      || substring(atual from '^CHECK \((.*)\)$') || ')';
  end if;
end $$;

-- {areas:[], precos:[{area,tipo,descricao,unidade,valor}], prazo, pagamento, visual}
alter table public.barbearias add column if not exists orc jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_orc_obj check (jsonb_typeof(orc) = 'object' and pg_column_size(orc) < 60000);
exception when duplicate_object then null; end $$;
grant update (orc) on public.barbearias to authenticated;

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.orc_clientes (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  nome         text not null check (char_length(btrim(nome)) between 2 and 100),
  telefone     text not null default '' check (telefone ~ '^[0-9]{0,15}$'),
  endereco     text not null default '' check (char_length(endereco) <= 200),
  obs          text not null default '' check (char_length(obs) <= 500),
  criado_em    timestamptz not null default now()
);
create index if not exists orc_clientes_loja on public.orc_clientes(barbearia_id);

create table if not exists public.orc_contadores (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  ultimo       int not null default 0
);

-- rascunho -> enviado -> aprovado | mudanca | recusado -> concluido
create table if not exists public.orc_orcamentos (
  id               uuid primary key default gen_random_uuid(),
  barbearia_id     uuid not null references public.barbearias(id) on delete cascade,
  numero           int,
  cliente_id       uuid references public.orc_clientes(id) on delete set null,
  -- cópia do cadastro: o histórico não muda se o cadastro mudar
  cliente_nome     text not null default '' check (char_length(cliente_nome) <= 100),
  cliente_telefone text not null default '' check (cliente_telefone ~ '^[0-9]{0,15}$'),
  endereco         text not null default '' check (char_length(endereco) <= 200),
  titulo           text not null check (char_length(btrim(titulo)) between 2 and 120),
  itens            jsonb not null default '[]' check (jsonb_typeof(itens) = 'array'),
  areas            text[] not null default '{}',
  desconto         numeric(12,2) not null default 0 check (desconto >= 0),
  total_mao        numeric(12,2) not null default 0,
  total_material   numeric(12,2) not null default 0,
  total            numeric(12,2) not null default 0,
  validade         date,
  prazo            text not null default '' check (char_length(prazo) <= 120),
  pagamento        text not null default '' check (char_length(pagamento) <= 300),
  obs              text not null default '' check (char_length(obs) <= 1000),          -- vai para o cliente
  obs_interna      text not null default '' check (char_length(obs_interna) <= 1000),  -- só o prestador vê
  status           text not null default 'rascunho'
                   check (status in ('rascunho','enviado','aprovado','mudanca','recusado','concluido')),
  versao           int not null default 1,
  link_token       text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  enviado_em       timestamptz,
  visto_em         timestamptz,
  respondido_em    timestamptz,
  respondido_por   text not null default '',
  mensagem_cliente text not null default '',
  concluido_em     timestamptz,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (barbearia_id, numero)
);
create index if not exists orc_orcamentos_loja on public.orc_orcamentos(barbearia_id, criado_em desc);

-- o que aconteceu com cada versão, com cópia do que o cliente viu. Ninguém edita: só o banco grava.
create table if not exists public.orc_historico (
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  orcamento_id  uuid not null references public.orc_orcamentos(id) on delete cascade,
  versao        int not null,
  acao          text not null check (acao in ('enviou','alterou','aprovou','mudanca','recusou','concluiu')),
  total         numeric(12,2) not null,
  nome          text not null default '',
  mensagem      text not null default '',
  itens         jsonb,
  criado_em     timestamptz not null default now()
);
create index if not exists orc_historico_orc on public.orc_historico(orcamento_id, id);

-- ---------------------------------------------------------------------
-- 2. Regras no banco: número, totais, versão e quem pode mudar a situação
-- ---------------------------------------------------------------------
create or replace function public._orc_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  it jsonb; q numeric; v numeric; mao numeric := 0; mat numeric := 0; ars text[] := '{}';
  do_cliente boolean := coalesce(current_setting('orc.cliente', true), '') = '1';
  mudou boolean := false;
begin
  if new.cliente_id is not null and not exists
     (select 1 from orc_clientes c where c.id = new.cliente_id and c.barbearia_id = new.barbearia_id) then
    raise exception 'CLIENTE_DE_OUTRA_CONTA';
  end if;

  if jsonb_array_length(new.itens) > 300 then raise exception 'MUITOS_ITENS'; end if;
  for it in select * from jsonb_array_elements(new.itens) loop
    begin
      q := (it->>'qtd')::numeric; v := (it->>'valor')::numeric;
    exception when others then raise exception 'ITEM_INVALIDO'; end;
    if q is null or v is null or q <= 0 or q > 100000 or v < 0 or v > 1000000
       or coalesce(it->>'tipo', '') not in ('mao', 'material')
       or coalesce(it->>'area', '') not in ('eletrica', 'pintura', 'encanamento', 'obra')
       or char_length(btrim(coalesce(it->>'descricao', ''))) not between 1 and 160
       or char_length(coalesce(it->>'etapa', '')) > 60 then
      raise exception 'ITEM_INVALIDO';
    end if;
    -- arredonda linha a linha: a soma na tela é igual à soma do banco
    if it->>'tipo' = 'material' then mat := mat + round(q * v, 2); else mao := mao + round(q * v, 2); end if;
    if not (it->>'area') = any(ars) then ars := ars || (it->>'area'); end if;
  end loop;
  new.total_mao := mao; new.total_material := mat; new.areas := ars;
  new.desconto := least(new.desconto, mao + mat);
  new.total := mao + mat - new.desconto;
  new.atualizado_em := now();

  if tg_op = 'INSERT' then
    insert into orc_contadores (barbearia_id, ultimo) values (new.barbearia_id, 1)
      on conflict (barbearia_id) do update set ultimo = orc_contadores.ultimo + 1
      returning ultimo into new.numero;
    new.link_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    new.status := 'rascunho'; new.versao := 1; new.criado_em := now(); new.criado_por := auth.uid();
    new.enviado_em := null; new.visto_em := null; new.respondido_em := null; new.concluido_em := null;
    new.respondido_por := ''; new.mensagem_cliente := '';
    return new;
  end if;

  -- o que nunca muda
  new.id := old.id; new.barbearia_id := old.barbearia_id; new.numero := old.numero;
  new.link_token := old.link_token; new.criado_em := old.criado_em; new.criado_por := old.criado_por;
  if do_cliente then return new; end if;               -- orc_abrir e orc_responder cuidam do resto

  -- daqui para baixo é o prestador: ele não escreve a resposta do cliente
  new.versao := old.versao; new.visto_em := old.visto_em; new.enviado_em := old.enviado_em;
  new.respondido_em := old.respondido_em; new.respondido_por := old.respondido_por;
  new.mensagem_cliente := old.mensagem_cliente; new.concluido_em := old.concluido_em;

  mudou := (new.itens, new.desconto, new.titulo, new.endereco, new.validade, new.prazo, new.pagamento, new.obs, new.cliente_nome)
    is distinct from (old.itens, old.desconto, old.titulo, old.endereco, old.validade, old.prazo, old.pagamento, old.obs, old.cliente_nome);
  if mudou and old.status = 'concluido' then raise exception 'JA_CONCLUIDO'; end if;

  if mudou and old.status <> 'rascunho' then
    -- mudou depois de enviado: nova versão, e a resposta antiga deixa de valer
    new.versao := old.versao + 1; new.status := 'enviado'; new.enviado_em := now();
    new.visto_em := null; new.respondido_em := null; new.respondido_por := ''; new.mensagem_cliente := '';
  elsif new.status is distinct from old.status then
    if old.status = 'rascunho' and new.status = 'enviado' then new.enviado_em := now();
    elsif old.status = 'aprovado' and new.status = 'concluido' then new.concluido_em := now();
    elsif old.status = 'concluido' and new.status = 'aprovado' then new.concluido_em := null;
    else raise exception 'SO_O_CLIENTE_RESPONDE'; end if;
  end if;
  if new.status <> 'rascunho' and new.total <= 0 then raise exception 'ORCAMENTO_VAZIO'; end if;
  return new;
end $$;
drop trigger if exists orc_antes on public.orc_orcamentos;
create trigger orc_antes before insert or update on public.orc_orcamentos
  for each row execute function public._orc_antes();

create or replace function public._orc_depois() returns trigger
language plpgsql security definer set search_path = public as $$
declare a text;
begin
  a := case when new.versao > old.versao then 'alterou'
            when new.status is distinct from old.status then
              case new.status when 'enviado' then 'enviou' when 'aprovado' then case when old.status = 'concluido' then null else 'aprovou' end
                when 'mudanca' then 'mudanca' when 'recusado' then 'recusou' when 'concluido' then 'concluiu' end
            when new.status = 'mudanca' and new.respondido_em is distinct from old.respondido_em then 'mudanca' end;
  if a is not null then
    insert into orc_historico (barbearia_id, orcamento_id, versao, acao, total, nome, mensagem, itens)
    values (new.barbearia_id, new.id, new.versao, a, new.total,
            case when a in ('aprovou','mudanca','recusou') then new.respondido_por else '' end,
            case when a in ('mudanca','recusou') then new.mensagem_cliente else '' end,
            case when a in ('enviou','alterou','aprovou') then new.itens end);
  end if;
  return null;
end $$;
drop trigger if exists orc_depois on public.orc_orcamentos;
create trigger orc_depois after update on public.orc_orcamentos
  for each row execute function public._orc_depois();

-- ---------------------------------------------------------------------
-- 3. Link do cliente (público, sem login). O token tem 64 caracteres.
-- ---------------------------------------------------------------------
create or replace function public.orc_abrir(p_token text, p_marcar boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o orc_orcamentos; b barbearias; hoje date; meu boolean;
begin
  if p_token is null or char_length(p_token) <> 64 then return null; end if;
  select * into o from orc_orcamentos where link_token = p_token;
  if not found then return null; end if;
  select * into b from barbearias where id = o.barbearia_id and ativo and nicho = 'servicos';
  if not found then return null; end if;
  meu := auth.uid() is not null and e_membro(o.barbearia_id);   -- o próprio prestador conferindo antes de mandar
  if o.status = 'rascunho' and not meu then
    return jsonb_build_object('rascunho', true, 'loja', jsonb_build_object('nome', b.nome, 'whatsapp', b.whatsapp, 'logo_url', b.logo_url, 'visual', b.orc->>'visual'));
  end if;
  if p_marcar and not meu and o.status = 'enviado' and o.visto_em is null then
    perform set_config('orc.cliente', '1', true);
    update orc_orcamentos set visto_em = now() where id = o.id and visto_em is null;
    perform set_config('orc.cliente', '', true);
  end if;
  hoje := (now() at time zone b.fuso)::date;
  return jsonb_build_object('meu', meu,
    'loja', jsonb_build_object('nome', b.nome, 'cidade', b.cidade, 'whatsapp', b.whatsapp, 'logo_url', b.logo_url,
              'tema', b.tema, 'visual', b.orc->>'visual'),
    'orc', jsonb_build_object('numero', o.numero, 'versao', o.versao, 'status', o.status, 'titulo', o.titulo,
      'cliente', o.cliente_nome, 'endereco', o.endereco, 'areas', o.areas,
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('area', i->>'area', 'etapa', coalesce(i->>'etapa', ''), 'tipo', i->>'tipo',
                 'descricao', i->>'descricao', 'unidade', coalesce(i->>'unidade', ''), 'qtd', (i->>'qtd')::numeric, 'valor', (i->>'valor')::numeric)
                 order by n), '[]') from jsonb_array_elements(o.itens) with ordinality t(i, n)),
      'desconto', o.desconto, 'total_mao', o.total_mao, 'total_material', o.total_material, 'total', o.total,
      'validade', o.validade, 'vencido', o.validade is not null and o.validade < hoje and o.status in ('enviado','mudanca'),
      'prazo', o.prazo, 'pagamento', o.pagamento, 'obs', o.obs, 'enviado_em', o.enviado_em,
      'respondido_em', o.respondido_em, 'respondido_por', o.respondido_por, 'mensagem', o.mensagem_cliente, 'concluido_em', o.concluido_em));
end $$;

-- a resposta só vale para a versão e o total que o cliente tinha na tela
create or replace function public.orc_responder(p_token text, p_acao text, p_versao int, p_total numeric, p_nome text, p_mensagem text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare o orc_orcamentos; b barbearias;
begin
  perform _limitar('orc_responder', 30, 10);
  if p_acao is null or p_acao not in ('aprovar', 'mudanca', 'recusar') then raise exception 'ACAO_INVALIDA'; end if;
  if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'NOME_INVALIDO'; end if;
  if p_acao = 'mudanca' and char_length(btrim(coalesce(p_mensagem, ''))) < 2 then raise exception 'MENSAGEM_VAZIA'; end if;
  if p_token is null or char_length(p_token) <> 64 then raise exception 'ORCAMENTO_NAO_ENCONTRADO'; end if;
  select * into o from orc_orcamentos where link_token = p_token for update;
  if not found then raise exception 'ORCAMENTO_NAO_ENCONTRADO'; end if;
  select * into b from barbearias where id = o.barbearia_id and ativo and nicho = 'servicos';
  if not found or o.status = 'rascunho' then raise exception 'ORCAMENTO_NAO_ENCONTRADO'; end if;
  if o.versao is distinct from p_versao or o.total is distinct from p_total then raise exception 'ORCAMENTO_MUDOU'; end if;
  if o.status not in ('enviado', 'mudanca') then raise exception 'JA_RESPONDIDO'; end if;
  if p_acao = 'aprovar' and o.validade < (now() at time zone b.fuso)::date then raise exception 'ORCAMENTO_VENCIDO'; end if;
  perform set_config('orc.cliente', '1', true);
  update orc_orcamentos set
    status = case p_acao when 'aprovar' then 'aprovado' when 'mudanca' then 'mudanca' else 'recusado' end,
    respondido_em = clock_timestamp(), respondido_por = left(btrim(p_nome), 100),
    mensagem_cliente = case when p_acao = 'aprovar' then '' else left(btrim(coalesce(p_mensagem, '')), 1000) end,
    visto_em = coalesce(visto_em, now())
  where id = o.id;
  perform set_config('orc.cliente', '', true);
  return orc_abrir(p_token, false);
end $$;

-- ---------------------------------------------------------------------
-- 4. Segurança (RLS): cada prestador só enxerga a própria conta
-- ---------------------------------------------------------------------
alter table public.orc_clientes   enable row level security;
alter table public.orc_contadores enable row level security;
alter table public.orc_orcamentos enable row level security;
alter table public.orc_historico  enable row level security;
revoke all on public.orc_clientes, public.orc_contadores, public.orc_orcamentos, public.orc_historico from anon, authenticated;
grant select, insert, update, delete on public.orc_clientes, public.orc_orcamentos to authenticated;
grant select on public.orc_historico to authenticated;

do $$
declare t text;
begin
  foreach t in array array['orc_clientes', 'orc_orcamentos'] loop
    execute format('drop policy if exists "membro le" on public.%I', t);
    execute format('create policy "membro le" on public.%I for select to authenticated using (e_membro(barbearia_id))', t);
    execute format('drop policy if exists "membro cria" on public.%I', t);
    execute format('create policy "membro cria" on public.%I for insert to authenticated with check (e_membro(barbearia_id))', t);
    execute format('drop policy if exists "membro altera" on public.%I', t);
    execute format('create policy "membro altera" on public.%I for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id))', t);
  end loop;
end $$;
drop policy if exists "dono apaga" on public.orc_clientes;
create policy "dono apaga" on public.orc_clientes for delete to authenticated using (e_dono(barbearia_id));
-- só rascunho pode ser apagado: o que o cliente já viu fica guardado
drop policy if exists "dono apaga rascunho" on public.orc_orcamentos;
create policy "dono apaga rascunho" on public.orc_orcamentos for delete to authenticated using (e_dono(barbearia_id) and status = 'rascunho');
drop policy if exists "membro le" on public.orc_historico;
create policy "membro le" on public.orc_historico for select to authenticated using (e_membro(barbearia_id));

revoke execute on function public._orc_antes(), public._orc_depois(), public.orc_abrir(text, boolean),
  public.orc_responder(text, text, int, numeric, text, text) from public, anon, authenticated;
grant execute on function public.orc_abrir(text, boolean), public.orc_responder(text, text, int, numeric, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Tempo real: o prestador vê a resposta do cliente na hora
-- ---------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.orc_orcamentos; exception when duplicate_object then null; end;
  end if;
end $$;
