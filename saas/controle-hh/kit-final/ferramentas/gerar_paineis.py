import json, sys, os
OUT = sys.argv[1]
DS = {"type": "grafana-postgresql-datasource", "uid": "hhpg"}
PAL = {"591": "#2f8f7a", "592": "#d08a2c", "593": "#4f6fb5"}
def q(sql, fmt="table"): return {"refId": "A", "datasource": DS, "rawQuery": True, "editorMode": "code", "format": fmt, "rawSql": sql}
_id = [0]
def nid(): _id[0] += 1; return _id[0]
def stat(t, sql, x, y, w=4, h=4, unit="none", dec=1, desc="", thr=None, color="#2f8f7a"):
    steps = thr or [{"color": color, "value": None}]
    return {"id": nid(), "type": "stat", "title": t, "description": desc, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [q(sql)], "options": {"reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
            "colorMode": "background", "graphMode": "none", "justifyMode": "center", "textMode": "value_and_name" if False else "auto"},
            "fieldConfig": {"defaults": {"unit": unit, "decimals": dec, "thresholds": {"mode": "absolute", "steps": steps}, "color": {"mode": "thresholds"}}, "overrides": []}}
def ts(t, sql, x, y, w=12, h=8, unit="none", draw="line", stack=False, desc="", dec=None):
    ov = [{"matcher": {"id": "byName", "options": k}, "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": v}}]} for k, v in PAL.items()]
    d = {"unit": unit, "custom": {"drawStyle": draw, "lineWidth": 2, "fillOpacity": 18 if draw == "line" else 85, "pointSize": 4, "showPoints": "never",
         "stacking": {"mode": "normal" if stack else "none"}, "barAlignment": 0, "gradientMode": "opacity"}}
    if dec is not None: d["decimals"] = dec
    return {"id": nid(), "type": "timeseries", "title": t, "description": desc, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [q(sql, "time_series")], "options": {"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}},
            "fieldConfig": {"defaults": d, "overrides": ov}}
def barras(t, sql, x, y, w=12, h=8, unit="none", desc="", color="#2f8f7a", horiz=True):
    return {"id": nid(), "type": "barchart", "title": t, "description": desc, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [q(sql)], "options": {"orientation": "horizontal" if horiz else "vertical", "showValue": "auto", "barWidth": 0.7,
            "legend": {"showLegend": False, "displayMode": "list", "placement": "bottom"}, "xTickLabelMaxLength": 28, "tooltip": {"mode": "single"}},
            "fieldConfig": {"defaults": {"unit": unit, "color": {"mode": "fixed", "fixedColor": color}, "custom": {"fillOpacity": 85, "lineWidth": 0}}, "overrides": []}}
def barras_multi(t, sql, x, y, w=12, h=8, unit="none", desc="", stack=True):
    cores = ["#2f8f7a", "#d08a2c", "#4f6fb5", "#9a4f8f", "#7a8a2f"]
    return {"id": nid(), "type": "barchart", "title": t, "description": desc, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [q(sql)], "options": {"orientation": "vertical", "showValue": "never", "stacking": "normal" if stack else "none", "barWidth": 0.75,
            "legend": {"showLegend": True, "displayMode": "list", "placement": "bottom"}, "xTickLabelRotation": -30, "tooltip": {"mode": "multi"}},
            "fieldConfig": {"defaults": {"unit": unit, "color": {"mode": "palette-classic"}, "custom": {"fillOpacity": 85, "lineWidth": 0}}, "overrides": []}}
def tabela(t, sql, x, y, w=24, h=9, desc="", ov=None):
    return {"id": nid(), "type": "table", "title": t, "description": desc, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [q(sql)], "options": {"showHeader": True, "cellHeight": "sm", "footer": {"show": False}},
            "fieldConfig": {"defaults": {"custom": {"align": "auto", "filterable": True}}, "overrides": ov or []}}
def texto(t, md, x, y, w=24, h=3):
    return {"id": nid(), "type": "text", "title": t, "gridPos": {"x": x, "y": y, "w": w, "h": h}, "options": {"mode": "markdown", "content": md}}
def var_linha():
    return {"name": "linha", "label": "Linha", "type": "query", "datasource": DS, "query": "SELECT codigo FROM hh.linha ORDER BY 1",
            "definition": "SELECT codigo FROM hh.linha ORDER BY 1", "multi": True, "includeAll": True, "current": {"selected": True, "text": ["All"], "value": ["$__all"]},
            "refresh": 1, "sort": 1}
def var_turno():
    return {"name": "turno", "label": "Turno", "type": "custom", "query": "A,B,C", "multi": True, "includeAll": True,
            "current": {"selected": True, "text": ["All"], "value": ["$__all"]},
            "options": [{"text": "All", "value": "$__all", "selected": True}] + [{"text": t, "value": t, "selected": False} for t in "ABC"]}
LINKS = [{"title": "Painéis", "type": "dashboards", "tags": ["controle-hh"], "asDropdown": False, "includeVars": False, "keepTime": True},
         {"title": "Configuração da coleta", "type": "link", "url": "${URL_CONFIG}", "targetBlank": True, "icon": "cog"}]
def painel(uid, titulo, panels, vars_, refresh="5m"):
    return {"uid": uid, "title": titulo, "tags": ["controle-hh"], "timezone": "utc", "schemaVersion": 39, "version": 1, "editable": False,
            "graphTooltip": 1, "refresh": refresh, "time": {"from": "now-7d", "to": "now"}, "links": LINKS,
            "templating": {"list": vars_}, "panels": panels, "annotations": {"list": []}, "fiscalYearStartMonth": 0, "liveNow": False}

FL = "linha IN (${linha:sqlstring})"
FT = "(turno IN (${turno:sqlstring}) OR turno IS NULL)"
W = f"$__timeFilter(data_hora) AND {FL} AND {FT}"

# ---------------- Visão geral ----------------
_id[0] = 0
vg = [
 texto("", "### Controle de HH · Visão geral\nResumo do período escolhido no canto superior direito. Os dados chegam do Vertech SIL pela pasta do extrator ou pelo envio manual. Abra os painéis detalhados pelos botões acima.", 0, 0, 24, 3),
 stat("Volume (garrafas)", f"SELECT sum(volume) FROM hh.v_perdas_hora WHERE {W}", 0, 3, 4, 4, "locale", 0),
 stat("GLY (%)", f"SELECT 100*sum(volume)/NULLIF(sum(cortes),0) FROM hh.v_perdas_hora WHERE {W}", 4, 3, 4, 4, "percent", 1,
      thr=[{"color": "#b3261e", "value": None}, {"color": "#d08a2c", "value": 65}, {"color": "#2f8f7a", "value": 75}], desc="Produção vendável: volume ÷ cortes."),
 stat("Perda no processo", f"SELECT sum(perda_processo) FROM hh.v_perdas_hora WHERE {W}", 8, 3, 4, 4, "locale", 0, color="#a8590b", desc="Cortes menos volume."),
 stat("Paletes formados", f"SELECT sum(paletes) FROM hh.v_perdas_hora WHERE {W}", 12, 3, 4, 4, "locale", 0, color="#4f6fb5"),
 stat("MTBF (h)", f"SELECT sum(horas_base - horas_paradas)/NULLIF(sum(falhas),0) FROM hh.v_mtbf_mttr_dia WHERE dia BETWEEN $__timeFrom()::date AND $__timeTo()::date AND {FL}", 16, 3, 4, 4, "suffix: h", 1, desc="Tempo médio entre falhas. Regra na página de configuração."),
 stat("MTTR (min)", f"SELECT 60*sum(horas_paradas)/NULLIF(sum(falhas),0) FROM hh.v_mtbf_mttr_dia WHERE dia BETWEEN $__timeFrom()::date AND $__timeTo()::date AND {FL}", 20, 3, 4, 4, "suffix: min", 0,
      thr=[{"color": "#2f8f7a", "value": None}, {"color": "#d08a2c", "value": 30}, {"color": "#b3261e", "value": 60}], desc="Tempo médio de reparo."),
 ts("GLY por hora (%)", f"SELECT data_hora AS time, linha AS metric, gly_pct AS value FROM hh.v_perdas_hora WHERE {W} AND volume > 0 ORDER BY 1", 0, 7, 12, 8, "percent"),
 barras_multi("HH da manutenção por dia", f"""SELECT to_char(dia,'DD/MM') AS dia, sum(hh) FILTER (WHERE tipo='corretiva') AS corretiva,
   sum(hh) FILTER (WHERE tipo='preventiva') AS preventiva, sum(hh) FILTER (WHERE tipo NOT IN ('corretiva','preventiva')) AS outras
   FROM hh.v_hh_dia WHERE dia BETWEEN $__timeFrom()::date AND $__timeTo()::date AND (linha IN (${{linha:sqlstring}}) OR linha='(sem linha)') GROUP BY dia ORDER BY dia""", 12, 7, 12, 8, "suffix: h"),
]
json.dump(painel("hh-visao-geral", "Controle de HH · Visão geral", vg, [var_linha(), var_turno()]), open(f"{OUT}/00-visao-geral.json", "w"), ensure_ascii=False, indent=1)

# ---------------- Perdas ----------------
_id[0] = 0
pe = [
 stat("Cortes", f"SELECT sum(cortes) FROM hh.v_perdas_hora WHERE {W}", 0, 0, 4, 4, "locale", 0, color="#5c6862", desc="Corte de gota na área quente (entrada do processo)."),
 stat("Volume", f"SELECT sum(volume) FROM hh.v_perdas_hora WHERE {W}", 4, 0, 4, 4, "locale", 0),
 stat("GLY (%)", f"SELECT 100*sum(volume)/NULLIF(sum(cortes),0) FROM hh.v_perdas_hora WHERE {W}", 8, 0, 4, 4, "percent", 1,
      thr=[{"color": "#b3261e", "value": None}, {"color": "#d08a2c", "value": 65}, {"color": "#2f8f7a", "value": 75}]),
 stat("Perda no processo (%)", f"SELECT 100*sum(cortes-volume)/NULLIF(sum(cortes),0) FROM hh.v_perdas_hora WHERE {W}", 12, 0, 4, 4, "percent", 1,
      thr=[{"color": "#2f8f7a", "value": None}, {"color": "#d08a2c", "value": 25}, {"color": "#b3261e", "value": 35}]),
 stat("Spoilage médio (%)", f"SELECT avg(spoilage_pct) FROM hh.v_perdas_hora WHERE {W}", 16, 0, 4, 4, "percent", 1, color="#a8590b"),
 stat("Horas fora da meta", f"SELECT count(DISTINCT (linha, data_hora)) FROM hh.v_fora_meta WHERE {W}", 20, 0, 4, 4, "locale", 0,
      thr=[{"color": "#2f8f7a", "value": None}, {"color": "#d08a2c", "value": 1}, {"color": "#b3261e", "value": 20}]),
 ts("Volume por hora (garrafas)", f"SELECT data_hora AS time, linha AS metric, volume AS value FROM hh.v_perdas_hora WHERE {W} ORDER BY 1", 0, 4, 12, 8, "locale", "bars", True),
 ts("Perda no processo por hora (%)", f"SELECT data_hora AS time, linha AS metric, perda_pct AS value FROM hh.v_perdas_hora WHERE {W} AND volume > 0 ORDER BY 1", 12, 4, 12, 8, "percent", dec=1),
 ts("Diferença de inspetoras por hora (%)", f"SELECT data_hora AS time, linha AS metric, dif_inspetores_pct AS value FROM hh.v_perdas_hora WHERE {W} ORDER BY 1", 0, 12, 12, 8, "percent",
    desc="Linha de meta configurável na página de configuração.", dec=2),
 barras("Pareto de defeitos (peças rejeitadas)", f"""SELECT defeito, sum(qtd_rejeitada) AS pecas FROM hh.defeito
   WHERE $__timeFilter(data_hora) AND {FL} GROUP BY 1 ORDER BY 2 DESC LIMIT 12""", 12, 12, 12, 8, "locale", color="#a8590b"),
 barras_multi("Rejeito real x falso por linha", f"""SELECT linha, sum(qtd_rejeitada) FILTER (WHERE classificacao='defeito_real') AS "Defeito real",
   sum(qtd_rejeitada) FILTER (WHERE classificacao='falso_rejeito') AS "Falso rejeito" FROM hh.defeito WHERE $__timeFilter(data_hora) AND {FL} GROUP BY 1 ORDER BY 1""", 0, 20, 8, 8, "locale"),
 barras("Rejeito por seção da IS", f"""SELECT 'Seção ' || lpad(secao, 2, '0') AS secao, sum(qtd_rejeitada) FROM hh.defeito WHERE $__timeFilter(data_hora) AND {FL} AND secao<>''
   GROUP BY secao ORDER BY sum(qtd_rejeitada) DESC LIMIT 12""", 8, 20, 8, 8, "locale", color="#4f6fb5"),
 barras_multi("Resumo por turno", f"""SELECT turno AS "Turno", sum(volume) AS "Volume", sum(cortes - volume) AS "Perda no processo" FROM hh.v_perdas_hora WHERE {W} GROUP BY 1 ORDER BY 1""", 16, 20, 8, 8, "locale", stack=False),
 tabela("Horário fora da meta", f"""SELECT to_char(data_hora,'DD/MM HH24:MI') AS "Hora", linha AS "Linha", turno AS "Turno", bloco AS "Bloco", motivo AS "Motivo",
   valor AS "Valor (%)", meta AS "Meta (%)", maior_defeito AS "Maior defeito", COALESCE(causa,'—') AS "Causa", real_falso AS "Real/Falso"
   FROM hh.v_fora_meta WHERE {W} ORDER BY data_hora DESC, linha LIMIT 300""", 0, 28, 24, 10,
   ov=[{"matcher": {"id": "byName", "options": "Real/Falso"}, "properties": [{"id": "custom.cellOptions", "value": {"type": "color-text"}},
       {"id": "mappings", "value": [{"type": "value", "options": {"Pendente": {"color": "#d08a2c", "index": 0}, "defeito_real": {"color": "#b3261e", "text": "Defeito real", "index": 1}, "falso_rejeito": {"color": "#2f8f7a", "text": "Falso rejeito", "index": 2}}}]}]},
       {"matcher": {"id": "byName", "options": "Valor (%)"}, "properties": [{"id": "custom.cellOptions", "value": {"type": "color-background"}}, {"id": "color", "value": {"mode": "fixed", "fixedColor": "#f6dcc0"}}]}]),
]
json.dump(painel("hh-perdas", "Perdas por linha", pe, [var_linha(), var_turno()]), open(f"{OUT}/10-perdas.json", "w"), ensure_ascii=False, indent=1)

# ---------------- MTBF / MTTR ----------------
_id[0] = 0
DIA = f"dia BETWEEN $__timeFrom()::date AND $__timeTo()::date AND {FL}"
FAL = f"$__timeFilter(inicio) AND {FL}"
mt = [
 stat("MTBF (h)", f"SELECT sum(horas_base - horas_paradas)/NULLIF(sum(falhas),0) FROM hh.v_mtbf_mttr_dia WHERE {DIA}", 0, 0, 6, 4, "suffix: h", 1, desc="(horas da base − horas paradas) ÷ falhas."),
 stat("MTTR (min)", f"SELECT 60*sum(horas_paradas)/NULLIF(sum(falhas),0) FROM hh.v_mtbf_mttr_dia WHERE {DIA}", 6, 0, 6, 4, "suffix: min", 0,
      thr=[{"color": "#2f8f7a", "value": None}, {"color": "#d08a2c", "value": 30}, {"color": "#b3261e", "value": 60}]),
 stat("Falhas", f"SELECT sum(falhas) FROM hh.v_mtbf_mttr_dia WHERE {DIA}", 12, 0, 6, 4, "locale", 0, color="#a8590b"),
 stat("Horas paradas", f"SELECT sum(horas_paradas) FROM hh.v_mtbf_mttr_dia WHERE {DIA}", 18, 0, 6, 4, "suffix: h", 1, color="#b3261e"),
 ts("MTBF por dia (h)", f"SELECT dia::timestamp AS time, linha AS metric, mtbf_h AS value FROM hh.v_mtbf_mttr_dia WHERE {DIA} ORDER BY 1", 0, 4, 12, 8, "suffix: h", dec=1),
 ts("MTTR por dia (min)", f"SELECT dia::timestamp AS time, linha AS metric, mttr_min AS value FROM hh.v_mtbf_mttr_dia WHERE {DIA} ORDER BY 1", 12, 4, 12, 8, "suffix: min", dec=0),
 barras("Minutos parados por equipamento", f"SELECT equipamento, round(sum(duracao_min)) AS minutos FROM hh.v_falhas WHERE {FAL} GROUP BY 1 ORDER BY 2 DESC LIMIT 12", 0, 12, 12, 8, "suffix: min", color="#b3261e"),
 barras("Minutos parados por causa (Navios OPC)", f"SELECT COALESCE(NULLIF(initcap(lower(causa)),''),'(sem causa)') AS causa, round(sum(duracao_min)) AS minutos FROM hh.parada_opc WHERE {FAL} GROUP BY 1 ORDER BY 2 DESC LIMIT 12", 12, 12, 12, 8, "suffix: min", color="#a8590b"),
 tabela("MTBF e MTTR por equipamento", f"""SELECT equipamento AS "Equipamento", linha AS "Linha", count(*) AS "Falhas", round(sum(duracao_min)) AS "Min parados",
   round(avg(duracao_min),1) AS "MTTR (min)", to_char(max(inicio),'DD/MM HH24:MI') AS "Última falha" FROM hh.v_falhas WHERE {FAL} GROUP BY 1,2 ORDER BY 3 DESC""", 0, 20, 12, 9),
 tabela("Últimas paradas", f"""SELECT to_char(inicio,'DD/MM HH24:MI') AS "Início", linha AS "Linha", equipamento AS "Equipamento", COALESCE(causa,'—') AS "Causa", round(duracao_min) AS "Min"
   FROM hh.parada_opc WHERE {FAL} ORDER BY inicio DESC LIMIT 100""", 12, 20, 12, 9),
]
json.dump(painel("hh-mtbf-mttr", "Paradas, MTBF e MTTR", mt, [var_linha()]), open(f"{OUT}/20-mtbf-mttr.json", "w"), ensure_ascii=False, indent=1)

# ---------------- HH ----------------
_id[0] = 0
FH = "$__timeFilter(inicio) AND (linha IN (${linha:sqlstring}) OR linha IS NULL)"
hh = [
 stat("HH total", f"SELECT sum(hh) FROM hh.intervencao WHERE {FH}", 0, 0, 6, 4, "suffix: h", 1, desc="Homem-hora: duração × técnicos."),
 stat("Intervenções", f"SELECT count(*) FROM hh.intervencao WHERE {FH}", 6, 0, 6, 4, "locale", 0, color="#4f6fb5"),
 stat("HH em corretiva (%)", f"SELECT 100*sum(hh) FILTER (WHERE tipo='corretiva')/NULLIF(sum(hh),0) FROM hh.intervencao WHERE {FH}", 12, 0, 6, 4, "percent", 0,
      thr=[{"color": "#2f8f7a", "value": None}, {"color": "#d08a2c", "value": 40}, {"color": "#b3261e", "value": 60}], desc="Quanto do esforço foi para consertar falhas."),
 stat("HH médio por intervenção", f"SELECT avg(hh) FROM hh.intervencao WHERE {FH}", 18, 0, 6, 4, "suffix: h", 1, color="#5c6862"),
 barras_multi("HH por dia e tipo", f"""SELECT to_char(inicio::date,'DD/MM') AS dia, sum(hh) FILTER (WHERE tipo='corretiva') AS corretiva, sum(hh) FILTER (WHERE tipo='preventiva') AS preventiva,
   sum(hh) FILTER (WHERE tipo='preditiva') AS preditiva, sum(hh) FILTER (WHERE tipo IN ('melhoria','outra')) AS "melhoria/outra"
   FROM hh.intervencao WHERE {FH} GROUP BY inicio::date ORDER BY inicio::date""", 0, 4, 16, 8, "suffix: h"),
 barras("HH por especialidade", f"SELECT COALESCE(especialidade,'(não informada)'), sum(hh) FROM hh.intervencao WHERE {FH} GROUP BY 1 ORDER BY 2 DESC", 16, 4, 8, 8, "suffix: h", color="#4f6fb5"),
 barras("HH por equipamento", f"SELECT COALESCE(equipamento,'(sem equipamento)'), sum(hh) FROM hh.intervencao WHERE {FH} GROUP BY 1 ORDER BY 2 DESC LIMIT 12", 0, 12, 12, 8, "suffix: h", color="#2f8f7a"),
 barras_multi("HH por linha e tipo", f"""SELECT COALESCE(linha,'(sem linha)') AS linha, sum(hh) FILTER (WHERE tipo='corretiva') AS corretiva, sum(hh) FILTER (WHERE tipo<>'corretiva') AS "planejada e outras"
   FROM hh.intervencao WHERE {FH} GROUP BY 1 ORDER BY 1""", 12, 12, 12, 8, "suffix: h"),
 tabela("Intervenções", f"""SELECT to_char(inicio,'DD/MM HH24:MI') AS "Início", COALESCE(os,'—') AS "OS", linha AS "Linha", equipamento AS "Equipamento", tipo AS "Tipo",
   CASE WHEN falha THEN 'sim' ELSE 'não' END AS "Falha", tecnicos AS "Técnicos", round(horas,2) AS "Horas", round(hh,2) AS "HH", especialidade AS "Especialidade"
   FROM hh.intervencao WHERE {FH} ORDER BY inicio DESC LIMIT 300""", 0, 20, 24, 10),
]
json.dump(painel("hh-manutencao", "HH da manutenção", hh, [var_linha()]), open(f"{OUT}/30-hh.json", "w"), ensure_ascii=False, indent=1)
print("ok")
