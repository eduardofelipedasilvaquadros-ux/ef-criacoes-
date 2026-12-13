-- Controle de HH, MTBF, MTTR e perdas (dados do Vertech SIL)
-- Esquema do banco. Roda sozinho na primeira vez que o PostgreSQL sobe.

CREATE SCHEMA IF NOT EXISTS hh;
SET search_path TO hh, public;

-- Configuração geral (lida pelo Node-RED e pelo Grafana; editada na página /config)
CREATE TABLE IF NOT EXISTS config (
  chave       text PRIMARY KEY,
  valor       text NOT NULL,
  descricao   text,
  atualizado  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO config (chave, valor, descricao) VALUES
  ('sistema',               'vertech_sil',  'Sistema de origem dos dados'),
  ('sistema_versao',        '',             'Versão do SIL (ver em Sobre/Ajuda)'),
  ('modulos',               'SILProd',      'Módulos ativos, separados por vírgula'),
  ('metodo',                'pasta_xlsx',   'Método de extração: pasta_xlsx, upload, banco_leitura, portal_silx'),
  ('pasta_entrada',         '/dados/entrada','Pasta (dentro do coletor) onde o extrator deixa os .xlsx'),
  ('pasta_intervalo_s',     '60',           'Conferência de segurança da pasta, em segundos (a pasta também é vigiada por evento)'),
  ('banco_motor',           '',             'Motor do banco do SIL (só para o método banco_leitura)'),
  ('banco_host',            '',             'Servidor do banco do SIL'),
  ('banco_usuario',         '',             'Usuário só de leitura'),
  ('portal_url',            '',             'Endereço do portal SILX (só para o método portal_silx)'),
  ('meta_dif_inspetores',   '3',            'Meta da diferença de inspetoras (%)'),
  ('meta_media_inspetores', '10',           'Meta da média de inspetoras (%)'),
  ('meta_dif_boca',         '1',            'Meta da diferença de boca (%)'),
  ('garrafas_por_palete',   '3400',         'Garrafas por bulk (palete)'),
  ('mtbf_base',             'operacao',     'Base do MTBF: operacao (horas produzindo) ou calendario'),
  ('falha_min_minutos',     '5',            'Parada do OPC com pelo menos estes minutos conta como falha'),
  ('fonte_mtbf',            'opc',          'Fonte das falhas: opc (paradas automáticas) ou intervencoes (apontamento de manutenção)')
ON CONFLICT (chave) DO NOTHING;

-- Cada arquivo lido
CREATE TABLE IF NOT EXISTS importacao (
  id           bigserial PRIMARY KEY,
  arquivo      text NOT NULL,
  hash_sha256  text NOT NULL,
  recebido_em  timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL CHECK (status IN ('ok','com_avisos','erro')),
  abas_lidas   text[],
  linhas       integer NOT NULL DEFAULT 0,
  rejeitadas   integer NOT NULL DEFAULT 0,
  mensagens    jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS importacao_hash ON importacao (hash_sha256);

CREATE TABLE IF NOT EXISTS linha (
  codigo     text PRIMARY KEY,
  descricao  text
);
INSERT INTO linha (codigo) VALUES ('591'),('592'),('593') ON CONFLICT DO NOTHING;

-- Aba "Resumo": totais do período de cada arquivo
CREATE TABLE IF NOT EXISTS resumo (
  importacao_id  bigint REFERENCES importacao(id) ON DELETE CASCADE,
  linha          text NOT NULL,
  cortes         numeric,
  volume         numeric,
  gly_pct        numeric,
  extras         jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (importacao_id, linha)
);

-- Aba "Diferenças por hora": fato principal hora a hora
CREATE TABLE IF NOT EXISTS producao_hora (
  linha              text NOT NULL,
  data_hora          timestamp NOT NULL,
  turno              text,
  dif_inspetores_pct numeric,
  dif_boca_pct       numeric,
  gly_pct            numeric,
  spoilage_pct       numeric,
  bulks              numeric,
  volume             numeric,
  cortes             numeric GENERATED ALWAYS AS (CASE WHEN gly_pct > 0 THEN volume / (gly_pct / 100) END) STORED,
  extras             jsonb NOT NULL DEFAULT '{}'::jsonb,
  importacao_id      bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, data_hora)
);

-- Aba "Impactos e defeitos"
CREATE TABLE IF NOT EXISTS defeito (
  linha          text NOT NULL,
  data_hora      timestamp NOT NULL,
  classificacao  text NOT NULL,
  defeito        text NOT NULL,
  molde          text NOT NULL DEFAULT '',
  secao          text NOT NULL DEFAULT '',
  cavidade       text NOT NULL DEFAULT '',
  qtd_rejeitada  numeric,
  impacto_pct    numeric,
  extras         jsonb NOT NULL DEFAULT '{}'::jsonb,
  importacao_id  bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, data_hora, classificacao, defeito, molde, secao, cavidade)
);

