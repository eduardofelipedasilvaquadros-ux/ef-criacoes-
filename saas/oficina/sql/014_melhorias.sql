-- =====================================================================
-- 014 · Sete melhorias da oficina + correções da revisão
-- Rode no SQL Editor do Supabase DEPOIS do 013 (pode rodar mais de uma vez).
--
--  1. Serviços recusados: a oficina oferece de novo o que o cliente
--     recusou (marca quando ofereceu ou dispensou).
--  2. Kits de serviço: pacotes prontos (troca de óleo, revisão...) que
--     entram de uma vez no orçamento. Ficam em barbearias.kits.
--  3. A receber: parcelas com vencimento por OS, recebimento que cai no
--     caixa e marca de quando a cobrança foi lembrada.
--  4. Pesquisa de satisfação: o cliente dá a nota no link da OS depois
--     da entrega. Só o link grava a nota; a oficina só lê.
--  6. Relatórios: calculados no painel, não precisam de tabela.
--  7. Garantia: a OS de retorno aponta para a OS original (garantia_de).
--  8. Área do cliente: um link fixo por cliente (portal_token) que mostra
--     os carros, as OS, as garantias e a próxima revisão.
--
-- Correções da revisão: OS, carro e pagamento só podem apontar para
-- registros da mesma oficina; índices que faltavam.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Serviços recusados
-- ---------------------------------------------------------------------
alter table public.ofi_os add column if not exists recusados_oferecidos_em timestamptz;   -- mandou de novo no WhatsApp
alter table public.ofi_os add column if not exists recusados_dispensados boolean not null default false;  -- não oferecer mais

-- ---------------------------------------------------------------------
-- 2. Kits de serviço  [{id, nome, itens:[{tipo,descricao,qtd,valor}]}]
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists kits jsonb not null default '[]';
do $$ begin
  alter table public.barbearias add constraint barbearias_kits_lista
    check (jsonb_typeof(kits) = 'array' and jsonb_array_length(kits) <= 60);
exception when duplicate_object then null; end $$;
grant update (kits) on public.barbearias to authenticated;

-- ---------------------------------------------------------------------
-- 3. A receber: parcelas com vencimento
--    paga = movimento_id preenchido (apagar o recebimento no caixa volta
--    a parcela para "a receber" sozinho, pelo "on delete set null").
-- ---------------------------------------------------------------------
create table if not exists public.ofi_parcelas (
  id           uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  os_id        uuid not null references public.ofi_os(id) on delete cascade,
  numero       int not null check (numero between 1 and 48),
  de           int not null check (de between 1 and 48),
  valor        numeric(10,2) not null check (valor > 0 and valor <= 1000000),
  vencimento   date not null,
  forma        text not null default '' check (forma in ('', 'pix','dinheiro','debito','credito','boleto','transferencia')),
  movimento_id uuid references public.movimentos(id) on delete set null,
  lembrado_em  timestamptz,
  criado_em    timestamptz not null default now()
);
create index if not exists ofi_parcelas_os on public.ofi_parcelas(os_id);
create index if not exists ofi_parcelas_aberto on public.ofi_parcelas(barbearia_id, vencimento) where movimento_id is null;
create index if not exists ofi_parcelas_mov on public.ofi_parcelas(movimento_id) where movimento_id is not null;
alter table public.ofi_parcelas enable row level security;
drop policy if exists "membro le parcelas" on public.ofi_parcelas;
create policy "membro le parcelas" on public.ofi_parcelas for select to authenticated using (e_membro(barbearia_id));
revoke all on public.ofi_parcelas from anon;
revoke insert, update, delete on public.ofi_parcelas from authenticated;   -- só pelas funções abaixo

-- data e hora de agora no Brasil (o caixa guarda data e hora locais)
create or replace function public._ofi_agora_br() returns timestamp
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo') $$;

