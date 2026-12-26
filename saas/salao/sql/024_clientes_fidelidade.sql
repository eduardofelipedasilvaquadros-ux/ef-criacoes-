-- =====================================================================
-- 024 · Cadastro de clientes + cartão fidelidade
-- Rode no SQL Editor do Supabase (pode rodar mais de uma vez).
--
-- O que muda:
--  * Tabela clientes: uma linha por barbearia + WhatsApp (só dígitos,
--    sem o 55). Nasce sozinha quando alguém agenda (app ou balcão com
--    WhatsApp) ou quando o cliente "entra" no link com nome + celular.
--  * agendamentos.cliente_id liga cada horário ao cliente (gatilho, sem
--    mexer em confirmar_agendamento).
--  * Fidelidade (para quem NÃO é assinante): a cada N atendimentos
--    concluídos o cliente ganha um prêmio que o barbeiro escolhe
--    (corte, barba, cerveja, produto...). Configuração em
--    barbearias.fidelidade = {ativo, meta, premios[], servicos[]}.
--    O ponto soma quando o atendimento vira "concluido" no painel e
--    volta se o status for desfeito. Resgate e ajuste ficam registrados.
--  * Ponto de integração com assinaturas: _cliente_assinante() e
--    _cliente_assinatura(). Hoje devolvem false/null; o SQL de
--    assinaturas recria as duas. Assinante não soma ponto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Configuração da fidelidade (por barbearia)
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists fidelidade jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_fidelidade_obj check (jsonb_typeof(fidelidade) = 'object');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. Clientes
-- ---------------------------------------------------------------------
-- WhatsApp só com dígitos, sem o 55 do Brasil: (42) 9 9999-0000 -> 42999990000
create or replace function public._fone_cli(t text) returns text
language sql immutable as $$
  select case when char_length(d) between 10 and 11 then d end
  from (select case when x ~ '^55' and char_length(x) in (12, 13) then substr(x, 3) else x end as d
        from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as x) a) b;
$$;

create table if not exists public.clientes (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  telefone      text not null check (telefone ~ '^[0-9]{10,11}$'),
  nome          text not null default '' check (char_length(nome) <= 80),
  origem        text not null default 'agenda' check (origem in ('agenda', 'app', 'painel')),
  concluidos    int  not null default 0 check (concluidos >= 0),   -- atendimentos concluídos (recorrência)
  ultimo_em     date,                                             -- último atendimento concluído
  fid_pontos    int  not null default 0 check (fid_pontos >= 0),  -- carimbos no cartão atual
  fid_resgates  int  not null default 0 check (fid_resgates >= 0),
  obs           text not null default '' check (char_length(obs) <= 300),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (barbearia_id, telefone)
);
create index if not exists clientes_loja on public.clientes(barbearia_id);

-- Histórico de resgates e ajustes do cartão (quem fez, quando, quantos pontos)
create table if not exists public.fidelidade_eventos (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  cliente_id    uuid not null references public.clientes(id) on delete cascade,
  tipo          text not null check (tipo in ('resgate', 'ajuste')),
  premio        text not null default '' check (char_length(premio) <= 80),
  pontos_antes  int  not null,
  pontos_depois int  not null,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now()
);
create index if not exists fidelidade_eventos_cliente on public.fidelidade_eventos(cliente_id, criado_em desc);

alter table public.agendamentos add column if not exists cliente_id uuid references public.clientes(id) on delete set null;
alter table public.agendamentos add column if not exists fid_contou boolean not null default false;  -- este atendimento deu ponto
create index if not exists agendamentos_cliente on public.agendamentos(cliente_id) where cliente_id is not null;

