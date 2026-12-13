-- Cadastro automático de equipamentos.
-- Ninguém cadastra máquina à mão: a cada importação o coletor chama hh.descobrir_equipamentos(),
-- que lê o que chegou do SIL (relatório hora a hora, defeitos por seção, eventos do OPC, apontamentos de HH)
-- e registra cada linha, seção e equipamento que aparecer. Os painéis do Grafana leem esta tabela,
-- então um equipamento novo entra sozinho nos gráficos e indicadores.
-- Equipamento que some dos dados é marcado como inativo (some das listas), mas o histórico fica.
-- O nome mostrado pode ser trocado na página de configuração; a troca nunca é desfeita pela descoberta.
SET search_path TO hh, public;

CREATE TABLE IF NOT EXISTS equipamento (
  id             serial PRIMARY KEY,
  tipo           text NOT NULL CHECK (tipo IN ('linha','secao','equipamento')),
  linha          text NOT NULL DEFAULT '',
  codigo         text NOT NULL,
  nome           text NOT NULL,
  origem         text NOT NULL,             -- de onde veio: aba/fonte do SIL
  primeiro_dado  timestamp,
  ultimo_dado    timestamp,
  ativo          boolean NOT NULL DEFAULT true,
  oculto         boolean NOT NULL DEFAULT false, -- escondido de propósito na página de configuração
  inativo_desde  timestamptz,
  descoberto_em  timestamptz NOT NULL DEFAULT now(),
  nome_editado_por text,
  nome_editado_em  timestamptz,
  UNIQUE (tipo, linha, codigo)
);

CREATE TABLE IF NOT EXISTS equipamento_evento (
  id        bigserial PRIMARY KEY,
  quando    timestamptz NOT NULL DEFAULT now(),
  equipamento_id integer REFERENCES equipamento(id) ON DELETE CASCADE,
  evento    text NOT NULL CHECK (evento IN ('novo','inativo','reativado','renomeado','ocultado','mostrado')),
  detalhe   text
);

