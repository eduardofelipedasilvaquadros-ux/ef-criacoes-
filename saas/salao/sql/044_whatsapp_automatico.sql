-- =====================================================================
-- 044 · Plano com WhatsApp automático (API oficial da Meta)
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez), depois do 043.
-- Depois publique a função:  supabase functions deploy wpp-enviar --no-verify-jwt
-- (ver saas/barbearia/WHATSAPP-AUTOMATICO.md)
--
-- Dois planos por barbearia (só a EF muda, em EF Clientes):
--   'basico'   (R$ 69,00)  : tudo como hoje. Os botões do WhatsApp com a
--                            mensagem pronta continuam (um toque por cliente).
--   'whatsapp' (R$ 109,90) : a barbearia manda sozinha, pelo número da EF:
--      1. confirmação logo que o cliente agenda (ou quando o horário muda);
--      2. lembrete X horas antes (padrão 3);
--      3. aviso quando a BARBEARIA cancela o horário.
--   O cliente só recebe se aceitou na hora de agendar (regra da Meta e da LGPD).
--
-- Como funciona:
--   gatilho em agendamentos  -> fila wpp_envios (uma linha por mensagem)
--   pg_cron 10/10 min        -> põe os lembretes na fila
--   fila recebeu linha       -> pg_net chama a função wpp-enviar, que manda
--                               os modelos aprovados na Meta e marca o resultado.
-- A chave "chave" (horário + tipo + dia/hora) impede mandar a mesma coisa duas vezes.
-- Nada sai se a barbearia não estiver no plano 'whatsapp' e ativa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Plano da barbearia e aceite do cliente
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists plano_ef text not null default 'basico';
do $$ begin
  alter table public.barbearias add constraint barbearias_plano_ef check (plano_ef in ('basico', 'whatsapp'));
exception when duplicate_object then null; end $$;
-- o dono LÊ o plano (para o painel saber o que mostrar), mas não muda: a coluna
-- não entra no "grant update (...)" do 001. Só ef_definir_plano (admin EF) muda.

alter table public.agendamentos add column if not exists wpp_aceite_em timestamptz;   -- cliente aceitou receber no WhatsApp

-- ---------------------------------------------------------------------
-- 2. Fila de mensagens
-- ---------------------------------------------------------------------
create table if not exists public.wpp_envios (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  tipo           text not null check (tipo in ('confirmacao', 'lembrete', 'cancelamento')),
  chave          text not null unique,                       -- não repete a mesma mensagem
  telefone       text not null check (telefone ~ '^55[0-9]{10,11}$'),
  status         text not null default 'pendente'
                 check (status in ('pendente', 'enviando', 'enviado', 'simulado', 'erro', 'cancelado')),
  tentativas     int  not null default 0,
  erro           text not null default '',
  meta_id        text not null default '',                   -- id da mensagem na Meta (wamid...)
  criado_em      timestamptz not null default now(),
  enviado_em     timestamptz
);
create index if not exists wpp_envios_fila on public.wpp_envios(criado_em) where status in ('pendente', 'erro');
create index if not exists wpp_envios_loja_mes on public.wpp_envios(barbearia_id, criado_em);
alter table public.wpp_envios enable row level security;
revoke all on public.wpp_envios from anon, authenticated;
-- o dono vê as mensagens da própria loja (lista "Últimas mensagens" no painel); gravar, só o servidor
drop policy if exists "membro ve envios" on public.wpp_envios;
create policy "membro ve envios" on public.wpp_envios for select to authenticated using (e_dono(barbearia_id));
grant select on public.wpp_envios to authenticated;

-- telefone do cliente no formato da Meta (55 + DDD + número) ou null
create or replace function public._wpp_fone(t text) returns text
language sql immutable as $$ select case when _fone_cli(t) is not null then '55' || _fone_cli(t) end $$;

-- a loja pode mandar? (plano com WhatsApp, ativa, barbearia)
create or replace function public._wpp_loja_ok(b public.barbearias) returns boolean
language sql stable as $$ select b.ativo and b.nicho = 'barbearia' and b.plano_ef = 'whatsapp' $$;

-- liga/desliga de cada mensagem fica em barbearias.avisos (o dono muda no painel). Padrão: tudo ligado.
create or replace function public._wpp_liga(b public.barbearias, k text) returns boolean
language sql stable as $$ select coalesce((b.avisos->>k)::boolean, true) $$;

