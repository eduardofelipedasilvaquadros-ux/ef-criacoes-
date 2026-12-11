-- =====================================================================
-- 043 · Área EF (EF Clientes): pagamentos guardados um a um e
--       avisos no celular da EF quando um prospect mexe na demonstração.
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez), depois do 042.
-- Depois publique a função ef-aviso (sem checar o JWT: quem chama é o banco):
--   supabase functions deploy ef-aviso --no-verify-jwt
-- Usa as mesmas chaves VAPID da push-agendamento (nada de chave nova).
--
-- O que muda:
--  1. ef_pagamentos: cada pagamento de mensalidade (valor, forma, período).
--     ef_registrar_pagamento grava o pagamento e move o vencimento junto
--     (igual ao "Pagou" de antes). ef_desfazer_pagamento apaga um lançado
--     por engano e, se foi o último, volta o vencimento.
--  2. ef_push_inscricoes: aparelhos da EF que recebem os avisos.
--  3. barbearias.demo_marcos: quando o prospect agendou (ou aprovou um
--     orçamento) e tocou em "Quero no meu negócio" na demo.
--     demo_marco grava; só vale para demo aberta nas últimas 2 horas.
--  4. demo_publica ganha p_sou_ef: a demo aberta no aparelho da EF não
--     conta visita nem avisa.
--  5. Gatilho ef_demo_avisa: demo aberta (primeira vez, ou depois de 6 h
--     sem abrir), agendou/aprovou e "Quero" chamam a função ef-aviso.
--  6. ef_resumo_clientes passa a devolver demo_marcos.
-- =====================================================================

create extension if not exists pg_net;

-- ---------- 1. pagamentos ----------
create table if not exists public.ef_pagamentos (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  valor        numeric(10,2) not null check (valor >= 0 and valor <= 100000),
  dias         integer not null check (dias between 0 and 731),
  forma        text not null default 'pix' check (forma in ('pix', 'dinheiro', 'cartao', 'transferencia', 'boleto', 'outro')),
  pago_em      date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  vence_antes  date,            -- vencimento antes deste pagamento (para desfazer)
  vence_depois date,            -- vencimento depois deste pagamento
  obs          text not null default '' check (length(obs) <= 200),
  criado_em    timestamptz not null default now(),
  criado_por   uuid default auth.uid()
);
create index if not exists ef_pagamentos_loja on public.ef_pagamentos (barbearia_id, pago_em desc);
create index if not exists ef_pagamentos_data on public.ef_pagamentos (pago_em desc);

alter table public.ef_pagamentos enable row level security;
drop policy if exists "ef ve pagamentos" on public.ef_pagamentos;
create policy "ef ve pagamentos" on public.ef_pagamentos for select to authenticated using (e_admin_ef());
revoke all on public.ef_pagamentos from anon, authenticated;
grant select on public.ef_pagamentos to authenticated;   -- gravar só pelas funções abaixo

