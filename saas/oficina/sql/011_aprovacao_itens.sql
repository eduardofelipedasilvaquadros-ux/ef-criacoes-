-- =====================================================================
-- 011 · Aprovação item a item no link da OS e nova aprovação quando muda
-- Rode no SQL Editor do Supabase DEPOIS do 010 (pode rodar mais de uma vez).
--
-- O que muda:
--  1. O cliente aprova ou recusa cada peça e serviço (não só o total).
--     Os itens recusados ficam na OS, riscados, e não entram no total.
--  2. Cada resposta do cliente fica gravada em ofi_os.aprovacoes:
--     nome, data, valor e a lista de itens com aprovado sim/não.
--  3. Se a oficina mudar itens ou desconto DEPOIS da aprovação, a OS
--     fica com reaprovar = true. O link mostra o valor antigo riscado
--     e o novo, e o cliente aprova de novo. A etapa da OS não volta.
--
-- Só o link do cliente (os_responder) grava aprovações: o painel não
-- consegue apagar nem inventar uma aprovação (o gatilho impede).
-- =====================================================================

alter table public.ofi_os add column if not exists itens_recusados text[] not null default '{}';
alter table public.ofi_os add column if not exists aprovacoes jsonb not null default '[]';
alter table public.ofi_os add column if not exists reaprovar boolean not null default false;
alter table public.ofi_os add column if not exists reaprovar_desde timestamptz;
do $$ begin
  alter table public.ofi_os add constraint ofi_os_aprovacoes_lista check (jsonb_typeof(aprovacoes) = 'array');
exception when duplicate_object then null; end $$;

-- chave de cada item: o id que o painel dá (itens antigos sem id usam a posição)
create or replace function public._ofi_chaves(p jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(coalesce(nullif(i->>'id', ''), '#' || n) order by n), '{}')
  from jsonb_array_elements(coalesce(p, '[]')) with ordinality as t(i, n);
$$;

-- o que conta para "mudou o orçamento": tipo, descrição, quantidade e valor de cada item
create or replace function public._ofi_itens_base(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', coalesce(nullif(i->>'id', ''), '#' || n),
      'tipo', case when i->>'tipo' = 'peca' then 'peca' else 'servico' end,
      'descricao', coalesce(i->>'descricao', ''),
      'qtd', coalesce((i->>'qtd')::numeric, 1),
      'valor', coalesce((i->>'valor')::numeric, 0)) order by n), '[]')
  from jsonb_array_elements(coalesce(p, '[]')) with ordinality as t(i, n);
$$;

-- gatilho da OS (substitui o do 010): igual ao anterior + itens recusados fora do total
-- + trava das aprovações + marca "reaprovar" quando a oficina muda algo depois do sim
create or replace function public._ofi_os_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb; k text; q numeric; v numeric; serv numeric := 0; pec numeric := 0;
  cliente boolean := current_setting('ofi.cliente', true) = '1'; chaves text[];