-- Aba "Impacto por seção" (período do arquivo)
CREATE TABLE IF NOT EXISTS impacto_secao (
  importacao_id  bigint REFERENCES importacao(id) ON DELETE CASCADE,
  linha          text NOT NULL,
  secao          text NOT NULL DEFAULT '',
  qtd_rejeitada  numeric,
  participacao_pct numeric,
  PRIMARY KEY (importacao_id, linha, secao)
);

-- Aba "Justificativas"
CREATE TABLE IF NOT EXISTS justificativa (
  linha          text NOT NULL,
  data_hora      timestamp NOT NULL,
  perna          text NOT NULL DEFAULT '',
  causa          text NOT NULL,
  classificacao  text,
  extras         jsonb NOT NULL DEFAULT '{}'::jsonb,
  importacao_id  bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, data_hora, perna, causa)
);

-- Aba "Paradas manuais"
CREATE TABLE IF NOT EXISTS parada_manual (
  linha          text NOT NULL,
  data_hora      timestamp NOT NULL,
  perna          text NOT NULL DEFAULT '',
  status         text,
  importacao_id  bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, data_hora, perna)
);

-- Aba "Apontamentos"
CREATE TABLE IF NOT EXISTS apontamento (
  linha            text NOT NULL,
  data_hora        timestamp NOT NULL,
  causa_gly        text,
  bulks_manual     numeric,
  refugo_manual_min numeric,
  extras           jsonb NOT NULL DEFAULT '{}'::jsonb,
  importacao_id    bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, data_hora)
);

-- Aba "Navios OPC": eventos de parada automáticos (base do MTBF e MTTR)
CREATE TABLE IF NOT EXISTS parada_opc (
  linha          text NOT NULL,
  inicio         timestamp NOT NULL,
  fim            timestamp,
  duracao_min    numeric,
  equipamento    text NOT NULL DEFAULT '(sem equipamento)',
  causa          text,
  extras         jsonb NOT NULL DEFAULT '{}'::jsonb,
  importacao_id  bigint REFERENCES importacao(id) ON DELETE SET NULL,
  PRIMARY KEY (linha, inicio, equipamento)
);

-- Intervenções de manutenção (base do HH). Vem da planilha modelo de apontamento
-- ou, quando confirmado, da exportação do SILXMaint.
CREATE TABLE IF NOT EXISTS intervencao (
  id             bigserial PRIMARY KEY,
  os             text,
  linha          text,
  equipamento    text,
  tipo           text CHECK (tipo IN ('corretiva','preventiva','preditiva','melhoria','outra')),
  falha          boolean NOT NULL DEFAULT false,
  inicio         timestamp NOT NULL,
  fim            timestamp NOT NULL,
  tecnicos       integer NOT NULL DEFAULT 1 CHECK (tecnicos > 0),
  especialidade  text,
  descricao      text,
  horas          numeric GENERATED ALWAYS AS (EXTRACT(EPOCH FROM (fim - inicio)) / 3600.0) STORED,
  hh             numeric GENERATED ALWAYS AS (EXTRACT(EPOCH FROM (fim - inicio)) / 3600.0 * tecnicos) STORED,
  importacao_id  bigint REFERENCES importacao(id) ON DELETE SET NULL,
  CHECK (fim >= inicio)
);
CREATE UNIQUE INDEX IF NOT EXISTS intervencao_chave
  ON intervencao (COALESCE(os,''), COALESCE(linha,''), COALESCE(equipamento,''), inicio);

-- Usuário só de leitura para o Grafana
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grafana_leitura') THEN
    CREATE ROLE grafana_leitura LOGIN PASSWORD 'troque_esta_senha';
  END IF;
END $$;
GRANT USAGE ON SCHEMA hh TO grafana_leitura;
GRANT SELECT ON ALL TABLES IN SCHEMA hh TO grafana_leitura;
ALTER DEFAULT PRIVILEGES IN SCHEMA hh GRANT SELECT ON TABLES TO grafana_leitura;
