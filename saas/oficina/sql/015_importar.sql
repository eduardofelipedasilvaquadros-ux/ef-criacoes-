-- =====================================================================
-- 015 · Importar dados de outro sistema (UP Tecnologias ou qualquer planilha)
--       e cadastro de fornecedores (aba Peças e fornecedores)
-- Rode no SQL Editor do Supabase DEPOIS do 014 (pode rodar mais de uma vez).
--
-- A própria oficina exporta a planilha do sistema antigo e sobe no painel
-- (Clientes e veículos › Importar planilha). O painel mostra a prévia e só
-- então grava, em lotes, por estas funções. Só o DONO da oficina importa.
-- Cada importação vira uma linha em ofi_importacoes e pode ser desfeita:
-- o que ela criou sai, desde que ninguém tenha usado depois.
-- Nada aqui lê o sistema antigo: os dados chegam pela planilha da oficina.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Marca de origem nas tabelas
-- ---------------------------------------------------------------------
alter table public.ofi_clientes add column if not exists import_lote uuid;
alter table public.ofi_veiculos add column if not exists import_lote uuid;
alter table public.ofi_os       add column if not exists import_lote uuid;
alter table public.ofi_os       add column if not exists origem_ref text not null default '';   -- nº da OS no sistema antigo
do $$ begin
  alter table public.ofi_os add constraint ofi_os_origem_ref_tam check (char_length(origem_ref) <= 40);
exception when duplicate_object then null; end $$;

create index if not exists ofi_clientes_lote on public.ofi_clientes(import_lote) where import_lote is not null;
create index if not exists ofi_veiculos_lote on public.ofi_veiculos(import_lote) where import_lote is not null;
create index if not exists ofi_os_lote       on public.ofi_os(import_lote)       where import_lote is not null;
create unique index if not exists ofi_os_origem_ref on public.ofi_os(barbearia_id, origem_ref) where origem_ref <> '';

-- ---------------------------------------------------------------------
-- 2. Comparar clientes do mesmo jeito que a prévia do painel compara
-- ---------------------------------------------------------------------
create or replace function public._ofi_digitos(t text) returns text
language sql immutable as $$ select regexp_replace(coalesce(t, ''), '\D', '', 'g') $$;

-- nome sem acento, minúsculo, um espaço entre as palavras
create or replace function public._ofi_nome_norm(t text) returns text
language sql immutable as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')),
    'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'), '[^a-z0-9]+', ' ', 'g'))
$$;

-- últimos 8 dígitos do telefone (com ou sem 55, DDD, 9 na frente)
create or replace function public._ofi_fone8(t text) returns text
language sql immutable as $$
  select case when char_length(public._ofi_digitos(t)) >= 8 then right(public._ofi_digitos(t), 8) else '' end
$$;

create index if not exists ofi_clientes_doc   on public.ofi_clientes(barbearia_id, documento) where documento <> '';
create index if not exists ofi_clientes_fone8 on public.ofi_clientes(barbearia_id, public._ofi_fone8(telefone));
create index if not exists ofi_clientes_nnorm on public.ofi_clientes(barbearia_id, public._ofi_nome_norm(nome));

