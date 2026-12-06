-- =====================================================================
-- EF Criações · SaaS Barbearia · estrutura do banco (Supabase)
-- Rode este arquivo inteiro no SQL Editor do Supabase, uma vez.
-- Um banco só para TODAS as barbearias: cada linha tem barbearia_id e
-- as regras RLS garantem que cada dono só enxerga a própria loja.
-- O link do cliente (público) nunca lê nomes ou telefones: só vê
-- "ocupações" (barbeiro + horário) e usa funções que validam tudo.
-- =====================================================================

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- 1. Barbearias (uma linha por cliente da EF) e quem acessa cada uma
-- ---------------------------------------------------------------------
create table if not exists public.barbearias (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  dominio         text unique,                      -- opcional: agenda.barbeariax.com.br
  ativo           boolean not null default true,    -- false = link e painel param (inadimplência)
  plano           text not null default 'barbearia',
  nicho           text not null default 'barbearia' check (nicho in ('barbearia', 'oficina')), -- liga as telas de cada nicho
  criado_em       timestamptz not null default now(),

  -- identidade (a "ficha" do cliente)
  nome            text not null check (char_length(nome) between 2 and 80),
  slogan          text not null default '' check (char_length(slogan) <= 160),
  cidade          text not null default '' check (char_length(cidade) <= 80),
  endereco        text not null default '' check (char_length(endereco) <= 200),
  mapa            text not null default '' check (mapa = '' or mapa ~ '^https://'),
  telefone        text not null default '' check (char_length(telefone) <= 30),
  whatsapp        text not null default '' check (whatsapp ~ '^[0-9]{0,15}$'),
  instagram       text not null default '' check (instagram ~ '^[A-Za-z0-9._]{0,30}$'),
  logo_url        text not null default '' check (logo_url = '' or logo_url ~ '^(https://|\.\./|\./|exemplo/)'),
  logo_arte_url   text not null default '' check (logo_arte_url = '' or logo_arte_url ~ '^(https://|\.\./|\./|exemplo/)'),
  tema            jsonb not null default '{"preset":"preto-prata","modo":"escuro"}' check (jsonb_typeof(tema) = 'object'),
  textos          jsonb not null default '{}' check (jsonb_typeof(textos) = 'object'),
  modulos         jsonb not null default '{}' check (jsonb_typeof(modulos) = 'object'),

  -- regras da agenda
  fuso            text not null default 'America/Sao_Paulo',
  intervalo_min   int  not null default 30 check (intervalo_min in (10, 15, 20, 30, 45, 60)),
  dias_agenda     int  not null default 21 check (dias_agenda between 1 and 90),
  antecedencia_min int not null default 15 check (antecedencia_min between 0 and 1440),

  -- cadastros editados no painel (listas pequenas, guardadas como JSON)
  servicos        jsonb not null default '[]' check (jsonb_typeof(servicos) = 'array'),
  produtos        jsonb not null default '[]' check (jsonb_typeof(produtos) = 'array'),
  barbeiros       jsonb not null default '[]' check (jsonb_typeof(barbeiros) = 'array'),
  expediente      jsonb not null default '[
    {"dia":0,"aberto":false,"abre":"09:00","fecha":"12:00","pausaIni":"","pausaFim":""},
    {"dia":1,"aberto":false,"abre":"09:00","fecha":"19:00","pausaIni":"","pausaFim":""},
    {"dia":2,"aberto":true,"abre":"09:00","fecha":"19:00","pausaIni":"12:00","pausaFim":"13:00"},
    {"dia":3,"aberto":true,"abre":"09:00","fecha":"19:00","pausaIni":"12:00","pausaFim":"13:00"},
    {"dia":4,"aberto":true,"abre":"09:00","fecha":"19:00","pausaIni":"12:00","pausaFim":"13:00"},
    {"dia":5,"aberto":true,"abre":"09:00","fecha":"19:00","pausaIni":"12:00","pausaFim":"13:00"},
    {"dia":6,"aberto":true,"abre":"08:00","fecha":"17:00","pausaIni":"","pausaFim":""}]'
    check (jsonb_typeof(expediente) = 'array' and jsonb_array_length(expediente) = 7),
  especiais       jsonb not null default '[]' check (jsonb_typeof(especiais) = 'array'),
  folgas          jsonb not null default '[]' check (jsonb_typeof(folgas) = 'array')
);

