import json,os
D={"type":"grafana-postgresql-datasource","uid":"hhpg"}
VAR_SQL=("SELECT codigo AS __value, COALESCE(descricao, codigo) AS __text FROM hh.linha "
 "WHERE NOT EXISTS (SELECT 1 FROM hh.equipamento WHERE tipo='linha') "
 "OR codigo IN (SELECT codigo FROM hh.equipamento WHERE tipo='linha' AND ativo AND NOT oculto) ORDER BY 1")
os.chdir('/home/user/hh/kit/grafana/dashboards')
# 1) a lista de linhas dos painéis passa a vir do cadastro automático
for f in ['00-visao-geral','10-perdas','20-mtbf-mttr','30-hh']:
  d=json.load(open(f+'.json'))
  for v in d['templating']['list']:
    if v['name']=='linha': v['query']=v['definition']=VAR_SQL; v['refresh']=1
  json.dump(d,open(f+'.json','w'),ensure_ascii=False,indent=1)
base=json.load(open('20-mtbf-mttr.json'))
def tgt(sql,fmt="table"): return [{"refId":"A","datasource":D,"rawQuery":True,"editorMode":"code","format":fmt,"rawSql":sql}]
def stat(i,t,sql,x,y,w=4,h=4,cor="#0b6fb8",unit="locale",desc="",passos=None):
  return {"id":i,"type":"stat","title":t,"description":desc,"datasource":D,"gridPos":{"x":x,"y":y,"w":w,"h":h},"targets":tgt(sql),
   "options":{"reduceOptions":{"calcs":["lastNotNull"],"fields":"","values":False},"colorMode":"background","graphMode":"none","justifyMode":"center","textMode":"auto"},
   "fieldConfig":{"defaults":{"unit":unit,"decimals":0,"thresholds":{"mode":"absolute","steps":passos or [{"color":cor,"value":None}]},"color":{"mode":"thresholds"}},"overrides":[]}}
def painel(uid,titulo,panels,vars_):
  d={k:v for k,v in base.items() if k not in('panels','templating','uid','title')}
  d.update(uid=uid,title=titulo,panels=panels,templating={"list":vars_},refresh="1m")
  return d
varl={"name":"linha","label":"Linha","type":"query","datasource":D,"query":VAR_SQL,"definition":VAR_SQL,"multi":True,"includeAll":True,
 "current":{"selected":True,"text":["All"],"value":["$__all"]},"refresh":1,"sort":1}