-- combina as parcelas de uma OS. Troca as que ainda não foram pagas.
-- p_parcelas = [{valor, vencimento:'AAAA-MM-DD', forma}]  (lista vazia apaga as abertas)
create or replace function public.ofi_parcelar(p_os uuid, p_parcelas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o ofi_os; p jsonb; n int := 0; tot int; soma numeric := 0; saldo numeric; v numeric; d date; f text;
begin
  select * into o from ofi_os where id = p_os for update;
  if not found or not e_membro(o.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  if o.status = 'cancelada' then raise exception 'OS_CANCELADA'; end if;
  if jsonb_typeof(coalesce(p_parcelas, '[]')) <> 'array' then raise exception 'PARCELAS_INVALIDAS'; end if;
  tot := jsonb_array_length(coalesce(p_parcelas, '[]'));
  if tot > 48 then raise exception 'MUITAS_PARCELAS'; end if;
  saldo := o.total - o.pago_valor;
  for p in select * from jsonb_array_elements(coalesce(p_parcelas, '[]')) loop
    v := round((p->>'valor')::numeric, 2);
    if v is null or v <= 0 then raise exception 'VALOR_INVALIDO'; end if;
    soma := soma + v;
  end loop;
  if soma > saldo + 0.01 then raise exception 'PASSA_DO_SALDO'; end if;
  delete from ofi_parcelas where os_id = o.id and movimento_id is null;
  for p in select * from jsonb_array_elements(coalesce(p_parcelas, '[]')) loop
    n := n + 1;
    d := (p->>'vencimento')::date;
    if d is null or d < current_date - 3650 or d > current_date + 3650 then raise exception 'DATA_INVALIDA'; end if;
    f := coalesce(p->>'forma', '');
    insert into ofi_parcelas (barbearia_id, os_id, numero, de, valor, vencimento, forma)
    values (o.barbearia_id, o.id, n, tot, round((p->>'valor')::numeric, 2), d, f);
  end loop;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.vencimento, x.numero), '[]') from ofi_parcelas x where x.os_id = o.id);
end $$;

