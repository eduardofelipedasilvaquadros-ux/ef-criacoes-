-- Caminho completo no banco local: cadastro -> orçamento -> envio -> cliente pede mudança
-- -> prestador ajusta (nova versão) -> cliente aprova -> lista mostra "aprovado".
\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.uid', '33333333-3333-3333-3333-333333333333', true);
set local role authenticated;

-- 1) Cadastro do prestador e da área.
insert into orc_prestadores(id, user_id, nome, telefone, areas)
  values ('cccccccc-0000-0000-0000-000000000003', '33333333-3333-3333-3333-333333333333',
          'Prestador Exemplo', '42999990000', '{eletrica,pintura}');
-- 2) Cliente.
insert into orc_clientes(id, prestador_id, nome, telefone, endereco)
  values ('cccccccc-0000-0000-0000-0000000000c3', 'cccccccc-0000-0000-0000-000000000003',
          'Cliente Exemplo', '42999991111', 'Rua Exemplo, 100');
-- 3) Orçamento em rascunho com itens.
insert into orcamentos(id, prestador_id, cliente_id, area, titulo, valido_ate, token_aprovacao)
  values ('cccccccc-0000-0000-0000-0000000000d3', 'cccccccc-0000-0000-0000-000000000003',
          'cccccccc-0000-0000-0000-0000000000c3', 'eletrica', 'Pontos da sala', current_date + 15,
          'cccccccc-0000-0000-0000-0000000000f3');
insert into orcamento_itens(orcamento_id, descricao, tipo, qtd, valor_unitario, ordem) values
  ('cccccccc-0000-0000-0000-0000000000d3', 'Ponto de tomada', 'mao_de_obra', 8, 50, 1),
  ('cccccccc-0000-0000-0000-0000000000d3', 'Cabo 2,5 mm', 'material', 2, 90, 2);
-- 4) Envio: o prestador marca como enviado.
update orcamentos set status = 'enviado' where id = 'cccccccc-0000-0000-0000-0000000000d3';
do $$ declare v int; begin
  select versao into v from orcamentos where id = 'cccccccc-0000-0000-0000-0000000000d3';
  assert v = 1, 'versao inicial deveria ser 1';
end $$;
reset role;

-- 5) Cliente abre o link (sem login) e pede mudança.
set local role anon;
do $$ declare r record; begin
  select * into r from orc_ver_por_token('cccccccc-0000-0000-0000-0000000000f3');
  assert r.total = 580 and r.versao = 1 and r.status = 'enviado', 'link deveria mostrar 580, versao 1, enviado';
end $$;
select orc_responder_token('cccccccc-0000-0000-0000-0000000000f3', 'pediu_mudanca', 1, 580, 'Pode colocar mais uma tomada?');
reset role;

-- 6) Prestador ajusta: acrescenta um ponto. Vira versão 2 e volta para "enviado".
select set_config('request.jwt.uid', '33333333-3333-3333-3333-333333333333', true);
set local role authenticated;
insert into orcamento_itens(orcamento_id, descricao, tipo, qtd, valor_unitario, ordem)
  values ('cccccccc-0000-0000-0000-0000000000d3', 'Ponto de tomada extra', 'mao_de_obra', 1, 50, 3);
do $$ declare s text; v int; begin
  select status, versao into s, v from orcamentos where id = 'cccccccc-0000-0000-0000-0000000000d3';
  assert v = 2 and s = 'enviado', 'deveria estar na versao 2, enviado';
end $$;
reset role;

-- 7) O cliente tentando aprovar a versão 1 com o total antigo não passa.
set local role anon;
do $$ begin
  begin
    perform orc_responder_token('cccccccc-0000-0000-0000-0000000000f3', 'aprovou', 1, 580);
    raise exception 'versao antiga nao deveria aprovar';
  exception when others then
    assert sqlerrm like 'versao mudou%', 'erro inesperado: ' || sqlerrm;
  end;
end $$;
-- 8) Versão 2 com o total novo (630) aprova.
do $$ declare r record; begin
  select * into r from orc_ver_por_token('cccccccc-0000-0000-0000-0000000000f3');
  assert r.total = 630 and r.versao = 2, 'link deveria mostrar 630, versao 2';
end $$;
select orc_responder_token('cccccccc-0000-0000-0000-0000000000f3', 'aprovou', 2, 630);
reset role;

-- 9) Lista do prestador: aprovado, com o total e a versão.
select set_config('request.jwt.uid', '33333333-3333-3333-3333-333333333333', true);
set local role authenticated;
do $$ declare s text; t numeric; begin
  select o.status, orc_total(o.id) into s, t from orcamentos o where o.id = 'cccccccc-0000-0000-0000-0000000000d3';
  assert s = 'aprovado' and t = 630, 'lista deveria mostrar aprovado 630';
end $$;
reset role;
rollback;
\echo FLUXO OK