create table if not exists public.membros (
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  papel        text not null default 'dono' check (papel in ('dono', 'equipe')),
  primary key (barbearia_id, user_id)
);
create index if not exists membros_user on public.membros(user_id);

-- Contas da EF Criações (enxergam e criam todas as barbearias)
create table if not exists public.ef_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------------------------------------------------------------------
-- 2. Agenda, reservas de 5 minutos e ocupações (trava de horário)
-- ---------------------------------------------------------------------
create table if not exists public.agendamentos (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  cliente       text not null check (char_length(cliente) between 1 and 80),
  telefone      text not null default '' check (char_length(telefone) <= 25),
  servico_id    text not null,
  servico_nome  text not null,
  duracao       int  not null check (duracao between 5 and 600),
  preco         numeric(10,2) not null default 0 check (preco >= 0),
  barbeiro_id   text not null,
  data          date not null,
  hora          time not null,
  status        text not null default 'agendado'
                check (status in ('agendado','chegou','atendendo','concluido','falta','cancelado')),
  origem        text not null default 'app' check (origem in ('app','balcao')),
  pago          boolean not null default false,
  forma         text check (forma in ('pix','dinheiro','debito','credito')),
  token_hash    text,                  -- aparelho do cliente que agendou (só o hash)
  cancelado_pelo_cliente boolean not null default false,
  confirmado_em timestamptz,           -- dono enviou a confirmação no WhatsApp
  lembrete_em   timestamptz,           -- dono enviou o lembrete no WhatsApp
  criado_em     timestamptz not null default now()
);
create index if not exists agendamentos_loja_data on public.agendamentos(barbearia_id, data);
create index if not exists agendamentos_token on public.agendamentos(token_hash) where token_hash is not null;

-- Reserva temporária: o cliente tocou no horário e tem 5 min para confirmar
create table if not exists public.reservas (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id  text not null,
  servico_id   text not null,
  data         date not null,
  hora         time not null,
  duracao      int  not null,
  token_hash   text not null,
  expira_em    timestamptz not null default now() + interval '5 minutes'
);
create index if not exists reservas_expira on public.reservas(expira_em);
create index if not exists reservas_token on public.reservas(token_hash);

-- Ocupação = pedaço da agenda tomado (por agendamento ativo OU reserva).
-- A regra EXCLUDE abaixo é a trava: o banco recusa dois pedaços que se
-- sobrepõem para o mesmo barbeiro, mesmo com dois clientes ao mesmo tempo.
-- O link público lê só esta tabela (sem nome nem telefone).
create table if not exists public.ocupacoes (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id    text not null,
  data           date not null,
  ini_min        int  not null,
  fim_min        int  not null,
  faixa          tsrange not null,
  agendamento_id uuid unique references public.agendamentos(id) on delete cascade,
  reserva_id     uuid unique references public.reservas(id) on delete cascade,
  expira_em      timestamptz,
  check ((agendamento_id is null) <> (reserva_id is null)),
  constraint sem_horario_duplo exclude using gist (barbearia_id with =, barbeiro_id with =, faixa with &&)
);
create index if not exists ocupacoes_loja_data on public.ocupacoes(barbearia_id, data);

-- ---------------------------------------------------------------------
-- 3. Caixa / financeiro
-- ---------------------------------------------------------------------
create table if not exists public.movimentos (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  data           date not null,
  hora           time not null,
  tipo           text not null check (tipo in ('entrada','saida')),
  categoria      text not null check (char_length(categoria) <= 40),
  descricao      text not null default '' check (char_length(descricao) <= 300),
  cliente        text not null default '' check (char_length(cliente) <= 80),
  barbeiro_id    text,
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  itens          jsonb,
  subtotal       numeric(10,2),
  desconto       numeric(10,2) not null default 0,
  valor          numeric(10,2) not null check (valor >= 0),
  forma          text not null check (forma in ('pix','dinheiro','debito','credito')),
  interno        boolean not null default false,  -- suprimento: não conta como faturamento
  manual         boolean not null default false,
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now()
);
create index if not exists movimentos_loja_data on public.movimentos(barbearia_id, data);

