\set ON_ERROR_STOP 1
create or replace function public._limitar(p_acao text, p_max int, p_min int) returns void language sql as $$ select $$;
begin;
insert into barbearias (id, slug, nome, nicho, dias_agenda, antecedencia_min, fuso, barbeiros, servicos, expediente, modulos)
values ('22222222-2222-2222-2222-222222222222','salao-050','Aurora 050','barbearia',21,0,'America/Sao_Paulo',
 '[{"id":"ana","nome":"Ana","dias":[0,1,2,3,4,5,6],"ativo":true}]',
 '[{"id":"corte","nome":"Corte","duracao":45,"preco":79,"ativo":true,
    "comprimentos":[{"id":"curto","nome":"Curto","preco":79},{"id":"longo","nome":"Longo","preco":120}]},
   {"id":"escova","nome":"Escova","duracao":40,"preco":60,"ativo":true}]',
 '[{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""}]',
 '{}');
\set amanha '2026-12-26'
-- 1) comprimento longo: reserva, confirmação, preço gravado 120
select reservar_com_comprimento('22222222-2222-2222-2222-222222222222','corte','longo','ana', :'amanha', '10:00', 'token-teste-longo-0000001') as res1 \gset
select _confirmar_agendamento_core((:'res1'::jsonb->>'reserva_id')::uuid, 'token-teste-longo-0000001', 'Cliente Um', '11999990001', '[]') as conf1 \gset
select 'T1 longo preco=' || (:'conf1'::jsonb->>'preco') || ' comp=' || (:'conf1'::jsonb->>'comprimento') as t1;
-- 2) comprimento inválido deve falhar
do $$ begin
  perform reservar_com_comprimento('22222222-2222-2222-2222-222222222222','corte','xxx','ana', (now() at time zone 'America/Sao_Paulo')::date + 1, '11:00', 'token-teste-invalido-0001');
  raise exception 'FALHOU: aceitou comprimento invalido';
exception when others then
  if sqlerrm = 'COMPRIMENTO_INVALIDO' then raise notice 'T2 ok: comprimento invalido recusado'; else raise; end if;
end $$;
-- 3) serviço sem comprimentos: preço normal, comprimento nulo
select _reservar_horario_core('22222222-2222-2222-2222-222222222222','escova','ana', :'amanha', '14:00', 'token-teste-escova-00001') as res3 \gset
select _confirmar_agendamento_core((:'res3'::jsonb->>'reserva_id')::uuid, 'token-teste-escova-00001', 'Cliente Dois', '11999990002', '[]') as conf3 \gset
select 'T3 escova preco=' || (:'conf3'::jsonb->>'preco') || ' comp=' || coalesce(:'conf3'::jsonb->>'comprimento','null') as t3;
-- 4) comprimento curto no mesmo serviço, preço 79
select reservar_com_comprimento('22222222-2222-2222-2222-222222222222','corte','curto','ana', :'amanha', '16:00', 'token-teste-curto-000001') as res4 \gset
select _confirmar_agendamento_core((:'res4'::jsonb->>'reserva_id')::uuid, 'token-teste-curto-000001', 'Cliente Tres', '11999990003', '[]') as conf4 \gset
select 'T4 curto preco=' || (:'conf4'::jsonb->>'preco') as t4;
rollback;