-- mesmo cliente: mesmo CPF/CNPJ; ou mesmo telefone e mesmo primeiro nome;
-- ou mesmo nome completo sem CPF ou telefone diferentes
create or replace function public._ofi_achar_cliente(p_loja uuid, p_nome text, p_fone text, p_doc text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare r uuid; f8 text := _ofi_fone8(p_fone); nn text := _ofi_nome_norm(p_nome);
begin
  if char_length(coalesce(p_doc, '')) in (11, 14) then
    select id into r from ofi_clientes where barbearia_id = p_loja and documento = p_doc order by criado_em limit 1;
    if r is not null then return r; end if;
  end if;
  if f8 <> '' and nn <> '' then
    select id into r from ofi_clientes where barbearia_id = p_loja and _ofi_fone8(telefone) = f8
      and split_part(_ofi_nome_norm(nome), ' ', 1) = split_part(nn, ' ', 1) order by criado_em limit 1;
    if r is not null then return r; end if;
  end if;
  if nn <> '' then
    select id into r from ofi_clientes where barbearia_id = p_loja and _ofi_nome_norm(nome) = nn
      and (documento = '' or coalesce(p_doc, '') = '' or documento = p_doc)
      and (_ofi_fone8(telefone) = '' or f8 = '' or _ofi_fone8(telefone) = f8)
      order by criado_em limit 1;
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 3. Registro de cada importação (para o histórico e o "desfazer")
-- ---------------------------------------------------------------------
create table if not exists public.ofi_importacoes (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  tipo         text not null check (tipo in ('cadastro', 'pecas', 'servicos', 'os', 'fornecedores')),
  origem       text not null default 'planilha' check (origem in ('up', 'planilha')),
  arquivo      text not null default '' check (char_length(arquivo) <= 200),
  resumo       jsonb not null default '{}' check (jsonb_typeof(resumo) = 'object'),
  catalogo     jsonb not null default '{"novos": [], "precos": {}}' check (jsonb_typeof(catalogo) = 'object'),
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz not null default now(),
  desfeita_em  timestamptz
);
create index if not exists ofi_importacoes_loja on public.ofi_importacoes(barbearia_id, criado_em desc);
alter table public.ofi_importacoes enable row level security;
drop policy if exists "membro le importacoes" on public.ofi_importacoes;
create policy "membro le importacoes" on public.ofi_importacoes for select to authenticated using (e_membro(barbearia_id));
revoke all on public.ofi_importacoes from anon;
revoke insert, update, delete on public.ofi_importacoes from authenticated;
do $$ begin
  alter table public.ofi_importacoes drop constraint if exists ofi_importacoes_tipo_check;
  alter table public.ofi_importacoes add constraint ofi_importacoes_tipo_check
    check (tipo in ('cadastro', 'pecas', 'servicos', 'os', 'fornecedores'));
end $$;

-- ---------------------------------------------------------------------
-- 3b. Fornecedores da oficina (aba Peças e fornecedores)
--     As peças continuam no catálogo (barbearias.produtos); cada peça pode
--     guardar o id do fornecedor, o código, o custo, o estoque e o NCM.
-- ---------------------------------------------------------------------
create table if not exists public.ofi_fornecedores (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  nome         text not null check (char_length(nome) between 1 and 100),
  razao_social text not null default '' check (char_length(razao_social) <= 120),
  documento    text not null default '' check (documento ~ '^([0-9]{11}|[0-9]{14})?$'),   -- CPF ou CNPJ, só números
  ie           text not null default '' check (char_length(ie) <= 30),
  telefone     text not null default '' check (char_length(telefone) <= 25),
  email        text not null default '' check (char_length(email) <= 120),
  contato      text not null default '' check (char_length(contato) <= 60),
  obs          text not null default '' check (char_length(obs) <= 500),
  ativo        boolean not null default true,
  import_lote  uuid,
  criado_em    timestamptz not null default now()
);
create index if not exists ofi_fornecedores_loja on public.ofi_fornecedores(barbearia_id);
create unique index if not exists ofi_fornecedores_doc on public.ofi_fornecedores(barbearia_id, documento) where documento <> '';
create index if not exists ofi_fornecedores_lote on public.ofi_fornecedores(import_lote) where import_lote is not null;
alter table public.ofi_fornecedores enable row level security;
drop policy if exists "membro le" on public.ofi_fornecedores;
create policy "membro le" on public.ofi_fornecedores for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro cria" on public.ofi_fornecedores;
create policy "membro cria" on public.ofi_fornecedores for insert to authenticated with check (e_membro(barbearia_id));
drop policy if exists "membro altera" on public.ofi_fornecedores;
create policy "membro altera" on public.ofi_fornecedores for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
drop policy if exists "dono apaga" on public.ofi_fornecedores;
create policy "dono apaga" on public.ofi_fornecedores for delete to authenticated using (e_dono(barbearia_id));
revoke all on public.ofi_fornecedores from anon;
grant select, insert, update, delete on public.ofi_fornecedores to authenticated;

-- ---------------------------------------------------------------------
-- 4. Gatilho da OS: na importação, mantém a data original e o "já pago"
--    (igual ao do 011; só as linhas marcadas com "imp" são novas)
-- ---------------------------------------------------------------------
create or replace function public._ofi_os_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare it jsonb; k text; q numeric; v numeric; serv numeric := 0; pec numeric := 0;
  cliente boolean := current_setting('ofi.cliente', true) = '1'; chaves text[];
  imp boolean := tg_op = 'INSERT' and current_setting('ofi.importando', true) = '1';     -- imp
begin
  if tg_op = 'INSERT' then
    insert into ofi_contadores (barbearia_id, ultima_os) values (new.barbearia_id, 1)
    on conflict (barbearia_id) do update set ultima_os = ofi_contadores.ultima_os + 1
    returning ultima_os into new.numero;
    new.link_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    new.criado_em := case when imp then coalesce(new.criado_em, now()) else now() end;     -- imp
    new.pago_valor := case when imp then greatest(coalesce(new.pago_valor, 0), 0) else 0 end; -- imp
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
  if imp then new.pago_valor := least(new.pago_valor, new.total); end if;              -- imp
  new.atualizado_em := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5. Começar uma importação (devolve o id do lote)
-- ---------------------------------------------------------------------
create or replace function public.ofi_importar_inicio(p_loja uuid, p_tipo text, p_origem text default 'planilha', p_arquivo text default '')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare r uuid;
begin
  if p_loja is null or not e_dono(p_loja) then raise exception 'SEM_PERMISSAO'; end if;
  if not exists (select 1 from barbearias where id = p_loja and nicho = 'oficina') then raise exception 'SEM_PERMISSAO'; end if;
  if p_tipo not in ('cadastro', 'pecas', 'servicos', 'os', 'fornecedores') then raise exception 'TIPO_INVALIDO'; end if;
  if (select count(*) from ofi_importacoes where barbearia_id = p_loja and criado_em > now() - interval '1 day') >= 40 then
    raise exception 'MUITAS_IMPORTACOES';
  end if;
  insert into ofi_importacoes (barbearia_id, tipo, origem, arquivo)
  values (p_loja, p_tipo, case when p_origem = 'up' then 'up' else 'planilha' end, left(coalesce(p_arquivo, ''), 200))
  returning id into r;
  return r;
end $$;

-- texto limpo e cortado
create or replace function public._ofi_txt(j jsonb, k text, n int) returns text
language sql immutable as $$ select left(btrim(regexp_replace(coalesce(j->>k, ''), '\s+', ' ', 'g')), n) $$;

-- número vindo como número ou texto já normalizado pelo painel ("1234.56")
create or replace function public._ofi_num(j jsonb, k text) returns numeric
language plpgsql immutable as $$
begin
  if j is null or j->k is null or jsonb_typeof(j->k) = 'null' then return null; end if;
  return round((j->>k)::numeric, 2);
exception when others then return null;
end $$;

-- ---------------------------------------------------------------------
-- 6. Gravar um pedaço da planilha (até 300 linhas por chamada)
-- ---------------------------------------------------------------------
create or replace function public.ofi_importar_lote(p_lote uuid, p_linhas jsonb, p_opcoes jsonb default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  lt ofi_importacoes; loja uuid; r jsonb; c jsonb; v jsonb; n int;
  completar boolean := coalesce((p_opcoes->>'completar')::boolean, true);
  atualizar_preco boolean := coalesce((p_opcoes->>'atualizar_preco')::boolean, false);
  pago_entregue boolean := coalesce((p_opcoes->>'pagas')::boolean, true);
  revisao boolean := coalesce((p_opcoes->>'revisao')::boolean, false);
  cnt jsonb := '{}'; cnt0 jsonb; erros jsonb := '[]';
  cli uuid; vei uuid; doc text; fone text; x_placa text; x_nome text; x_km int; x_ref text; st text; dt date; de date;
  ant ofi_clientes; antv ofi_veiculos; mudou boolean; lista jsonb; idx int; it jsonb; itens jsonb; x_preco numeric;
  cat jsonb; campo text; nid text; os_ins uuid;
begin
  select * into lt from ofi_importacoes where id = p_lote for update;
  if not found then raise exception 'IMPORTACAO_NAO_ENCONTRADA'; end if;
  loja := lt.barbearia_id;
  if not e_dono(loja) then raise exception 'SEM_PERMISSAO'; end if;
  if lt.desfeita_em is not null then raise exception 'IMPORTACAO_DESFEITA'; end if;
  if lt.criado_em < now() - interval '1 day' then raise exception 'IMPORTACAO_ANTIGA'; end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then raise exception 'LINHAS_INVALIDAS'; end if;
  if jsonb_array_length(p_linhas) > 300 then raise exception 'LOTE_GRANDE'; end if;

  -- ---------- peças ou serviços: vão para o catálogo da oficina ----------
  if lt.tipo in ('pecas', 'servicos') then
    campo := case when lt.tipo = 'pecas' then 'produtos' else 'servicos' end;
    if campo = 'produtos' then select produtos into lista from barbearias where id = loja for update;
    else select servicos into lista from barbearias where id = loja for update; end if;
    lista := coalesce(lista, '[]'); cat := lt.catalogo;
    for r, n in select x, o from jsonb_array_elements(p_linhas) with ordinality t(x, o) loop
      cnt0 := cnt;
      begin
        x_nome := _ofi_txt(r, 'nome', 80);
        if x_nome = '' then raise exception 'SEM_NOME'; end if;
        x_preco := coalesce(_ofi_num(r, 'preco'), 0);
        if x_preco < 0 or x_preco > 1000000 then raise exception 'PRECO_INVALIDO'; end if;
        -- extras (só os que vieram): código e custo; na peça também código de barras, estoque, NCM e o aviso de peça parecida
        it := '{}';
        -- serviços também guardam código e custo
        if _ofi_txt(r, 'codigo', 40) <> '' then it := it || jsonb_build_object('codigo', _ofi_txt(r, 'codigo', 40)); end if;
        if _ofi_num(r, 'custo') between 0 and 1000000 then it := it || jsonb_build_object('custo', _ofi_num(r, 'custo')); end if;
        if campo = 'produtos' then
          if _ofi_txt(r, 'barras', 20) ~ '^[0-9]{8,14}$' then it := it || jsonb_build_object('barras', _ofi_txt(r, 'barras', 20)); end if;
          if _ofi_digitos(_ofi_txt(r, 'ncm', 12)) ~ '^[0-9]{8}$' then it := it || jsonb_build_object('ncm', _ofi_digitos(_ofi_txt(r, 'ncm', 12))); end if;
          if _ofi_txt(r, 'revisar', 200) <> '' then it := it || jsonb_build_object('revisar', _ofi_txt(r, 'revisar', 200)); end if;
          if _ofi_num(r, 'estoque') between -1000000 and 1000000 then it := it || jsonb_build_object('estoque', _ofi_num(r, 'estoque')); end if;
        end if;
        idx := null;
        if it ? 'codigo' then
          select (i - 1)::int into idx from jsonb_array_elements(lista) with ordinality e(x, i)
            where coalesce(x->>'codigo', '') = it->>'codigo' limit 1;
        end if;
        if idx is null then
          select (i - 1)::int into idx from jsonb_array_elements(lista) with ordinality e(x, i)
            where _ofi_nome_norm(x->>'nome') = _ofi_nome_norm(x_nome)
              and (not (it ? 'codigo') or coalesce(x->>'codigo', '') in ('', it->>'codigo')) limit 1;
        end if;
        if idx is not null and completar and it <> '{}' then
          -- completa só o que a peça ainda não tem
          select coalesce(jsonb_object_agg(k, val), '{}') into itens from jsonb_each(it) e(k, val) where not ((lista->idx) ? k);
          if itens <> '{}' then
            lista := jsonb_set(lista, array[idx::text], (lista->idx) || itens);
            -- guarda o que foi completado, para o desfazer tirar de volta
            if not (cat ? 'extras') then cat := cat || '{"extras": {}}'; end if;
            cat := jsonb_set(cat, array['extras', lista->idx->>'id'],
              (select coalesce(jsonb_agg(distinct k), '[]') from (select jsonb_array_elements_text(coalesce(cat->'extras'->(lista->idx->>'id'), '[]')) k
                 union select jsonb_object_keys(itens)) z));
          end if;
        end if;
        if idx is null then
          nid := case when campo = 'produtos' then 'p' else 's' end || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
          lista := lista || jsonb_build_array(jsonb_build_object('id', nid, 'nome', x_nome, 'preco', x_preco) || it);
          cat := jsonb_set(cat, '{novos}', coalesce(cat->'novos', '[]') || to_jsonb(nid));
          cnt := jsonb_set(cnt, '{itens_novos}', to_jsonb(coalesce((cnt->>'itens_novos')::int, 0) + 1));
        elsif atualizar_preco and coalesce((lista->idx->>'preco')::numeric, 0) <> x_preco then
          if not (coalesce(cat->'precos', '{}') ? (lista->idx->>'id')) then
            cat := jsonb_set(cat, array['precos', lista->idx->>'id'], coalesce(lista->idx->'preco', '0'));
          end if;
          lista := jsonb_set(lista, array[idx::text, 'preco'], to_jsonb(x_preco));
          cnt := jsonb_set(cnt, '{itens_atualizados}', to_jsonb(coalesce((cnt->>'itens_atualizados')::int, 0) + 1));
        else
          cnt := jsonb_set(cnt, '{itens_iguais}', to_jsonb(coalesce((cnt->>'itens_iguais')::int, 0) + 1));
        end if;
      exception when others then
        cnt := cnt0;
        erros := erros || jsonb_build_object('linha', coalesce(r->>'linha', n::text), 'erro', sqlerrm);
      end;
    end loop;
    if jsonb_array_length(lista) > 3000 then raise exception 'CATALOGO_CHEIO'; end if;
    if campo = 'produtos' then update barbearias set produtos = lista where id = loja;
    else update barbearias set servicos = lista where id = loja; end if;
    update ofi_importacoes set catalogo = cat where id = p_lote;

  -- ---------- clientes e veículos ----------
  elsif lt.tipo = 'cadastro' then
    for r, n in select x, o from jsonb_array_elements(p_linhas) with ordinality t(x, o) loop
      cnt0 := cnt;
      begin
        cli := null; c := r->'cliente'; v := r->'veiculo';
        if c is not null and jsonb_typeof(c) = 'object' and _ofi_txt(c, 'nome', 100) <> '' then
          x_nome := _ofi_txt(c, 'nome', 100); fone := _ofi_txt(c, 'telefone', 25);
          doc := _ofi_digitos(c->>'documento'); if char_length(doc) not in (11, 14) then doc := ''; end if;
          cli := _ofi_achar_cliente(loja, x_nome, fone, doc);
          if cli is null then
            insert into ofi_clientes (barbearia_id, nome, telefone, documento, email, endereco, obs, import_lote)
            values (loja, x_nome, fone, doc, _ofi_txt(c, 'email', 120),
              case when jsonb_typeof(c->'endereco') = 'object' then c->'endereco' else '{}' end,
              _ofi_txt(c, 'obs', 500), p_lote)
            returning id into cli;
            cnt := jsonb_set(cnt, '{clientes_novos}', to_jsonb(coalesce((cnt->>'clientes_novos')::int, 0) + 1));
          else
            select * into ant from ofi_clientes where id = cli;
            mudou := completar and ((ant.telefone = '' and fone <> '') or (ant.documento = '' and doc <> '')
              or (ant.email = '' and _ofi_txt(c, 'email', 120) <> '') or (ant.obs = '' and _ofi_txt(c, 'obs', 500) <> '')
              or (ant.endereco = '{}' and jsonb_typeof(c->'endereco') = 'object' and c->'endereco' <> '{}'));
            if mudou then
              update ofi_clientes set
                telefone  = case when telefone = '' then fone else telefone end,
                documento = case when documento = '' then doc else documento end,
                email     = case when email = '' then _ofi_txt(c, 'email', 120) else email end,
                obs       = case when obs = '' then _ofi_txt(c, 'obs', 500) else obs end,
                endereco  = case when endereco = '{}' and jsonb_typeof(c->'endereco') = 'object' then c->'endereco' else endereco end
              where id = cli;
              cnt := jsonb_set(cnt, '{clientes_completados}', to_jsonb(coalesce((cnt->>'clientes_completados')::int, 0) + 1));
            else
              cnt := jsonb_set(cnt, '{clientes_iguais}', to_jsonb(coalesce((cnt->>'clientes_iguais')::int, 0) + 1));
            end if;
          end if;
        end if;
        if v is not null and jsonb_typeof(v) = 'object' and coalesce(v->>'placa', '') <> '' then
          x_placa := upper(regexp_replace(v->>'placa', '[^A-Za-z0-9]', '', 'g'));
          if x_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then raise exception 'PLACA_INVALIDA'; end if;
          x_km := case when _ofi_num(v, 'km') between 0 and 3000000 then _ofi_num(v, 'km')::int end;
          select * into antv from ofi_veiculos where barbearia_id = loja and placa = x_placa;
          if not found then
            insert into ofi_veiculos (barbearia_id, cliente_id, placa, marca, modelo, ano, cor, km, combustivel, obs, import_lote)
            values (loja, cli, x_placa, _ofi_txt(v, 'marca', 40), _ofi_txt(v, 'modelo', 60), _ofi_txt(v, 'ano', 9),
              _ofi_txt(v, 'cor', 30), x_km, _ofi_txt(v, 'combustivel', 30), _ofi_txt(v, 'obs', 500), p_lote);
            cnt := jsonb_set(cnt, '{veiculos_novos}', to_jsonb(coalesce((cnt->>'veiculos_novos')::int, 0) + 1));
          else
            mudou := completar and ((antv.cliente_id is null and cli is not null) or (antv.marca = '' and _ofi_txt(v, 'marca', 40) <> '')
              or (antv.modelo = '' and _ofi_txt(v, 'modelo', 60) <> '') or (antv.ano = '' and _ofi_txt(v, 'ano', 9) <> '')
              or (antv.cor = '' and _ofi_txt(v, 'cor', 30) <> '') or (antv.km is null and x_km is not null)
              or (antv.combustivel = '' and _ofi_txt(v, 'combustivel', 30) <> ''));
            if mudou then
              update ofi_veiculos set
                cliente_id  = coalesce(cliente_id, cli),
                marca       = case when marca = '' then _ofi_txt(v, 'marca', 40) else marca end,
                modelo      = case when modelo = '' then _ofi_txt(v, 'modelo', 60) else modelo end,
                ano         = case when ano = '' then _ofi_txt(v, 'ano', 9) else ano end,
                cor         = case when cor = '' then _ofi_txt(v, 'cor', 30) else cor end,
                km          = coalesce(ofi_veiculos.km, x_km),
                combustivel = case when combustivel = '' then _ofi_txt(v, 'combustivel', 30) else combustivel end
              where id = antv.id;
              cnt := jsonb_set(cnt, '{veiculos_completados}', to_jsonb(coalesce((cnt->>'veiculos_completados')::int, 0) + 1));
            else
              cnt := jsonb_set(cnt, '{veiculos_iguais}', to_jsonb(coalesce((cnt->>'veiculos_iguais')::int, 0) + 1));
            end if;
          end if;
        end if;
      exception when others then
        cnt := cnt0;
        erros := erros || jsonb_build_object('linha', coalesce(r->>'linha', n::text), 'erro', sqlerrm);
      end;
    end loop;

  -- ---------- fornecedores ----------
  elsif lt.tipo = 'fornecedores' then
    for r, n in select x, o from jsonb_array_elements(p_linhas) with ordinality t(x, o) loop
      cnt0 := cnt;
      begin
        x_nome := _ofi_txt(r, 'nome', 100);
        if x_nome = '' then raise exception 'SEM_NOME'; end if;
        doc := _ofi_digitos(r->>'documento'); if char_length(doc) not in (11, 14) then doc := ''; end if;
        cli := null;
        if doc <> '' then select id into cli from ofi_fornecedores where barbearia_id = loja and documento = doc; end if;
        if cli is null then
          select id into cli from ofi_fornecedores where barbearia_id = loja and _ofi_nome_norm(nome) = _ofi_nome_norm(x_nome)
            and (documento = '' or doc = '' or documento = doc) order by criado_em limit 1;
        end if;
        if cli is null then
          insert into ofi_fornecedores (barbearia_id, nome, razao_social, documento, ie, telefone, email, contato, obs, import_lote)
          values (loja, x_nome, _ofi_txt(r, 'razao_social', 120), doc, _ofi_txt(r, 'ie', 30), _ofi_txt(r, 'telefone', 25),
            _ofi_txt(r, 'email', 120), _ofi_txt(r, 'contato', 60), _ofi_txt(r, 'obs', 500), p_lote);
          cnt := jsonb_set(cnt, '{fornecedores_novos}', to_jsonb(coalesce((cnt->>'fornecedores_novos')::int, 0) + 1));
        elsif completar then
          update ofi_fornecedores set
            razao_social = case when razao_social = '' then _ofi_txt(r, 'razao_social', 120) else razao_social end,
            documento    = case when documento = '' then doc else documento end,
            ie           = case when ie = '' then _ofi_txt(r, 'ie', 30) else ie end,
            telefone     = case when telefone = '' then _ofi_txt(r, 'telefone', 25) else telefone end,
            email        = case when email = '' then _ofi_txt(r, 'email', 120) else email end,
            contato      = case when contato = '' then _ofi_txt(r, 'contato', 60) else contato end,
            obs          = case when obs = '' then _ofi_txt(r, 'obs', 500) else obs end
          where id = cli;
          cnt := jsonb_set(cnt, '{fornecedores_iguais}', to_jsonb(coalesce((cnt->>'fornecedores_iguais')::int, 0) + 1));
        else
          cnt := jsonb_set(cnt, '{fornecedores_iguais}', to_jsonb(coalesce((cnt->>'fornecedores_iguais')::int, 0) + 1));
        end if;
      exception when others then
        cnt := cnt0;
        erros := erros || jsonb_build_object('linha', coalesce(r->>'linha', n::text), 'erro', sqlerrm);
      end;
    end loop;

  -- ---------- histórico de OS ----------
  else
    for r, n in select x, o from jsonb_array_elements(p_linhas) with ordinality t(x, o) loop
      cnt0 := cnt;
      begin
        x_ref := _ofi_txt(r, 'ref', 40);
        if x_ref = '' then raise exception 'SEM_NUMERO'; end if;
        if exists (select 1 from ofi_os where barbearia_id = loja and origem_ref = x_ref) then
          cnt := jsonb_set(cnt, '{os_iguais}', to_jsonb(coalesce((cnt->>'os_iguais')::int, 0) + 1));
          continue;
        end if;
        begin dt := (r->>'data')::date; exception when others then dt := null; end;
        if dt is null or dt < date '1990-01-01' or dt > current_date + 1 then raise exception 'DATA_INVALIDA'; end if;
        begin de := (r->>'entregue')::date; exception when others then de := null; end;
        if de is not null and (de < dt or de > current_date + 1) then de := null; end if;
        st := coalesce(r->>'status', 'entregue');
        if st not in ('orcamento','aguardando','aprovada','recusada','em_servico','aguardando_peca','pronto','entregue','cancelada') then st := 'entregue'; end if;
        -- itens limpos
        itens := '[]';
        if jsonb_typeof(r->'itens') = 'array' then
          if jsonb_array_length(r->'itens') > 200 then raise exception 'MUITOS_ITENS'; end if;
          for it, idx in select x, o from jsonb_array_elements(r->'itens') with ordinality t(x, o) loop
            continue when jsonb_typeof(it) <> 'object';
            x_preco := coalesce(_ofi_num(it, 'valor'), 0);
            if x_preco < 0 or x_preco > 1000000 then raise exception 'ITEM_INVALIDO'; end if;
            itens := itens || jsonb_build_array(jsonb_build_object('id', 'i' || idx,
              'tipo', case when it->>'tipo' = 'peca' then 'peca' else 'servico' end,
              'descricao', coalesce(nullif(_ofi_txt(it, 'descricao', 200), ''), 'Serviço'),
              'qtd', case when _ofi_num(it, 'qtd') > 0 and _ofi_num(it, 'qtd') <= 100000 then _ofi_num(it, 'qtd') else 1 end,
              'valor', x_preco));
          end loop;
        end if;
        -- cliente
        cli := null; c := r->'cliente';
        if c is not null and jsonb_typeof(c) = 'object' and _ofi_txt(c, 'nome', 100) <> '' then
          x_nome := _ofi_txt(c, 'nome', 100); fone := _ofi_txt(c, 'telefone', 25);
          doc := _ofi_digitos(c->>'documento'); if char_length(doc) not in (11, 14) then doc := ''; end if;
          cli := _ofi_achar_cliente(loja, x_nome, fone, doc);
          if cli is null then
            insert into ofi_clientes (barbearia_id, nome, telefone, documento, import_lote)
            values (loja, x_nome, fone, doc, p_lote) returning id into cli;
            cnt := jsonb_set(cnt, '{clientes_novos}', to_jsonb(coalesce((cnt->>'clientes_novos')::int, 0) + 1));
          end if;
        end if;
        -- veículo
        vei := null; x_placa := upper(regexp_replace(coalesce(r->>'placa', ''), '[^A-Za-z0-9]', '', 'g'));
        if x_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then x_placa := ''; end if;
        x_km := case when _ofi_num(r, 'km') between 0 and 3000000 then _ofi_num(r, 'km')::int end;
        if x_placa <> '' then
          select id, cliente_id into vei, antv.cliente_id from ofi_veiculos where barbearia_id = loja and placa = x_placa;
          if vei is null then
            v := coalesce(r->'veiculo', '{}');
            insert into ofi_veiculos (barbearia_id, cliente_id, placa, marca, modelo, ano, km, import_lote)
            values (loja, cli, x_placa, _ofi_txt(v, 'marca', 40),
              coalesce(nullif(_ofi_txt(v, 'modelo', 60), ''), _ofi_txt(r, 'veiculo_desc', 60)), _ofi_txt(v, 'ano', 9), x_km, p_lote)
            returning id into vei;
            cnt := jsonb_set(cnt, '{veiculos_novos}', to_jsonb(coalesce((cnt->>'veiculos_novos')::int, 0) + 1));
          elsif cli is not null then
            update ofi_veiculos set cliente_id = cli where id = vei and cliente_id is null;
          else
            cli := antv.cliente_id;   -- OS sem nome de cliente: usa o dono do carro
          end if;
        end if;
        perform set_config('ofi.importando', '1', true);
        insert into ofi_os (barbearia_id, cliente_id, veiculo_id, cliente_nome, cliente_telefone, placa, veiculo_desc, km,
          defeito, diagnostico, obs_interna, itens, desconto, status, mecanico, criado_em, pronto_em, entregue_em,
          pago_valor, revisao_lembrada_em, import_lote, origem_ref)
        values (loja, cli, vei, _ofi_txt(c, 'nome', 100), _ofi_txt(c, 'telefone', 25), x_placa,
          _ofi_txt(r, 'veiculo_desc', 120), x_km, _ofi_txt(r, 'defeito', 1000), _ofi_txt(r, 'diagnostico', 2000),
          left(btrim('Importada do sistema anterior (OS nº ' || x_ref || '). ' || _ofi_txt(r, 'obs', 900)), 1000),
          itens, greatest(coalesce(_ofi_num(r, 'desconto'), 0), 0), st, _ofi_txt(r, 'mecanico', 60),
          (dt + time '12:00') at time zone 'America/Sao_Paulo',
          case when st in ('pronto', 'entregue') then (coalesce(de, dt) + time '12:00') at time zone 'America/Sao_Paulo' end,
          case when st = 'entregue' then (coalesce(de, dt) + time '12:00') at time zone 'America/Sao_Paulo' end,
          case when st = 'entregue' and pago_entregue then 99999999 else 0 end,
          case when revisao then null else now() end, p_lote, x_ref)
        returning id into os_ins;
        perform set_config('ofi.importando', '', true);
        cnt := jsonb_set(cnt, '{os_novas}', to_jsonb(coalesce((cnt->>'os_novas')::int, 0) + 1));
      exception when others then
        cnt := cnt0;
        perform set_config('ofi.importando', '', true);
        erros := erros || jsonb_build_object('linha', coalesce(r->>'linha', n::text), 'erro', sqlerrm);
      end;
    end loop;
  end if;

  -- soma no resumo da importação
  update ofi_importacoes set resumo = (
    select coalesce(jsonb_object_agg(k, coalesce((resumo->>k)::int, 0) + coalesce((cnt->>k)::int, 0)), '{}')
    from (select jsonb_object_keys(resumo) k union select jsonb_object_keys(cnt)) ks
    where k <> 'erros'
  ) || jsonb_build_object('erros', coalesce((resumo->>'erros')::int, 0) + jsonb_array_length(erros))
  where id = p_lote;
  return cnt || jsonb_build_object('erros', erros);
end $$;

-- ---------------------------------------------------------------------
-- 7. Desfazer: tira o que a importação criou e ninguém usou depois
-- ---------------------------------------------------------------------
create or replace function public.ofi_importar_desfazer(p_lote uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare lt ofi_importacoes; loja uuid; n_os int := 0; n_os_fica int := 0; n_vei int := 0; n_cli int := 0; n_cat int := 0; n_forn int := 0;
  lista jsonb; campo text; res jsonb;
begin
  select * into lt from ofi_importacoes where id = p_lote for update;
  if not found then raise exception 'IMPORTACAO_NAO_ENCONTRADA'; end if;
  loja := lt.barbearia_id;
  if not e_dono(loja) then raise exception 'SEM_PERMISSAO'; end if;
  if lt.desfeita_em is not null then raise exception 'IMPORTACAO_DESFEITA'; end if;

  with apagadas as (
    delete from ofi_os o where o.barbearia_id = loja and o.import_lote = p_lote
      and not exists (select 1 from movimentos m where m.os_id = o.id)
      and not exists (select 1 from ofi_notas x where x.os_id = o.id)
      and not exists (select 1 from ofi_parcelas p where p.os_id = o.id)
      and not exists (select 1 from ofi_os g where g.garantia_de = o.id)
    returning 1)
  select count(*) into n_os from apagadas;
  select count(*) into n_os_fica from ofi_os where barbearia_id = loja and import_lote = p_lote;

  with apagados as (
    delete from ofi_veiculos v where v.barbearia_id = loja and v.import_lote = p_lote
      and not exists (select 1 from ofi_os o where o.veiculo_id = v.id)
    returning 1)
  select count(*) into n_vei from apagados;

  with apagados as (
    delete from ofi_clientes c where c.barbearia_id = loja and c.import_lote = p_lote
      and not exists (select 1 from ofi_os o where o.cliente_id = c.id)
      and not exists (select 1 from ofi_veiculos v where v.cliente_id = c.id)
    returning 1)
  select count(*) into n_cli from apagados;

  with apagados as (
    delete from ofi_fornecedores f where f.barbearia_id = loja and f.import_lote = p_lote returning 1)
  select count(*) into n_forn from apagados;

  if lt.tipo in ('pecas', 'servicos') then
    campo := case when lt.tipo = 'pecas' then 'produtos' else 'servicos' end;
    if campo = 'produtos' then select produtos into lista from barbearias where id = loja for update;
    else select servicos into lista from barbearias where id = loja for update; end if;
    select count(*) into n_cat from jsonb_array_elements(lista) x where coalesce(lt.catalogo->'novos', '[]') ? (x->>'id');
    select coalesce(jsonb_agg((case when coalesce(lt.catalogo->'precos', '{}') ? (x->>'id')
                                   then jsonb_set(x, '{preco}', lt.catalogo->'precos'->(x->>'id')) else x end)
                              - coalesce(array(select jsonb_array_elements_text(lt.catalogo->'extras'->(x->>'id'))), '{}'::text[]) order by o), '[]')
      into lista
      from jsonb_array_elements(lista) with ordinality t(x, o)
      where not (coalesce(lt.catalogo->'novos', '[]') ? (x->>'id'));
    if campo = 'produtos' then update barbearias set produtos = lista where id = loja;
    else update barbearias set servicos = lista where id = loja; end if;
  end if;

  res := jsonb_build_object('os_apagadas', n_os, 'os_mantidas', n_os_fica, 'veiculos_apagados', n_vei,
    'clientes_apagados', n_cli, 'itens_apagados', n_cat, 'fornecedores_apagados', n_forn);
  update ofi_importacoes set desfeita_em = now(), resumo = resumo || jsonb_build_object('desfeito', res) where id = p_lote;
  return res;
end $$;

-- ---------------------------------------------------------------------
-- 8. Permissões
-- ---------------------------------------------------------------------
revoke execute on function public._ofi_achar_cliente(uuid, text, text, text), public._ofi_txt(jsonb, text, int),
  public._ofi_num(jsonb, text), public.ofi_importar_inicio(uuid, text, text, text),
  public.ofi_importar_lote(uuid, jsonb, jsonb), public.ofi_importar_desfazer(uuid)
  from public, anon;
grant execute on function public.ofi_importar_inicio(uuid, text, text, text), public.ofi_importar_lote(uuid, jsonb, jsonb),
  public.ofi_importar_desfazer(uuid) to authenticated;
-- os auxiliares rodam só por dentro das funções acima (que são do dono do banco);
-- o Supabase dá execute para authenticated por padrão, então tira de novo
revoke execute on function public._ofi_achar_cliente(uuid, text, text, text), public._ofi_txt(jsonb, text, int),
  public._ofi_num(jsonb, text) from authenticated;
