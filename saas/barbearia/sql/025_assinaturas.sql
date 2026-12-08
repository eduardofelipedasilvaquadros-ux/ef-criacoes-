-- =====================================================================
-- EF Criações · SaaS Barbearia · 025 · Assinaturas (clube mensal)
-- Rode DEPOIS do 024_clientes_fidelidade.sql (usa a tabela clientes).
-- Pode rodar de novo sem estragar nada (idempotente).
--
-- Como funciona:
--  * O barbeiro cria os planos (Starter, Silver, Gold... tudo editável):
--    preço, serviços inclusos, cortes por mês (ou ilimitado), dias da semana.
--  * O cliente se cadastra no link (nome + celular) e o barbeiro, no painel,
--    completa a assinatura: plano, forma de pagamento, dia do vencimento.
--  * Vencimento no dia da adesão, todo mês. O status é calculado na hora
--    (não precisa de rotina noturna): apto, aviso, tolerância, inapto,
--    pausada ou cancelada.
--  * Agendamento de assinante apto sai por R$ 0 para os serviços do plano
--    (gatilho agendamentos_assinatura). Vencido agenda como avulso, ou é
--    bloqueado se o barbeiro marcar essa opção.
--  * Pagamento: o cliente toca "Já paguei" no app (fica "informado") e o
--    barbeiro confirma; a confirmação lança no caixa e avança o vencimento.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Configuração da loja (o dono edita no painel)
-- ---------------------------------------------------------------------
alter table public.barbearias add column if not exists assinaturas jsonb not null default '{}';
do $$ begin
  alter table public.barbearias add constraint barbearias_assinaturas_obj check (jsonb_typeof(assinaturas) = 'object');
exception when duplicate_object then null; end $$;
grant update (assinaturas) on public.barbearias to authenticated;

-- lê a configuração com os padrões (o que o barbeiro não mexeu vale o padrão)
create or replace function public._assin_cfg(b public.barbearias) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'tolerancia_dias', 3, 'aviso_dias', 3, 'lembrete', true,
    'vencido_bloqueia', false, 'um_futuro_ilimitado', true,
    'formas', jsonb_build_array('pix', 'dinheiro', 'debito', 'credito'),
    'cliente_informa_pix', true
  ) || coalesce(b.assinaturas, '{}');