-- ---------------------------------------------------------------------
-- 3. Gatilho: confirmação e cancelamento entram na fila
-- ---------------------------------------------------------------------
create or replace function public._wpp_agendamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare b barbearias; fone text; futuro boolean;
begin
  if new.wpp_aceite_em is null then return new; end if;
  select * into b from barbearias where id = new.barbearia_id;
  if not found or not _wpp_loja_ok(b) then return new; end if;
  fone := _wpp_fone(new.telefone);
  if fone is null then return new; end if;
  futuro := ((new.data + new.hora) at time zone b.fuso) > now();

  -- mudou dia/hora: a confirmação e o lembrete do horário antigo não saem mais
  if tg_op = 'UPDATE' and (new.data is distinct from old.data or new.hora is distinct from old.hora) then
    update wpp_envios set status = 'cancelado', erro = 'horario_mudou'
    where agendamento_id = new.id and tipo in ('confirmacao', 'lembrete') and status in ('pendente', 'erro');
  end if;

  -- confirmação: aceitou agora, virou "agendado" (sinal pago) ou a barbearia mudou dia/hora
  if new.status = 'agendado' and futuro and _wpp_liga(b, 'wpp_confirmacao')
     and (tg_op = 'INSERT' or old.wpp_aceite_em is null or old.status is distinct from 'agendado'
          or new.data is distinct from old.data or new.hora is distinct from old.hora) then
    insert into wpp_envios (barbearia_id, agendamento_id, tipo, chave, telefone)
    values (b.id, new.id, 'confirmacao', new.id || ':confirmacao:' || new.data || ' ' || to_char(new.hora, 'HH24:MI'), fone)
    on conflict (chave) do nothing;
  end if;

  if tg_op = 'UPDATE' and new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    -- o que ainda não saiu deste horário não sai mais
    update wpp_envios set status = 'cancelado' where agendamento_id = new.id and status in ('pendente', 'erro');
    -- aviso só quando quem cancelou foi a barbearia (o cliente que cancelou já sabe;
    -- e no "remarcar" o app cancela o antigo sozinho)
    if not new.cancelado_pelo_cliente and futuro and old.status in ('agendado', 'aguardando_sinal')
       and _wpp_liga(b, 'wpp_cancelamento') then
      insert into wpp_envios (barbearia_id, agendamento_id, tipo, chave, telefone)
      values (b.id, new.id, 'cancelamento', new.id || ':cancelamento', fone)
      on conflict (chave) do nothing;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists agendamentos_wpp on public.agendamentos;
create trigger agendamentos_wpp after insert or update of status, data, hora, wpp_aceite_em on public.agendamentos
  for each row execute function public._wpp_agendamento();

-- ---------------------------------------------------------------------
-- 4. Lembretes: o pg_cron chama de 10 em 10 minutos
--    Não manda lembrete para quem agendou já dentro da janela (a confirmação basta).
-- ---------------------------------------------------------------------
create or replace function public._wpp_lembretes_enfileirar() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with alvo as (
    select a.id, a.barbearia_id, _wpp_fone(a.telefone) as fone, a.data, a.hora
    from agendamentos a join barbearias b on b.id = a.barbearia_id
    where a.status = 'agendado' and a.wpp_aceite_em is not null
      and _wpp_loja_ok(b) and _wpp_liga(b, 'wpp_lembrete')
      and a.data between (now() at time zone b.fuso)::date and (now() at time zone b.fuso)::date + 2
      and ((a.data + a.hora) at time zone b.fuso) > now() + interval '15 minutes'
      and ((a.data + a.hora) at time zone b.fuso) <= now() + make_interval(hours => least(24, greatest(1, coalesce((b.avisos->>'wpp_lembrete_horas')::int, 3))))
      and a.wpp_aceite_em < ((a.data + a.hora) at time zone b.fuso) - make_interval(hours => least(24, greatest(1, coalesce((b.avisos->>'wpp_lembrete_horas')::int, 3))))
  )
  insert into wpp_envios (barbearia_id, agendamento_id, tipo, chave, telefone)
  select barbearia_id, id, 'lembrete', id || ':lembrete:' || data || ' ' || to_char(hora, 'HH24:MI'), fone
  from alvo where fone is not null
  on conflict (chave) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 5. Funções do servidor (só a função wpp-enviar, com service_role)