INSERT INTO config (chave, valor) VALUES ('equipamento_dias_inativo', '14') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION descobrir_equipamentos()
RETURNS TABLE (novos integer, reativados integer, inativados integer, total_ativos integer)
LANGUAGE plpgsql SET search_path = hh, public AS $$
DECLARE dias numeric := COALESCE(cfg_num('equipamento_dias_inativo'), 14);
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _visto (tipo text, linha text, codigo text, nome text, origem text, primeiro timestamp, ultimo timestamp) ON COMMIT DROP;
  TRUNCATE _visto;
  INSERT INTO _visto
    SELECT 'linha', '', linha, 'Linha ' || linha, 'Diferenças por hora', min(data_hora), max(data_hora) FROM producao_hora GROUP BY linha
    UNION ALL
    SELECT 'secao', linha, secao, 'Seção ' || secao, 'Impactos e defeitos', min(data_hora), max(data_hora) FROM defeito WHERE secao <> '' GROUP BY linha, secao
    UNION ALL
    SELECT 'equipamento', linha, equipamento, equipamento, 'Navios OPC', min(inicio), max(inicio) FROM parada_opc WHERE equipamento <> '(sem equipamento)' GROUP BY linha, equipamento
    UNION ALL
    SELECT 'equipamento', COALESCE(linha, ''), equipamento, equipamento, 'Apontamento de HH', min(inicio), max(inicio) FROM intervencao WHERE COALESCE(equipamento, '') <> '' GROUP BY 2, 3;
  -- seções que só aparecem no resumo por seção (sem data própria) usam a data do arquivo
  INSERT INTO _visto
    SELECT 'secao', s.linha, s.secao, 'Seção ' || s.secao, 'Impacto por seção', min(i.recebido_em)::timestamp, max(i.recebido_em)::timestamp
    FROM impacto_secao s JOIN importacao i ON i.id = s.importacao_id
    WHERE s.secao <> '' AND NOT EXISTS (SELECT 1 FROM _visto v WHERE v.tipo = 'secao' AND v.linha = s.linha AND v.codigo = s.secao)
    GROUP BY s.linha, s.secao;

  CREATE TEMP TABLE IF NOT EXISTS _junto ON COMMIT DROP AS SELECT * FROM _visto WITH NO DATA;
  TRUNCATE _junto;
  INSERT INTO _junto SELECT tipo, linha, codigo, min(nome), string_agg(DISTINCT origem, ', '), min(primeiro), max(ultimo) FROM _visto GROUP BY tipo, linha, codigo;

  WITH ins AS (
    INSERT INTO equipamento (tipo, linha, codigo, nome, origem, primeiro_dado, ultimo_dado)
    SELECT tipo, linha, codigo, nome, origem, primeiro, ultimo FROM _junto
    ON CONFLICT (tipo, linha, codigo) DO NOTHING RETURNING id
  ) INSERT INTO equipamento_evento (equipamento_id, evento, detalhe) SELECT id, 'novo', 'encontrado nos dados do SIL' FROM ins;
  GET DIAGNOSTICS novos = ROW_COUNT;

  UPDATE equipamento e SET ultimo_dado = GREATEST(e.ultimo_dado, j.ultimo), primeiro_dado = LEAST(e.primeiro_dado, j.primeiro),
         origem = (SELECT string_agg(DISTINCT trim(x), ', ') FROM unnest(string_to_array(e.origem || ',' || j.origem, ',')) x)
  FROM _junto j WHERE e.tipo = j.tipo AND e.linha = j.linha AND e.codigo = j.codigo;

  -- inativo: sem dado há mais de N dias, contando a partir do dado mais novo da própria linha
  -- (assim um arquivo antigo reprocessado não derruba tudo)
  WITH ref AS (
    SELECT linha AS l, max(data_hora) AS mais_novo FROM producao_hora GROUP BY linha
  ), alvo AS (
    SELECT e.id, (e.ultimo_dado >= COALESCE(r.mais_novo, e.ultimo_dado) - make_interval(days => dias::int)) AS vivo
    FROM equipamento e LEFT JOIN ref r ON r.l = CASE WHEN e.tipo = 'linha' THEN e.codigo ELSE e.linha END
  ), muda AS (
    UPDATE equipamento e SET ativo = a.vivo, inativo_desde = CASE WHEN a.vivo THEN NULL ELSE now() END
    FROM alvo a WHERE a.id = e.id AND e.ativo IS DISTINCT FROM a.vivo
    RETURNING e.id, a.vivo
  ) INSERT INTO equipamento_evento (equipamento_id, evento, detalhe)
    SELECT id, CASE WHEN vivo THEN 'reativado' ELSE 'inativo' END,
           CASE WHEN vivo THEN 'voltou a aparecer nos dados' ELSE 'sem dados há mais de ' || dias || ' dias; histórico mantido' END FROM muda;

  SELECT count(*) FILTER (WHERE evento = 'reativado'), count(*) FILTER (WHERE evento = 'inativo')
    INTO reativados, inativados FROM equipamento_evento WHERE quando = now();
  SELECT count(*) INTO total_ativos FROM equipamento WHERE ativo AND NOT oculto;
  -- a lista de linhas que os painéis usam acompanha a descoberta
  INSERT INTO linha (codigo, descricao) SELECT codigo, nome FROM equipamento WHERE tipo = 'linha'
    ON CONFLICT (codigo) DO UPDATE SET descricao = EXCLUDED.descricao;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION renomear_equipamento(p_id integer, p_nome text, p_quem text)
RETURNS void LANGUAGE plpgsql SET search_path = hh, public AS $$
BEGIN
  IF COALESCE(trim(p_nome), '') = '' THEN RAISE EXCEPTION 'nome vazio'; END IF;
  UPDATE equipamento SET nome = trim(p_nome), nome_editado_por = p_quem, nome_editado_em = now() WHERE id = p_id;
  INSERT INTO equipamento_evento (equipamento_id, evento, detalhe) VALUES (p_id, 'renomeado', 'para "' || trim(p_nome) || '" por ' || COALESCE(p_quem, '?'));
  UPDATE linha l SET descricao = e.nome FROM equipamento e WHERE e.id = p_id AND e.tipo = 'linha' AND l.codigo = e.codigo;