$$;

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.planos (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  nome           text not null check (char_length(btrim(nome)) between 1 and 40),
  descricao      text not null default '' check (char_length(descricao) <= 200),
  preco          numeric(10,2) not null check (preco >= 0 and preco <= 99999),
  servicos       text[] not null default '{}',                -- ids dos serviços da ficha (barbearias.servicos)
  usos_por_ciclo int check (usos_por_ciclo between 1 and 99), -- vazio = ilimitado
  dias_semana    int[] not null default '{0,1,2,3,4,5,6}',    -- 0 = domingo
  ativo          boolean not null default true,
  ordem          int not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists planos_loja on public.planos(barbearia_id);

create table if not exists public.assinaturas (
  id                 uuid primary key default gen_random_uuid(),
  barbearia_id       uuid not null references public.barbearias(id) on delete cascade,
  cliente_id         uuid not null references public.clientes(id) on delete cascade,
  plano_id           uuid not null references public.planos(id) on delete restrict,
  preco              numeric(10,2) not null check (preco >= 0 and preco <= 99999),   -- combinado na adesão
  forma              text not null default 'pix' check (forma in ('pix','dinheiro','debito','credito')),
  dia_vencimento     int  not null check (dia_vencimento between 1 and 31),
  inicio             date not null,
  proximo_vencimento date not null,
  situacao           text not null default 'ativa' check (situacao in ('ativa','pausada','cancelada')),
  pausada_em         date,
  cancelada_em       timestamptz,
  motivo             text not null default '' check (char_length(motivo) <= 200),
  obs                text not null default '' check (char_length(obs) <= 300),
  lembrete_ciclo     date,              -- vencimento cujo lembrete já foi enviado no WhatsApp
  criado_em          timestamptz not null default now(),
  criado_por         uuid default auth.uid()
);
create index if not exists assinaturas_loja on public.assinaturas(barbearia_id);
create index if not exists assinaturas_cliente on public.assinaturas(cliente_id);
-- um cliente tem no máximo uma assinatura ativa ou pausada por vez
create unique index if not exists assinaturas_uma_por_cliente on public.assinaturas(cliente_id) where situacao <> 'cancelada';

create table if not exists public.assinatura_pagamentos (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  assinatura_id  uuid not null references public.assinaturas(id) on delete cascade,
  valor          numeric(10,2) not null check (valor >= 0 and valor <= 99999),
  forma          text not null default 'pix' check (forma in ('pix','dinheiro','debito','credito')),
  situacao       text not null default 'informado' check (situacao in ('informado','confirmado','recusado')),
  referente      date,                  -- vencimento que este pagamento quitou
  movimento_id   uuid references public.movimentos(id) on delete set null,
  pelo_cliente   boolean not null default false,
  criado_em      timestamptz not null default now(),
  confirmado_em  timestamptz,
  confirmado_por uuid
);
create index if not exists assin_pag_loja on public.assinatura_pagamentos(barbearia_id, criado_em);
create index if not exists assin_pag_assin on public.assinatura_pagamentos(assinatura_id);
-- "Já paguei" só uma vez enquanto o barbeiro não responde
create unique index if not exists assin_pag_um_informado on public.assinatura_pagamentos(assinatura_id) where situacao = 'informado';

-- horário marcado pelo plano
alter table public.agendamentos add column if not exists assinatura_id uuid references public.assinaturas(id) on delete set null;
create index if not exists agendamentos_assinatura on public.agendamentos(assinatura_id) where assinatura_id is not null;

-- ---------------------------------------------------------------------
-- 3. Datas e status
-- ---------------------------------------------------------------------
-- mesmo dia em outro mês; 29/30/31 viram o último dia dos meses curtos
create or replace function public._dia_no_mes(p_ref date, p_dia int) returns date
language sql immutable as $$
  select (date_trunc('month', p_ref)::date
          + (least(p_dia, extract(day from (date_trunc('month', p_ref) + interval '1 month - 1 day'))::int) - 1));
$$;
create or replace function public._add_mes(p_data date, p_dia int, p_n int default 1) returns date
language sql immutable as $$
  select public._dia_no_mes((date_trunc('month', p_data) + make_interval(months => p_n))::date, p_dia);
$$;
-- primeiro vencimento depois da adesão (adesão em 10/12 -> vence 10/01)
create or replace function public._primeiro_vencimento(p_inicio date, p_dia int) returns date
language sql immutable as $$
  select case when public._dia_no_mes(p_inicio, p_dia) > p_inicio then public._dia_no_mes(p_inicio, p_dia)
              else public._add_mes(p_inicio, p_dia, 1) end;
$$;

create or replace function public._hoje_loja(b uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select fuso from barbearias where id = b), 'America/Sao_Paulo'))::date;
$$;

-- apto | aviso | tolerancia | inapto | pausada | cancelada
create or replace function public._assin_status(a public.assinaturas, p_hoje date default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare b barbearias; c jsonb; h date; tol int; avi int;
begin
  select * into b from barbearias where id = a.barbearia_id;
  c := _assin_cfg(b);
  h := coalesce(p_hoje, _hoje_loja(a.barbearia_id));
  tol := least(30, greatest(0, coalesce((c->>'tolerancia_dias')::int, 3)));
  avi := least(15, greatest(0, coalesce((c->>'aviso_dias')::int, 3)));
  if a.situacao = 'pausada' then return 'pausada'; end if;
  if a.situacao = 'cancelada' then
    return case when h < a.proximo_vencimento then 'apto' else 'cancelada' end;  -- vale até o fim do que já pagou
  end if;
  if h < a.proximo_vencimento - avi then return 'apto'; end if;
  if h <= a.proximo_vencimento then return 'aviso'; end if;
  if h <= a.proximo_vencimento + tol then return 'tolerancia'; end if;
  return 'inapto';
end $$;

-- cortes usados pelo plano no ciclo que termina no vencimento atual
create or replace function public._assin_usos(a public.assinaturas) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from agendamentos g
   where g.assinatura_id = a.id
     and g.status in ('agendado','chegou','atendendo','concluido')
     and g.data >= _add_mes(a.proximo_vencimento, a.dia_vencimento, -1);
$$;

-- assinatura que vale agora para o cliente (ativa/pausada, ou cancelada ainda no período pago)
create or replace function public._assin_do_cliente(p_cliente uuid) returns public.assinaturas
language sql stable security definer set search_path = public as $$
  select a.* from assinaturas a
   where a.cliente_id = p_cliente
     and (a.situacao <> 'cancelada' or a.proximo_vencimento > _hoje_loja(a.barbearia_id))
   order by (a.situacao <> 'cancelada') desc, a.criado_em desc
   limit 1;
$$;

-- ---------------------------------------------------------------------
-- 4. Ligação com a fidelidade e o cartão do app (stubs do 024 recriados)
-- ---------------------------------------------------------------------
create or replace function public._cliente_assinante(p_cliente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select _assin_status(a) in ('apto','aviso','tolerancia','pausada')
                     from _assin_do_cliente(p_cliente) a where a.id is not null), false);