F="linha IN (${linha:sqlstring})"
ps=[
 stat(1,"Linhas encontradas","SELECT count(*) FROM hh.equipamento WHERE tipo='linha' AND ativo AND NOT oculto",0,0),
 stat(2,"Seções encontradas","SELECT count(*) FROM hh.equipamento WHERE tipo='secao' AND ativo AND NOT oculto AND "+F,4,0),
 stat(3,"Equipamentos encontrados","SELECT count(*) FROM hh.equipamento WHERE tipo='equipamento' AND ativo AND NOT oculto AND "+F,8,0),
 stat(4,"Novos na semana","SELECT count(*) FROM hh.equipamento WHERE descoberto_em > now() - interval '7 days' AND NOT oculto",12,0,cor="#1f9d6b",desc="Entraram sozinhos nos painéis nos últimos 7 dias."),
 stat(5,"Inativos","SELECT count(*) FROM hh.equipamento WHERE NOT ativo AND NOT oculto",16,0,cor="#8a97a6",desc="Sem dados no período configurado. O histórico continua guardado."),
 {"id":6,"type":"text","title":"","gridPos":{"x":20,"y":0,"w":4,"h":4},"options":{"mode":"markdown","content":"Cadastro automático pelos dados do SIL. Para renomear ou esconder um item, use a [página de configuração](${URL_CONFIG}#equipamentos)."}},
 {"id":7,"type":"table","title":"Visão geral por equipamento (último dia com dados)","datasource":D,"gridPos":{"x":0,"y":4,"w":24,"h":15},
  "targets":tgt("SELECT tipo_nome AS \"Tipo\", linha AS \"Linha\", nome AS \"Nome\", situacao AS \"Situação\", gly_pct::float8 AS \"GLY (%)\", rejeitadas::float8 AS \"Rejeitadas\", paradas::float8 AS \"Paradas\", min_parado::float8 AS \"Min parado\", falhas::float8 AS \"Falhas\", round(hh,1) AS \"HH\", ultimo_dado AS \"Último dado\", origem AS \"Veio de\" FROM hh.v_equipamento_visao WHERE (tipo='linha' AND codigo IN (${linha:sqlstring})) OR "+F+" ORDER BY linha, CASE tipo WHEN 'linha' THEN 0 WHEN 'equipamento' THEN 1 ELSE 2 END, NULLIF(regexp_replace(codigo,'\\D','','g'),'')::int NULLS FIRST, nome"),
  "options":{"showHeader":True,"cellHeight":"sm","footer":{"show":False}},
  "fieldConfig":{"defaults":{"custom":{"align":"auto","filterable":True}},"overrides":[
   {"matcher":{"id":"byName","options":"Situação"},"properties":[{"id":"custom.cellOptions","value":{"type":"color-text"}},{"id":"mappings","value":[{"type":"value","options":{"Novo":{"color":"#1f9d6b"},"Ativo":{"color":"#0b6fb8"},"Inativo":{"color":"#8a97a6"}}}]}]},
   {"matcher":{"id":"byName","options":"GLY (%)"},"properties":[{"id":"custom.cellOptions","value":{"type":"color-text"}},{"id":"thresholds","value":{"mode":"absolute","steps":[{"color":"#c8372d","value":None},{"color":"#d08a12","value":85},{"color":"#1f9d6b","value":90}]}}]}]}},
 {"id":8,"type":"row","title":"$linha","repeat":"linha","collapsed":False,"gridPos":{"x":0,"y":19,"w":24,"h":1},"panels":[]},
 {"id":9,"type":"timeseries","title":"GLY por hora · $linha","datasource":D,"gridPos":{"x":0,"y":20,"w":8,"h":8},
  "targets":tgt("SELECT data_hora AS time, gly_pct AS \"GLY\" FROM hh.producao_hora WHERE linha IN (${linha:sqlstring}) AND $__timeFilter(data_hora) ORDER BY 1","time_series"),
  "fieldConfig":{"defaults":{"unit":"percent","min":60,"max":100,"custom":{"lineWidth":2,"fillOpacity":12}},"overrides":[]},"options":{"legend":{"showLegend":False}}},
 {"id":10,"type":"barchart","title":"Minutos parados por equipamento · $linha","datasource":D,"gridPos":{"x":8,"y":20,"w":8,"h":8},
  "targets":tgt("SELECT e.nome AS \"Equipamento\", COALESCE(sum(o.duracao_min),0) AS \"Minutos\" FROM hh.equipamento e LEFT JOIN hh.parada_opc o ON o.linha=e.linha AND o.equipamento=e.codigo AND $__timeFilter(o.inicio) WHERE e.tipo='equipamento' AND e.ativo AND NOT e.oculto AND e.linha IN (${linha:sqlstring}) GROUP BY 1 ORDER BY 2 DESC"),
  "options":{"orientation":"horizontal","showValue":"auto","legend":{"showLegend":False},"xTickLabelRotation":0},"fieldConfig":{"defaults":{"color":{"mode":"fixed","fixedColor":"#d08a12"}},"overrides":[]}},
 {"id":11,"type":"barchart","title":"Rejeição por seção · $linha","datasource":D,"gridPos":{"x":16,"y":20,"w":8,"h":8},
  "targets":tgt("SELECT replace(e.nome,'Seção ','S') AS \"Seção\", COALESCE(sum(d.qtd_rejeitada),0) AS \"Rejeitadas\" FROM hh.equipamento e LEFT JOIN hh.defeito d ON d.linha=e.linha AND d.secao=e.codigo AND $__timeFilter(d.data_hora) WHERE e.tipo='secao' AND e.ativo AND NOT e.oculto AND e.linha IN (${linha:sqlstring}) GROUP BY e.nome, e.codigo ORDER BY NULLIF(regexp_replace(e.codigo,'\\D','','g'),'')::int NULLS LAST, 1"),
  "options":{"orientation":"auto","showValue":"never","legend":{"showLegend":False},"xTickLabelRotation":0},"fieldConfig":{"defaults":{"color":{"mode":"fixed","fixedColor":"#0b6fb8"}},"overrides":[]}},
]
json.dump(painel("hh-equipamentos","Equipamentos",ps,[varl]),open('05-equipamentos.json','w'),ensure_ascii=False,indent=1)