begin
  if tg_op = 'INSERT' then
    insert into ofi_contadores (barbearia_id, ultima_os) values (new.barbearia_id, 1)
    on conflict (barbearia_id) do update set ultima_os = ofi_contadores.ultima_os + 1
    returning ultima_os into new.numero;
    new.link_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    new.criado_em := now(); new.pago_valor := 0;
    new.itens_recusados := '{}'; new.aprovacoes := '[]'; new.reaprovar := false; new.reaprovar_desde := null;
  else
    new.numero := old.numero; new.barbearia_id := old.barbearia_id; new.link_token := old.link_token;
    new.criado_em := old.criado_em; new.criado_por := old.criado_por; new.pago_valor := case when current_setting('ofi.pago', true) = '1' then new.pago_valor else old.pago_valor end;
    if not cliente then
      -- só o link do cliente (os_responder) grava aprovação e itens recusados
      new.aprovacoes := old.aprovacoes; new.itens_recusados := old.itens_recusados;
      new.reaprovar := old.reaprovar; new.reaprovar_desde := old.reaprovar_desde;
    end if;
  end if;
  if jsonb_array_length(new.itens) > 200 then raise exception 'MUITOS_ITENS'; end if;
  chaves := _ofi_chaves(new.itens);
  -- item apagado pela oficina sai da lista de recusados
  new.itens_recusados := coalesce((select array_agg(x) from unnest(new.itens_recusados) x where x = any(chaves)), '{}');
  for it, k in select t.i, coalesce(nullif(t.i->>'id', ''), '#' || t.n) from jsonb_array_elements(new.itens) with ordinality as t(i, n) loop
    q := coalesce((it->>'qtd')::numeric, 1); v := coalesce((it->>'valor')::numeric, 0);
    if q <= 0 or q > 100000 or v < 0 or v > 1000000 then raise exception 'ITEM_INVALIDO'; end if;
    continue when k = any(new.itens_recusados);          -- recusado pelo cliente: fica na OS, fora do total
    if it->>'tipo' = 'peca' then pec := pec + q * v; else serv := serv + q * v; end if;
  end loop;
  new.total_servicos := round(serv, 2); new.total_pecas := round(pec, 2);
  new.desconto := least(new.desconto, new.total_servicos + new.total_pecas);
  new.total := round(serv + pec - new.desconto, 2);
  new.placa := upper(regexp_replace(new.placa, '[^A-Za-z0-9]', '', 'g'));
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'aguardando' and new.enviado_em is null then new.enviado_em := now(); end if;
    if new.status = 'pronto' then new.pronto_em := coalesce(new.pronto_em, now()); end if;
    if new.status = 'entregue' then new.entregue_em := coalesce(new.entregue_em, now()); new.pronto_em := coalesce(new.pronto_em, now()); end if;
  end if;
  -- a oficina mudou itens ou desconto depois que o cliente aprovou: pede nova aprovação
  if tg_op = 'UPDATE' and not cliente and jsonb_array_length(old.aprovacoes) > 0
     and new.status in ('aprovada', 'em_servico', 'aguardando_peca', 'pronto')
     and (_ofi_itens_base(new.itens) is distinct from _ofi_itens_base(old.itens) or new.desconto is distinct from old.desconto) then
    new.reaprovar := true; new.reaprovar_desde := coalesce(new.reaprovar_desde, now());
  end if;
  -- orçamento reenviado, recusado, cancelado ou entregue: não há nova aprovação pendente
  if new.status in ('orcamento', 'aguardando', 'recusada', 'cancelada', 'entregue') then
    new.reaprovar := false; new.reaprovar_desde := null;
  end if;
  new.atualizado_em := now();
  return new;
end $$;

-- o que o link do cliente vê (substitui o do 010): itens com id e recusado,
-- a última aprovação (para o selo verde e o valor antigo riscado) e se precisa aprovar de novo
create or replace function public.os_publica(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'loja', jsonb_build_object('id', b.id, 'slug', b.slug, 'nome', b.nome, 'slogan', b.slogan, 'cidade', b.cidade,
      'endereco', b.endereco, 'mapa', b.mapa, 'telefone', b.telefone, 'whatsapp', b.whatsapp, 'instagram', b.instagram,
      'logo_url', b.logo_url, 'logo_arte_url', b.logo_arte_url, 'tema', b.tema, 'textos', b.textos),
    'os', jsonb_build_object('numero', o.numero, 'status', o.status, 'cliente', split_part(o.cliente_nome, ' ', 1),
      'placa', o.placa, 'veiculo', o.veiculo_desc, 'km', o.km, 'defeito', o.defeito, 'diagnostico', o.diagnostico,
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', k, 'tipo', i->>'tipo', 'descricao', i->>'descricao',
                 'qtd', (i->>'qtd')::numeric, 'valor', (i->>'valor')::numeric, 'recusado', k = any(o.itens_recusados)) order by n), '[]')
                from jsonb_array_elements(o.itens) with ordinality as t(i, n), lateral (select coalesce(nullif(i->>'id', ''), '#' || n) as k) kk),
      'desconto', o.desconto, 'total_servicos', o.total_servicos, 'total_pecas', o.total_pecas, 'total', o.total,
      'previsao', o.previsao, 'garantia_dias', o.garantia_dias, 'criado_em', o.criado_em, 'enviado_em', o.enviado_em,
      'respondido_em', o.respondido_em, 'pronto_em', o.pronto_em, 'entregue_em', o.entregue_em, 'atualizado_em', o.atualizado_em,
      'pago', o.pago_valor >= o.total and o.total > 0,
      'reaprovar', o.reaprovar,
      'aprovacao', case when jsonb_array_length(o.aprovacoes) > 0 then o.aprovacoes -> (jsonb_array_length(o.aprovacoes) - 1) end)
  )
  from ofi_os o join barbearias b on b.id = o.barbearia_id
  where p_token is not null and char_length(p_token) = 64 and o.link_token = p_token and b.ativo and b.nicho = 'oficina'
  limit 1;
