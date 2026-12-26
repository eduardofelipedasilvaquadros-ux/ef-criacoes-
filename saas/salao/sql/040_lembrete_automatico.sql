-- =====================================================================
-- 040 · Lembrete automático no celular do cliente (Web Push)
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez).
-- Depois publique a função:  supabase functions deploy push-lembrete --no-verify-jwt
--
-- Como funciona:
--  1. A barbearia liga "Lembretes automáticos" em Configurações e escolhe
--     quantas horas antes avisar (padrão 2). Fica em barbearias.avisos:
--     {"lembrete_auto": true, "lembrete_horas": 2}
--  2. Logo depois de agendar, o app pergunta ao cliente se ele quer um
--     lembrete. Se ele tocar em Sim, o celular dele fica inscrito só para
--     ESTE horário (tabela lembrete_push).
--  3. A cada 10 minutos o pg_cron chama a função push-lembrete, que avisa
--     quem está dentro da janela escolhida e marca lembrete_em no horário
--     (o painel mostra "Lembrete enviado" sem precisar do WhatsApp).
--  4. Ao tocar no aviso, o cliente abre o link do horário (?c=...) e pode
--     confirmar, remarcar ou cancelar (mesmo link do SQL 026).
-- Mudou dia ou hora do horário: o lembrete volta a ficar pendente.
-- =====================================================================

alter table public.agendamentos add column if not exists lembrete_auto boolean not null default false;

create table if not exists public.lembrete_push (
  agendamento_id uuid primary key references public.agendamentos(id) on delete cascade,
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  endpoint       text not null,
  p256dh         text not null,
  auth           text not null,
  url            text not null default '',      -- página do app do cliente (para abrir ao tocar)
  criado_em      timestamptz not null default now(),
  enviado_em     timestamptz
);
create index if not exists lembrete_push_pendente on public.lembrete_push(barbearia_id) where enviado_em is null;
-- ninguém lê nem grava direto: só pelas funções abaixo (e a função do servidor)
alter table public.lembrete_push enable row level security;
revoke all on public.lembrete_push from anon, authenticated;

-- o app do cliente pergunta se a barbearia usa o lembrete automático
create or replace function public.lembrete_config(p_loja uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ativo', coalesce((b.avisos->>'lembrete_auto')::boolean, false),
    'horas', least(24, greatest(1, coalesce((b.avisos->>'lembrete_horas')::int, 2))))
  from barbearias b where b.id = p_loja and b.ativo and b.nicho = 'barbearia';
$$;

