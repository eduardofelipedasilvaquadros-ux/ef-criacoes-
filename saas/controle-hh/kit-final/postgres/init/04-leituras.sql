-- Leituras diretas (banco do SIL e OPC UA) e o estado de cada leitor.
-- O coletor também roda este trecho ao iniciar, para atualizar bancos já instalados.
SET search_path TO hh, public;

CREATE TABLE IF NOT EXISTS leitura_estado (
  fonte              text PRIMARY KEY,          -- ex.: banco:producao_hora, opc, pasta
  tipo               text NOT NULL,             -- pasta, banco, opc
  marca              text,                      -- última data/ID lida (leitura incremental)
  ativo              boolean NOT NULL DEFAULT true,
  ultima_execucao    timestamptz,
  ultima_duracao_ms  integer,
  linhas_ultima      integer,
  ultimo_erro        text,
  erros_seguidos     integer NOT NULL DEFAULT 0,
  intervalo_atual_s  integer,
  proxima_execucao   timestamptz,
  atualizado         timestamptz NOT NULL DEFAULT now()
);

INSERT INTO config (chave, valor, descricao) VALUES
  ('pasta_vigiar',          'sim',   'Ler o arquivo assim que ele chega na pasta (evento do sistema de arquivos)'),
  ('pasta_intervalo_s',     '60',    'Conferência de segurança da pasta, em segundos'),
  ('banco_ativo',           'nao',   'Ler direto do banco do SIL (só leitura, incremental)'),
  ('banco_porta',           '',      'Porta do banco do SIL'),
  ('banco_base',            '',      'Nome da base do SIL'),
  ('banco_intervalo_s',     '60',    'Intervalo normal da leitura do banco, em segundos'),
  ('banco_intervalo_max_s', '900',   'Intervalo máximo quando o SIL está lento ou com erro, em segundos'),
  ('banco_lento_ms',        '3000',  'Acima deste tempo de resposta a leitura reduz o ritmo sozinha'),
  ('banco_limite_linhas',   '5000',  'Máximo de linhas por consulta'),
  ('banco_tempo_max_ms',    '15000', 'Tempo máximo de cada consulta'),
  ('banco_intencao_leitura','sim',   'Pedir réplica de leitura quando o SQL Server tiver (ApplicationIntent=ReadOnly)'),
  ('opc_ativo',             'nao',   'Receber paradas por OPC UA (assinatura de eventos)'),
  ('opc_endpoint',          '',      'Endereço do servidor OPC UA, ex.: opc.tcp://servidor:4840'),
  ('opc_seguranca',         'None',  'Modo de segurança OPC UA: None, Sign ou SignAndEncrypt'),
  ('opc_usuario',           '',      'Usuário OPC UA (vazio = anônimo)'),
  ('opc_amostragem_ms',     '1000',  'Intervalo de amostragem das tags de parada, em milissegundos')
ON CONFLICT (chave) DO NOTHING;
DELETE FROM config WHERE chave = 'intervalo_min';
GRANT SELECT ON leitura_estado TO grafana_leitura;
