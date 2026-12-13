import json, sys
nodes = []
def tab(id, label, info): nodes.append({"id": id, "type": "tab", "label": label, "disabled": False, "info": info})
def add(n): nodes.append(n); return n["id"]
Y = [40]
def fn(id, z, name, code, x, y, wires, outputs=1):
    add({"id": id, "type": "function", "z": z, "name": name, "func": code, "outputs": outputs, "timeout": 0,
         "noerr": 0, "initialize": "", "finalize": "", "libs": [], "x": x, "y": y, "wires": wires})
def httpin(id, z, name, method, url, x, y, wires, upload=False):
    add({"id": id, "type": "http in", "z": z, "name": name, "url": url, "method": method, "upload": upload,
         "swaggerDoc": "", "x": x, "y": y, "wires": wires})
def resp(id, z, x, y):
    add({"id": id, "type": "http response", "z": z, "name": "", "statusCode": "", "headers": {"content-type": "application/json"}, "x": x, "y": y, "wires": []})

tab("tab_coletor", "Coletor", "Procura .xlsx novos na pasta de entrada e grava no banco. O intervalo vem da página de configuração.")
tab("tab_api", "API da página", "Endpoints usados pela página de configuração (http://servidor:1880/).")

add({"id": "inj", "type": "inject", "z": "tab_coletor", "name": "Ao iniciar", "props": [{"p": "payload"}],
     "repeat": "", "crontab": "", "once": True, "onceDelay": "5", "topic": "", "payload": "", "payloadType": "date",
     "x": 130, "y": 80, "wires": [["iniciar"]]})
add({"id": "fn_iniciar_wrap", "type": "comment", "z": "tab_coletor", "name": "Pasta: lida na hora pelo evento + conferência periódica. Banco do SIL: incremental, ritmo se ajusta sozinho. OPC UA: assinatura das paradas.",
     "info": "", "x": 520, "y": 30, "wires": []})
nodes.append({"id": "iniciar", "type": "function", "z": "tab_coletor", "name": "Iniciar leitores", "func": r"""
const L = global.get('leitores'), pool = global.get('pool');
try {
  const s = await L.iniciar(pool, global.get('pastaBase'), { aoLer: r => node.send({ payload: r }) });
  const partes = ['pasta' + (s.pasta.vigiando ? ' vigiada' : ''), s.banco.ativo ? 'banco do SIL' : null, s.opc.ativo ? 'OPC UA' : null].filter(Boolean);
  node.status({ fill: 'green', shape: 'dot', text: 'lendo: ' + partes.join(', ') });
} catch (e) { node.status({ fill: 'red', shape: 'ring', text: 'erro: ' + e.message }); node.error(e.message); }
return null;
""", "outputs": 1, "timeout": 0, "noerr": 0, "initialize": "", "finalize": "global.get('leitores').parar().catch(() => {});", "libs": [],
  "x": 330, "y": 80, "wires": [["dbg"]]})
add({"id": "dbg", "type": "debug", "z": "tab_coletor", "name": "Arquivos lidos", "active": True, "tosidebar": True,
     "console": True, "complete": "payload", "targetType": "msg", "x": 560, "y": 80, "wires": []})
add({"id": "inj_sit", "type": "inject", "z": "tab_coletor", "name": "A cada 30 s", "props": [{"p": "payload"}],
     "repeat": "30", "crontab": "", "once": True, "onceDelay": "20", "topic": "", "payload": "", "payloadType": "date",
     "x": 130, "y": 140, "wires": [["sit"]]})
fn("sit", "tab_coletor", "Mostrar situação dos leitores", r"""
const s = global.get('leitores').situacao();
const b = s.banco || {}, o = s.opc || {};
const txt = ['pasta ok', b.ativo ? 'banco ' + Object.values(b.consultas || {}).map(v => v.intervalo_s + 's').join('/') : null,
  o.ativo ? 'OPC ' + (o.conectado ? 'conectado' : 'reconectando') : null].filter(Boolean).join(' · ');
node.status({ fill: Object.values(b.consultas || {}).some(v => v.erro) || (o.ativo && !o.conectado) ? 'yellow' : 'green', shape: 'dot', text: txt });
return null;
""", 360, 140, [[]])