END $$;

-- Visão geral por equipamento: o que o painel "Equipamentos" mostra
CREATE OR REPLACE VIEW v_equipamento_visao AS
WITH ult AS (SELECT linha, max(data_hora)::date AS dia FROM producao_hora GROUP BY linha),
lin AS (
  SELECT p.linha, round(100 * sum(p.volume) / NULLIF(sum(p.cortes), 0), 1) AS gly_pct, sum(p.volume) AS volume,
         sum(p.cortes - p.volume) AS perda
  FROM producao_hora p JOIN ult u ON u.linha = p.linha AND p.data_hora::date = u.dia GROUP BY p.linha
),
sec AS (
  SELECT d.linha, d.secao, sum(d.qtd_rejeitada) AS rejeitadas FROM defeito d JOIN ult u ON u.linha = d.linha AND d.data_hora::date = u.dia
  WHERE d.secao <> '' GROUP BY 1, 2
),
par AS (
  SELECT o.linha, o.equipamento, count(*) AS paradas, sum(o.duracao_min) AS min_parado,
         count(*) FILTER (WHERE o.duracao_min >= COALESCE(cfg_num('falha_min_minutos'), 10)) AS falhas
  FROM parada_opc o JOIN ult u ON u.linha = o.linha AND o.inicio::date = u.dia GROUP BY 1, 2
),
hh AS (
  SELECT COALESCE(i.linha, '') AS linha, i.equipamento, sum(i.hh) AS hh FROM intervencao i
  WHERE i.inicio >= (SELECT max(dia) FROM ult) GROUP BY 1, 2
),
hl AS (SELECT linha, sum(hh) AS hh FROM hh GROUP BY 1),
pl AS (SELECT linha, sum(paradas) AS paradas, sum(min_parado) AS min_parado, sum(falhas) AS falhas FROM par GROUP BY 1)
SELECT e.id, e.tipo, CASE e.tipo WHEN 'linha' THEN 'Linha' WHEN 'secao' THEN 'Seção' ELSE 'Equipamento' END AS tipo_nome,
       CASE WHEN e.tipo = 'linha' THEN e.codigo ELSE e.linha END AS linha,
       e.codigo, e.nome, e.origem, e.ativo, e.descoberto_em, e.ultimo_dado,
       CASE WHEN NOT e.ativo THEN 'Inativo' WHEN e.descoberto_em > now() - interval '7 days' THEN 'Novo' ELSE 'Ativo' END AS situacao,
       lin.gly_pct, lin.volume, lin.perda, sec.rejeitadas,
       COALESCE(par.paradas, pl.paradas) AS paradas, COALESCE(par.min_parado, pl.min_parado) AS min_parado,
       COALESCE(par.falhas, pl.falhas) AS falhas, round(COALESCE(hh.hh, hl.hh), 1) AS hh
FROM equipamento e
LEFT JOIN lin ON e.tipo = 'linha' AND lin.linha = e.codigo
LEFT JOIN pl  ON e.tipo = 'linha' AND pl.linha = e.codigo
LEFT JOIN hl  ON e.tipo = 'linha' AND hl.linha = e.codigo
LEFT JOIN sec ON e.tipo = 'secao' AND sec.linha = e.linha AND sec.secao = e.codigo
LEFT JOIN par ON e.tipo = 'equipamento' AND par.linha = e.linha AND par.equipamento = e.codigo
LEFT JOIN hh  ON e.tipo = 'equipamento' AND hh.linha = e.linha AND hh.equipamento = e.codigo
WHERE NOT e.oculto;

GRANT SELECT ON equipamento, equipamento_evento, v_equipamento_visao TO grafana_leitura;
