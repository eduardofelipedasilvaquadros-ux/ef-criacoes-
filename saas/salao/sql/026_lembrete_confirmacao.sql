-- =====================================================================
-- 026 · Lembrete do dia anterior com confirmação pelo link
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez).
--
-- Como funciona (sem API paga de WhatsApp):
--  1. No Início do painel aparece "Amanhã": todos os horários do dia
--     seguinte, com botão "Enviar lembrete" (abre o WhatsApp com a
--     mensagem pronta) e "Enviar todos" (um toque por cliente).
--  2. A mensagem leva um link só daquele horário:
--        .../saas/barbearia/?b=SLUG&c=CODIGO
--     O cliente abre e toca em Confirmar, Remarcar ou Cancelar.
--  3. A resposta aparece no painel na hora (tempo real):
--     confirmou / aguardando / cancelou. Cancelou = o horário volta
--     para a agenda sozinho (mesma trava de ocupações do 001).
--
-- Segurança: o código do link tem 80 bits aleatórios e só abre UM
-- horário. O público não lê a tabela agendamentos: só estas funções,
-- que devolvem o primeiro nome, serviço, barbeiro, data e hora.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas novas
-- ---------------------------------------------------------------------
alter table public.agendamentos add column if not exists cliente_confirmou_em timestamptz;   -- cliente tocou em "Confirmar"
alter table public.agendamentos add column if not exists link_codigo text;                   -- código do link de confirmação

-- código aleatório (20 caracteres hexadecimais) para todo agendamento novo
alter table public.agendamentos alter column link_codigo
  set default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
-- agendamentos que já existem e ainda vão acontecer também ganham código
update public.agendamentos set link_codigo = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)
 where link_codigo is null and data >= current_date - 1;
create unique index if not exists agendamentos_link_codigo on public.agendamentos(link_codigo) where link_codigo is not null;

-- configurações de aviso que o próprio barbeiro liga/desliga no painel
alter table public.barbearias add column if not exists avisos jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_avisos_obj check (jsonb_typeof(avisos) = 'object');
exception when duplicate_object then null; end $$;
grant update (avisos) on public.barbearias to authenticated;

-- ---------------------------------------------------------------------
-- 2. Mudou data, hora ou barbeiro no painel: a confirmação antiga não vale mais
-- ---------------------------------------------------------------------
create or replace function public._reabrir_confirmacao() returns trigger
language plpgsql as $$
begin
  if new.data is distinct from old.data or new.hora is distinct from old.hora or new.barbeiro_id is distinct from old.barbeiro_id then
    new.cliente_confirmou_em := null;
    new.lembrete_em := null;
  end if;
  if new.link_codigo is null then
    new.link_codigo := substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
  end if;
  return new;
end $$;

drop trigger if exists agendamentos_reabrir_confirmacao on public.agendamentos;
create trigger agendamentos_reabrir_confirmacao before update on public.agendamentos
  for each row execute function public._reabrir_confirmacao();

-- ---------------------------------------------------------------------
-- 3. Funções do link (público, sem login)
-- ---------------------------------------------------------------------

-- O que a tela do cliente mostra ao abrir o link do lembrete
create or replace function public.agendamento_pelo_link(p_codigo text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id, 'barbearia_id', a.barbearia_id, 'slug', b.slug,
    'cliente', split_part(btrim(a.cliente), ' ', 1),
    'servico_id', a.servico_id, 'servico_nome', a.servico_nome, 'barbeiro_id', a.barbeiro_id,
    'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco, 'status', a.status,
    'confirmado', a.cliente_confirmou_em is not null,
    'pode_mexer', a.status = 'agendado' and (a.data + a.hora) > (now() at time zone b.fuso))
  from agendamentos a join barbearias b on b.id = a.barbearia_id
  where p_codigo ~ '^[0-9a-f]{20}$' and a.link_codigo = p_codigo and b.ativo
  limit 1;
$$;

-- p_acao: 'confirmar' ou 'cancelar'. Remarcar = o app agenda o novo horário e depois cancela este.
create or replace function public.responder_lembrete(p_codigo text, p_acao text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a agendamentos; b barbearias;
begin
  if p_codigo is null or p_codigo !~ '^[0-9a-f]{20}$' then raise exception 'LINK_INVALIDO'; end if;
  if p_acao not in ('confirmar', 'cancelar') then raise exception 'ACAO_INVALIDA'; end if;
  select * into a from agendamentos where link_codigo = p_codigo for update;
  if not found then raise exception 'LINK_INVALIDO'; end if;
  select * into b from barbearias where id = a.barbearia_id and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  if a.status <> 'agendado' or (a.data + a.hora) <= (now() at time zone b.fuso) then raise exception 'NAO_DA_MAIS'; end if;

  if p_acao = 'confirmar' then
    update agendamentos set cliente_confirmou_em = coalesce(cliente_confirmou_em, now()) where id = a.id;
  else
    update agendamentos set status = 'cancelado', cancelado_pelo_cliente = true where id = a.id;   -- libera o horário (gatilho do 001)
  end if;
  return agendamento_pelo_link(p_codigo);
end $$;

revoke execute on function public.agendamento_pelo_link(text), public.responder_lembrete(text, text) from public;
grant execute on function public.agendamento_pelo_link(text), public.responder_lembrete(text, text) to anon, authenticated;
revoke execute on function public._reabrir_confirmacao() from public, anon, authenticated;
