\set ON_ERROR_STOP 1
begin;
insert into barbearias (id, slug, nome, nicho, fuso, barbeiros, servicos, expediente, ativo)
values ('66666666-6666-6666-6666-666666666666','salao-052','Aurora 052','barbearia','America/Sao_Paulo','[]','[]',
 '[{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""},{"abre":"09:00","fecha":"18:00","aberto":true,"pausaIni":"","pausaFim":""}]', true);
-- 1) publicar sem autorização deve falhar
do $$ begin
  insert into galeria_trabalhos (barbearia_id, foto_url, publicada, autorizacao_confirmada) values ('66666666-6666-6666-6666-666666666666','https://exemplo.com/a.jpg', true, false);
  raise exception 'FALHOU: publicou sem autorizacao';
exception when check_violation then raise notice 'T1 ok: sem autorizacao nao publica';
end $$;
-- 2) foto sem https deve falhar
do $$ begin
  insert into galeria_trabalhos (barbearia_id, foto_url) values ('66666666-6666-6666-6666-666666666666','http://x/a.jpg');
  raise exception 'FALHOU: aceitou http';
exception when check_violation then raise notice 'T2 ok: so https';
end $$;
-- 3) autorizada e publicada: hora gravada
insert into galeria_trabalhos (id, barbearia_id, foto_url, legenda, autorizacao_confirmada, publicada)
values ('77777777-7777-7777-7777-777777777777','66666666-6666-6666-6666-666666666666','https://exemplo.com/b.jpg','Mechas','true','true');
-- 4) rascunho sem autorização (não publicada)
insert into galeria_trabalhos (barbearia_id, foto_url, legenda) values ('66666666-6666-6666-6666-666666666666','https://exemplo.com/c.jpg','Rascunho');
select 'T3 autorizacao_em preenchida: ' || (autorizacao_em is not null)::text from galeria_trabalhos where id='77777777-7777-7777-7777-777777777777';
-- 5) anon só vê a publicada
set local role anon;
select 'T4 anon ve: ' || count(*) from galeria_trabalhos;
do $$ begin
  insert into galeria_trabalhos (barbearia_id, foto_url) values ('66666666-6666-6666-6666-666666666666','https://x/y.jpg');
  raise exception 'FALHOU: anon inseriu';
exception when insufficient_privilege then raise notice 'T5 ok: anon nao insere';
end $$;
reset role;
rollback;