-- ---------------------------------------------------------------------
-- 3. Ganchos para assinaturas (o SQL de assinaturas recria estas duas)
-- ---------------------------------------------------------------------
create or replace function public._cliente_assinante(p_cliente uuid) returns boolean
language sql stable security definer set search_path = public as $$ select false; $$;
create or replace function public._cliente_assinatura(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = public as $$ select null::jsonb; $$;

-- Este serviço conta ponto? (fidelidade ligada e serviço na lista; lista vazia = todos)
create or replace function public._fid_conta(p_barbearia uuid, p_servico text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((f->>'ativo')::boolean, false)
     and (jsonb_typeof(f->'servicos') is distinct from 'array' or jsonb_array_length(f->'servicos') = 0 or f->'servicos' ? p_servico)
  from (select fidelidade f from barbearias where id = p_barbearia) x;
$$;

-- Fidelidade como o app do cliente enxerga (sem nada interno)
create or replace function public._fid_publica(b public.barbearias) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ativo', coalesce((f->>'ativo')::boolean, false),
    'meta', greatest(2, least(50, coalesce(nullif(f->>'meta', '')::int, 10))),
    'premios', coalesce((select jsonb_agg(p) from jsonb_array_elements_text(case when jsonb_typeof(f->'premios') = 'array' then f->'premios' else '[]' end) p where btrim(p) <> ''), '[]'),
    'servicos', coalesce((select jsonb_agg(s->>'nome') from jsonb_array_elements(b.servicos) s
        where jsonb_typeof(f->'servicos') = 'array' and f->'servicos' ? (s->>'id')), '[]'))
  from (select b.fidelidade f) x;
$$;

-- ---------------------------------------------------------------------
-- 4. Cadastro dos clientes que já agendaram (roda só o que falta)
-- ---------------------------------------------------------------------
insert into public.clientes (barbearia_id, telefone, nome, criado_em)
select distinct on (a.barbearia_id, public._fone_cli(a.telefone))
       a.barbearia_id, public._fone_cli(a.telefone), left(btrim(a.cliente), 80), a.criado_em
from public.agendamentos a
where public._fone_cli(a.telefone) is not null
order by a.barbearia_id, public._fone_cli(a.telefone), a.criado_em desc
on conflict (barbearia_id, telefone) do nothing;

update public.agendamentos a set cliente_id = c.id
from public.clientes c
where a.cliente_id is null and c.barbearia_id = a.barbearia_id and c.telefone = public._fone_cli(a.telefone);

update public.clientes c set concluidos = x.n, ultimo_em = x.ult
from (select cliente_id, count(*) n, max(data) ult from public.agendamentos
      where cliente_id is not null and status = 'concluido' group by cliente_id) x
where x.cliente_id = c.id and c.concluidos = 0;

-- ---------------------------------------------------------------------
-- 5. Gatilhos: liga o agendamento ao cliente e conta os pontos
-- ---------------------------------------------------------------------
create or replace function public._agendamento_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text; cid uuid; antes boolean; agora boolean;
begin
  -- quem é o cliente (pelo WhatsApp)
  if tg_op = 'INSERT' or new.telefone is distinct from old.telefone then
    f := _fone_cli(new.telefone);
    if f is not null then
      insert into clientes (barbearia_id, telefone, nome) values (new.barbearia_id, f, left(btrim(new.cliente), 80))
      on conflict (barbearia_id, telefone) do update
        set nome = case when clientes.nome = '' then excluded.nome else clientes.nome end, atualizado_em = now()
      returning id into cid;
      new.cliente_id := cid;
    end if;
  end if;

  -- contagem: só quando o atendimento vira (ou deixa de ser) "concluido".
  -- fid_contou é decisão deste gatilho: o que vier do painel é ignorado
  if tg_op = 'INSERT' then new.fid_contou := false; else new.fid_contou := old.fid_contou; end if;
  antes := tg_op = 'UPDATE' and old.status = 'concluido';
  agora := new.status = 'concluido';
  if agora and not antes and new.cliente_id is not null then
    update clientes set concluidos = concluidos + 1, ultimo_em = greatest(coalesce(ultimo_em, new.data), new.data), atualizado_em = now()
     where id = new.cliente_id;
    if _fid_conta(new.barbearia_id, new.servico_id) and not _cliente_assinante(new.cliente_id) then
      update clientes set fid_pontos = fid_pontos + 1 where id = new.cliente_id;
      new.fid_contou := true;
    end if;
  elsif antes and not agora and old.cliente_id is not null then
    update clientes set concluidos = greatest(0, concluidos - 1),
                        fid_pontos = case when old.fid_contou then greatest(0, fid_pontos - 1) else fid_pontos end,
                        atualizado_em = now()
     where id = old.cliente_id;
    new.fid_contou := false;
  end if;
  return new;
end $$;
drop trigger if exists agendamento_cliente on public.agendamentos;
create trigger agendamento_cliente before insert or update on public.agendamentos
  for each row execute function public._agendamento_cliente();

create or replace function public._agendamento_cliente_apagado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'concluido' and old.cliente_id is not null then
    update clientes set concluidos = greatest(0, concluidos - 1),
                        fid_pontos = case when old.fid_contou then greatest(0, fid_pontos - 1) else fid_pontos end
     where id = old.cliente_id;
  end if;
  return old;
end $$;
drop trigger if exists agendamento_cliente_apagado on public.agendamentos;
create trigger agendamento_cliente_apagado after delete on public.agendamentos
  for each row execute function public._agendamento_cliente_apagado();

-- ---------------------------------------------------------------------
-- 6. Link do cliente: "entrar" com nome + celular e ver o cartão
--    Sem telefone: devolve só as regras da fidelidade (tela de entrada).
-- ---------------------------------------------------------------------
create or replace function public.cliente_entrar(p_loja text, p_nome text default null, p_telefone text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare b barbearias; c clientes; f text := _fone_cli(p_telefone); v_nome text := left(btrim(coalesce(p_nome, '')), 80);
begin
  select * into b from barbearias where ativo and nicho = 'barbearia' and (slug = lower(p_loja) or dominio = lower(p_loja)) limit 1;
  if not found then return null; end if;
  if p_telefone is null or btrim(p_telefone) = '' then
    return jsonb_build_object('fidelidade', _fid_publica(b));
  end if;
  if f is null then raise exception 'TELEFONE_INVALIDO'; end if;
  if char_length(v_nome) < 2 then raise exception 'NOME_INVALIDO'; end if;
  select * into c from clientes where barbearia_id = b.id and telefone = f;
  if not found then
    -- trava contra robô: no máximo 40 cadastros novos pelo link a cada 10 minutos por barbearia
    if (select count(*) from clientes where barbearia_id = b.id and origem = 'app' and criado_em > now() - interval '10 minutes') >= 40 then
      raise exception 'MUITAS_RESERVAS';
    end if;
    insert into clientes (barbearia_id, telefone, nome, origem) values (b.id, f, v_nome, 'app')
    on conflict (barbearia_id, telefone) do nothing returning * into c;
    if c.id is null then select * into c from clientes where barbearia_id = b.id and telefone = f; end if;
  elsif c.nome = '' then
    update clientes set nome = v_nome, atualizado_em = now() where id = c.id;
  end if;
  -- o nome salvo não sai daqui (quem digita um número alheio não descobre o nome do dono)
  return jsonb_build_object('fidelidade', _fid_publica(b), 'cliente', jsonb_build_object(
    'primeiro_nome', split_part(v_nome, ' ', 1), 'concluidos', c.concluidos, 'pontos', c.fid_pontos,
    'resgates', c.fid_resgates, 'desde', c.criado_em::date,
    'assinante', _cliente_assinante(c.id), 'assinatura', _cliente_assinatura(c.id)));
end $$;
grant execute on function public.cliente_entrar(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Painel: resgatar o prêmio e ajustar pontos (cartão de papel antigo)
-- ---------------------------------------------------------------------
create or replace function public.fidelidade_resgatar(p_cliente uuid, p_premio text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c clientes; meta int;
begin
  select * into c from clientes where id = p_cliente for update;
  if not found or not e_membro(c.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  select greatest(2, least(50, coalesce(nullif(fidelidade->>'meta', '')::int, 10))) into meta from barbearias where id = c.barbearia_id;
  if c.fid_pontos < meta then raise exception 'PONTOS_INSUFICIENTES'; end if;
  insert into fidelidade_eventos (barbearia_id, cliente_id, tipo, premio, pontos_antes, pontos_depois)
  values (c.barbearia_id, c.id, 'resgate', left(btrim(coalesce(p_premio, '')), 80), c.fid_pontos, c.fid_pontos - meta);
  update clientes set fid_pontos = fid_pontos - meta, fid_resgates = fid_resgates + 1, atualizado_em = now()
   where id = c.id returning * into c;
  return to_jsonb(c);
end $$;
grant execute on function public.fidelidade_resgatar(uuid, text) to authenticated;

create or replace function public.fidelidade_ajustar(p_cliente uuid, p_pontos int)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c clientes; n int := greatest(0, least(500, coalesce(p_pontos, 0)));
begin
  select * into c from clientes where id = p_cliente for update;
  if not found or not e_membro(c.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  insert into fidelidade_eventos (barbearia_id, cliente_id, tipo, pontos_antes, pontos_depois)
  values (c.barbearia_id, c.id, 'ajuste', c.fid_pontos, n);
  update clientes set fid_pontos = n, atualizado_em = now() where id = c.id returning * into c;
  return to_jsonb(c);
end $$;
grant execute on function public.fidelidade_ajustar(uuid, int) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Regras de acesso (RLS): cada barbearia só vê os próprios clientes
-- ---------------------------------------------------------------------
alter table public.clientes enable row level security;
alter table public.fidelidade_eventos enable row level security;
drop policy if exists "membro le clientes" on public.clientes;
create policy "membro le clientes" on public.clientes for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "membro cadastra cliente" on public.clientes;
create policy "membro cadastra cliente" on public.clientes for insert to authenticated with check (e_membro(barbearia_id));
-- pontos só mudam pelos gatilhos e pelas funções acima; o painel edita nome e observação
drop policy if exists "membro edita cliente" on public.clientes;
create policy "membro edita cliente" on public.clientes for update to authenticated using (e_membro(barbearia_id)) with check (e_membro(barbearia_id));
revoke update on public.clientes from anon, authenticated;
grant update (nome, obs, atualizado_em) on public.clientes to authenticated;
drop policy if exists "dono apaga cliente" on public.clientes;
create policy "dono apaga cliente" on public.clientes for delete to authenticated using (e_dono(barbearia_id));
drop policy if exists "membro le eventos" on public.fidelidade_eventos;
create policy "membro le eventos" on public.fidelidade_eventos for select to authenticated using (e_membro(barbearia_id));
revoke insert, update, delete on public.fidelidade_eventos from anon, authenticated;

-- tempo real: cartão do cliente muda na hora no painel
do $$ begin
  begin alter publication supabase_realtime add table public.clientes; exception when duplicate_object then null; end;
end $$;
