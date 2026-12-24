-- =====================================================================
-- EF Criações · Mapa da Empresa dentro do SaaS (tabelas restritas ao admin da EF)
-- Rode DEPOIS de 001 e 020. Pode rodar de novo sem estragar nada.
-- NÃO RODAR EM PRODUÇÃO SEM O OK DO EDUARDO.
--
-- O que acrescenta (só para ef_admins; cliente e público não enxergam nada):
--  - mapa_leads: funil de prospecção (os 140 negócios do PC)
--  - mapa_aprovacoes: fila "para aprovar" (mensagens e posts), com status
--  - mapa_caixa: lançamentos do caixa da própria EF (mesmo formato do fluxo-caixa.json)
-- Tempo real: as três tabelas entram na publicação do Realtime.
-- =====================================================================

create table if not exists public.mapa_leads (
  id           text primary key,
  negocio      text not null default '',
  ramo         text not null default '',
  bairro       text not null default '',
  whatsapp     text not null default '',
  etapa        text not null default 'novo',
  dados        jsonb not null default '{}',
  atualizado_em timestamptz not null default now(),
  constraint mapa_leads_dados_obj check (jsonb_typeof(dados) = 'object')
);

create table if not exists public.mapa_aprovacoes (
  id           text primary key,
  tipo         text not null default '',          -- mensagem, post, proposta, cobranca...
  titulo       text not null default '',
  texto        text not null default '',
  status       text not null default 'pendente'
               check (status in ('pendente', 'aprovado', 'recusado')),
  nota         text not null default '',
  criado_em    timestamptz not null default now(),
  decidido_em  timestamptz
);

create table if not exists public.mapa_caixa (
  id           text primary key,
  tipo         text not null check (tipo in ('entrada', 'saida', 'investimento')),
  data         date not null,
  forma        text not null default '',
  centavos     integer not null check (centavos >= 0),
  descricao    text not null default '',
  cliente      text not null default '',
  situacao     text not null default '',          -- recebida | prevista | cancelada | paga
  recorrencia  text,
  parcela      integer,
  meses        integer,
  atualizado_em timestamptz not null default now()
);

-- só o admin da EF lê e escreve
alter table public.mapa_leads      enable row level security;
alter table public.mapa_aprovacoes enable row level security;
alter table public.mapa_caixa      enable row level security;

do $$ declare t text; begin
  foreach t in array array['mapa_leads', 'mapa_aprovacoes', 'mapa_caixa'] loop
    execute format('drop policy if exists "admin mapa" on public.%I', t);
    execute format('create policy "admin mapa" on public.%I for all to authenticated
                    using (exists (select 1 from public.ef_admins a where a.user_id = auth.uid()))
                    with check (exists (select 1 from public.ef_admins a where a.user_id = auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Realtime: a tela da EF atualiza sozinha quando algo muda
do $$ begin
  alter publication supabase_realtime add table public.mapa_leads;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.mapa_aprovacoes;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.mapa_caixa;
exception when duplicate_object then null; when undefined_object then null; end $$;