-- ---------------------------------------------------------------------
-- 4. Funções auxiliares
-- ---------------------------------------------------------------------
create or replace function public.e_admin_ef() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ef_admins where user_id = auth.uid());
$$;

create or replace function public.e_membro(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where barbearia_id = b and user_id = auth.uid())
      or exists (select 1 from ef_admins where user_id = auth.uid());
$$;

create or replace function public.e_dono(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where barbearia_id = b and user_id = auth.uid() and papel = 'dono')
      or exists (select 1 from ef_admins where user_id = auth.uid());
$$;

create or replace function public.barbearia_ativa(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from barbearias where id = b and ativo);
$$;

-- "09:30" -> 570 ; vazio -> null
create or replace function public._min(t text) returns int
language sql immutable as $$
  select case when t is null or t !~ '^\d{1,2}:\d{2}$' then null
              else split_part(t, ':', 1)::int * 60 + split_part(t, ':', 2)::int end;
$$;

create or replace function public._hash(t text) returns text
language sql immutable as $$ select encode(sha256(convert_to(t, 'UTF8')), 'hex'); $$;

-- Mesmas regras do link do cliente (nucleo.js > livresDoBarbeiro), no servidor:
-- expediente, datas especiais, pausa, escala e folga do barbeiro, grade e antecedência.
create or replace function public._horario_permitido(b public.barbearias, p_barbeiro text, p_data date, p_ini int, p_dur int)
returns boolean language plpgsql stable set search_path = public as $$
declare
  barb jsonb; esp jsonb; base jsonb;
  abre int; fecha int; p_i int; p_f int; ini int; fim int;
  agora timestamp := (now() at time zone b.fuso);
  dow int := extract(dow from p_data)::int;
begin
  if p_dur is null or p_dur < 5 then return false; end if;
  if p_data < agora::date or p_data > agora::date + (b.dias_agenda - 1) then return false; end if;
  if p_data = agora::date and p_ini <= (extract(hour from agora) * 60 + extract(minute from agora))::int + b.antecedencia_min then
    return false;
  end if;

  select x into barb from jsonb_array_elements(b.barbeiros) x where x->>'id' = p_barbeiro;
  if barb is null or coalesce((barb->>'ativo')::boolean, true) = false then return false; end if;
  if not (barb->'dias') @> to_jsonb(dow) then return false; end if;
  if exists (select 1 from jsonb_array_elements(b.folgas) f where f->>'barbeiroId' = p_barbeiro and f->>'data' = p_data::text) then
    return false;
  end if;

  base := b.expediente -> dow;
  select x into esp from jsonb_array_elements(b.especiais) x where x->>'data' = p_data::text limit 1;
  if esp is not null then
    if esp->>'tipo' = 'fechado' then return false; end if;
    abre := _min(esp->>'abre'); fecha := _min(esp->>'fecha');
  else
    if coalesce((base->>'aberto')::boolean, false) = false then return false; end if;
    abre := _min(base->>'abre'); fecha := _min(base->>'fecha');
  end if;
  if abre is null or fecha is null then return false; end if;
  p_i := _min(base->>'pausaIni'); p_f := _min(base->>'pausaFim');

  ini := greatest(abre, coalesce(_min(barb->>'inicio'), 0));
  fim := least(fecha, coalesce(_min(barb->>'fim'), 1440));
  if p_ini < ini or p_ini + p_dur > fim then return false; end if;
  if (p_ini - ini) % b.intervalo_min <> 0 then return false; end if;
  if p_i is not null and p_f is not null and p_ini < p_f and p_ini + p_dur > p_i then return false; end if;
  return true;
end $$;