$$;

-- o que o app do cliente mostra: só primeiro nome e status, nunca histórico de pagamento
create or replace function public._cliente_assinatura(p_cliente uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a assinaturas; p planos; b barbearias; st text; c jsonb;
begin
  select * into a from _assin_do_cliente(p_cliente);
  if a.id is null then return null; end if;
  select * into p from planos where id = a.plano_id;
  select * into b from barbearias where id = a.barbearia_id;
  st := _assin_status(a); c := _assin_cfg(b);
  if st = 'cancelada' then return null; end if;
  return jsonb_build_object(
    'plano', p.nome, 'preco', a.preco, 'status', st,
    'telefone', (select telefone from clientes where id = a.cliente_id),   -- o próprio celular do cliente (usado no "Já paguei")
    'apto', st in ('apto','aviso','tolerancia'),
    'vence_em', a.proximo_vencimento,
    'tolerancia_ate', a.proximo_vencimento + coalesce((c->>'tolerancia_dias')::int, 3),
    'cancelada', a.situacao = 'cancelada',
    'usos', _assin_usos(a), 'limite', p.usos_por_ciclo,
    'servicos', to_jsonb(p.servicos), 'dias_semana', to_jsonb(p.dias_semana),
    'informado', exists (select 1 from assinatura_pagamentos x where x.assinatura_id = a.id and x.situacao = 'informado'),
    'vencido_bloqueia', coalesce((c->>'vencido_bloqueia')::boolean, false),
    'pode_informar', coalesce((c->>'cliente_informa_pix')::boolean, true) and coalesce(b.sinal->>'chave', '') <> '',
    'pix', case when coalesce(b.sinal->>'chave', '') <> '' then jsonb_build_object(
        'chave', b.sinal->>'chave', 'tipo', b.sinal->>'chave_tipo',
        'titular', coalesce(nullif(b.sinal->>'titular', ''), b.nome), 'cidade', coalesce(nullif(b.sinal->>'cidade', ''), b.cidade))
      else null end);
end $$;

-- ---------------------------------------------------------------------
-- 5. Regra no agendamento: plano zera o preço; vencido pode ser bloqueado
--    (roda antes de agendamentos_zz_sinal, então assinante pelo plano não paga sinal)
-- ---------------------------------------------------------------------
create or replace function public._agendamento_assinatura() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fone text := _fone_cli(new.telefone);
  cli uuid; a assinaturas; p planos; b barbearias; c jsonb; st text; usos int;
begin
  if new.status = 'cancelado' then return new; end if;
  if new.assinatura_id is not null then
    -- painel marcou na mão: só vale assinatura da mesma loja
    if not exists (select 1 from assinaturas where id = new.assinatura_id and barbearia_id = new.barbearia_id) then
      new.assinatura_id := null;
    end if;
    return new;
  end if;
  if char_length(coalesce(fone, '')) < 10 then return new; end if;
  -- não depende da ordem dos gatilhos: acha o cliente pelo telefone (mesma chave do 024)
  cli := new.cliente_id;
  if cli is null then select id into cli from clientes where barbearia_id = new.barbearia_id and telefone = fone; end if;
  if cli is null then return new; end if;
  select * into a from _assin_do_cliente(cli);
  if a.id is null then return new; end if;
  select * into b from barbearias where id = new.barbearia_id;
  c := _assin_cfg(b);
  st := _assin_status(a);
  if st = 'inapto' then
    if new.origem = 'app' and coalesce((c->>'vencido_bloqueia')::boolean, false) then
      raise exception 'ASSINATURA_VENCIDA';
    end if;
    return new;                                                    -- agenda como avulso
  end if;
  if st not in ('apto','aviso','tolerancia') then return new; end if;
  select * into p from planos where id = a.plano_id;
  if not (new.servico_id = any (p.servicos)) then return new; end if;
  if not (extract(dow from new.data)::int = any (p.dias_semana)) then return new; end if;
  -- horário depois do fim da tolerância precisa da próxima mensalidade
  if new.data > a.proximo_vencimento + coalesce((c->>'tolerancia_dias')::int, 3) then return new; end if;
  usos := _assin_usos(a);
  if p.usos_por_ciclo is not null and usos >= p.usos_por_ciclo then return new; end if;
  if p.usos_por_ciclo is null and coalesce((c->>'um_futuro_ilimitado')::boolean, true)
     and exists (select 1 from agendamentos g where g.assinatura_id = a.id and g.status = 'agendado'
                  and g.data >= _hoje_loja(a.barbearia_id)) then
    return new;                                                    -- ilimitado: um horário futuro por vez
  end if;
  new.assinatura_id := a.id;
  new.preco := 0;
  return new;
end $$;
drop trigger if exists agendamentos_assinatura on public.agendamentos;
create trigger agendamentos_assinatura before insert on public.agendamentos
  for each row execute function public._agendamento_assinatura();

-- ---------------------------------------------------------------------
-- 6. Funções do painel
-- ---------------------------------------------------------------------
-- lista completa para a aba Assinaturas (status calculado aqui, uma regra só)
create or replace function public.assinaturas_painel(p_barbearia uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not e_membro(p_barbearia) then raise exception 'SEM_PERMISSAO'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'cliente_id', a.cliente_id, 'cliente', k.nome, 'telefone', k.telefone,
      'plano_id', a.plano_id, 'plano', p.nome, 'preco', a.preco, 'forma', a.forma,
      'dia_vencimento', a.dia_vencimento, 'inicio', a.inicio, 'proximo_vencimento', a.proximo_vencimento,
      'situacao', a.situacao, 'pausada_em', a.pausada_em, 'cancelada_em', a.cancelada_em, 'motivo', a.motivo, 'obs', a.obs,
      'lembrete_ciclo', a.lembrete_ciclo, 'criado_em', a.criado_em,
      'status', _assin_status(a), 'usos', _assin_usos(a), 'limite', p.usos_por_ciclo,
      'ultimo_corte', (select max(g.data) from agendamentos g where g.barbearia_id = a.barbearia_id and g.status = 'concluido'
                         and (g.assinatura_id = a.id or g.cliente_id = a.cliente_id)),
      'informado', (select jsonb_build_object('id', x.id, 'valor', x.valor, 'em', x.criado_em)
                      from assinatura_pagamentos x where x.assinatura_id = a.id and x.situacao = 'informado' limit 1)
    ) order by a.proximo_vencimento), '[]')
    into r
    from assinaturas a join clientes k on k.id = a.cliente_id join planos p on p.id = a.plano_id
   where a.barbearia_id = p_barbearia;
  return r;