create or replace function public.ef_registrar_pagamento(p_id uuid, p_valor numeric, p_dias integer,
  p_forma text default 'pix', p_pago_em date default null, p_obs text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare b barbearias; hoje date := (now() at time zone 'America/Sao_Paulo')::date; base date; novo date; pid uuid;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if p_valor is null or p_valor < 0 or p_valor > 100000 then raise exception 'VALOR_INVALIDO'; end if;
  if p_dias is null or p_dias < 0 or p_dias > 731 then raise exception 'PERIODO_INVALIDO'; end if;
  if coalesce(p_forma, '') not in ('pix', 'dinheiro', 'cartao', 'transferencia', 'boleto', 'outro') then raise exception 'FORMA_INVALIDA'; end if;
  if p_pago_em is not null and (p_pago_em > hoje or p_pago_em < hoje - 400) then raise exception 'DATA_INVALIDA'; end if;
  select * into b from barbearias where id = p_id for update;
  if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
  base := greatest(coalesce(b.vencimento, hoje), hoje);
  novo := case when p_dias > 0 then base + p_dias else b.vencimento end;
  if p_dias > 0 then
    update barbearias set situacao = 'pagante', vencimento = novo where id = p_id;   -- igual ao "renovar"
  end if;
  insert into ef_pagamentos (barbearia_id, valor, dias, forma, pago_em, vence_antes, vence_depois, obs)
    values (p_id, round(p_valor, 2), p_dias, p_forma, coalesce(p_pago_em, hoje), b.vencimento, novo, left(coalesce(p_obs, ''), 200))
    returning id into pid;
  return (select jsonb_build_object('pagamento_id', pid, 'id', id, 'situacao', situacao, 'vencimento', vencimento) from barbearias where id = p_id);
end $$;

-- apaga um pagamento lançado por engano; se foi o último e o vencimento não mudou depois, volta o vencimento
create or replace function public.ef_desfazer_pagamento(p_pagamento uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p ef_pagamentos; b barbearias; ultimo uuid; voltou boolean := false;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select * into p from ef_pagamentos where id = p_pagamento;
  if not found then raise exception 'PAGAMENTO_NAO_ENCONTRADO'; end if;
  select * into b from barbearias where id = p.barbearia_id for update;
  select id into ultimo from ef_pagamentos where barbearia_id = p.barbearia_id order by criado_em desc limit 1;
  if ultimo = p.id and p.dias > 0 and b.vencimento is not distinct from p.vence_depois then
    update barbearias set vencimento = p.vence_antes where id = b.id;
    voltou := true;
  end if;
  delete from ef_pagamentos where id = p.id;
  return jsonb_build_object('vencimento_voltou', voltou, 'vencimento', (select vencimento from barbearias where id = b.id));
end $$;

revoke all on function public.ef_registrar_pagamento(uuid, numeric, integer, text, date, text) from public, anon;
revoke all on function public.ef_desfazer_pagamento(uuid) from public, anon;
grant execute on function public.ef_registrar_pagamento(uuid, numeric, integer, text, date, text) to authenticated;
grant execute on function public.ef_desfazer_pagamento(uuid) to authenticated;

-- ---------- 2. aparelhos da EF que recebem aviso ----------
create table if not exists public.ef_push_inscricoes (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint  text not null unique,
  p256dh    text not null,
  auth      text not null,
  aparelho  text not null default '',
  avisos    jsonb not null default '{"abriu": true, "agendou": true, "quero": true}',
  criado_em timestamptz not null default now()
);
alter table public.ef_push_inscricoes enable row level security;
drop policy if exists "ef ve seus aparelhos" on public.ef_push_inscricoes;
create policy "ef ve seus aparelhos" on public.ef_push_inscricoes for select to authenticated using (user_id = auth.uid() and e_admin_ef());
drop policy if exists "ef ativa aparelho" on public.ef_push_inscricoes;
create policy "ef ativa aparelho" on public.ef_push_inscricoes for insert to authenticated with check (user_id = auth.uid() and e_admin_ef());
drop policy if exists "ef muda aparelho" on public.ef_push_inscricoes;
create policy "ef muda aparelho" on public.ef_push_inscricoes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and e_admin_ef());
drop policy if exists "ef desliga aparelho" on public.ef_push_inscricoes;
create policy "ef desliga aparelho" on public.ef_push_inscricoes for delete to authenticated using (user_id = auth.uid());
revoke all on public.ef_push_inscricoes from anon;
grant select, insert, update, delete on public.ef_push_inscricoes to authenticated;

-- ---------- 3. marcos da demo ----------
alter table public.barbearias add column if not exists demo_marcos jsonb not null default '{}';

create or replace function public.demo_marco(p_slug text, p_marco text)
returns boolean language plpgsql security definer set search_path = public as $$
declare b barbearias;
begin
  if p_marco not in ('agendou', 'aprovou', 'quero') then return false; end if;
  select * into b from barbearias where slug = lower(p_slug) and situacao in ('lead', 'demo', 'teste') limit 1;
  if not found then return false; end if;
  -- só quem abriu a demo há pouco; cada marco conta uma vez
  if b.demo_visto_em is null or b.demo_visto_em < now() - interval '2 hours' then return false; end if;
  if b.demo_marcos ? p_marco then return false; end if;
  update barbearias set demo_marcos = demo_marcos || jsonb_build_object(p_marco, now()) where id = b.id;
  return true;
end $$;
revoke all on function public.demo_marco(text, text) from public;
grant execute on function public.demo_marco(text, text) to anon, authenticated;

-- ---------- 4. demo_publica: aparelho da EF não conta visita ----------
drop function if exists public.demo_publica(text);
create or replace function public.demo_publica(p_slug text, p_sou_ef boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b barbearias;
begin
  select * into b from barbearias where slug = lower(p_slug) and situacao in ('lead', 'demo', 'teste') limit 1;
  if not found then return null; end if;
  if not coalesce(p_sou_ef, false) and (b.demo_visto_em is null or b.demo_visto_em < now() - interval '2 minutes') then   -- não conta cada recarga
    update barbearias set demo_visto_em = now(), demo_visitas = demo_visitas + 1 where id = b.id;
  end if;
  return jsonb_build_object('slug', b.slug, 'nome', b.nome, 'nicho', b.nicho, 'slogan', b.slogan, 'cidade', b.cidade,
    'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema, 'textos', b.textos,
    'servicos', b.servicos, 'produtos', b.produtos,
    'modulos', jsonb_build_object('vende_produtos', coalesce((b.modulos->>'vende_produtos')::boolean, false)), 'expediente', b.expediente, 'intervalo_min', b.intervalo_min);
end $$;
revoke all on function public.demo_publica(text, boolean) from public;
grant execute on function public.demo_publica(text, boolean) to anon, authenticated;

-- ---------- 5. gatilho: avisa a função ef-aviso ----------
create or replace function public.ef_demo_avisa() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare ev text; eventos text[] := '{}';
begin
  if not exists (select 1 from ef_push_inscricoes) then return new; end if;
  if new.demo_visto_em is not null and new.demo_visto_em is distinct from old.demo_visto_em
     and (old.demo_visto_em is null or old.demo_visto_em < now() - interval '6 hours') then
    eventos := eventos || 'abriu'::text;
  end if;
  foreach ev in array array['agendou', 'aprovou', 'quero'] loop
    if new.demo_marcos ? ev and not coalesce(old.demo_marcos, '{}'::jsonb) ? ev then eventos := eventos || ev; end if;
  end loop;
  foreach ev in array eventos loop
    perform net.http_post(
      url     := 'https://tjvotfcozlxdnaathxfd.supabase.co/functions/v1/ef-aviso',
      headers := '{"content-type":"application/json"}'::jsonb,
      body    := jsonb_build_object('barbearia_id', new.id, 'evento', ev)
    );
  end loop;
  return new;
end $$;

revoke all on function public.ef_demo_avisa() from public, anon, authenticated;   -- só o gatilho chama

drop trigger if exists ef_demo_avisa on public.barbearias;
create trigger ef_demo_avisa after update of demo_visto_em, demo_marcos on public.barbearias
  for each row execute function public.ef_demo_avisa();

-- ---------- 6. ef_resumo_clientes com demo_marcos ----------
create or replace function public.ef_resumo_clientes()
returns jsonb language sql stable security definer set search_path = public, auth as $$
  select case when not e_admin_ef() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'ativo', b.ativo, 'dominio', b.dominio, 'criado_em', b.criado_em,
    'logo_url', b.logo_url, 'tema', b.tema, 'nicho', b.nicho, 'whatsapp', b.whatsapp, 'cidade', b.cidade,
    'situacao', b.situacao, 'vencimento', b.vencimento, 'mensalidade', coalesce(v.mensalidade, 0),
    'valores', case when v.barbearia_id is null then null else to_jsonb(v) - 'barbearia_id' end,
    'contato', b.contato,
    'onboarding', b.onboarding, 'ultimo_contato', b.ultimo_contato, 'demo_visto_em', b.demo_visto_em, 'demo_visitas', b.demo_visitas,
    'demo_marcos', b.demo_marcos,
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
