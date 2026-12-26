-- Fiado: atendimento concluído que o cliente ainda deve.
-- Não mexe em pago/forma: só marca quando foi anotado como fiado.
-- "Recebido" zera fiado_em e grava pago/forma (o pagamento entra no caixa pelo painel).
alter table public.agendamentos add column if not exists fiado_em timestamptz;