end $$;

-- nova assinatura (cliente já cadastrado no link, ou criado aqui pelo nome + celular)
create or replace function public.assinatura_criar(
  p_barbearia uuid, p_cliente uuid, p_nome text, p_telefone text, p_plano uuid,
  p_forma text, p_inicio date, p_dia int default null, p_preco numeric default null,
  p_pago boolean default false, p_obs text default '')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare cli uuid := p_cliente; p planos; a assinaturas; dia int; fone text := _fone_cli(p_telefone);
begin
  if not e_membro(p_barbearia) then raise exception 'SEM_PERMISSAO'; end if;
  select * into p from planos where id = p_plano and barbearia_id = p_barbearia;
  if not found then raise exception 'PLANO_INVALIDO'; end if;
  if cli is null then
    if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'NOME_INVALIDO'; end if;
    if char_length(coalesce(fone, '')) not between 10 and 11 then raise exception 'TELEFONE_INVALIDO'; end if;
    select id into cli from clientes where barbearia_id = p_barbearia and telefone = fone;
    if cli is null then
      insert into clientes (barbearia_id, nome, telefone) values (p_barbearia, left(btrim(p_nome), 80), fone) returning id into cli;
    end if;
  elsif not exists (select 1 from clientes where id = cli and barbearia_id = p_barbearia) then
    raise exception 'SEM_PERMISSAO';
  end if;
  if exists (select 1 from assinaturas where cliente_id = cli and situacao <> 'cancelada') then raise exception 'JA_ASSINANTE'; end if;
  dia := coalesce(p_dia, extract(day from coalesce(p_inicio, _hoje_loja(p_barbearia)))::int);
  insert into assinaturas (barbearia_id, cliente_id, plano_id, preco, forma, dia_vencimento, inicio, proximo_vencimento, obs)
  values (p_barbearia, cli, p.id, coalesce(p_preco, p.preco), coalesce(p_forma, 'pix'), dia,
          coalesce(p_inicio, _hoje_loja(p_barbearia)),
          -- pagou a 1ª mensalidade na adesão: vence no mês seguinte; senão vence já na adesão (aparece em "a receber")
          case when p_pago then _primeiro_vencimento(coalesce(p_inicio, _hoje_loja(p_barbearia)), dia)
               else _dia_no_mes(coalesce(p_inicio, _hoje_loja(p_barbearia)), dia) end,
          left(coalesce(p_obs, ''), 300))
  returning * into a;
  if p_pago then
    -- a 1ª mensalidade: lança no caixa sem mexer no vencimento já calculado
    perform _assin_lancar(a, coalesce(p_preco, p.preco), coalesce(p_forma, 'pix'), null, false);
  end if;
  return a.id;
