-- 037_limpar_dados_teste.sql (Supabase ef-saas). Idempotente.
-- Limpeza de dados de TESTE, só para a conta da EF (e_admin_ef).
-- Apaga o movimento operacional de uma barbearia (ou de todas): agendamentos, horários ocupados,
-- reservas, clientes e fidelidade, caixa (movimentos), vendas de OS, veículos, assinaturas e pagamentos.
-- MANTÉM: a barbearia (logo, cores, horários, serviços, equipe, produtos, planos, chave Pix, contato),
--         membros e acessos, os valores e a situação da EF (ef_valores, histórico),
--         notas fiscais (ofi_notas, ofi_nota_chaves), numeração das OS (ofi_contadores),
--         e as inscrições de aviso no celular (push_inscricoes).
-- Segurança: só a EF; confirmação digitada (nome da barbearia, ou LIMPAR TUDO); tudo numa transação
-- (erro em qualquer tabela desfaz tudo); cada limpeza fica registrada em ef_log_limpeza.
-- NÃO roda sozinha: só executa quando o botão da área EF é apertado com a confirmação digitada.

create table if not exists public.ef_log_limpeza (
  id           bigint generated always as identity primary key,
  em           timestamptz not null default now(),
  por          text not null default '',
  alvo         text not null,
  barbearia_id uuid,
  contagens    jsonb not null default '{}'::jsonb
);
alter table public.ef_log_limpeza enable row level security;     -- sem políticas: só as funções mexem
revoke all on public.ef_log_limpeza from anon, authenticated;

-- Tabelas apagadas, na ordem certa (filhas antes das pais)
create or replace function public._limpeza_tabelas() returns text[]
language sql immutable set search_path = public as $$
  select array['fidelidade_eventos','assinatura_pagamentos','assinaturas','ocupacoes','reservas',
               'agendamentos','movimentos','ofi_os','ofi_veiculos','ofi_clientes','clientes']
$$;

-- Prévia: quantas linhas seriam apagadas. Não apaga nada.
create or replace function public.ef_previa_limpeza(p_barbearia uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text; n bigint; ids uuid[]; cont jsonb := '{}'::jsonb; total bigint := 0; lojas jsonb;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  select coalesce(array_agg(id), '{}') into ids from barbearias where p_barbearia is null or id = p_barbearia;
  foreach t in array _limpeza_tabelas() loop
    execute format('select count(*) from public.%I where barbearia_id = any($1)', t) into n using ids;
    cont := cont || jsonb_build_object(t, n);
    total := total + n;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by nome), '[]'::jsonb)
    into lojas from barbearias where id = any(ids);
  return jsonb_build_object('lojas', lojas, 'contagens', cont, 'total', total);
end $$;

-- Limpeza de verdade. p_barbearia null = todas (exige 'LIMPAR TUDO'); senão exige o nome exato da barbearia.
create or replace function public.ef_limpar_dados_teste(p_barbearia uuid default null, p_confirmacao text default '')
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t text; n int; ids uuid[]; alvo text; cont jsonb := '{}'::jsonb; total bigint := 0; quem text;
begin
  if not e_admin_ef() then raise exception 'SEM_PERMISSAO'; end if;
  if p_barbearia is null then
    if upper(trim(coalesce(p_confirmacao, ''))) <> 'LIMPAR TUDO' then raise exception 'CONFIRMACAO_INVALIDA'; end if;
    select coalesce(array_agg(id), '{}') into ids from barbearias;
    alvo := 'todas as barbearias';
  else
    select nome into alvo from barbearias where id = p_barbearia;
    if not found then raise exception 'CLIENTE_NAO_ENCONTRADO'; end if;
    if lower(trim(coalesce(p_confirmacao, ''))) <> lower(trim(alvo)) then raise exception 'CONFIRMACAO_INVALIDA'; end if;
    ids := array[p_barbearia];
  end if;

  foreach t in array _limpeza_tabelas() loop
    execute format('delete from public.%I where barbearia_id = any($1)', t) using ids;
    get diagnostics n = row_count;
    cont := cont || jsonb_build_object(t, n);
    total := total + n;
  end loop;

  select coalesce(email, '') into quem from auth.users where id = auth.uid();
  insert into ef_log_limpeza (por, alvo, barbearia_id, contagens)
    values (coalesce(quem, ''), alvo, p_barbearia, cont || jsonb_build_object('total', total));
  return jsonb_build_object('alvo', alvo, 'contagens', cont, 'total', total);
end $$;

revoke execute on function public.ef_previa_limpeza(uuid), public.ef_limpar_dados_teste(uuid, text), public._limpeza_tabelas()
  from public, anon;
grant execute on function public.ef_previa_limpeza(uuid), public.ef_limpar_dados_teste(uuid, text) to authenticated;
