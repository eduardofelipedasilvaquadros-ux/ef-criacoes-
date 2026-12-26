\set ON_ERROR_STOP 1
create or replace function public._limitar(p_acao text, p_max int, p_min int) returns void language sql as $$ select $$;
begin;
insert into barbearias (id, slug, nome, nicho, dias_agenda, antecedencia_min, fuso, barbeiros, servicos, expediente, modulos)
values ('33333333-3333-3333-3333-333333333333','salao-053','Aurora 053','barbearia',21,0,'America/Sao_Paulo',
 '[{"id":"ana","nome":"Ana","dias":[0,1,2,3,4,5,6],"ativo":true},{"id":"bia","nome":"Bia","dias":[0,1,2,3,4,5,6],"ativo":true}]',
 '[{"id":"comum","nome":"Comum","duracao":45,"preco":60,"ativo":true},
   {"id":"curto","nome":"Curto","duracao":30,"preco":40,"ativo":true},
   {"id":"quimica","nome":"Química","duracao":150,"preco":200,"ativo":true,"trechos":[{"min":60},{"pausa":40},{"min":50}]},
   {"id":"misto","nome":"Misto","duracao":110,"preco":180,"ativo":true,"trechos":[{"min":60,"prof":"bia"},{"min":50}]}]',
 '[{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""}]',
 '{}');

-- T1) serviço comum: uma linha, 09:00-09:45, Ana
insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
values ('33333333-3333-3333-3333-333333333333','ana','comum','Comum','2027-01-05','09:00','45','agendado',60,'Cliente A','11999990001');
select 'T1 comum: linhas=' || count(*) || ' faixa=' || min(lower(faixa))::time || '-' || max(upper(faixa))::time || ' prof=' || min(barbeiro_id) as t1
  from ocupacoes where agendamento_id = (select id from agendamentos where cliente='Cliente A');

-- T2) química 10:00 (60 aplicação, 40 pausa, 50 finalização): 2 linhas; Ana livre de 11:00 às 11:40
insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
values ('33333333-3333-3333-3333-333333333333','ana','quimica','Química','2027-01-05','10:00','150','agendado',200,'Cliente B','11999990002');
select 'T2 química: linhas=' || count(*) as t2 from ocupacoes where agendamento_id = (select id from agendamentos where cliente='Cliente B');
do $$ begin
  insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
  values ('33333333-3333-3333-3333-333333333333','ana','curto','Curto','2027-01-05','11:05','30','agendado',40,'Cliente C','11999990003');
  raise notice 'T2b ok: Ana aceita um serviço curto na pausa da química (11:05-11:35)';
end $$;
do $$ begin
  insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
  values ('33333333-3333-3333-3333-333333333333','ana','comum','Comum','2027-01-05','11:00','45','agendado',60,'Cliente D','11999990004');
  raise exception 'FALHOU T3: Ana foi dupla-marcada na aplicação';
exception when exclusion_violation then raise notice 'T3 ok: Ana recusada em horário de aplicação já ocupado';
end $$;

-- T4) cancelar a química libera todos os trechos
update agendamentos set status = 'cancelado' where cliente = 'Cliente B';
select 'T4 cancelar: linhas da química=' || count(*) as t4 from ocupacoes where agendamento_id = (select id from agendamentos where cliente='Cliente B');

-- T5) misto: 1º trecho com Bia, 2º com Ana (padrão); Ana livre antes do 2º trecho
insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
values ('33333333-3333-3333-3333-333333333333','ana','misto','Misto','2027-01-05','14:00','110','agendado',180,'Cliente E','11999990005');
select 'T5 misto: ' || string_agg(barbeiro_id || ' ' || to_char(lower(faixa),'HH24:MI'), ' ; ' order by lower(faixa)) as t5
  from ocupacoes where agendamento_id = (select id from agendamentos where cliente='Cliente E');
do $$ begin
  insert into agendamentos (barbearia_id, barbeiro_id, servico_id, servico_nome, data, hora, duracao, status, preco, cliente, telefone)
  values ('33333333-3333-3333-3333-333333333333','ana','curto','Curto','2027-01-05','14:30','30','agendado',40,'Cliente F','11999990006');
  raise notice 'T5b ok: Ana livre de 14:30 a 15:00 enquanto Bia atende o 1º trecho';
end $$;

-- T6) volta a química para agendado (10:00) e tenta remarcar: 13:00 recusado, porque a 2ª aplicação (14:40) bate na Ana das 15:00 (Cliente E)
update agendamentos set status = 'agendado' where cliente = 'Cliente B';
do $$ begin
  update agendamentos set hora = '13:00' where cliente = 'Cliente B';
  raise exception 'FALHOU T6b: remarcação para 13:00 foi aceita';
exception when exclusion_violation then raise notice 'T6b ok: remarcação recusada, trecho bate em outra cliente';
end $$;
-- T6) remarcar a química de 10:00 para 12:00: as duas linhas se movem juntas
update agendamentos set hora = '12:00' where cliente = 'Cliente B';
select 'T6 remarcar: linhas=' || count(*) || ' primeira=' || to_char(min(lower(faixa)),'HH24:MI') || ' segunda=' || to_char(max(lower(faixa)),'HH24:MI') as t6
  from ocupacoes where agendamento_id = (select id from agendamentos where cliente='Cliente B');
rollback;