end $$;

-- lança no caixa e grava o pagamento confirmado (uso interno)
create or replace function public._assin_lancar(a public.assinaturas, p_valor numeric, p_forma text, p_pag uuid, p_avanca boolean)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare b barbearias; mv uuid; nome text; pl text; agora timestamp; ref date := a.proximo_vencimento; novo date; h date;
begin
  select * into b from barbearias where id = a.barbearia_id;
  select k.nome into nome from clientes k where k.id = a.cliente_id;
  select p.nome into pl from planos p where p.id = a.plano_id;
  agora := now() at time zone b.fuso; h := agora::date;
  if p_avanca then
    novo := _add_mes(a.proximo_vencimento, a.dia_vencimento, 1);
    -- muito atrasado (passou mais de um ciclo): recomeça no próximo dia de vencimento depois de hoje
    if novo <= h then novo := _primeiro_vencimento(h, a.dia_vencimento); end if;
    update assinaturas set proximo_vencimento = novo,
           situacao = case when situacao = 'pausada' then 'ativa' else situacao end, pausada_em = null
     where id = a.id;
  else
    ref := _add_mes(a.proximo_vencimento, a.dia_vencimento, -1);
  end if;
  if p_valor > 0 then
    insert into movimentos (barbearia_id, data, hora, tipo, categoria, descricao, cliente, valor, forma, manual)
    values (a.barbearia_id, h, agora::time, 'entrada', 'Assinatura',
            left('Plano ' || coalesce(pl, '') || ' · mensalidade ' || to_char(ref, 'DD/MM'), 300),
            left(coalesce(nome, ''), 80), p_valor, p_forma, false)
    returning id into mv;
  end if;
  if p_pag is null then
    insert into assinatura_pagamentos (barbearia_id, assinatura_id, valor, forma, situacao, referente, movimento_id, confirmado_em, confirmado_por)
    values (a.barbearia_id, a.id, p_valor, p_forma, 'confirmado', ref, mv, now(), auth.uid()) returning id into p_pag;
  else
    update assinatura_pagamentos set valor = p_valor, forma = p_forma, situacao = 'confirmado', referente = ref,
           movimento_id = mv, confirmado_em = now(), confirmado_por = auth.uid()
     where id = p_pag;
  end if;
  return p_pag;
end $$;