-- o cliente tocou em "Sim, me avise": grava a inscrição deste celular para este horário.
-- Só vale para o aparelho que agendou (mesmo token do confirmar_agendamento).
create or replace function public.lembrete_ativar(p_id uuid, p_token text, p_endpoint text, p_p256dh text, p_auth text, p_url text default '')
returns boolean language plpgsql security definer set search_path = public as $$
declare a agendamentos; b barbearias;
begin
  if p_token is null or char_length(p_token) < 20 then raise exception 'TOKEN_INVALIDO'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or char_length(coalesce(p_p256dh, '')) not between 20 and 200
     or char_length(coalesce(p_auth, '')) not between 10 and 100 then raise exception 'INSCRICAO_INVALIDA'; end if;
  if coalesce(p_url, '') <> '' and (p_url !~ '^https://' or char_length(p_url) > 500) then raise exception 'INSCRICAO_INVALIDA'; end if;
  select * into a from agendamentos where id = p_id and token_hash = _hash(p_token);
  if not found then raise exception 'HORARIO_NAO_ENCONTRADO'; end if;
  select * into b from barbearias where id = a.barbearia_id;
  if not b.ativo or not coalesce((b.avisos->>'lembrete_auto')::boolean, false) then raise exception 'LEMBRETE_DESLIGADO'; end if;
  if a.status not in ('agendado', 'aguardando_sinal') or ((a.data + a.hora) at time zone b.fuso) <= now() then raise exception 'NAO_DA_MAIS'; end if;
  insert into lembrete_push (agendamento_id, barbearia_id, endpoint, p256dh, auth, url)
  values (a.id, a.barbearia_id, p_endpoint, p_p256dh, p_auth, coalesce(p_url, ''))
  on conflict (agendamento_id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
    url = excluded.url, enviado_em = null, criado_em = now();
  update agendamentos set lembrete_auto = true where id = a.id;
  return true;
end $$;

-- mudou dia, hora ou barbeiro: o lembrete automático volta a valer para o novo horário
create or replace function public._lembrete_push_reabrir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.data is distinct from old.data or new.hora is distinct from old.hora then
    update lembrete_push set enviado_em = null where agendamento_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists lembrete_push_reabrir on public.agendamentos;
create trigger lembrete_push_reabrir after update of data, hora on public.agendamentos
  for each row execute function public._lembrete_push_reabrir();

-- usada só pela função push-lembrete (service_role): pega quem está na janela, marca como enviado
-- na mesma operação (não avisa duas vezes) e devolve o que precisa para montar o aviso
create or replace function public._lembretes_a_enviar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  with alvo as (
    select p.agendamento_id
    from lembrete_push p
    join agendamentos a on a.id = p.agendamento_id
    join barbearias b on b.id = a.barbearia_id
    where p.enviado_em is null and a.status = 'agendado' and b.ativo
      and coalesce((b.avisos->>'lembrete_auto')::boolean, false)
      and ((a.data + a.hora) at time zone b.fuso) > now()
      and ((a.data + a.hora) at time zone b.fuso) <= now() + make_interval(hours => least(24, greatest(1, coalesce((b.avisos->>'lembrete_horas')::int, 2))))
    for update of p skip locked
  ), marca as (
    update lembrete_push p set enviado_em = now() from alvo where p.agendamento_id = alvo.agendamento_id
    returning p.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'agendamento_id', m.agendamento_id, 'endpoint', m.endpoint, 'p256dh', m.p256dh, 'auth', m.auth, 'url', m.url,
      'link_codigo', a.link_codigo, 'cliente', split_part(a.cliente, ' ', 1), 'servico', a.servico_nome,
      'hora', to_char(a.hora, 'HH24:MI'),
      'quando', case when a.data = (now() at time zone b.fuso)::date then 'hoje'
                     when a.data = (now() at time zone b.fuso)::date + 1 then 'amanhã'
                     else to_char(a.data, 'DD/MM') end,
      'barbeiro', coalesce((select x->>'nome' from jsonb_array_elements(b.barbeiros) x where x->>'id' = a.barbeiro_id limit 1), ''),
      'loja', b.nome, 'email', coalesce(b.contato->>'email', ''))), '[]')
  into r
  from marca m join agendamentos a on a.id = m.agendamento_id join barbearias b on b.id = a.barbearia_id;
  update agendamentos set lembrete_em = coalesce(lembrete_em, now())
  where id in (select (x->>'agendamento_id')::uuid from jsonb_array_elements(r) x);
  return r;
end $$;

revoke execute on function public._lembretes_a_enviar(), public._lembrete_push_reabrir() from public, anon, authenticated;
grant execute on function public._lembretes_a_enviar() to service_role;
revoke execute on function public.lembrete_ativar(uuid, text, text, text, text, text), public.lembrete_config(uuid) from public;
grant execute on function public.lembrete_ativar(uuid, text, text, text, text, text), public.lembrete_config(uuid) to anon, authenticated;

-- job de 10 em 10 minutos (recria sempre do mesmo jeito)
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'ef-lembrete-cliente') then
    perform cron.unschedule('ef-lembrete-cliente');
  end if;
end $$;
select cron.schedule(
  'ef-lembrete-cliente',
  '*/10 * * * *',
  $job$
    select net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/push-lembrete',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := '{}'::jsonb
    );
  $job$
);