-- ---------------------------------------------------------------------
-- pega até p_limite mensagens, marca "enviando" (ninguém pega duas vezes) e devolve
-- os dados para montar o modelo. O que perdeu o sentido (horário cancelado, já
-- passou, loja saiu do plano) vira "cancelado" aqui mesmo.
create or replace function public._wpp_pegar(p_limite int default 50) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  update wpp_envios e set status = 'cancelado', erro = 'nao_vale_mais'
  from barbearias b
  where b.id = e.barbearia_id and e.status in ('pendente', 'erro')
    and (not _wpp_loja_ok(b)
         or e.agendamento_id is null
         or exists (select 1 from agendamentos a where a.id = e.agendamento_id
                     and (((a.data + a.hora) at time zone b.fuso) <= now()
                          or (e.tipo <> 'cancelamento' and a.status <> 'agendado')
                          -- confirmação/lembrete de um dia/hora que já mudou
                          or (e.tipo <> 'cancelamento' and e.chave <> a.id || ':' || e.tipo || ':' || a.data || ' ' || to_char(a.hora, 'HH24:MI')))));

  with alvo as (
    select e.id from wpp_envios e
    where (e.status = 'pendente' or (e.status = 'erro' and e.tentativas < 3))
      and e.criado_em > now() - interval '1 day'
    order by e.criado_em
    limit greatest(1, least(200, coalesce(p_limite, 50)))
    for update skip locked
  ), marca as (
    update wpp_envios e set status = 'enviando', tentativas = e.tentativas + 1
    from alvo where e.id = alvo.id returning e.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'tipo', m.tipo, 'telefone', m.telefone,
      'cliente', split_part(btrim(a.cliente), ' ', 1),
      'loja', b.nome, 'slug', b.slug, 'whatsapp_loja', b.whatsapp,
      'servico', a.servico_nome,
      'barbeiro', coalesce((select x->>'nome' from jsonb_array_elements(b.barbeiros) x where x->>'id' = a.barbeiro_id limit 1), ''),
      'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'),
      'hoje', (now() at time zone b.fuso)::date,
      'link_codigo', coalesce(a.link_codigo, ''))
    order by m.criado_em), '[]')
  into r
  from marca m join agendamentos a on a.id = m.agendamento_id join barbearias b on b.id = m.barbearia_id;
  return r;
end $$;

