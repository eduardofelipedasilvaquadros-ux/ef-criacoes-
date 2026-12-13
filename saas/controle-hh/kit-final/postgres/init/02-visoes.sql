-- Visões usadas pelos painéis do Grafana
SET search_path TO hh, public;

CREATE OR REPLACE FUNCTION cfg(p text) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT valor FROM hh.config WHERE chave = p $$;
CREATE OR REPLACE FUNCTION cfg_num(p text) RETURNS numeric LANGUAGE sql STABLE AS
$$ SELECT NULLIF(valor,'')::numeric FROM hh.config WHERE chave = p $$;

-- Perdas hora a hora
CREATE OR REPLACE VIEW v_perdas_hora AS
SELECT p.linha, p.data_hora, p.turno, p.volume, p.cortes, p.gly_pct,
       p.cortes - p.volume                              AS perda_processo,
       CASE WHEN p.cortes > 0 THEN 100 * (p.cortes - p.volume) / p.cortes END AS perda_pct,
       COALESCE(p.bulks, p.volume / cfg_num('garrafas_por_palete')) AS paletes,
       p.spoilage_pct, p.dif_inspetores_pct, p.dif_boca_pct
FROM producao_hora p;

-- Horário fora da meta (inspetoras: diferença e média; boca: diferença)
CREATE OR REPLACE VIEW v_fora_meta AS
WITH base AS (
  SELECT p.*, avg(p.dif_inspetores_pct) OVER (PARTITION BY p.linha, date_trunc('day', p.data_hora)) AS media_dia
  FROM producao_hora p
), regras AS (
  SELECT linha, data_hora, turno, 'Inspetoras' AS bloco, 'Diferença' AS motivo, dif_inspetores_pct AS valor, cfg_num('meta_dif_inspetores') AS meta FROM base
  UNION ALL
  SELECT linha, data_hora, turno, 'Inspetoras', 'Média', media_dia, cfg_num('meta_media_inspetores') FROM base
  UNION ALL
  SELECT linha, data_hora, turno, 'Defeitos de boca', 'Diferença', dif_boca_pct, cfg_num('meta_dif_boca') FROM base
)
SELECT r.linha, r.data_hora, r.turno, r.bloco, r.motivo, round(r.valor, 2) AS valor, r.meta,
       (SELECT d.defeito FROM defeito d WHERE d.linha = r.linha AND d.data_hora = r.data_hora
         ORDER BY d.qtd_rejeitada DESC NULLS LAST LIMIT 1) AS maior_defeito,
       (SELECT j.causa FROM justificativa j WHERE j.linha = r.linha AND j.data_hora = r.data_hora LIMIT 1) AS causa,
       COALESCE((SELECT j.classificacao FROM justificativa j WHERE j.linha = r.linha AND j.data_hora = r.data_hora LIMIT 1), 'Pendente') AS real_falso
FROM regras r
WHERE r.valor > r.meta;

-- Falhas para MTBF/MTTR: paradas do OPC acima do mínimo, ou intervenções marcadas como falha
CREATE OR REPLACE VIEW v_falhas AS
SELECT 'opc'::text AS fonte, linha, equipamento, inicio, COALESCE(fim, inicio + make_interval(mins => duracao_min::int)) AS fim,
       COALESCE(duracao_min, EXTRACT(EPOCH FROM (fim - inicio)) / 60) AS duracao_min
FROM parada_opc
WHERE cfg('fonte_mtbf') = 'opc' AND COALESCE(duracao_min, 0) >= cfg_num('falha_min_minutos')
UNION ALL
SELECT 'intervencoes', linha, equipamento, inicio, fim, EXTRACT(EPOCH FROM (fim - inicio)) / 60
FROM intervencao
WHERE cfg('fonte_mtbf') = 'intervencoes' AND falha;

-- Horas produzindo por linha e dia (horas com volume > 0 no relatório hora a hora)
CREATE OR REPLACE VIEW v_horas_linha_dia AS
SELECT linha, date_trunc('day', data_hora)::date AS dia,
       count(*) FILTER (WHERE volume > 0) AS horas_produzindo,
       count(*) AS horas_registradas
FROM producao_hora GROUP BY 1, 2;

-- MTBF e MTTR por linha e dia
CREATE OR REPLACE VIEW v_mtbf_mttr_dia AS
WITH f AS (
  SELECT linha, inicio::date AS dia, count(*) AS falhas, sum(duracao_min) / 60.0 AS horas_paradas
  FROM v_falhas GROUP BY 1, 2
)
SELECT h.linha, h.dia,
       COALESCE(f.falhas, 0) AS falhas,
       COALESCE(f.horas_paradas, 0) AS horas_paradas,
       CASE WHEN cfg('mtbf_base') = 'calendario' THEN h.horas_registradas ELSE h.horas_produzindo END AS horas_base,
       CASE WHEN COALESCE(f.falhas, 0) > 0 THEN
         ((CASE WHEN cfg('mtbf_base') = 'calendario' THEN h.horas_registradas ELSE h.horas_produzindo END) - COALESCE(f.horas_paradas, 0)) / f.falhas
       END AS mtbf_h,
       CASE WHEN COALESCE(f.falhas, 0) > 0 THEN 60 * f.horas_paradas / f.falhas END AS mttr_min
FROM v_horas_linha_dia h
LEFT JOIN f ON f.linha = h.linha AND f.dia = h.dia;

-- HH por dia, linha, tipo e especialidade
CREATE OR REPLACE VIEW v_hh_dia AS
SELECT inicio::date AS dia, COALESCE(linha, '(sem linha)') AS linha, tipo,
       COALESCE(especialidade, '(não informada)') AS especialidade,
       count(*) AS intervencoes, sum(horas) AS horas, sum(hh) AS hh
FROM intervencao GROUP BY 1, 2, 3, 4;

GRANT SELECT ON ALL TABLES IN SCHEMA hh TO grafana_leitura;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA hh TO grafana_leitura;
