-- =====================================================================
-- Cliente de exemplo (Staizak Barber) para testar tudo de ponta a ponta.
-- Depois de rodar: abra  .../saas/barbearia/?b=staizak
-- Para dar acesso ao painel a um e-mail (convide antes em
-- Authentication > Users > Invite user):
--   insert into membros (barbearia_id, user_id, papel)
--   select b.id, u.id, 'dono' from barbearias b, auth.users u
--   where b.slug = 'staizak' and u.email = 'dono@exemplo.com';
-- E para tornar a sua conta da EF administradora de todas as lojas:
--   insert into ef_admins (user_id) select id from auth.users where email = 'seu@email.com';
-- =====================================================================
insert into public.barbearias (slug, nome, slogan, cidade, endereco, mapa, telefone, whatsapp,
  logo_url, logo_arte_url, tema, textos, modulos, servicos, produtos, barbeiros)
values ('staizak', 'Staizak Barber', 'Corte clássico, atendimento de respeito.', 'Ponta Grossa-PR',
  'R. Haiti, 685 - Jardim Carvalho, Ponta Grossa-PR',
  'https://www.google.com/maps/search/?api=1&query=R.+Haiti,+685+-+Jardim+Carvalho,+Ponta+Grossa+-+PR',
  '(42) 99909-3342', '5542999093342', 'exemplo/logo-512.png', 'exemplo/arte-branca.png',
  '{"preset":"preto-prata","modo":"escuro"}', '{}', '{}',
  '[{"id":"corte","nome":"Corte","duracao":30,"preco":40,"desc":"Tesoura e/ou máquina, lavagem e finalização."},
    {"id":"degrade","nome":"Degradê / Fade","duracao":40,"preco":45,"desc":"Degradê navalhado com acabamento na navalha."},
    {"id":"barba","nome":"Barba","duracao":30,"preco":30,"desc":"Toalha quente, navalha e balm."},
    {"id":"corte-barba","nome":"Corte + Barba","duracao":60,"preco":65,"desc":"O combo completo da casa."},
    {"id":"sobrancelha","nome":"Sobrancelha","duracao":10,"preco":15,"desc":"Alinhamento na navalha ou pinça."},
    {"id":"infantil","nome":"Corte infantil","duracao":30,"preco":35,"desc":"Até 12 anos."}]',
  '[{"id":"pomada","nome":"Pomada modeladora","preco":35},{"id":"oleo","nome":"Óleo para barba","preco":30},
    {"id":"refri","nome":"Refrigerante lata","preco":6}]',
  '[{"id":"b1","nome":"Rafael","especialidade":"Degradê e navalha","dias":[2,3,4,5,6],"inicio":"","fim":"","comissao":50},
    {"id":"b2","nome":"Diego","especialidade":"Barba e visagismo","dias":[2,3,4,5,6],"inicio":"","fim":"","comissao":50},
    {"id":"b3","nome":"Lucas","especialidade":"Cortes clássicos","dias":[3,4,5,6],"inicio":"13:00","fim":"","comissao":40}]')
on conflict (slug) do nothing;