-- resultado do envio. p_definitivo = erro que não adianta tentar de novo (número sem WhatsApp etc.)
create or replace function public._wpp_marcar(p_id uuid, p_status text, p_meta_id text default '', p_erro text default '', p_definitivo boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('enviado', 'simulado', 'erro', 'pendente') then raise exception 'STATUS_INVALIDO'; end if;
  update wpp_envios set
    status = p_status,
    meta_id = left(coalesce(p_meta_id, ''), 200),
    erro = left(coalesce(p_erro, ''), 300),
    enviado_em = case when p_status in ('enviado', 'simulado') then now() else enviado_em end,
    tentativas = case when p_definitivo then 99 when p_status = 'pendente' then greatest(0, tentativas - 1) else tentativas end
  where id = p_id and status = 'enviando';
  return found;
end $$;

-- ---------------------------------------------------------------------
-- 6. Funções do app do cliente (público, sem login)
-- ---------------------------------------------------------------------
-- a tela de agendar pergunta se a loja manda pelo WhatsApp (mostra a caixinha de aceite)
create or replace function public.wpp_publico(p_loja uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ativo', _wpp_loja_ok(b) and (_wpp_liga(b, 'wpp_confirmacao') or _wpp_liga(b, 'wpp_lembrete')),
    'confirmacao', _wpp_liga(b, 'wpp_confirmacao'), 'lembrete', _wpp_liga(b, 'wpp_lembrete'))
  from barbearias b where b.id = p_loja;
$$;

-- o cliente marcou "Quero receber no WhatsApp": vale só para o aparelho que agendou (mesmo token)
create or replace function public.wpp_aceitar(p_id uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare a agendamentos; b barbearias;
begin
  if p_token is null or char_length(p_token) < 20 then raise exception 'TOKEN_INVALIDO'; end if;
  select * into a from agendamentos where id = p_id and token_hash = _hash(p_token) for update;
  if not found then raise exception 'HORARIO_NAO_ENCONTRADO'; end if;
  select * into b from barbearias where id = a.barbearia_id;
  if not _wpp_loja_ok(b) then raise exception 'WHATSAPP_DESLIGADO'; end if;
  if _wpp_fone(a.telefone) is null then raise exception 'TELEFONE_INVALIDO'; end if;
  if a.status not in ('agendado', 'aguardando_sinal') or ((a.data + a.hora) at time zone b.fuso) <= now() then raise exception 'NAO_DA_MAIS'; end if;
  if a.wpp_aceite_em is null then
    update agendamentos set wpp_aceite_em = now() where id = a.id;   -- o gatilho põe a confirmação na fila
  end if;
  return true;
end $$;

-- ---------------------------------------------------------------------
-- 7. Painel do dono: situação e uso do mês
-- ---------------------------------------------------------------------
create or replace function public.wpp_situacao(p_loja uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not e_dono(p_loja) then null else jsonb_build_object(
    'plano', b.plano_ef,
    'enviadas_mes', (select count(*) from wpp_envios e where e.barbearia_id = b.id and e.status = 'enviado'
                      and e.enviado_em >= date_trunc('month', now() at time zone b.fuso) at time zone b.fuso),
    'falhas_mes', (select count(*) from wpp_envios e where e.barbearia_id = b.id and e.status = 'erro' and e.tentativas >= 3
                      and e.criado_em >= date_trunc('month', now() at time zone b.fuso) at time zone b.fuso),
    'ultimas', (select coalesce(jsonb_agg(x order by x->>'criado_em' desc), '[]') from (
        select jsonb_build_object('tipo', e.tipo, 'status', e.status, 'criado_em', e.criado_em,
          'cliente', split_part(btrim(coalesce(a.cliente, '')), ' ', 1), 'data', a.data, 'hora', to_char(a.hora, 'HH24:MI')) x
        from wpp_envios e left join agendamentos a on a.id = e.agendamento_id
        where e.barbearia_id = b.id order by e.criado_em desc limit 15) t)) end
  from barbearias b where b.id = p_loja;
$$;

-- ---------------------------------------------------------------------
-- 8. EF Clientes: plano de cada loja e mensagens do mês
-- ---------------------------------------------------------------------
create or replace function public.ef_wpp_resumo() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_object_agg(b.id, jsonb_build_object(
    'plano', b.plano_ef,
    'enviadas_mes', (select count(*) from wpp_envios e where e.barbearia_id = b.id and e.status = 'enviado'
                      and e.enviado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
    'falhas_mes', (select count(*) from wpp_envios e where e.barbearia_id = b.id and e.status = 'erro' and e.tentativas >= 3
                      and e.criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'))), '{}') end
  from barbearias b;
$$;

create or replace function public.ef_definir_plano(p_id uuid, p_plano text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if p_plano not in ('basico', 'whatsapp') then raise exception 'PLANO_INVALIDO'; end if;
  update barbearias set plano_ef = p_plano where id = p_id and nicho = 'barbearia';
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  -- saiu do plano: o que estava na fila não sai mais
  if p_plano = 'basico' then
    update wpp_envios set status = 'cancelado', erro = 'saiu_do_plano' where barbearia_id = p_id and status in ('pendente', 'erro');
  end if;
  return p_plano;
end $$;

-- ---------------------------------------------------------------------
-- 9. Permissões
-- ---------------------------------------------------------------------
revoke execute on function public._wpp_agendamento(), public._wpp_lembretes_enfileirar(), public._wpp_pegar(int),
  public._wpp_marcar(uuid, text, text, text, boolean), public._wpp_fone(text), public._wpp_loja_ok(public.barbearias),
  public._wpp_liga(public.barbearias, text) from public, anon, authenticated;
grant execute on function public._wpp_pegar(int), public._wpp_marcar(uuid, text, text, text, boolean) to service_role;
revoke execute on function public.wpp_publico(uuid), public.wpp_aceitar(uuid, text), public.wpp_situacao(uuid),
  public.ef_wpp_resumo(), public.ef_definir_plano(uuid, text) from public, anon, authenticated;
grant execute on function public.wpp_publico(uuid), public.wpp_aceitar(uuid, text) to anon, authenticated;
grant execute on function public.wpp_situacao(uuid), public.ef_wpp_resumo(), public.ef_definir_plano(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Chamar a função wpp-enviar: quando a fila recebe linha e de 10 em 10 minutos
--     (lembretes + nova tentativa do que falhou)
-- ---------------------------------------------------------------------
create or replace function public._wpp_chamar_envio() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if exists (select 1 from novos) then          -- "on conflict do nothing" que não gravou nada não chama
    perform net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/wpp-enviar',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := '{}'::jsonb);
  end if;
  return null;
end $$;
revoke execute on function public._wpp_chamar_envio() from public, anon, authenticated;
drop trigger if exists wpp_envios_chamar on public.wpp_envios;
create trigger wpp_envios_chamar after insert on public.wpp_envios
  referencing new table as novos for each statement execute function public._wpp_chamar_envio();

do $$
begin
  if exists (select 1 from cron.job where jobname = 'ef-wpp') then perform cron.unschedule('ef-wpp'); end if;
end $$;
select cron.schedule(
  'ef-wpp',
  '*/10 * * * *',
  $job$
    select public._wpp_lembretes_enfileirar();
    select net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/wpp-enviar',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := '{}'::jsonb);
  $job$
);
