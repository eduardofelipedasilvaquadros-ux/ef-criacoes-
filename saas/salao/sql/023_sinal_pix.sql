-- =====================================================================
-- 023 · Sinal por Pix para agendar (opção do barbeiro)
-- Rode no SQL Editor do Supabase DEPOIS do 022. Pode rodar de novo.
-- Serviço com preço zero (ou coberto por assinatura) nunca pede sinal.
--
-- Como funciona:
--  * O barbeiro liga "Pedir sinal para agendar" em Configurações. Vale
--    para TODOS os clientes que agendam pelo link (balcão nunca pede).
--  * Fica em barbearias.sinal (jsonb): chave Pix, tipo da chave, titular,
--    cidade, valor fixo ou percentual do serviço e prazo para pagar.
--  * Agendou pelo link com o sinal ligado: o agendamento nasce como
--    'aguardando_sinal' (gatilho abaixo; confirmar_agendamento não muda).
--    O horário fica segurado até sinal_expira_em. Se o cliente não pagar
--    nem avisar "já paguei" até lá, o horário volta para a agenda.
--  * O cliente toca "Já paguei": o horário fica segurado até o barbeiro
--    conferir no banco. O barbeiro confirma no painel (confirmar_sinal):
--    vira 'agendado' e o valor entra no caixa como "Sinal" (Pix). Na hora
--    de cobrar o serviço, o painel já desconta o sinal.
--  * Ninguém de fora vê nome nem telefone: o link do cliente só usa as
--    funções abaixo, que conferem o token do aparelho.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Configuração na barbearia
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists sinal jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_sinal_obj check (jsonb_typeof(sinal) = 'object');
exception when duplicate_object then null; end $$;
-- o dono (e a EF) edita pelo painel, como os outros campos do dia a dia
grant update (sinal) on public.barbearias to authenticated;

-- ---------------------------------------------------------------------
-- 2. Campos do sinal no agendamento + status novo
-- ---------------------------------------------------------------------
alter table public.agendamentos add column if not exists sinal_valor     numeric(10,2) check (sinal_valor is null or sinal_valor >= 0);
alter table public.agendamentos add column if not exists sinal_situacao  text
  check (sinal_situacao is null or sinal_situacao in ('aguardando', 'avisado', 'pago', 'expirado', 'recusado'));
alter table public.agendamentos add column if not exists sinal_expira_em timestamptz;   -- até quando o horário fica segurado sem pagamento
alter table public.agendamentos add column if not exists sinal_avisado_em timestamptz;  -- cliente tocou "Já paguei"
alter table public.agendamentos add column if not exists sinal_pago_em   timestamptz;   -- barbeiro conferiu que o Pix chegou

alter table public.agendamentos drop constraint if exists agendamentos_status_check;
alter table public.agendamentos add constraint agendamentos_status_check
  check (status in ('aguardando_sinal','agendado','chegou','atendendo','concluido','falta','cancelado'));

create index if not exists agendamentos_sinal_pend on public.agendamentos(barbearia_id, sinal_expira_em)
  where status = 'aguardando_sinal';

-- ---------------------------------------------------------------------
-- 3. Valor do sinal de um serviço (fixo ou % do preço do serviço)
-- ---------------------------------------------------------------------
create or replace function public._valor_sinal(cfg jsonb, preco numeric) returns numeric
language sql immutable as $$
  select case
    when coalesce((cfg->>'ativo')::boolean, false) = false or coalesce(btrim(cfg->>'chave'), '') = '' then null
    when cfg->>'modo' = 'percentual' then
      round(coalesce(preco, 0) * least(100, greatest(0, coalesce(nullif(cfg->>'valor', '')::numeric, 0))) / 100, 2)
    when coalesce(preco, 0) <= 0 then 0                      -- serviço sem preço (ou coberto por assinatura): sem sinal
    else least(preco, greatest(0, coalesce(nullif(cfg->>'valor', '')::numeric, 0)))
  end;
$$;

-- ---------------------------------------------------------------------
-- 4. Gatilho: agendamento pelo link com sinal ligado nasce "aguardando"
-- ---------------------------------------------------------------------
create or replace function public._sinal_no_agendamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare b barbearias; v numeric; prazo int; inicio timestamptz;
begin
  if new.origem <> 'app' or new.status <> 'agendado' then return new; end if;
  select * into b from barbearias where id = new.barbearia_id;
  v := _valor_sinal(b.sinal, new.preco);
  if v is null or v < 1 then return new; end if;            -- desligado ou valor simbólico: agenda direto
  -- no máximo 2 sinais pendentes por WhatsApp (evita segurar a agenda de propósito)
  if (select count(*) from agendamentos
      where barbearia_id = b.id and status = 'aguardando_sinal'
        and regexp_replace(telefone, '\D', '', 'g') = regexp_replace(new.telefone, '\D', '', 'g')) >= 2 then
    raise exception 'LIMITE_SINAIS';
  end if;
  prazo := least(120, greatest(5, coalesce(nullif(b.sinal->>'prazo_min', '')::int, 15)));
  inicio := (new.data + new.hora) at time zone b.fuso;
  new.status := 'aguardando_sinal';
  new.sinal_valor := v;
  new.sinal_situacao := 'aguardando';
  new.sinal_expira_em := least(now() + make_interval(mins => prazo), greatest(inicio, now() + interval '5 minutes'));
  return new;