SENHA = r"""
const senha = env.get('CONFIG_SENHA');
if (senha && msg.req.get('x-senha') !== senha) { msg.statusCode = 401; msg.payload = {ok:false, erros:['senha incorreta']}; return msg; }
"""
y = 60
def rota(nome, metodo, url, code, upload=False):
    global y
    i = nome
    httpin("in_" + i, "tab_api", "", metodo, url, 150, y, [["fn_" + i]], upload)
    code = "try {\n" + code + "\n} catch (e) {\n  node.error(e.message, msg);\n  msg.statusCode = 500; msg.payload = {ok:false, status:'erro', erro: e.code === 'EACCES' ? 'sem permissão de escrita na pasta de dados do coletor' : e.message};\n  return msg;\n}"
    fn("fn_" + i, "tab_api", nome.replace('_', ' '), code, 420, y, [["out_" + i]])
    resp("out_" + i, "tab_api", 650, y)
    y += 60

rota("ler_config", "get", "/api/config", r"""
msg.payload = await global.get('coletor').lerConfig(global.get('pool'));
return msg;""")
rota("salvar_config", "post", "/api/config", SENHA + r"""
msg.payload = await global.get('coletor').salvarConfig(global.get('pool'), msg.payload);
if (!msg.payload.ok) msg.statusCode = 400;
else { // aplica a nova configuração nos leitores sem reiniciar o coletor
  global.get('leitores').iniciar(global.get('pool'), global.get('pastaBase')).catch(e => node.warn('leitores: ' + e.message));
}
return msg;""")
rota("leituras", "get", "/api/leituras", r"""
const r = await global.get('pool').query(`SELECT fonte, tipo, marca, ultima_execucao, ultima_duracao_ms, linhas_ultima, ultimo_erro,
  erros_seguidos, intervalo_atual_s, proxima_execucao FROM hh.leitura_estado ORDER BY fonte`).catch(() => ({ rows: [] }));
msg.payload = { agora: global.get('leitores').situacao(), registro: r.rows };
return msg;""")
rota("importacoes", "get", "/api/importacoes", r"""
const r = await global.get('pool').query(`SELECT id, arquivo, recebido_em, status, abas_lidas, linhas, rejeitadas, mensagens
  FROM hh.importacao ORDER BY id DESC LIMIT 30`);
msg.payload = r.rows; return msg;""")
rota("enviar_arquivo", "post", "/api/upload", SENHA + r"""
const f = (msg.req.files || [])[0];
if (!f) { msg.statusCode = 400; msg.payload = {status:'erro', erro:'nenhum arquivo recebido'}; return msg; }
msg.payload = await global.get('coletor').receberUpload(global.get('pool'), global.get('pastaBase'), f.originalname, f.buffer);
return msg;""", upload=True)
rota("processar_agora", "post", "/api/processar", SENHA + r"""
msg.payload = await global.get('coletor').processarPasta(global.get('pool'), global.get('pastaBase'));
return msg;""")
rota("situacao", "get", "/api/status", r"""
const pool = global.get('pool');
try {
  const q = await pool.query(`SELECT
    (SELECT count(*) FROM hh.producao_hora) AS horas,
    (SELECT to_char(min(data_hora),'DD/MM/YYYY HH24:MI') FROM hh.producao_hora) AS desde,
    (SELECT to_char(max(data_hora),'DD/MM/YYYY HH24:MI') FROM hh.producao_hora) AS ate,
    (SELECT count(*) FROM hh.parada_opc) AS paradas,
    (SELECT count(*) FROM hh.intervencao) AS intervencoes,
    (SELECT max(recebido_em) FROM hh.importacao) AS ultima_importacao`);
  msg.payload = {banco: 'ok', ...q.rows[0], senha_exigida: !!env.get('CONFIG_SENHA'), grafana: env.get('GRAFANA_URL_PUBLICA') || ''};
} catch (e) { msg.payload = {banco: 'erro', erro: e.message}; }
return msg;""")

json.dump(nodes, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