create or replace function public._limpar_reservas() returns void
language sql security definer set search_path = public as $$
  delete from reservas where expira_em < now();
$$;

-- ---------------------------------------------------------------------
-- 5. Gatilhos que mantêm a tabela de ocupações em dia
-- ---------------------------------------------------------------------
create or replace function public._sync_ocupacao_agendamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini int;
begin
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status and new.data = old.data and new.hora = old.hora
     and new.duracao = old.duracao and new.barbeiro_id = old.barbeiro_id then
    return new;                                   -- mudou só pagamento, aviso etc.
  end if;
  delete from ocupacoes where agendamento_id = new.id;
  if new.status in ('agendado','chegou','atendendo','concluido') then
    ini := extract(hour from new.hora)::int * 60 + extract(minute from new.hora)::int;
    insert into ocupacoes (barbearia_id, barbeiro_id, data, ini_min, fim_min, faixa, agendamento_id)
    values (new.barbearia_id, new.barbeiro_id, new.data, ini, ini + new.duracao,
            tsrange(new.data + new.hora, new.data + new.hora + make_interval(mins => new.duracao)), new.id);
  end if;
  return new;
end $$;

drop trigger if exists agendamentos_ocupacao on public.agendamentos;
create trigger agendamentos_ocupacao after insert or update on public.agendamentos
  for each row execute function public._sync_ocupacao_agendamento();

create or replace function public._sync_ocupacao_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini int := extract(hour from new.hora)::int * 60 + extract(minute from new.hora)::int;
begin
  insert into ocupacoes (barbearia_id, barbeiro_id, data, ini_min, fim_min, faixa, reserva_id, expira_em)
  values (new.barbearia_id, new.barbeiro_id, new.data, ini, ini + new.duracao,
          tsrange(new.data + new.hora, new.data + new.hora + make_interval(mins => new.duracao)), new.id, new.expira_em);
  return new;
end $$;

drop trigger if exists reservas_ocupacao on public.reservas;
create trigger reservas_ocupacao after insert on public.reservas
  for each row execute function public._sync_ocupacao_reserva();

-- ---------------------------------------------------------------------
-- 6. Funções do link do cliente (público, sem login)
-- ---------------------------------------------------------------------

-- Dados públicos da barbearia (sem comissão, sem motivo de folga)
create or replace function public.barbearia_publica(p_loja text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'slogan', b.slogan, 'cidade', b.cidade,
    'endereco', b.endereco, 'mapa', b.mapa, 'telefone', b.telefone, 'whatsapp', b.whatsapp,
    'instagram', b.instagram, 'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url,
    'tema', b.tema, 'textos', b.textos, 'modulos', b.modulos, 'intervalo_min', b.intervalo_min,
    'dias_agenda', b.dias_agenda, 'antecedencia_min', b.antecedencia_min, 'expediente', b.expediente,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s->>'id', 'nome', s->>'nome',
        'duracao', (s->>'duracao')::int, 'preco', (s->>'preco')::numeric, 'desc', coalesce(s->>'desc', '')))
        from jsonb_array_elements(b.servicos) s where coalesce((s->>'ativo')::boolean, true)), '[]'),
    'barbeiros', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'nome', x->>'nome',
        'especialidade', coalesce(x->>'especialidade', ''), 'dias', x->'dias',
        'inicio', coalesce(x->>'inicio', ''), 'fim', coalesce(x->>'fim', ''), 'foto', coalesce(x->>'foto', '')))
        from jsonb_array_elements(b.barbeiros) x where coalesce((x->>'ativo')::boolean, true)), '[]'),
    'especiais', coalesce((select jsonb_agg(jsonb_build_object('data', e->>'data', 'tipo', e->>'tipo',
        'abre', e->>'abre', 'fecha', e->>'fecha', 'nome', coalesce(e->>'nome', '')))
        from jsonb_array_elements(b.especiais) e where (e->>'data') >= (now() at time zone b.fuso)::date::text), '[]'),
    'folgas', coalesce((select jsonb_agg(jsonb_build_object('barbeiroId', f->>'barbeiroId', 'data', f->>'data'))
        from jsonb_array_elements(b.folgas) f where (f->>'data') >= (now() at time zone b.fuso)::date::text), '[]')
  )
  from barbearias b
  where b.ativo and b.nicho = 'barbearia' and (b.slug = lower(p_loja) or b.dominio = lower(p_loja))
  limit 1;
