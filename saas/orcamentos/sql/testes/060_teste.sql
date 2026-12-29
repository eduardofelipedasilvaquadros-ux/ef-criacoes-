-- Rodar em banco de TESTE, depois de 001, 010 e 060. Desfaz tudo no fim.
\set ON_ERROR_STOP 1
begin;
create schema teste;
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111','a@exemplo.test'),('22222222-2222-2222-2222-222222222222','b@exemplo.test');
insert into barbearias (id, slug, nome, nicho) values ('aaaaaaaa-0000-4000-8000-000000000001','conta-a','Conta A','servicos'),('bbbbbbbb-0000-4000-8000-000000000002','conta-b','Conta B','servicos');
insert into membros (barbearia_id, user_id) values ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111'),('bbbbbbbb-0000-4000-8000-000000000002','22222222-2222-2222-2222-222222222222');

create function teste.eu(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function teste.falha(cmd text, esperado text) returns text language plpgsql as $$
begin execute cmd; raise exception 'NAO_FALHOU: %', cmd;
exception when others then if sqlerrm like '%' || esperado || '%' then return 'ok ' || esperado; end if; raise; end $$;
grant usage on schema teste to authenticated, anon;

-- A cria cliente e orçamento
select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
insert into orc_clientes (id, barbearia_id, nome) values ('cccccccc-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Cliente Um');
insert into orc_orcamentos (id, barbearia_id, cliente_id, cliente_nome, titulo, itens, status, versao, respondido_por)
values ('dddddddd-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','cccccccc-0000-4000-8000-000000000001','Cliente Um','Pontos da sala',
 '[{"area":"eletrica","tipo":"mao","descricao":"Ponto de tomada","qtd":8,"valor":50},{"area":"eletrica","tipo":"material","descricao":"Cabo","qtd":2.5,"valor":33.33}]','aprovado',9,'eu mesmo');
do $$ declare o orc_orcamentos; begin select * into o from orc_orcamentos;
  assert o.numero = 1 and o.status = 'rascunho' and o.versao = 1 and o.respondido_por = '', 'criacao nao pode vir aprovada';
  assert o.total_mao = 400 and o.total_material = 83.33 and o.total = 483.33 and o.areas = '{eletrica}', 'totais'; end $$;
create temp table tk as select link_token t from orc_orcamentos; grant select on tk to anon, authenticated;

-- rascunho: o dono confere pelo link, o cliente não abre
do $$ begin assert (select orc_abrir(t)->'orc'->>'numero' from tk) = '1', 'dono nao conferiu o rascunho'; end $$;
reset role; select set_config('request.jwt.claims', '', true); set local role anon;
do $$ begin assert (select orc_abrir(t)->>'rascunho' from tk) = 'true' and (select orc_abrir(t)->'orc' from tk) is null, 'rascunho vazou'; end $$;
select teste.falha($q$select orc_responder((select t from tk),'aprovar',1,483.33,'Ana')$q$, 'ORCAMENTO_NAO_ENCONTRADO');
reset role; select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
select teste.falha($q$update orc_orcamentos set status='aprovado'$q$, 'SO_O_CLIENTE_RESPONDE');
update orc_orcamentos set status='enviado';
select teste.falha($q$update orc_orcamentos set status='aprovado'$q$, 'SO_O_CLIENTE_RESPONDE');

-- cliente: vê, não vê observação interna, valor errado não aprova, pede mudança
update orc_orcamentos set obs_interna='margem 40%';
do $$ begin assert (select versao from orc_orcamentos) = 1, 'nota interna nao muda versao'; perform orc_abrir(t) from tk; assert (select visto_em is null from orc_orcamentos), 'dono marcou como visto'; end $$;
reset role; select set_config('request.jwt.claims', '', true); set local role anon;
do $$ declare j jsonb; begin select orc_abrir(t) into j from tk; assert (j->'orc'->>'total')::numeric = 483.33, 'total no link'; assert j::text not like '%margem%', 'nota interna vazou'; end $$;
select teste.falha('select * from orc_orcamentos', 'permission denied');
select teste.falha('select * from orc_clientes', 'permission denied');
select teste.falha($q$select orc_responder((select t from tk),'aprovar',1,1,'Ana')$q$, 'ORCAMENTO_MUDOU');
select teste.falha($q$select orc_responder((select t from tk),'mudanca',1,483.33,'Ana','')$q$, 'MENSAGEM_VAZIA');
select orc_responder(t,'mudanca',1,483.33,'Ana','Mais um ponto')->'orc'->>'status' from tk;

-- prestador: só o desconto muda e já vira versão 2; versão 1 não aprova mais
reset role; select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
do $$ begin assert (select visto_em is not null and mensagem_cliente = 'Mais um ponto' from orc_orcamentos), 'visto e mensagem'; end $$;
update orc_orcamentos set desconto = 83.33;
do $$ begin assert (select versao = 2 and status = 'enviado' and total = 400 and visto_em is null from orc_orcamentos), 'versao 2'; end $$;
reset role; select set_config('request.jwt.claims', '', true); set local role anon;
select teste.falha($q$select orc_responder((select t from tk),'aprovar',1,483.33,'Ana')$q$, 'ORCAMENTO_MUDOU');
select orc_responder(t,'aprovar',2,400,'Ana')->'orc'->>'status' from tk;
select teste.falha($q$select orc_responder((select t from tk),'aprovar',2,400,'Ana')$q$, 'JA_RESPONDIDO');

-- salvar sem mudar nada mantém a aprovação; mudar derruba; vencido não aprova; concluído trava
reset role; select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
update orc_orcamentos set titulo = titulo, itens = itens;
do $$ begin assert (select status = 'aprovado' and versao = 2 from orc_orcamentos), 'salvar sem mudar derrubou a aprovacao'; end $$;
update orc_orcamentos set validade = current_date - 3;
reset role; select set_config('request.jwt.claims', '', true); set local role anon;
select teste.falha($q$select orc_responder((select t from tk),'aprovar',3,400,'Ana')$q$, 'ORCAMENTO_VENCIDO');
reset role; select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
update orc_orcamentos set validade = current_date + 10;
reset role; select set_config('request.jwt.claims', '', true); set local role anon; select orc_responder(t,'aprovar',4,400,'Ana')->'orc'->>'status' from tk;
reset role; select teste.eu('11111111-1111-1111-1111-111111111111'); set local role authenticated;
update orc_orcamentos set status='concluido';
select teste.falha($q$update orc_orcamentos set titulo='Outro'$q$, 'JA_CONCLUIDO');
delete from orc_orcamentos;
do $$ begin assert (select count(*) from orc_orcamentos) = 1, 'apagou orcamento ja enviado';
  assert (select string_agg(acao, ',' order by id) from orc_historico) = 'enviou,mudanca,alterou,aprovou,alterou,alterou,aprovou,concluiu', 'historico: ' || (select string_agg(acao, ',' order by id) from orc_historico); end $$;
select teste.falha($q$insert into orc_historico (barbearia_id,orcamento_id,versao,acao,total) select barbearia_id,id,1,'aprovou',1 from orc_orcamentos$q$, 'permission denied');
select teste.falha($q$insert into orc_orcamentos (barbearia_id,titulo,itens) values ('aaaaaaaa-0000-4000-8000-000000000001','xx','[{"area":"obra","tipo":"mao","descricao":"x","qtd":-1,"valor":5}]')$q$, 'ITEM_INVALIDO');

-- B não vê, não altera, não cria na conta de A e não usa cliente de A
select teste.eu('22222222-2222-2222-2222-222222222222');
do $$ declare n int; begin
  assert (select count(*) from orc_orcamentos) + (select count(*) from orc_clientes) + (select count(*) from orc_historico) = 0, 'B viu dados de A';
  assert (select count(*) from barbearias) = 1, 'B viu a conta de A';
  update orc_orcamentos set titulo = 'invadido'; get diagnostics n = row_count; assert n = 0, 'B alterou';
  update orc_clientes set nome = 'invadido'; get diagnostics n = row_count; assert n = 0, 'B alterou cliente';
  delete from orc_clientes; get diagnostics n = row_count; assert n = 0, 'B apagou';
  update barbearias set orc = '{"x":1}' where slug = 'conta-a'; get diagnostics n = row_count; assert n = 0, 'B alterou a conta'; end $$;
select teste.falha($q$insert into orc_orcamentos (barbearia_id,titulo) values ('aaaaaaaa-0000-4000-8000-000000000001','xx')$q$, 'row-level security');
select teste.falha($q$insert into orc_orcamentos (barbearia_id,titulo,cliente_id) values ('bbbbbbbb-0000-4000-8000-000000000002','xx','cccccccc-0000-4000-8000-000000000001')$q$, 'CLIENTE_DE_OUTRA_CONTA');
insert into orc_orcamentos (barbearia_id,titulo) values ('bbbbbbbb-0000-4000-8000-000000000002','Do B');
do $$ begin assert (select numero from orc_orcamentos) = 1, 'numeracao por conta'; end $$;
select teste.falha($q$update orc_orcamentos set status='enviado'$q$, 'ORCAMENTO_VAZIO');
-- conta pausada: o link para
reset role; update barbearias set ativo = false where slug = 'conta-a'; set local role anon;
do $$ begin assert (select orc_abrir(t) from tk) is null, 'link de conta pausada abriu'; end $$;
reset role; rollback;
\echo 060 TESTES OK
