-- 030_seguranca.sql (Supabase ef-saas). Correções de segurança do pedido de 08/12.
-- JÁ APLICADO em produção pelo MCP em 08/12 (testes de isolamento passaram, desfeitos).
-- Não muda regra de negócio: só fecha portas que não deviam estar abertas para a API pública.

-- 1) Funções de gatilho e auxiliares internas não podem ser chamadas pela API (/rest/v1/rpc).
--    Gatilhos continuam funcionando (o Postgres não confere EXECUTE na hora do disparo).
revoke execute on function public._agendamento_cliente()          from public, anon, authenticated;
revoke execute on function public._agendamento_cliente_apagado()  from public, anon, authenticated;
revoke execute on function public._ofi_os_antes()                 from public, anon, authenticated;
revoke execute on function public._ofi_pago()                     from public, anon, authenticated;
revoke execute on function public._sync_ocupacao_agendamento()    from public, anon, authenticated;
revoke execute on function public._sync_ocupacao_reserva()        from public, anon, authenticated;
revoke execute on function public._reabrir_confirmacao()          from public, anon, authenticated;
revoke execute on function public._situacao_ativo()               from public, anon, authenticated;
revoke execute on function public._fid_conta(uuid, text)          from public, anon, authenticated;
revoke execute on function public._fid_publica(public.barbearias) from public, anon, authenticated;
revoke execute on function public._min(text)                      from public, anon, authenticated;
revoke execute on function public._hash(text)                     from public, anon, authenticated;
revoke execute on function public._fone_cli(text)                 from public, anon, authenticated;
revoke execute on function public._valor_sinal(jsonb, numeric)    from public, anon, authenticated;
revoke execute on function public._dia_no_mes(date, integer)      from public, anon, authenticated;
revoke execute on function public._add_mes(date, integer, integer) from public, anon, authenticated;
revoke execute on function public._primeiro_vencimento(date, integer) from public, anon, authenticated;

-- 2) Ações que exigem login (conferem e_membro dentro): anon não precisa nem tentar.
revoke execute on function public.confirmar_sinal(uuid)              from public, anon;
revoke execute on function public.recusar_sinal(uuid)                from public, anon;
revoke execute on function public.expirar_sinais(uuid)               from public, anon;
revoke execute on function public.fidelidade_ajustar(uuid, integer)  from public, anon;
revoke execute on function public.fidelidade_resgatar(uuid, text)    from public, anon;
revoke execute on function public.pode_gravar_logo(text)             from public, anon;

-- 3) search_path fixo nas funções que não tinham (evita sequestro por schema).
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proconfig is null and p.prokind = 'f'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public', r.sig);
  end loop;
end $$;

-- 4) Extensão fora do schema public (a API não deve enxergar extensões).
create schema if not exists extensions;
alter extension btree_gist set schema extensions;

-- 5) Logo: SVG pode carregar script quando aberto direto no navegador. Só PNG, JPG e WEBP.
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp'] where id = 'logos';

-- 6) Limite de tentativas por IP nos pontos públicos de escrita (anti-spam de agendamento).
create table if not exists public.limite_chamadas (
  chave text primary key,
  janela timestamptz not null default now(),
  n integer not null default 0
);
alter table public.limite_chamadas enable row level security;   -- sem políticas: só as funções internas mexem

create or replace function public._limitar(p_nome text, p_max integer, p_minutos integer)
returns void language plpgsql security definer set search_path = public as $$
declare
  ip text := coalesce(nullif(btrim(split_part(coalesce(current_setting('request.headers', true), '{}')::json->>'x-forwarded-for', ',', 1)), ''), 'sem-ip');
  k text := p_nome || ':' || ip;
  r limite_chamadas;
begin
  insert into limite_chamadas as l (chave, janela, n) values (k, now(), 1)
  on conflict (chave) do update set
    janela = case when l.janela < now() - make_interval(mins => p_minutos) then now() else l.janela end,
    n      = case when l.janela < now() - make_interval(mins => p_minutos) then 1 else l.n + 1 end
  returning * into r;
  if r.n > p_max then raise exception 'MUITAS_TENTATIVAS'; end if;
end $$;
revoke execute on function public._limitar(text, integer, integer) from public, anon, authenticated;

-- reservar_horario: 60 por 10 min por IP
alter function public.reservar_horario(uuid, text, text, date, text, text) rename to _reservar_horario_core;
create or replace function public.reservar_horario(p_barbearia uuid, p_servico text, p_barbeiro text, p_data date, p_hora text, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin perform _limitar('reservar', 60, 10); return _reservar_horario_core(p_barbearia, p_servico, p_barbeiro, p_data, p_hora, p_token); end $$;

-- cliente_entrar: 30 por 10 min por IP
alter function public.cliente_entrar(text, text, text) rename to _cliente_entrar_core;
create or replace function public.cliente_entrar(p_loja text, p_nome text, p_telefone text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin perform _limitar('entrar', 30, 10); return _cliente_entrar_core(p_loja, p_nome, p_telefone); end $$;

-- confirmar_agendamento: 30 por 10 min por IP
alter function public.confirmar_agendamento(uuid, text, text, text, jsonb) rename to _confirmar_agendamento_core;
create or replace function public.confirmar_agendamento(p_reserva uuid, p_token text, p_nome text, p_telefone text, p_produtos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin perform _limitar('confirmar', 30, 10); return _confirmar_agendamento_core(p_reserva, p_token, p_nome, p_telefone, p_produtos); end $$;

-- avisar_sinal_pago ("já paguei"): 30 por 10 min por IP
alter function public.avisar_sinal_pago(uuid, text) rename to _avisar_sinal_pago_core;
create or replace function public.avisar_sinal_pago(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin perform _limitar('sinal', 30, 10); return _avisar_sinal_pago_core(p_id, p_token); end $$;

-- as cópias internas só são chamadas pelas de cima
revoke execute on function public._reservar_horario_core(uuid, text, text, date, text, text) from public, anon, authenticated;
revoke execute on function public._cliente_entrar_core(text, text, text) from public, anon, authenticated;
revoke execute on function public._confirmar_agendamento_core(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public._avisar_sinal_pago_core(uuid, text) from public, anon, authenticated;
grant execute on function public.reservar_horario(uuid, text, text, date, text, text) to anon, authenticated;
grant execute on function public.cliente_entrar(text, text, text) to anon, authenticated;
grant execute on function public.confirmar_agendamento(uuid, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.avisar_sinal_pago(uuid, text) to anon, authenticated;