$$;

-- resposta do cliente (substitui o do 010). p_itens = ids dos itens aprovados;
-- sem p_itens (link antigo aberto no celular) vale como "aprovo tudo".
drop function if exists public.os_responder(text, boolean, text, text);
create or replace function public.os_responder(p_token text, p_aprovar boolean, p_nome text, p_motivo text default '', p_itens text[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o ofi_os; nova boolean; chaves text[]; aprov text[]; recus text[]; tot numeric;
begin
  if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'NOME_INVALIDO'; end if;
  select x.* into o from ofi_os x join barbearias b on b.id = x.barbearia_id
    where p_token is not null and char_length(p_token) = 64 and x.link_token = p_token and b.ativo for update of x;
  if not found then raise exception 'OS_NAO_ENCONTRADA'; end if;
  nova := o.reaprovar and o.status in ('aprovada', 'em_servico', 'aguardando_peca', 'pronto');
  if o.status not in ('orcamento', 'aguardando') and not nova then raise exception 'OS_JA_RESPONDIDA'; end if;
  if nova and not p_aprovar then raise exception 'MARQUE_OS_ITENS'; end if;   -- na nova aprovação o cliente desmarca o que não quer
  chaves := _ofi_chaves(o.itens);
  if cardinality(chaves) = 0 then raise exception 'ORCAMENTO_VAZIO'; end if;
  if p_aprovar then
    aprov := case when p_itens is null then chaves
                  else coalesce((select array_agg(c) from unnest(chaves) c where c = any(p_itens)), '{}') end;
    if cardinality(aprov) = 0 then raise exception 'NADA_APROVADO'; end if;
  else
    aprov := '{}';
  end if;
  recus := coalesce((select array_agg(c) from unnest(chaves) c where not (c = any(aprov))), '{}');

  perform set_config('ofi.cliente', '1', true);
  update ofi_os set itens_recusados = case when p_aprovar then recus else '{}' end,
    status = case when nova then status when p_aprovar then 'aprovada' else 'recusada' end,
    reaprovar = false, reaprovar_desde = null,
    respondido_em = now(), respondido_por = left(btrim(p_nome), 100),
    motivo_recusa = case when p_aprovar then '' else left(coalesce(btrim(p_motivo), ''), 500) end
  where id = o.id returning total into tot;
  update ofi_os set aprovacoes = aprovacoes || jsonb_build_array(jsonb_build_object(
      'por', left(btrim(p_nome), 100), 'em', now(), 'aprovou', p_aprovar, 'nova', nova,
      'total', case when p_aprovar then tot else 0 end,
      'desconto', o.desconto,
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', k, 'tipo', i->>'tipo', 'descricao', i->>'descricao',
                  'qtd', (i->>'qtd')::numeric, 'valor', (i->>'valor')::numeric, 'aprovado', k = any(aprov)) order by n), '[]')
                from jsonb_array_elements(o.itens) with ordinality as t(i, n), lateral (select coalesce(nullif(i->>'id', ''), '#' || n) as k) kk)))
  where id = o.id;
  perform set_config('ofi.cliente', '', true);
  return os_publica(p_token);
end $$;

revoke execute on function public.os_responder(text, boolean, text, text, text[]), public._ofi_chaves(jsonb), public._ofi_itens_base(jsonb) from public, anon;
grant execute on function public.os_responder(text, boolean, text, text, text[]) to anon, authenticated;
grant execute on function public.os_publica(text) to anon, authenticated;
