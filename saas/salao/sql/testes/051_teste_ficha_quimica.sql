\set ON_ERROR_STOP 1
begin;
insert into barbearias (id, slug, nome, nicho, fuso, barbeiros, servicos, expediente)
values ('33333333-3333-3333-3333-333333333333','salao-051','Aurora 051','barbearia','America/Sao_Paulo','[]','[]',
 '[{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""}]');
insert into barbearias (id, slug, nome, nicho, fuso, barbeiros, servicos, expediente)
values ('44444444-4444-4444-4444-444444444444','outra-051','Outra 051','barbearia','America/Sao_Paulo','[]','[]',
 '[{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""}]');
insert into clientes (id, barbearia_id, telefone, nome) values ('55555555-5555-5555-5555-555555555555','33333333-3333-3333-3333-333333333333','11999990010','Maria');
-- 1) registro válido
insert into cliente_quimica (barbearia_id, cliente_id, tipo, produto, tom, tempo_pausa_min, teste_mecha, observacao)
values ('33333333-3333-3333-3333-333333333333','55555555-5555-5555-5555-555555555555','coloracao','Linha X','6.3',40,'ok','Sem reação');
select 'T1 registro ok: ' || count(*) from cliente_quimica;
-- 2) cliente de outra loja: deve falhar
do $$ begin
  insert into cliente_quimica (barbearia_id, cliente_id, tipo) values ('44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555','coloracao');
  raise exception 'FALHOU: aceitou cliente de outra loja';
exception when others then
  if sqlerrm = 'CLIENTE_DE_OUTRA_LOJA' then raise notice 'T2 ok: cliente de outra loja recusado'; else raise; end if;
end $$;
-- 3) tipo inválido: deve falhar
do $$ begin
  insert into cliente_quimica (barbearia_id, cliente_id, tipo) values ('33333333-3333-3333-3333-333333333333','55555555-5555-5555-5555-555555555555','botox');
  raise exception 'FALHOU: aceitou tipo invalido';
exception when check_violation then raise notice 'T3 ok: tipo invalido recusado';
end $$;
-- 4) anon não lê a ficha
set local role anon;
do $$ begin
  perform 1 from cliente_quimica;
  raise exception 'FALHOU: anon leu a ficha';
exception when insufficient_privilege then raise notice 'T4 ok: anon sem acesso';
end $$;
reset role;
rollback;