end $$;

-- nome com "zz": o Postgres roda os gatilhos BEFORE em ordem alfabética, então este roda por
-- último e já vê o preço final (ex.: a assinatura zera o preço e aí não há sinal)
drop trigger if exists agendamentos_zz_sinal on public.agendamentos;
create trigger agendamentos_zz_sinal before insert on public.agendamentos
  for each row execute function public._sinal_no_agendamento();

-- ---------------------------------------------------------------------
-- 5. Ocupação: 'aguardando_sinal' também segura o horário (com prazo)
--    (mesma função do 001, com o status novo e o prazo do sinal)
-- ---------------------------------------------------------------------
create or replace function public._sync_ocupacao_agendamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini int;
begin
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status and new.data = old.data and new.hora = old.hora
     and new.duracao = old.duracao and new.barbeiro_id = old.barbeiro_id
     and new.sinal_expira_em is not distinct from old.sinal_expira_em
     and new.sinal_avisado_em is not distinct from old.sinal_avisado_em then
    return new;                                   -- mudou só pagamento, aviso etc.
  end if;
  delete from ocupacoes where agendamento_id = new.id;
  if new.status in ('aguardando_sinal','agendado','chegou','atendendo','concluido') then
    ini := extract(hour from new.hora)::int * 60 + extract(minute from new.hora)::int;
    insert into ocupacoes (barbearia_id, barbeiro_id, data, ini_min, fim_min, faixa, agendamento_id, expira_em)
    values (new.barbearia_id, new.barbeiro_id, new.data, ini, ini + new.duracao,
            tsrange(new.data + new.hora, new.data + new.hora + make_interval(mins => new.duracao)), new.id,
            case when new.status = 'aguardando_sinal' and new.sinal_avisado_em is null then new.sinal_expira_em end);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 6. Sinal vencido sem aviso de pagamento: cancela e libera o horário.
--    Roda sozinho sempre que alguém toca num horário (reservar_horario
--    chama _limpar_reservas) e quando o painel está aberto.
-- ---------------------------------------------------------------------
create or replace function public._expirar_sinais(p_barbearia uuid default null) returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update agendamentos set status = 'cancelado', sinal_situacao = 'expirado'
  where status = 'aguardando_sinal' and sinal_avisado_em is null and sinal_expira_em < now()
    and (p_barbearia is null or barbearia_id = p_barbearia);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public._limpar_reservas() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from reservas where expira_em < now();
  perform _expirar_sinais(null);
end $$;

-- ---------------------------------------------------------------------
-- 7. Funções do link do cliente (público, sem login)
-- ---------------------------------------------------------------------

-- Dados do Pix da loja (só quando o sinal está ligado). Chave Pix é
-- feita para ser divulgada: é o que o cliente precisa para pagar.
create or replace function public.sinal_publico(p_loja text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when _valor_sinal(b.sinal, 100) is null then jsonb_build_object('ativo', false)
  else jsonb_build_object('ativo', true,
    'modo', coalesce(b.sinal->>'modo', 'fixo'), 'valor', coalesce(nullif(b.sinal->>'valor', '')::numeric, 0),
    'chave', btrim(b.sinal->>'chave'), 'chave_tipo', coalesce(b.sinal->>'chave_tipo', ''),
    'titular', coalesce(b.sinal->>'titular', b.nome), 'cidade', coalesce(nullif(b.sinal->>'cidade', ''), b.cidade),
    'prazo_min', least(120, greatest(5, coalesce(nullif(b.sinal->>'prazo_min', '')::int, 15))),
    'regra', coalesce(b.sinal->>'regra', '')) end
  from barbearias b
  where b.ativo and b.nicho = 'barbearia' and (b.slug = lower(p_loja) or b.dominio = lower(p_loja) or b.id::text = p_loja)
  limit 1;
$$;

-- Sinais deste aparelho (pendentes e pagos, para "Meus horários")
create or replace function public.meus_sinais(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'barbearia_id', a.barbearia_id, 'status', a.status,
    'valor', a.sinal_valor, 'situacao', a.sinal_situacao, 'expira_em', a.sinal_expira_em,
    'avisado_em', a.sinal_avisado_em, 'pago_em', a.sinal_pago_em, 'preco', a.preco,
    'servico_nome', a.servico_nome, 'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'))
    order by a.data, a.hora), '[]')
  from agendamentos a
  where p_token is not null and char_length(p_token) >= 20 and a.token_hash = _hash(p_token)
    and a.sinal_valor is not null and a.data >= current_date - 30;
$$;