# Saúde do sistema (guardião)
cor={"type":"value","options":{"ok":{"color":"#1f9d6b","text":"Tudo certo"},"aviso":{"color":"#d08a12","text":"Atenção"},"critico":{"color":"#c8372d","text":"Precisa da TI"}}}
sp=[
 {"id":1,"type":"stat","title":"Situação geral","datasource":D,"gridPos":{"x":0,"y":0,"w":6,"h":5},
  "targets":tgt("SELECT CASE WHEN bool_or(nivel='critico') THEN 'critico' WHEN bool_or(nivel='aviso') THEN 'aviso' ELSE 'ok' END AS situacao FROM hh.saude_atual"),
  "options":{"reduceOptions":{"calcs":["lastNotNull"],"fields":"/.*/","values":False},"colorMode":"background","graphMode":"none","justifyMode":"center","textMode":"value"},
  "fieldConfig":{"defaults":{"mappings":[cor],"color":{"mode":"thresholds"},"thresholds":{"mode":"absolute","steps":[{"color":"#8a97a6","value":None}]}},"overrides":[]}},
 stat(2,"Última conferência do guardião (min atrás)","SELECT round(EXTRACT(EPOCH FROM now()-max(conferido))/60) FROM hh.saude_atual WHERE item='guardiao'",6,0,6,5,passos=[{"color":"#1f9d6b","value":None},{"color":"#d08a12","value":15},{"color":"#c8372d","value":60}],desc="Ele roda a cada 5 minutos. Acima de 15 minutos, a tarefa agendada parou."),
 stat(3,"Ações automáticas em 7 dias","SELECT count(*) FROM hh.saude_evento WHERE acao IS NOT NULL AND acao<>'' AND quando > now()-interval '7 days'",12,0,6,5,passos=[{"color":"#1f9d6b","value":None},{"color":"#d08a12","value":1}],desc="Reinícios, arquivos restaurados, pasta trocada, backups refeitos."),
 stat(4,"Alertas críticos em 7 dias","SELECT count(*) FROM hh.saude_evento WHERE nivel='critico' AND quando > now()-interval '7 days'",18,0,6,5,passos=[{"color":"#1f9d6b","value":None},{"color":"#c8372d","value":1}]),
 {"id":5,"type":"table","title":"Situação agora","datasource":D,"gridPos":{"x":0,"y":5,"w":24,"h":9},
  "targets":tgt("SELECT CASE item WHEN 'arquivos' THEN 'Arquivos de configuração' WHEN 'pasta_sil' THEN 'Pasta do SIL' WHEN 'dados' THEN 'Dados chegando' WHEN 'disco' THEN 'Espaço em disco' WHEN 'backup' THEN 'Backup' WHEN 'guardiao' THEN 'Guardião' WHEN 'servico:banco' THEN 'Banco de dados' WHEN 'servico:coletor' THEN 'Coletor' WHEN 'servico:paineis' THEN 'Painéis' ELSE item END AS \"Item\", nivel AS \"Situação\", COALESCE(mensagem,'') AS \"Detalhe\", COALESCE(acao,'') AS \"O que o guardião fez\", conferido AS \"Conferido\" FROM hh.saude_atual ORDER BY CASE nivel WHEN 'critico' THEN 0 WHEN 'aviso' THEN 1 ELSE 2 END, 1"),
  "options":{"showHeader":True,"cellHeight":"sm"},
  "fieldConfig":{"defaults":{"custom":{"align":"auto","cellOptions":{"type":"auto","wrapText":True}}},"overrides":[{"matcher":{"id":"byName","options":"Situação"},"properties":[{"id":"mappings","value":[cor]},{"id":"custom.cellOptions","value":{"type":"color-background"}},{"id":"custom.width","value":140}]},{"matcher":{"id":"byName","options":"Item"},"properties":[{"id":"custom.width","value":200}]}]}},
 {"id":6,"type":"table","title":"Histórico do guardião","datasource":D,"gridPos":{"x":0,"y":14,"w":24,"h":10},
  "targets":tgt("SELECT quando AS \"Quando\", item AS \"Item\", nivel AS \"Situação\", COALESCE(mensagem,'') AS \"Detalhe\", COALESCE(acao,'') AS \"Ação\" FROM hh.saude_evento WHERE $__timeFilter(quando) ORDER BY quando DESC LIMIT 200"),
  "options":{"showHeader":True,"cellHeight":"sm"},
  "fieldConfig":{"defaults":{"custom":{"align":"auto","cellOptions":{"type":"auto","wrapText":True}}},"overrides":[{"matcher":{"id":"byName","options":"Situação"},"properties":[{"id":"mappings","value":[cor]},{"id":"custom.cellOptions","value":{"type":"color-text"}},{"id":"custom.width","value":120}]}]}},
]
json.dump(painel("hh-saude","Saúde do sistema",sp,[]),open('40-saude.json','w'),ensure_ascii=False,indent=1)
print('ok')
