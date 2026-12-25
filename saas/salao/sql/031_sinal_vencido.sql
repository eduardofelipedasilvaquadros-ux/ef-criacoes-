-- 031 · Sinal vencido não prende horário
-- 1) "Já paguei" sem confirmação do barbeiro também tem prazo (barbearias.sinal.prazo_aviso_min,
--    padrão 120 min, entre 30 e 720). Depois disso o horário é liberado.
-- 2) O agendamento (balcão ou app) libera antes de gravar as reservas e sinais vencidos.
-- Rodar no SQL Editor de produção, uma vez. Idempotente.

-- 1a. Expira também os sinais já avisados, pelo prazo que está em sinal_expira_em
create or replace function public._expirar_sinais(p_barbearia uuid default null) returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update agendamentos set status = 'cancelado', sinal_situacao = 'expirado'
  where status = 'aguardando_sinal' and sinal_expira_em < now()
    and (p_barbearia is null or barbearia_id = p_barbearia);
  get diagnostics n = row_count;
  return n;
end $$;

-- 1b. "Já paguei" passa a ganhar prazo de confirmação
create or replace function public.avisar_sinal_pago(p_id uuid, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a agendamentos; prazo int;
begin
  select * into a from agendamentos where id = p_id and token_hash = _hash(p_token) for update;
  if not found then raise exception 'AGENDAMENTO_NAO_ENCONTRADO'; end if;
  if a.status <> 'aguardando_sinal' then
    if a.sinal_situacao = 'pago' then return jsonb_build_object('situacao', 'pago'); end if;
    raise exception 'SINAL_EXPIRADO';
  end if;
  if a.sinal_avisado_em is null then
    if a.sinal_expira_em < now() - interval '2 minutes' then raise exception 'SINAL_EXPIRADO'; end if;
    select least(720, greatest(30, coalesce(nullif(b.sinal->>'prazo_aviso_min', '')::int, 120)))
      into prazo from barbearias b where b.id = a.barbearia_id;
    update agendamentos set sinal_avisado_em = now(), sinal_situacao = 'avisado',
           sinal_expira_em = now() + make_interval(mins => coalesce(prazo, 120))
     where id = a.id;
  end if;
  return jsonb_build_object('situacao', 'avisado');
end $$;

-- Já avisados antes desta versão: ganham o prazo a partir do aviso
update agendamentos a set sinal_expira_em = a.sinal_avisado_em + make_interval(mins => 120)
  where a.status = 'aguardando_sinal' and a.sinal_avisado_em is not null;

-- 2. Antes de gravar qualquer agendamento (balcão ou app), solta reservas e sinais vencidos
create or replace function public._limpar_antes_de_agendar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform _limpar_reservas();
  return new;
end $$;

drop trigger if exists agendamentos_a_limpa on public.agendamentos;
create trigger agendamentos_a_limpa before insert on public.agendamentos
  for each row execute function public._limpar_antes_de_agendar();

revoke execute on function public._limpar_antes_de_agendar() from public, anon, authenticated;