-- recebe uma parcela: lança no caixa (mesma tabela movimentos) e liga a parcela ao lançamento
create or replace function public.ofi_receber_parcela(p_parcela uuid, p_forma text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pa ofi_parcelas; o ofi_os; v numeric; agora timestamp := _ofi_agora_br(); mid uuid;
begin
  select * into pa from ofi_parcelas where id = p_parcela for update;
  if not found or not e_membro(pa.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  if pa.movimento_id is not null then raise exception 'PARCELA_JA_PAGA'; end if;
  if p_forma not in ('pix','dinheiro','debito','credito','boleto','transferencia') then raise exception 'FORMA_INVALIDA'; end if;
  select * into o from ofi_os where id = pa.os_id for update;
  v := least(pa.valor, o.total - o.pago_valor);
  if v <= 0 then raise exception 'OS_JA_PAGA'; end if;
  insert into movimentos (barbearia_id, data, hora, tipo, categoria, descricao, cliente, valor, forma, os_id)
  values (pa.barbearia_id, agora::date, agora::time, 'entrada', 'Ordem de serviço',
          left('OS #' || o.numero || ' · ' || o.placa || ' · parcela ' || pa.numero || '/' || pa.de, 300),
          left(o.cliente_nome, 80), v, p_forma, o.id)
  returning id into mid;
  update ofi_parcelas set movimento_id = mid where id = pa.id;
  return jsonb_build_object('movimento_id', mid, 'valor', v);
end $$;

-- marca que a cobrança foi lembrada no WhatsApp (a parcela sai do alerta de hoje)
create or replace function public.ofi_parcela_lembrada(p_parcela uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update ofi_parcelas set lembrado_em = now() where id = p_parcela and e_membro(barbearia_id);
  if not found then raise exception 'SEM_PERMISSAO'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Pesquisa de satisfação (nota de 1 a 5 dada no link da OS)
-- ---------------------------------------------------------------------
alter table public.ofi_os add column if not exists pesquisa_enviada_em timestamptz;

create table if not exists public.ofi_avaliacoes (
  os_id         uuid primary key references public.ofi_os(id) on delete cascade,
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  nota          smallint not null check (nota between 1 and 5),
  comentario    text not null default '' check (char_length(comentario) <= 500),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ofi_avaliacoes_loja on public.ofi_avaliacoes(barbearia_id, criado_em);
alter table public.ofi_avaliacoes enable row level security;
drop policy if exists "membro le avaliacoes" on public.ofi_avaliacoes;
create policy "membro le avaliacoes" on public.ofi_avaliacoes for select to authenticated using (e_membro(barbearia_id));
revoke all on public.ofi_avaliacoes from anon;
revoke insert, update, delete on public.ofi_avaliacoes from authenticated;   -- só o link do cliente grava

-- ---------------------------------------------------------------------
-- 7. Garantia: OS de retorno aponta para a OS original
-- ---------------------------------------------------------------------
alter table public.ofi_os add column if not exists garantia_de uuid references public.ofi_os(id) on delete set null;
create index if not exists ofi_os_garantia_de on public.ofi_os(garantia_de) where garantia_de is not null;

-- ---------------------------------------------------------------------
-- 8. Área do cliente: um link fixo por cliente
-- ---------------------------------------------------------------------
alter table public.ofi_clientes add column if not exists portal_token text;
update public.ofi_clientes set portal_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  where portal_token is null;
alter table public.ofi_clientes alter column portal_token set default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
alter table public.ofi_clientes alter column portal_token set not null;
create unique index if not exists ofi_clientes_portal on public.ofi_clientes(portal_token);

-- ---------------------------------------------------------------------
-- Correções: tudo da mesma oficina + token do cliente protegido
-- ---------------------------------------------------------------------
create or replace function public._ofi_cliente_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.portal_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  else
    new.barbearia_id := old.barbearia_id;
    if current_setting('ofi.portal', true) is distinct from '1' then new.portal_token := old.portal_token; end if;
  end if;
  return new;
end $$;
drop trigger if exists ofi_clientes_antes on public.ofi_clientes;
create trigger ofi_clientes_antes before insert or update on public.ofi_clientes
  for each row execute function public._ofi_cliente_antes();

create or replace function public._ofi_veiculo_loja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.barbearia_id := old.barbearia_id; end if;
  if new.cliente_id is not null and not exists (select 1 from ofi_clientes where id = new.cliente_id and barbearia_id = new.barbearia_id) then
    raise exception 'CLIENTE_DE_OUTRA_LOJA';
  end if;
  return new;
end $$;
drop trigger if exists ofi_veiculos_loja on public.ofi_veiculos;
create trigger ofi_veiculos_loja before insert or update on public.ofi_veiculos
  for each row execute function public._ofi_veiculo_loja();

-- roda depois do ofi_os_antes (ordem alfabética do nome do gatilho)
create or replace function public._ofi_os_loja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cliente_id is not null and not exists (select 1 from ofi_clientes where id = new.cliente_id and barbearia_id = new.barbearia_id) then
    raise exception 'CLIENTE_DE_OUTRA_LOJA';
  end if;
  if new.veiculo_id is not null and not exists (select 1 from ofi_veiculos where id = new.veiculo_id and barbearia_id = new.barbearia_id) then
    raise exception 'VEICULO_DE_OUTRA_LOJA';
  end if;
  if new.garantia_de is not null and (new.garantia_de = new.id
      or not exists (select 1 from ofi_os where id = new.garantia_de and barbearia_id = new.barbearia_id)) then
    raise exception 'GARANTIA_INVALIDA';
  end if;
  return new;
end $$;
drop trigger if exists ofi_os_loja on public.ofi_os;
create trigger ofi_os_loja before insert or update of cliente_id, veiculo_id, garantia_de on public.ofi_os
  for each row execute function public._ofi_os_loja();

create or replace function public._ofi_mov_loja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.os_id is not null and not exists (select 1 from ofi_os where id = new.os_id and barbearia_id = new.barbearia_id) then
    raise exception 'OS_DE_OUTRA_LOJA';
  end if;
  return new;
end $$;
drop trigger if exists movimentos_ofi_loja on public.movimentos;
create trigger movimentos_ofi_loja before insert or update of os_id, barbearia_id on public.movimentos
  for each row execute function public._ofi_mov_loja();

-- índices que o verificador do Supabase apontou na oficina
create index if not exists ofi_notas_os on public.ofi_notas(os_id);
create index if not exists ofi_os_cliente on public.ofi_os(cliente_id);

-- gera um link novo para o cliente (o antigo para de abrir)
create or replace function public.ofi_novo_link_cliente(p_cliente uuid)
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not exists (select 1 from ofi_clientes where id = p_cliente and e_membro(barbearia_id)) then raise exception 'SEM_PERMISSAO'; end if;
  perform set_config('ofi.portal', '1', true);
  update ofi_clientes set portal_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
    where id = p_cliente returning portal_token into t;
  perform set_config('ofi.portal', '', true);
  return t;
end $$;

-- ---------------------------------------------------------------------
-- Link da OS (substitui o do 011): + garantia, avaliação e pedido de avaliação
-- ---------------------------------------------------------------------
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
      'aprovacao', case when jsonb_array_length(o.aprovacoes) > 0 then o.aprovacoes -> (jsonb_array_length(o.aprovacoes) - 1) end,
      'garantia_ate', case when o.status = 'entregue' and o.garantia_dias > 0 then (o.entregue_em at time zone 'America/Sao_Paulo')::date + o.garantia_dias end,
      'retorno_garantia', o.garantia_de is not null,
      'pode_avaliar', o.status = 'entregue' and o.entregue_em > now() - interval '60 days',
      'avaliacao', (select jsonb_build_object('nota', a.nota, 'comentario', a.comentario, 'em', a.criado_em) from ofi_avaliacoes a where a.os_id = o.id))
  )
  from ofi_os o join barbearias b on b.id = o.barbearia_id
  where p_token is not null and char_length(p_token) = 64 and o.link_token = p_token and b.ativo and b.nicho = 'oficina'
  limit 1;
$$;

-- o cliente dá a nota no link (até 60 dias depois da entrega; pode mudar a nota)
create or replace function public.os_avaliar(p_token text, p_nota int, p_comentario text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o ofi_os;
begin
  if p_nota is null or p_nota < 1 or p_nota > 5 then raise exception 'NOTA_INVALIDA'; end if;
  select x.* into o from ofi_os x join barbearias b on b.id = x.barbearia_id
    where p_token is not null and char_length(p_token) = 64 and x.link_token = p_token and b.ativo and b.nicho = 'oficina';
  if not found then raise exception 'OS_NAO_ENCONTRADA'; end if;
  if o.status <> 'entregue' or o.entregue_em < now() - interval '60 days' then raise exception 'FORA_DO_PRAZO'; end if;
  insert into ofi_avaliacoes (os_id, barbearia_id, nota, comentario)
  values (o.id, o.barbearia_id, p_nota, left(btrim(coalesce(p_comentario, '')), 500))
  on conflict (os_id) do update set nota = excluded.nota, comentario = excluded.comentario, atualizado_em = now();
  return os_publica(p_token);
end $$;

-- ---------------------------------------------------------------------
-- 8. Área do cliente: o que o link fixo mostra
-- ---------------------------------------------------------------------
create or replace function public.cliente_portal(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select c.* from ofi_clientes c join barbearias b on b.id = c.barbearia_id
    where p_token is not null and char_length(p_token) = 64 and c.portal_token = p_token and b.ativo and b.nicho = 'oficina'
    limit 1
  ), os as (
    select o.* from ofi_os o, c where o.cliente_id = c.id and o.status <> 'cancelada'
    order by o.criado_em desc limit 60
  )
  select jsonb_build_object(
    'loja', (select jsonb_build_object('nome', b.nome, 'slogan', b.slogan, 'cidade', b.cidade, 'endereco', b.endereco,
        'mapa', b.mapa, 'telefone', b.telefone, 'whatsapp', b.whatsapp, 'instagram', b.instagram,
        'logo_url', b.logo_url, 'tema', b.tema, 'textos', b.textos)
      from barbearias b, c where b.id = c.barbearia_id),
    'cliente', (select split_part(c.nome, ' ', 1) from c),
    'veiculos', (select coalesce(jsonb_agg(jsonb_build_object(
        'placa', v.placa, 'marca', v.marca, 'modelo', v.modelo, 'ano', v.ano, 'km', v.km,
        'ultima_entrega', (select max(o.entregue_em) from os o where o.placa = v.placa and o.status = 'entregue'),
        'proxima_revisao', (select (max(o.entregue_em) at time zone 'America/Sao_Paulo')::date + interval '6 months'
                            from os o where o.placa = v.placa and o.status = 'entregue')::date
      ) order by v.placa), '[]')
      from ofi_veiculos v, c where v.cliente_id = c.id),
    'os', (select coalesce(jsonb_agg(jsonb_build_object(
        'numero', o.numero, 'status', o.status, 'placa', o.placa, 'veiculo', o.veiculo_desc, 'total', o.total,
        'criado_em', o.criado_em, 'entregue_em', o.entregue_em, 'link', o.link_token,
        'garantia_ate', case when o.status = 'entregue' and o.garantia_dias > 0 then (o.entregue_em at time zone 'America/Sao_Paulo')::date + o.garantia_dias end,
        'recomendados', case when o.recusados_dispensados or o.criado_em < now() - interval '12 months' then '[]'::jsonb else
          (select coalesce(jsonb_agg(i->>'descricao' order by n), '[]')
           from jsonb_array_elements(o.itens) with ordinality as t(i, n),
                lateral (select coalesce(nullif(i->>'id', ''), '#' || n) as k) kk
           where (o.status = 'recusada' and jsonb_array_length(o.aprovacoes) > 0) or k = any(o.itens_recusados)) end
      ) order by o.criado_em desc), '[]') from os o)
  )
  from c;
$$;

revoke execute on function public.ofi_parcelar(uuid, jsonb), public.ofi_receber_parcela(uuid, text), public.ofi_parcela_lembrada(uuid),
  public.ofi_novo_link_cliente(uuid), public.os_avaliar(text, int, text), public.cliente_portal(text), public._ofi_agora_br(),
  public._ofi_cliente_antes(), public._ofi_veiculo_loja(), public._ofi_os_loja(), public._ofi_mov_loja() from public, anon;
grant execute on function public.ofi_parcelar(uuid, jsonb), public.ofi_receber_parcela(uuid, text), public.ofi_parcela_lembrada(uuid),
  public.ofi_novo_link_cliente(uuid) to authenticated;
grant execute on function public.os_avaliar(text, int, text), public.cliente_portal(text), public.os_publica(text) to anon, authenticated;

-- tempo real: parcelas e avaliações chegam no painel na hora
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.ofi_parcelas;   exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.ofi_avaliacoes; exception when duplicate_object then null; end;
  end if;
end $$;
