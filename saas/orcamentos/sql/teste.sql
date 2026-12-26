-- Rodar depois de 001_orcamentos.sql, em banco de teste. Falha com erro se algo não bater.
\set ON_ERROR_STOP on
begin;

-- Dois prestadores (A e B), cada um com cliente e orçamento.
select set_config('request.jwt.uid', '11111111-1111-1111-1111-111111111111', true);
insert into orc_prestadores(id, user_id, nome, areas) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Prestador A', '{eletrica}');
insert into orc_clientes(id, prestador_id, nome) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Cliente Exemplo');
insert into orcamentos(id, prestador_id, cliente_id, area, titulo, desconto_reais, token_aprovacao) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1',
   'eletrica', 'Pontos da sala', 0, 'aaaaaaaa-0000-0000-0000-0000000000f1');
insert into orcamento_itens(orcamento_id, descricao, tipo, qtd, valor_unitario) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'Ponto de tomada', 'mao_de_obra', 8, 50),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'Cabo 2,5 mm', 'material', 2, 90);

select set_config('request.jwt.uid', '22222222-2222-2222-2222-222222222222', true);
insert into orc_prestadores(id, user_id, nome, areas) values
  ('bbbbbbbb-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Prestador B', '{pintura}');
insert into orcamentos(id, prestador_id, area, titulo, token_aprovacao) values
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'pintura', 'Sala', 'bbbbbbbb-0000-0000-0000-0000000000f2');

-- 1) Cada prestador só vê o que é seu (papel authenticated, com RLS).
select set_config('request.jwt.uid', '11111111-1111-1111-1111-111111111111', true);
set local role authenticated;
do $$ begin
  assert (select count(*) from orcamentos) = 1, 'A deveria ver 1 orcamento';
  assert (select count(*) from orcamentos where prestador_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 0, 'A viu orcamento de B';
end $$;

-- 2) Total: 8 x 50 + 2 x 90 = 580.
reset role;
do $$ begin
  assert orc_total('aaaaaaaa-0000-0000-0000-0000000000a1') = 580, 'total deveria ser 580';
end $$;

-- 3) Cliente sem login lê pelo link; não vê tabela direta.
select set_config('request.jwt.uid', '', true);
set local role anon;
do $$ declare r record; begin
  select * into r from orc_ver_por_token('aaaaaaaa-0000-0000-0000-0000000000f1');
  assert r.total = 580 and r.versao = 1, 'link deveria mostrar total 580 e versao 1';
end $$;
do $$ begin
  begin
    perform 1 from orcamentos;
    raise exception 'anon nao deveria ler a tabela';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 4) Valor errado não aprova; versão certa e valor certo aprovam uma vez.
set local role anon;
do $$ begin
  begin
    perform orc_responder_token('aaaaaaaa-0000-0000-0000-0000000000f1', 'aprovou', 1, 999);
    raise exception 'valor errado deveria falhar';
  exception when others then
    assert sqlerrm like 'valor mudou%', 'erro inesperado: ' || sqlerrm;
  end;
end $$;
select orc_responder_token('aaaaaaaa-0000-0000-0000-0000000000f1', 'aprovou', 1, 580);
do $$ begin
  begin
    perform orc_responder_token('aaaaaaaa-0000-0000-0000-0000000000f1', 'aprovou', 1, 580);
    raise exception 'segunda resposta deveria falhar';
  exception when others then
    assert sqlerrm like 'orcamento ja respondido%', 'erro inesperado: ' || sqlerrm;
  end;
end $$;
reset role;

rollback;
\echo TESTE OK
