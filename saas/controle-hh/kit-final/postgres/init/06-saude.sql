-- Saúde do sistema: o guardião (guardiao/guardiao.js) grava aqui a cada 5 minutos o que conferiu e o que fez.
-- O painel "Saúde do sistema" lê estas tabelas. O guardião também as cria se faltarem.
SET search_path TO hh, public;
CREATE TABLE IF NOT EXISTS saude_atual (item text PRIMARY KEY, nivel text NOT NULL, mensagem text NOT NULL, acao text,
  desde timestamptz NOT NULL DEFAULT now(), conferido timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS saude_evento (id bigserial PRIMARY KEY, quando timestamptz NOT NULL DEFAULT now(), item text NOT NULL,
  nivel text NOT NULL, mensagem text NOT NULL, acao text);
GRANT SELECT ON saude_atual, saude_evento TO grafana_leitura;
