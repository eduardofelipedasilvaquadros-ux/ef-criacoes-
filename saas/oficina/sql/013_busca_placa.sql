-- =====================================================================
-- 013 · Busca dos dados do carro pela placa (adicional pago)
-- Rode no SQL Editor do Supabase DEPOIS do 012 (pode rodar mais de uma vez).
--
-- Na Nova OS o balcão digita a placa e toca "Buscar": marca, modelo, ano,
-- cor e combustível vêm sozinhos. Quem fala com o fornecedor da consulta
-- (consultadeplaca.net) é a função "placa" no servidor; a chave da API
-- fica só lá (segredo CDP_API_KEY), nunca no navegador.
--
--   · ofi_placa_cache: placa já consultada não é cobrada de novo
--     (vale para todas as oficinas, por 365 dias).
--   · ofi_placa_consultas: registro de cada busca por oficina, para
--     contar o limite do mês (padrão 300) e mostrar o uso na ficha da EF.
--   · Liga por oficina em barbearias.modulos: busca_placa = true
--     e placas_incluidas = 300 (a EF muda na ficha).
-- =====================================================================

-- combustível no cadastro do veículo (a tela já tinha marca, modelo, ano e cor)
alter table public.ofi_veiculos add column if not exists combustivel text not null default '';
do $$ begin
  alter table public.ofi_veiculos add constraint ofi_veiculos_combustivel_tam check (char_length(combustivel) <= 30);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 1. Cache das placas (só o servidor lê e grava)
-- ---------------------------------------------------------------------
create table if not exists public.ofi_placa_cache (
  placa          text primary key check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  encontrado     boolean not null,
  dados          jsonb not null default '{}' check (jsonb_typeof(dados) = 'object'),  -- marca, modelo, ano, cor, combustivel
  provedor       text not null default 'consultadeplaca',
  consultado_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Registro das buscas de cada oficina (conta o limite do mês)
--    origem:  cache    = veio do cache, sem custo
--             provedor = foi ao fornecedor (cobrado: achou ou não achou)
--    status:  reservada (em andamento) | cobrada | gratis | falhou (fornecedor fora do ar, não cobra)
-- ---------------------------------------------------------------------
create table if not exists public.ofi_placa_consultas (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  placa         text not null,
  origem        text not null default 'provedor' check (origem in ('cache', 'provedor')),
  status        text not null default 'reservada' check (status in ('reservada', 'cobrada', 'gratis', 'falhou')),
  encontrado    boolean,
  user_id       uuid,
  mes           date not null default date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date,
  criado_em     timestamptz not null default now()
);
create index if not exists ofi_placa_consultas_loja_mes on public.ofi_placa_consultas(barbearia_id, mes);

alter table public.ofi_placa_cache     enable row level security;
alter table public.ofi_placa_consultas enable row level security;
revoke all on public.ofi_placa_cache     from anon, authenticated;
revoke all on public.ofi_placa_consultas from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Reserva de uma busca (chamada só pela função "placa", com a chave do servidor)
--    Trava por oficina para duas buscas ao mesmo tempo não passarem do limite.
--    Conta como usada: 'cobrada' e 'reservada' (em andamento). Cache não conta.
-- ---------------------------------------------------------------------
create or replace function public._ofi_placa_reservar(p_loja uuid, p_placa text, p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  m date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  inc int; usadas int; mods jsonb; novo uuid;
begin
  select modulos into mods from barbearias where id = p_loja and ativo and nicho = 'oficina';
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  if coalesce((mods->>'busca_placa')::boolean, false) is not true then raise exception 'BUSCA_PLACA_DESLIGADA'; end if;
  inc := coalesce((mods->>'placas_incluidas')::int, 300);
  perform pg_advisory_xact_lock(hashtext('ofi_placa:' || p_loja::text));
  -- reserva largada há mais de 2 minutos (função caiu no meio) não segura o limite
  update ofi_placa_consultas set status = 'falhou'
    where barbearia_id = p_loja and status = 'reservada' and criado_em < now() - interval '2 minutes';
  select count(*) into usadas from ofi_placa_consultas
    where barbearia_id = p_loja and mes = m and status in ('cobrada', 'reservada');
  if usadas >= inc then raise exception 'LIMITE_PLACAS'; end if;
  insert into ofi_placa_consultas (barbearia_id, placa, origem, status, user_id)
    values (p_loja, p_placa, 'provedor', 'reservada', p_user) returning id into novo;
  return jsonb_build_object('id', novo, 'usadas', usadas + 1, 'incluidas', inc);
end $$;

-- fecha a reserva: cobrada (achou ou não achou), gratis (placa de teste / bônus) ou falhou (fora do ar)
create or replace function public._ofi_placa_concluir(p_id uuid, p_status text, p_encontrado boolean)
returns void language sql volatile security definer set search_path = public as $$
  update ofi_placa_consultas set status = p_status, encontrado = p_encontrado
    where id = p_id and p_status in ('cobrada', 'gratis', 'falhou');
$$;

-- ---------------------------------------------------------------------
-- 4. Uso do mês (painel da oficina e ficha da EF)
-- ---------------------------------------------------------------------
create or replace function public.ofi_uso_placas(p_loja uuid, p_mes date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m date := date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date))::date;
  mods jsonb; usadas int; do_cache int;
begin
  if not e_membro(p_loja) then raise exception 'SEM_PERMISSAO'; end if;
  select modulos into mods from barbearias where id = p_loja;
  select count(*) filter (where status in ('cobrada', 'reservada')),
         count(*) filter (where origem = 'cache')
    into usadas, do_cache
    from ofi_placa_consultas where barbearia_id = p_loja and mes = m;
  return jsonb_build_object('mes', m, 'ligada', coalesce((mods->>'busca_placa')::boolean, false),
    'usadas', usadas, 'do_cache', do_cache, 'incluidas', coalesce((mods->>'placas_incluidas')::int, 300));
end $$;

revoke execute on function public._ofi_placa_reservar(uuid, text, uuid), public._ofi_placa_concluir(uuid, text, boolean),
  public.ofi_uso_placas(uuid, date) from public, anon, authenticated;
grant execute on function public._ofi_placa_reservar(uuid, text, uuid), public._ofi_placa_concluir(uuid, text, boolean) to service_role;
grant execute on function public.ofi_uso_placas(uuid, date) to authenticated;
