-- =========================================================
-- 050 · Preço por comprimento do cabelo (app do salão)
-- Um serviço pode ter comprimentos: barbearias.servicos[].comprimentos = [{"id":"curto","nome":"Curto","preco":120}, ...]
-- Sem a lista, nada muda: o preço continua o do serviço (e o do barbeiro, sql/042).
-- 1) reservas e agendamentos guardam o comprimento escolhido.
-- 2) reservar_com_comprimento: a cliente escolhe o comprimento antes do horário.
-- 3) confirmar grava o preço do comprimento escolhido.
-- NÃO aplicar no banco ef-saas sem o ok do Eduardo.
-- =========================================================

alter table public.reservas      add column if not exists comprimento text;
alter table public.agendamentos  add column if not exists comprimento text;

-- preço do comprimento escolhido; null se o serviço não tem comprimentos ou o id não existe
create or replace function public._preco_comprimento(s jsonb, p_comprimento text)
returns numeric language sql immutable set search_path to 'public' as $$
  select (x->>'preco')::numeric
    from jsonb_array_elements(case when jsonb_typeof(s->'comprimentos') = 'array' then s->'comprimentos' else '[]'::jsonb end) x
   where p_comprimento is not null and x->>'id' = p_comprimento
     and jsonb_typeof(x->'preco') = 'number' and (x->>'preco')::numeric > 0
   limit 1
$$;

-- preço final: comprimento escolhido > preço do barbeiro (042) > preço normal
create or replace function public._preco_final(barbeiros jsonb, p_barbeiro text, s jsonb, p_comprimento text)
returns numeric language sql immutable set search_path to 'public' as $$
  select coalesce(public._preco_comprimento(s, p_comprimento), public._preco_servico(barbeiros, p_barbeiro, s))
$$;

-- reserva com comprimento: valida o comprimento, reserva pelo núcleo já existente e grava a escolha
create or replace function public.reservar_com_comprimento(p_barbearia uuid, p_servico text, p_comprimento text, p_barbeiro text, p_data date, p_hora text, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b barbearias; s jsonb; res jsonb;
begin
  perform _limitar('reservar', 60, 10);
  select * into b from barbearias where id = p_barbearia and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  select x into s from jsonb_array_elements(b.servicos) x where x->>'id' = p_servico and coalesce((x->>'ativo')::boolean, true);
  if s is null then raise exception 'SERVICO_INVALIDO'; end if;
  if jsonb_typeof(s->'comprimentos') = 'array' and jsonb_array_length(s->'comprimentos') > 0
     and public._preco_comprimento(s, p_comprimento) is null then
    raise exception 'COMPRIMENTO_INVALIDO';
  end if;
  res := public._reservar_horario_core(p_barbearia, p_servico, p_barbeiro, p_data, p_hora, p_token);
  update reservas set comprimento = p_comprimento where id = (res->>'reserva_id')::uuid;
  return res;
end $$;

-- confirmar: mesmo corpo do 042, agora com o preço do comprimento e a gravação do comprimento
create or replace function public._confirmar_agendamento_core(p_reserva uuid, p_token text, p_nome text, p_telefone text, p_produtos jsonb default '[]'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r reservas; b barbearias; s jsonb; a agendamentos; fone text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  itens jsonb := '[]'; x jsonb; pr jsonb; q int;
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
  select x2 into s from jsonb_array_elements(b.servicos) x2 where x2->>'id' = r.servico_id;
  if s is null then raise exception 'SERVICO_INVALIDO'; end if;

  -- produtos do carrinho: só os que estão à venda no app, preço da ficha, até 10 de cada
  if coalesce((b.modulos->>'vende_produtos')::boolean, false) and jsonb_typeof(p_produtos) = 'array' then
    for x in select * from jsonb_array_elements(p_produtos) limit 20 loop
      select y into pr from jsonb_array_elements(b.produtos) y
       where y->>'id' = x->>'id' and coalesce(y->>'situacao', '') = '' limit 1;
      q := least(10, greatest(0, coalesce(nullif(x->>'qtd', '')::int, 1)));
      if pr is not null and q > 0 then
        itens := itens || jsonb_build_array(jsonb_build_object('id', pr->>'id', 'nome', pr->>'nome',
                  'preco', coalesce(nullif(pr->>'preco', '')::numeric, 0), 'qtd', q));
      end if;
    end loop;
  end if;

  delete from reservas where id = r.id;                      -- libera a própria reserva...
  insert into agendamentos (barbearia_id, cliente, telefone, servico_id, servico_nome, duracao, preco,
                            barbeiro_id, data, hora, origem, token_hash, produtos, comprimento)
  values (b.id, left(btrim(p_nome), 80), left(btrim(p_telefone), 25), r.servico_id, s->>'nome', r.duracao,
          public._preco_final(b.barbeiros, r.barbeiro_id::text, s, r.comprimento),   -- 050: comprimento > barbeiro > normal
          r.barbeiro_id, r.data, r.hora, 'app', _hash(p_token), itens, r.comprimento)
  returning * into a;                                        -- ...e ocupa de vez (mesma transação)
  return jsonb_build_object('id', a.id, 'servico_nome', a.servico_nome, 'barbeiro_id', a.barbeiro_id,
    'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco, 'status', a.status, 'produtos', a.produtos,
    'comprimento', a.comprimento);
exception when exclusion_violation then
  raise exception 'HORARIO_OCUPADO';
end $function$;

revoke execute on function public._preco_comprimento(jsonb, text) from public, anon, authenticated;
revoke execute on function public._preco_final(jsonb, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.reservar_com_comprimento(uuid, text, text, text, date, text, text) to anon, authenticated;