-- registrar pagamento no balcão OU confirmar o "Já paguei" do cliente (p_pagamento)
create or replace function public.assinatura_pagar(p_assinatura uuid, p_valor numeric, p_forma text, p_pagamento uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a assinaturas;
begin
  select * into a from assinaturas where id = p_assinatura for update;
  if not found or not e_membro(a.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  if p_forma not in ('pix','dinheiro','debito','credito') then raise exception 'FORMA_INVALIDA'; end if;
  if p_valor is null or p_valor < 0 or p_valor > 99999 then raise exception 'VALOR_INVALIDO'; end if;
  if p_pagamento is not null and not exists (select 1 from assinatura_pagamentos
       where id = p_pagamento and assinatura_id = a.id and situacao = 'informado') then
    raise exception 'PAGAMENTO_JA_TRATADO';
  end if;
  if p_pagamento is null then   -- registro direto: some o "Já paguei" pendente, se houver
    delete from assinatura_pagamentos where assinatura_id = a.id and situacao = 'informado';
  end if;
  perform _assin_lancar(a, p_valor, p_forma, p_pagamento, true);
  select * into a from assinaturas where id = p_assinatura;
  return jsonb_build_object('proximo_vencimento', a.proximo_vencimento, 'status', _assin_status(a));
end $$;

-- "Não chegou": recusa o aviso do cliente
create or replace function public.assinatura_recusar_pagamento(p_pagamento uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  update assinatura_pagamentos set situacao = 'recusado', confirmado_em = now(), confirmado_por = auth.uid()
   where id = p_pagamento and situacao = 'informado' and e_membro(barbearia_id);
  if not found then raise exception 'PAGAMENTO_JA_TRATADO'; end if;
end $$;

-- pausar / retomar / cancelar / reativar / trocar plano / lembrete enviado / ajustar vencimento
create or replace function public.assinatura_acao(p_assinatura uuid, p_acao text, p_dados jsonb default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a assinaturas; h date; p planos;
begin
  select * into a from assinaturas where id = p_assinatura for update;
  if not found or not e_membro(a.barbearia_id) then raise exception 'SEM_PERMISSAO'; end if;
  h := _hoje_loja(a.barbearia_id);
  if p_acao = 'pausar' and a.situacao = 'ativa' then
    update assinaturas set situacao = 'pausada', pausada_em = h where id = a.id;
  elsif p_acao = 'retomar' and a.situacao = 'pausada' then
    -- os dias parados empurram o vencimento
    update assinaturas set situacao = 'ativa', pausada_em = null,
           proximo_vencimento = proximo_vencimento + greatest(0, h - coalesce(pausada_em, h))
     where id = a.id;
  elsif p_acao = 'cancelar' and a.situacao <> 'cancelada' then
    update assinaturas set situacao = 'cancelada', cancelada_em = now(), pausada_em = null,
           motivo = left(coalesce(p_dados->>'motivo', ''), 200) where id = a.id;
    delete from assinatura_pagamentos where assinatura_id = a.id and situacao = 'informado';
  elsif p_acao = 'reativar' and a.situacao = 'cancelada' then
    if exists (select 1 from assinaturas where cliente_id = a.cliente_id and situacao <> 'cancelada') then raise exception 'JA_ASSINANTE'; end if;
    update assinaturas set situacao = 'ativa', cancelada_em = null, motivo = '' where id = a.id;
  elsif p_acao = 'editar' then
    if p_dados ? 'plano_id' then
      select * into p from planos where id = (p_dados->>'plano_id')::uuid and barbearia_id = a.barbearia_id;
      if not found then raise exception 'PLANO_INVALIDO'; end if;
    end if;
    update assinaturas set
      plano_id = coalesce((p_dados->>'plano_id')::uuid, plano_id),
      preco = coalesce((p_dados->>'preco')::numeric, preco),
      forma = coalesce(p_dados->>'forma', forma),
      dia_vencimento = coalesce((p_dados->>'dia_vencimento')::int, dia_vencimento),
      proximo_vencimento = coalesce((p_dados->>'proximo_vencimento')::date, proximo_vencimento),
      obs = coalesce(left(p_dados->>'obs', 300), obs)
     where id = a.id;
  elsif p_acao = 'lembrete' then
    update assinaturas set lembrete_ciclo = proximo_vencimento where id = a.id;
  else
    raise exception 'ACAO_INVALIDA';
  end if;
  select * into a from assinaturas where id = p_assinatura;
  return jsonb_build_object('status', _assin_status(a), 'proximo_vencimento', a.proximo_vencimento);
end $$;

-- ---------------------------------------------------------------------
-- 7. Função pública: "Já paguei" do app do cliente
--    O cliente se identifica pelo celular (igual ao agendamento). Só cria um
--    aviso "informado", que o barbeiro confirma ou recusa: não libera nada sozinho.
-- ---------------------------------------------------------------------
create or replace function public.assinatura_informar_pix(p_loja uuid, p_telefone text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare fone text := _fone_cli(p_telefone); cli uuid; a assinaturas; b barbearias;
begin
  select * into b from barbearias where id = p_loja and ativo;
  if not found then raise exception 'LOJA_INDISPONIVEL'; end if;
  select id into cli from clientes where barbearia_id = b.id and telefone = fone;
  if cli is null then raise exception 'SEM_ASSINATURA'; end if;
  select * into a from _assin_do_cliente(cli);
  if a.id is null or a.situacao = 'cancelada' then raise exception 'SEM_ASSINATURA'; end if;
  if not coalesce((_assin_cfg(b)->>'cliente_informa_pix')::boolean, true) then raise exception 'SEM_PERMISSAO'; end if;
  -- uma vez por ciclo, para não virar spam (recusado libera de novo)
  if exists (select 1 from assinatura_pagamentos where assinatura_id = a.id and situacao = 'informado') then
    return _cliente_assinatura(cli);
  end if;
  if (select count(*) from assinatura_pagamentos where assinatura_id = a.id and pelo_cliente
        and criado_em > now() - interval '1 day') >= 3 then raise exception 'MUITAS_RESERVAS'; end if;
  insert into assinatura_pagamentos (barbearia_id, assinatura_id, valor, forma, situacao, pelo_cliente)
  values (b.id, a.id, a.preco, 'pix', 'informado', true);
  return _cliente_assinatura(cli);
end $$;

-- ---------------------------------------------------------------------
-- 8. Segurança (RLS)
-- ---------------------------------------------------------------------
alter table public.planos enable row level security;
alter table public.assinaturas enable row level security;
alter table public.assinatura_pagamentos enable row level security;

drop policy if exists "membro le planos" on public.planos;
create policy "membro le planos" on public.planos for select to authenticated using (e_membro(barbearia_id));
drop policy if exists "dono cria planos" on public.planos;
create policy "dono cria planos" on public.planos for insert to authenticated with check (e_dono(barbearia_id));
drop policy if exists "dono edita planos" on public.planos;
create policy "dono edita planos" on public.planos for update to authenticated using (e_dono(barbearia_id)) with check (e_dono(barbearia_id));
drop policy if exists "dono apaga planos" on public.planos;
create policy "dono apaga planos" on public.planos for delete to authenticated using (e_dono(barbearia_id));
revoke all on public.planos from anon;

-- assinaturas e pagamentos: a equipe lê; escrita só pelas funções acima (regras num lugar só)
drop policy if exists "membro le assinaturas" on public.assinaturas;
create policy "membro le assinaturas" on public.assinaturas for select to authenticated using (e_membro(barbearia_id));
revoke all on public.assinaturas from anon;
revoke insert, update, delete on public.assinaturas from authenticated;
drop policy if exists "membro le pagamentos" on public.assinatura_pagamentos;
create policy "membro le pagamentos" on public.assinatura_pagamentos for select to authenticated using (e_membro(barbearia_id));
revoke all on public.assinatura_pagamentos from anon;
revoke insert, update, delete on public.assinatura_pagamentos from authenticated;

revoke execute on function public._assin_cfg(public.barbearias), public._dia_no_mes(date, int), public._add_mes(date, int, int),
  public._primeiro_vencimento(date, int), public._hoje_loja(uuid), public._assin_status(public.assinaturas, date),
  public._assin_usos(public.assinaturas), public._assin_do_cliente(uuid), public._cliente_assinante(uuid),
  public._cliente_assinatura(uuid), public._agendamento_assinatura(),
  public._assin_lancar(public.assinaturas, numeric, text, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.assinaturas_painel(uuid),
  public.assinatura_criar(uuid, uuid, text, text, uuid, text, date, int, numeric, boolean, text),
  public.assinatura_pagar(uuid, numeric, text, uuid), public.assinatura_recusar_pagamento(uuid),
  public.assinatura_acao(uuid, text, jsonb), public.assinatura_informar_pix(uuid, text) from public, anon;
grant execute on function public.assinaturas_painel(uuid),
  public.assinatura_criar(uuid, uuid, text, text, uuid, text, date, int, numeric, boolean, text),
  public.assinatura_pagar(uuid, numeric, text, uuid), public.assinatura_recusar_pagamento(uuid),
  public.assinatura_acao(uuid, text, jsonb) to authenticated;
grant execute on function public.assinatura_informar_pix(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Tempo real: o "Já paguei" aparece na hora no painel
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.planos;                exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.assinaturas;           exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.assinatura_pagamentos; exception when duplicate_object then null; end;
  end if;
end $$;
