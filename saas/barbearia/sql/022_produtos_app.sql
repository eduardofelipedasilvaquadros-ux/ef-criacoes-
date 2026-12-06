-- =====================================================================
-- 022 · Produtos no app do cliente (botão "Produtos")
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez).
-- O link público passa a mandar os produtos quando a barbearia tem
-- "Vende produtos" ligado (modulos.vende_produtos). Produto marcado
-- "Só no caixa" não aparece; "Esgotado" aparece com o aviso.
-- Nada de custo/estoque interno sai daqui: só nome, preço, descrição e foto.
-- Carrinho: o cliente junta produtos ao agendamento; o banco confere o
-- preço de cada um pela ficha (não confia no app) e grava em
-- agendamentos.produtos. No painel, "Cobrar" já leva tudo para a comanda.
-- =====================================================================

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
    'produtos', case when coalesce((b.modulos->>'vende_produtos')::boolean, false) then coalesce((select jsonb_agg(jsonb_build_object('id', p->>'id', 'nome', p->>'nome',
        'preco', coalesce(nullif(p->>'preco', '')::numeric, 0), 'desc', coalesce(p->>'desc', ''), 'foto', coalesce(p->>'foto', ''),
        'esgotado', coalesce(p->>'situacao', '') = 'esgotado'))
        from jsonb_array_elements(b.produtos) p where coalesce(p->>'situacao', '') <> 'caixa'), '[]') else '[]'::jsonb end,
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

grant execute on function public.barbearia_publica(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Carrinho: produtos que o cliente pediu junto com o horário
-- ---------------------------------------------------------------------
alter table public.agendamentos add column if not exists produtos jsonb not null default '[]';
do $$ begin
  alter table public.agendamentos add constraint agendamentos_produtos_array check (jsonb_typeof(produtos) = 'array');
exception when duplicate_object then null; end $$;

-- a versão antiga (4 parâmetros) sai para não ficar duas com o mesmo nome
drop function if exists public.confirmar_agendamento(uuid, text, text, text);
create or replace function public.confirmar_agendamento(
  p_reserva uuid, p_token text, p_nome text, p_telefone text, p_produtos jsonb default '[]')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
          coalesce((s->>'preco')::numeric, 0), r.barbeiro_id, r.data, r.hora, 'app', _hash(p_token), itens)
  returning * into a;                                        -- ...e ocupa de vez (mesma transação)
  return jsonb_build_object('id', a.id, 'servico_nome', a.servico_nome, 'barbeiro_id', a.barbeiro_id,
    'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco, 'status', a.status, 'produtos', a.produtos);
exception when exclusion_violation then
  raise exception 'HORARIO_OCUPADO';
end $$;
grant execute on function public.confirmar_agendamento(uuid, text, text, text, jsonb) to anon, authenticated;

-- "Meus horários" mostra os produtos pedidos junto
create or replace function public.meus_agendamentos(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'servico_id', a.servico_id, 'servico_nome', a.servico_nome,
    'barbeiro_id', a.barbeiro_id, 'data', a.data, 'hora', to_char(a.hora, 'HH24:MI'), 'preco', a.preco,
    'status', a.status, 'barbearia_id', a.barbearia_id, 'produtos', a.produtos) order by a.data desc, a.hora desc), '[]')
  from agendamentos a
  where p_token is not null and char_length(p_token) >= 20 and a.token_hash = _hash(p_token)
    and a.data >= current_date - 60;
$$;

-- A demonstração (demo/?demo=SLUG) também mostra o botão Produtos quando "Vende produtos" está ligado
create or replace function public.demo_publica(p_slug text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b barbearias;
begin
  select * into b from barbearias where slug = lower(p_slug) and situacao in ('lead', 'demo', 'teste') limit 1;
  if not found then return null; end if;
  if b.demo_visto_em is null or b.demo_visto_em < now() - interval '2 minutes' then   -- não conta cada recarga
    update barbearias set demo_visto_em = now(), demo_visitas = demo_visitas + 1 where id = b.id;
  end if;
  return jsonb_build_object('slug', b.slug, 'nome', b.nome, 'nicho', b.nicho, 'slogan', b.slogan, 'cidade', b.cidade,
    'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema, 'textos', b.textos,
    'servicos', b.servicos, 'produtos', b.produtos,
    'modulos', jsonb_build_object('vende_produtos', coalesce((b.modulos->>'vende_produtos')::boolean, false)), 'expediente', b.expediente, 'intervalo_min', b.intervalo_min);
end $$;