$$;

-- Segura o horário por 5 minutos enquanto o cliente preenche nome e WhatsApp.
-- p_barbeiro = 'qualquer' escolhe um barbeiro livre.
create or replace function public.reservar_horario(
  p_barbearia uuid, p_servico text, p_barbeiro text, p_data date, p_hora text, p_token text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  b barbearias; s jsonb; dur int; ini int; th text; cand text; r reservas;
begin
  if p_token is null or char_length(p_token) < 20 or char_length(p_token) > 100 then raise exception 'TOKEN_INVALIDO'; end if;
  select * into b from barbearias where id = p_barbearia and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  select x into s from jsonb_array_elements(b.servicos) x where x->>'id' = p_servico and coalesce((x->>'ativo')::boolean, true);
  if s is null then raise exception 'SERVICO_INVALIDO'; end if;
  dur := (s->>'duracao')::int; ini := _min(p_hora);
  if ini is null then raise exception 'HORA_INVALIDA'; end if;

  perform _limpar_reservas();
  th := _hash(p_token);
  delete from reservas where token_hash = th;                -- uma reserva por aparelho
  if (select count(*) from reservas where barbearia_id = b.id) >= 30 then raise exception 'MUITAS_RESERVAS'; end if;

  for cand in
    select x->>'id' from jsonb_array_elements(b.barbeiros) x
    where (p_barbeiro is null or p_barbeiro = 'qualquer' or x->>'id' = p_barbeiro)
    order by random()
  loop
    continue when not _horario_permitido(b, cand, p_data, ini, dur);
    begin
      insert into reservas (barbearia_id, barbeiro_id, servico_id, data, hora, duracao, token_hash)
      values (b.id, cand, p_servico, p_data, make_time(ini / 60, ini % 60, 0), dur, th)
      returning * into r;
      return jsonb_build_object('reserva_id', r.id, 'barbeiro_id', r.barbeiro_id, 'expira_em', r.expira_em);
    exception when exclusion_violation then
      null;                                                  -- ocupado: tenta o próximo
    end;
  end loop;
  raise exception 'HORARIO_OCUPADO';
end $$;

create or replace function public.liberar_reserva(p_token text) returns void
language sql volatile security definer set search_path = public as $$
  delete from reservas where token_hash = _hash(p_token);
$$;

-- Transforma a reserva em agendamento (a trava do banco garante que ninguém pegou o horário)
create or replace function public.confirmar_agendamento(
  p_reserva uuid, p_token text, p_nome text, p_telefone text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  r reservas; b barbearias; s jsonb; a agendamentos; fone text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'NOME_INVALIDO'; end if;
  if char_length(fone) not between 10 and 13 then raise exception 'TELEFONE_INVALIDO'; end if;
  select * into r from reservas where id = p_reserva and token_hash = _hash(p_token) for update;
  if not found or r.expira_em < now() then
    delete from reservas where id = p_reserva;
    raise exception 'RESERVA_EXPIRADA';
  end if;
  select * into b from barbearias where id = r.barbearia_id and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  if (select count(*) from agendamentos
      where barbearia_id = b.id and regexp_replace(telefone, '\D', '', 'g') = fone
        and status = 'agendado' and data >= (now() at time zone b.fuso)::date) >= 3 then
    raise exception 'LIMITE_AGENDAMENTOS';
  end if;
  select x into s from jsonb_array_elements(b.servicos) x where x->>'id' = r.servico_id;
  if s is null then raise exception 'SERVICO_INVALIDO'; end if;

  delete from reservas where id = r.id;                      -- libera a própria reserva...
  insert into agendamentos (barbearia_id, cliente, telefone, servico_id, servico_nome, duracao, preco,
                            barbeiro_id, data, hora, origem, token_hash)
  values (b.id, left(btrim(p_nome), 80), left(btrim(p_telefone), 25), r.servico_id, s->>'nome', r.duracao,
          coalesce((s->>'preco')::numeric, 0), r.barbeiro_id, r.data, r.hora, 'app', _hash(p_token))
  returning * into a;                                        -- ...e ocupa de vez (mesma transação)
  return jsonb_build_object('id', a.id, 'servico_nome', a.servico_nome, 'barbeiro_id', a.barbeiro_id,
    'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco, 'status', a.status);
exception when exclusion_violation then
  raise exception 'HORARIO_OCUPADO';
end $$;

-- "Meus horários": só os agendamentos feitos por este aparelho
create or replace function public.meus_agendamentos(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'servico_id', a.servico_id, 'servico_nome', a.servico_nome,
    'barbeiro_id', a.barbeiro_id, 'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco,
    'status', a.status, 'barbearia_id', a.barbearia_id) order by a.data desc, a.hora desc), '[]')
  from agendamentos a
  where p_token is not null and char_length(p_token) >= 20 and a.token_hash = _hash(p_token)
    and a.data >= current_date - 60;
$$;

create or replace function public.cancelar_meu_agendamento(p_id uuid, p_token text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update agendamentos a set status = 'cancelado', cancelado_pelo_cliente = true
  from barbearias b
  where a.id = p_id and b.id = a.barbearia_id and a.token_hash = _hash(p_token) and a.status = 'agendado'
    and (a.data + a.hora) > (now() at time zone b.fuso);
  return found;
end $$;

-- ---------------------------------------------------------------------
-- 7. Funções da EF Criações (linha de produção de clientes)
-- ---------------------------------------------------------------------

-- Cria uma barbearia nova a partir da ficha preenchida no painel EF
create or replace function public.ef_salvar_barbearia(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if v_id is null then
    insert into barbearias (slug, nome, nicho) values (lower(p->>'slug'), p->>'nome', coalesce(p->>'nicho', 'barbearia')) returning id into v_id;
  end if;
  update barbearias set
    slug = coalesce(lower(p->>'slug'), slug),
    dominio = case when p ? 'dominio' then nullif(lower(p->>'dominio'), '') else dominio end,
    ativo = coalesce((p->>'ativo')::boolean, ativo),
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

-- Dá acesso ao dono: convide o e-mail no Supabase (Authentication > Users > Invite) e depois chame isto
create or replace function public.ef_vincular_dono(p_barbearia uuid, p_email text, p_papel text default 'dono')
returns boolean language plpgsql volatile security definer set search_path = public, auth as $$
declare u uuid;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select id into u from auth.users where lower(email) = lower(btrim(p_email));
  if u is null then raise exception 'USUARIO_NAO_ENCONTRADO'; end if;
  insert into membros (barbearia_id, user_id, papel) values (p_barbearia, u, p_papel)
  on conflict (barbearia_id, user_id) do update set papel = excluded.papel;
  return true;
end $$;

create or replace function public.ef_resumo_clientes() returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'ativo', b.ativo, 'dominio', b.dominio, 'criado_em', b.criado_em,
    'logo_url', b.logo_url, 'tema', b.tema,
    'donos', (select coalesce(jsonb_agg(u.email), '[]') from membros m join auth.users u on u.id = m.user_id where m.barbearia_id = b.id),
    'agend_30d', (select count(*) from agendamentos a where a.barbearia_id = b.id and a.criado_em > now() - interval '30 days'),
    'ultimo_uso', (select max(criado_em) from movimentos mv where mv.barbearia_id = b.id)
  ) order by b.criado_em desc), '[]') end
  from barbearias b;
