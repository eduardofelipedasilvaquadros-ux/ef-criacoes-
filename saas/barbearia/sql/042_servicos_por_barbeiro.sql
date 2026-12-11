-- =========================================================
-- 042 · Serviços por barbeiro
-- O dono escolhe, na Equipe do painel, quais serviços cada barbeiro faz.
-- Fica no próprio barbeiro (barbearias.barbeiros[].servicos = ["id", ...]).
-- Sem a lista (ou lista vazia) = faz todos, então nada muda para quem não mexer.
-- 1) barbearia_publica passa a lista para o link do cliente.
-- 2) a reserva só cai num barbeiro que faz o serviço (também no "sem preferência").
-- (parte 2, no fim do arquivo: preço por barbeiro)
-- =========================================================

create or replace function public._barbeiro_faz(barb jsonb, p_servico text)
returns boolean language sql immutable set search_path to 'public' as $$
  select jsonb_typeof(barb->'servicos') is distinct from 'array'
      or jsonb_array_length(barb->'servicos') = 0
      or (barb->'servicos') ? p_servico
$$;

create or replace function public.barbearia_publica(p_loja text)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'nome', b.nome, 'slogan', b.slogan, 'cidade', b.cidade,
    'endereco', b.endereco, 'mapa', b.mapa, 'telefone', b.telefone, 'whatsapp', b.whatsapp,
    'instagram', b.instagram, 'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url,
    'tema', b.tema, 'textos', b.textos, 'modulos', b.modulos, 'intervalo_min', b.intervalo_min,
    'dias_agenda', b.dias_agenda, 'antecedencia_min', b.antecedencia_min, 'expediente', b.expediente,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s->>'id', 'nome', s->>'nome',
        'duracao', (s->>'duracao')::int, 'preco', (s->>'preco')::numeric, 'desc', coalesce(s->>'desc', '')))
        from jsonb_array_elements(b.servicos) s where coalesce((s->>'ativo')::boolean, true)), '[]'),
    'produtos', case when coalesce((b.modulos->>'vende_produtos')::boolean, false) then coalesce((select jsonb_agg(jsonb_build_object('id', p->>'id', 'nome', p->>'nome',
        'preco', coalesce(nullif(p->>'preco', '')::numeric, 0), 'desc', coalesce(p->>'desc', ''), 'foto', coalesce(p->>'foto', ''),
        'esgotado', coalesce(p->>'situacao', '') = 'esgotado'))
        from jsonb_array_elements(b.produtos) p where coalesce(p->>'situacao', '') <> 'caixa'), '[]') else '[]'::jsonb end,
    'barbeiros', coalesce((select jsonb_agg(jsonb_build_object('id', x->>'id', 'nome', x->>'nome',
        'especialidade', coalesce(x->>'especialidade', ''), 'dias', x->'dias',
        'inicio', coalesce(x->>'inicio', ''), 'fim', coalesce(x->>'fim', ''), 'foto', coalesce(x->>'foto', ''),
        'servicos', case when jsonb_typeof(x->'servicos') = 'array' then x->'servicos' else '[]'::jsonb end,
        'precos', coalesce((select jsonb_object_agg(k, v) from jsonb_each(case when jsonb_typeof(x->'precos') = 'object' then x->'precos' else '{}'::jsonb end) e(k, v)
                             where jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric > 0), '{}'::jsonb)))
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
$function$;

create or replace function public._reservar_horario_core(p_barbearia uuid, p_servico text, p_barbeiro text, p_data date, p_hora text, p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
      and _barbeiro_faz(x, p_servico)                         -- 042: só quem faz o serviço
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
end $function$;

-- =========================================================
-- 042 (parte 2) · Preço por barbeiro
-- barbearias.barbeiros[].precos = {"servicoId": valor}. Em branco = preço normal do serviço.
-- 3) barbearia_publica passa os preços de cada barbeiro (só números > 0).
-- 4) o agendamento grava o preço do barbeiro que ficou com o horário (também no "sem preferência").
--    O sinal por Pix (gatilho _sinal_no_agendamento) já usa o preço gravado.
-- =========================================================

create or replace function public._preco_servico(barbeiros jsonb, p_barbeiro text, s jsonb)
returns numeric language sql immutable set search_path to 'public' as $$
  select coalesce(
    (select (x->'precos'->>(s->>'id'))::numeric
       from jsonb_array_elements(case when jsonb_typeof(barbeiros) = 'array' then barbeiros else '[]'::jsonb end) x
      where x->>'id' = p_barbeiro and jsonb_typeof(x->'precos') = 'object'
        and jsonb_typeof(x->'precos'->(s->>'id')) = 'number' and (x->'precos'->>(s->>'id'))::numeric > 0
      limit 1),
    coalesce((s->>'preco')::numeric, 0))
$$;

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
                            barbeiro_id, data, hora, origem, token_hash, produtos)
  values (b.id, left(btrim(p_nome), 80), left(btrim(p_telefone), 25), r.servico_id, s->>'nome', r.duracao,
          _preco_servico(b.barbeiros, r.barbeiro_id::text, s),   -- 042: preço do barbeiro, ou o normal
          r.barbeiro_id, r.data, r.hora, 'app', _hash(p_token), itens)
  returning * into a;                                        -- ...e ocupa de vez (mesma transação)
  return jsonb_build_object('id', a.id, 'servico_nome', a.servico_nome, 'barbeiro_id', a.barbeiro_id,
    'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco, 'status', a.status, 'produtos', a.produtos);
exception when exclusion_violation then
  raise exception 'HORARIO_OCUPADO';
end $function$;
