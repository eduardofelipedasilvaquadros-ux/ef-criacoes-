-- =====================================================================
-- EF Criações · Fila do Mapa da Empresa (ações que rodam no PC) e estado do PC
-- Rode DEPOIS de 045. Pode rodar de novo sem estragar nada.
-- NÃO RODAR EM PRODUÇÃO SEM O OK DO EDUARDO.
--
-- - mapa_fila: pedidos feitos pela tela do SaaS (pedir à equipe, rodar rotina, WhatsApp...).
--   O worker no PC pega cada pedido, executa no painel local e grava o resultado aqui.
-- - mapa_pc_estado: foto do painel do PC (agentes, rotinas, envio, pedidos), atualizada pelo worker.
-- Só o admin da EF lê e escreve. O worker usa a service key (só no PC), que ignora o RLS.
-- =====================================================================

create table if not exists public.mapa_fila (
  id            uuid primary key default gen_random_uuid(),
  acao          text not null,
  payload       jsonb not null default '{}',
  status        text not null default 'pendente'
                check (status in ('pendente', 'rodando', 'ok', 'erro')),
  resposta      jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint mapa_fila_payload_obj check (jsonb_typeof(payload) = 'object')
);

create table if not exists public.mapa_pc_estado (
  id            text primary key,
  dados         jsonb not null default '{}',
  atualizado_em timestamptz not null default now(),
  constraint mapa_pc_estado_dados_obj check (jsonb_typeof(dados) = 'object')
);

alter table public.mapa_fila      enable row level security;
alter table public.mapa_pc_estado enable row level security;

do $$ declare t text; begin
  foreach t in array array['mapa_fila', 'mapa_pc_estado'] loop
    execute format('drop policy if exists "admin mapa" on public.%I', t);
    execute format('create policy "admin mapa" on public.%I for all to authenticated
                    using (exists (select 1 from public.ef_admins a where a.user_id = auth.uid()))
                    with check (exists (select 1 from public.ef_admins a where a.user_id = auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.mapa_fila;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.mapa_pc_estado;
exception when duplicate_object then null; when undefined_object then null; end $$;