$$;

-- ---------------------------------------------------------------------
-- 8. Segurança (RLS). Quem decide o que pode é o banco, não a tela.
-- ---------------------------------------------------------------------
alter table public.barbearias   enable row level security;
alter table public.membros      enable row level security;
alter table public.ef_admins    enable row level security;
alter table public.agendamentos enable row level security;
alter table public.reservas     enable row level security;
alter table public.ocupacoes    enable row level security;
alter table public.movimentos   enable row level security;

drop policy if exists "membro le a loja" on public.barbearias;
create policy "membro le a loja" on public.barbearias for select to authenticated using (e_membro(id));
drop policy if exists "dono edita a loja" on public.barbearias;
create policy "dono edita a loja" on public.barbearias for update to authenticated using (e_dono(id)) with check (e_dono(id));
-- o dono só mexe nas colunas do dia a dia; slug, domínio, ativo e plano são da EF
revoke insert, update, delete on public.barbearias from anon, authenticated;
grant update (nome, slogan, cidade, endereco, mapa, telefone, whatsapp, instagram, logo_url, logo_arte_url,
              tema, textos, intervalo_min, dias_agenda, antecedencia_min,
              servicos, produtos, barbeiros, expediente, especiais, folgas) on public.barbearias to authenticated;

drop policy if exists "ve os proprios vinculos" on public.membros;
create policy "ve os proprios vinculos" on public.membros for select to authenticated using (user_id = auth.uid() or e_admin_ef());
revoke insert, update, delete on public.membros from anon, authenticated;