-- Cliente avisa "Já paguei": segura o horário até o barbeiro conferir
create or replace function public.avisar_sinal_pago(p_id uuid, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a agendamentos;
begin
  select * into a from agendamentos where id = p_id and token_hash = _hash(p_token) for update;
  if not found then raise exception 'AGENDAMENTO_NAO_ENCONTRADO'; end if;
  if a.status <> 'aguardando_sinal' then
    if a.sinal_situacao = 'pago' then return jsonb_build_object('situacao', 'pago'); end if;
    raise exception 'SINAL_EXPIRADO';
  end if;
  if a.sinal_avisado_em is null then
    if a.sinal_expira_em < now() - interval '2 minutes' then raise exception 'SINAL_EXPIRADO'; end if;
    update agendamentos set sinal_avisado_em = now(), sinal_situacao = 'avisado' where id = a.id;
  end if;
  return jsonb_build_object('situacao', 'avisado');
end $$;

-- O cliente pode cancelar enquanto espera o sinal (mesma regra do 001 + status novo)
create or replace function public.cancelar_meu_agendamento(p_id uuid, p_token text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update agendamentos a set status = 'cancelado', cancelado_pelo_cliente = true
  from barbearias b
  where a.id = p_id and b.id = a.barbearia_id and a.token_hash = _hash(p_token)
    and a.status in ('agendado', 'aguardando_sinal')
    and (a.data + a.hora) > (now() at time zone b.fuso);
  return found;
end $$;

-- ---------------------------------------------------------------------
-- 8. Funções do painel (só quem é da barbearia)
-- ---------------------------------------------------------------------

-- O Pix chegou: confirma o horário e lança o sinal no caixa (mesma transação)
create or replace function public.confirmar_sinal(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a agendamentos; b barbearias; agora timestamp; mv uuid;
begin
  select * into a from agendamentos where id = p_id for update;
  if not found or not e_membro(a.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  if a.sinal_valor is null then raise exception 'SEM_SINAL'; end if;
  if a.sinal_situacao = 'pago' then raise exception 'SINAL_JA_CONFIRMADO'; end if;
  if a.status not in ('aguardando_sinal', 'cancelado') then raise exception 'SINAL_JA_CONFIRMADO'; end if;
  select * into b from barbearias where id = a.barbearia_id;
  agora := now() at time zone b.fuso;
  -- cancelado por prazo e o Pix chegou depois: volta para a agenda se o horário ainda estiver livre
  update agendamentos set status = 'agendado', sinal_situacao = 'pago', sinal_pago_em = now(),
         cancelado_pelo_cliente = false
  where id = a.id;
  insert into movimentos (barbearia_id, data, hora, tipo, categoria, descricao, cliente, barbeiro_id,
                          agendamento_id, valor, forma)
  values (b.id, agora::date, agora::time, 'entrada', 'Sinal',
          left('Sinal Pix · ' || a.servico_nome || ' ' || to_char(a.data, 'DD/MM') || ' ' || to_char(a.hora, 'HH24:MI') || ' - ' || a.cliente, 300),
          a.cliente, a.barbeiro_id, a.id, a.sinal_valor, 'pix')
  returning id into mv;
  return jsonb_build_object('id', a.id, 'status', 'agendado', 'valor', a.sinal_valor, 'movimento_id', mv);
exception when exclusion_violation then
  raise exception 'HORARIO_OCUPADO';
end $$;

-- O Pix não chegou: cancela e libera o horário
create or replace function public.recusar_sinal(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare a agendamentos;
begin
  select * into a from agendamentos where id = p_id for update;
  if not found or not e_membro(a.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  if a.status <> 'aguardando_sinal' then return false; end if;
  update agendamentos set status = 'cancelado', sinal_situacao = 'recusado' where id = a.id;
  return true;
end $$;

-- Painel aberto: libera os horários com sinal vencido desta loja
create or replace function public.expirar_sinais(p_barbearia uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
begin
  if not e_membro(p_barbearia) then raise exception 'SEM_PERMISSAO'; end if;
  return _expirar_sinais(p_barbearia);
end $$;

-- ---------------------------------------------------------------------
-- 9. Permissões
-- ---------------------------------------------------------------------
revoke execute on function public._valor_sinal(jsonb, numeric), public._sinal_no_agendamento(),
  public._expirar_sinais(uuid), public._limpar_reservas() from public, anon, authenticated;
revoke execute on function public.sinal_publico(text), public.meus_sinais(text), public.avisar_sinal_pago(uuid, text),
  public.cancelar_meu_agendamento(uuid, text), public.confirmar_sinal(uuid), public.recusar_sinal(uuid),
  public.expirar_sinais(uuid) from public;
grant execute on function public.sinal_publico(text), public.meus_sinais(text), public.avisar_sinal_pago(uuid, text),
  public.cancelar_meu_agendamento(uuid, text) to anon, authenticated;
grant execute on function public.confirmar_sinal(uuid), public.recusar_sinal(uuid), public.expirar_sinais(uuid) to authenticated;

-- Tempo real: agendamentos, ocupacoes, movimentos e barbearias já estão na
-- publicação supabase_realtime (001). Nada novo a ligar.
