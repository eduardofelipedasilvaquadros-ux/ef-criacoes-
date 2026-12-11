-- =====================================================================
-- 012 · Lembrete de revisão pelo WhatsApp da própria oficina
-- Rode no SQL Editor do Supabase DEPOIS do 011 (pode rodar mais de uma vez).
--
-- O painel mostra no Início os carros entregues há 6 meses ou mais
-- (última OS daquela placa). O botão "Chamar para revisão" abre o
-- WhatsApp da oficina com a mensagem pronta e grava aqui quando foi,
-- para o carro sair da lista.
-- =====================================================================
alter table public.ofi_os add column if not exists revisao_lembrada_em timestamptz;