drop policy if exists "ve se e admin" on public.ef_admins;
create policy "ve se e admin" on public.ef_admins for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.ef_admins from anon, authenticated;

drop policy if exists "membro le agenda" on public.agendamentos;
create policy "membro le agenda" on public.agendamentos for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro cria agenda" on public.agendamentos;
create policy "membro cria agenda" on public.agendamentos for insert to authenticated with check (e_membro(barbearia_id));
drop policy if exists "membro altera agenda" on public.agendamentos;
create policy "membro altera agenda" on public.agendamentos for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
drop policy if exists "dono apaga agenda" on public.agendamentos;
create policy "dono apaga agenda" on public.agendamentos for delete to authenticated using (e_dono(barbearia_id));
revoke all on public.agendamentos from anon;

revoke all on public.reservas from anon, authenticated;       -- só pelas funções acima

drop policy if exists "todos veem ocupacao de loja ativa" on public.ocupacoes;
create policy "todos veem ocupacao de loja ativa" on public.ocupacoes for select to anon, authenticated using (barbearia_ativa(barbearia_id));
revoke insert, update, delete on public.ocupacoes from anon, authenticated;

drop policy if exists "membro le caixa" on public.movimentos;
create policy "membro le caixa" on public.movimentos for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro lanca caixa" on public.movimentos;
create policy "membro lanca caixa" on public.movimentos for insert to authenticated with check (e_membro(barbearia_id));
drop policy if exists "dono corrige caixa" on public.movimentos;
create policy "dono corrige caixa" on public.movimentos for update to authenticated using (e_dono(barbearia_id)) with check (e_dono(barbearia_id));
drop policy if exists "dono apaga caixa" on public.movimentos;
create policy "dono apaga caixa" on public.movimentos for delete to authenticated using (e_dono(barbearia_id));
revoke all on public.movimentos from anon;

-- funções: o público só chama as do link do cliente
revoke execute on all functions in schema public from public, anon;
grant execute on function public.barbearia_publica(text), public.reservar_horario(uuid, text, text, date, text, text),
  public.liberar_reserva(text), public.confirmar_agendamento(uuid, text, text, text),
  public.meus_agendamentos(text), public.cancelar_meu_agendamento(uuid, text),
  public.barbearia_ativa(uuid) to anon, authenticated;
grant execute on function public.e_membro(uuid), public.e_dono(uuid), public.e_admin_ef(),
  public.ef_salvar_barbearia(jsonb), public.ef_vincular_dono(uuid, text, text), public.ef_resumo_clientes() to authenticated;

-- ---------------------------------------------------------------------
-- 9. Tempo real (Supabase Realtime)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.agendamentos; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.movimentos;   exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ocupacoes;    exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.barbearias;   exception when duplicate_object then null; end;
  end if;
end $$;
