#!/usr/bin/env node
'use strict';
/*
 * Diagnóstico do Controle de HH: a TI clica, autoriza, vê o que está errado e autoriza cada correção.
 *   node diagnostico.js servir       liga a página (porta do guardiao.json, padrão 1990). O guardião mantém no ar.
 *   node diagnostico.js diagnosticar  mostra o diagnóstico no terminal, sem mudar nada
 *   node diagnostico.js corrigir ID [ID...] --nome "Nome"   aplica correções pelo terminal (pede confirmação)
 * Regras:
 *   - diagnosticar só lê; nada muda sem a autorização de correção;
 *   - corrigir exige o nome de quem autoriza e, se houver, a senha da configuração (CONFIG_SENHA do .env);
 *   - só corrige o que é do Controle de HH; o que é da TI (firewall, permissão de pasta, Docker parado,
 *     senha do SIL, disco) aparece como orientação, sem botão de corrigir;
 *   - tudo fica registrado em registros/guardiao-AAAAMMDD.log e no painel "Saúde do sistema".
 */
const fs = require('fs');
const path = require('path');
const httpMod = require('http');
const G = require('./guardiao');
const { ler, lerEnv, log, rodar, compose, iso, quando, lit } = G;

const SVC = ['banco', 'coletor', 'paineis'];
const AREAS = ['Arquivos', 'Configuração', 'Serviços', 'Banco de dados', 'Pasta do SIL', 'Dados', 'Equipamentos', 'Disco', 'Backup', 'Guardião'];
const CONFIG_IMPORTANTE = /\.env|compose|iniciar|parar|settings|custom\.ini|provisioning|postgres\.yml|painel\.yml/;

function cfgAtual() {
  const cfg = ler(G.CFG_ARQ, null);
  if (!cfg) throw new Error('falta guardiao.json: o Diagnóstico é configurado na instalação');
  return cfg;
}

// ---------- consultas ao banco (só leitura no diagnóstico) ----------
async function sql(cfg, texto, { escrever = false } = {}) {
  if (cfg.modo === 'docker') {
    const r = await compose(cfg, ['exec', '-T', 'banco', 'psql', '-U', 'hh_app', '-d', 'controle_hh', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-q'],
      { entrada: (escrever ? '' : 'SET default_transaction_read_only = on;\n') + texto, timeout: 120000 });
    if (!r.ok) throw new Error((r.erro || 'psql falhou').trim().split('\n').pop().slice(0, 300));
    return r.saida.trim() ? r.saida.trim().split('\n').map(l => l.split('|')) : [];
  }
  const { Client } = require('pg');
  const env = lerEnv();
  const c = new Client({ host: env.PGHOST, port: Number(env.PGPORT || 5432), user: 'hh_app', password: env.BANCO_SENHA, database: 'controle_hh', connectionTimeoutMillis: 8000, application_name: 'ControleHH-diagnostico' });
  await c.connect();
  try {
    if (!escrever) await c.query('SET default_transaction_read_only = on');
    const r = await c.query({ text: texto, rowMode: 'array' });
    const ultimo = Array.isArray(r) ? r[r.length - 1] : r;
    return (ultimo.rows || []).map(l => l.map(v => (v == null ? '' : String(v))));
  } finally { await c.end().catch(() => {}); }
}

const OBJETOS = ['hh.config', 'hh.importacao', 'hh.linha', 'hh.producao_hora', 'hh.parada_opc', 'hh.intervencao', 'hh.leitura_estado',
  'hh.equipamento', 'hh.equipamento_evento', 'hh.saude_atual', 'hh.saude_evento', 'hh.v_hh_dia', 'hh.v_mtbf_mttr_dia', 'hh.v_equipamento_visao'];
const FUNCOES = ['hh.descobrir_equipamentos()', 'hh.cfg(text)', 'hh.renomear_equipamento(integer,text,text)'];

// ---------- o diagnóstico ----------
async function diagnosticar() {
  const cfg = cfgAtual();
  const env = lerEnv();
  const achados = [];
  const add = (area, id, nivel, titulo, mensagem, extra = {}) => achados.push({ area, id, nivel, titulo, mensagem, correcao: null, orientacao: null, ...extra });
  const tem = id => achados.some(a => a.id === id);

  // 1. arquivos protegidos
  const manif = ler(G.MANIF_ARQ, null);
  let arquivosMexidos = [];
  if (!manif) add('Arquivos', 'arquivos', 'aviso', 'Arquivos de configuração sem registro', 'O guardião ainda não guardou a versão aprovada dos arquivos.',
    { correcao: { id: 'registrar_arquivos', descricao: 'Registrar os arquivos atuais como a versão protegida' } });
  else {
    for (const [f, m] of Object.entries(manif)) {
      const orig = path.join(G.DEST, f), copia = path.join(G.COPIAS, m.copia);
      const atual = fs.existsSync(orig) ? G.sha(orig) : null;
      if (atual === m.sha256) continue;
      arquivosMexidos.push(f);
      const copiaOk = fs.existsSync(copia) && G.sha(copia) === m.sha256;
      const nivel = CONFIG_IMPORTANTE.test(f) ? 'critico' : 'aviso';
      add('Arquivos', 'arquivo:' + f, nivel, `${f} ${atual ? 'foi alterado' : 'foi apagado'}`,
        `${atual ? 'O arquivo está diferente' : 'O arquivo não existe mais'} da versão aprovada em ${quando(new Date(m.em))}.`,
        copiaOk ? { correcao: { id: 'restaurar:' + f, descricao: `Voltar ${f} para a versão aprovada${CONFIG_IMPORTANTE.test(f) ? ' e reiniciar os serviços' : /^grafana\/dashboards\//.test(f) ? ' e recarregar os painéis' : ''}. A versão alterada fica guardada em guardiao/copias.` } }
          : { orientacao: 'A cópia de segurança deste arquivo também não confere. A TI precisa revisar o arquivo à mão.' });
    }
    if (!arquivosMexidos.length) add('Arquivos', 'arquivos', 'ok', 'Arquivos de configuração', `${Object.keys(manif).length} arquivos conferidos, nenhum alterado.`);
  }

  // 2. configuração (.env e compose)
  const precisa = ['BANCO_SENHA', ...(cfg.modo === 'docker' ? ['GRAFANA_DB_SENHA', 'GRAFANA_ADMIN_SENHA'] : ['PGHOST'])];
  const faltam = precisa.filter(k => !env[k]);
  const envMexido = arquivosMexidos.includes('.env');
  if (faltam.length) add('Configuração', 'env', 'critico', 'Faltam itens no arquivo .env', `Sem ${faltam.join(', ')}. Sem isso os serviços não sobem.`,
    envMexido ? { orientacao: 'Some junto com a correção do item ".env foi alterado" acima.' } : { orientacao: 'O .env aprovado também não tem esses itens. A TI preenche e roda "guardiao aceitar".' });
  if (cfg.modo === 'docker') {
    const c = await compose(cfg, ['config', '-q'], { timeout: 60000 });
    if (!c.ok && /Cannot connect|daemon|não encontrado|not found|ENOENT/i.test(c.erro)) {
      add('Serviços', 'docker', 'critico', 'Docker fora do ar', 'O Docker deste servidor não responde, então nenhum serviço do Controle de HH roda.',
        { orientacao: 'A TI liga o serviço Docker do servidor (o Diagnóstico não mexe no sistema da máquina). Depois, rode o Diagnóstico de novo.' });
    } else if (!c.ok) add('Configuração', 'compose', 'critico', 'Configuração dos serviços com erro', (c.erro || '').trim().split('\n').pop().slice(0, 240),
      arquivosMexidos.length ? { orientacao: 'Deve sumir junto com a correção dos arquivos alterados acima.' } : { orientacao: 'A TI confere o docker-compose.yml e o .env.' });
    else if (!faltam.length) add('Configuração', 'config', 'ok', 'Configuração', 'Arquivo .env completo e configuração dos serviços válida.');
  } else if (!faltam.length) add('Configuração', 'config', 'ok', 'Configuração', 'Arquivo .env completo.');

  // 3. serviços
  const s = await G.estadoServicos(cfg);
  const estados = {};
  if (cfg.modo === 'docker' && !tem('docker')) {
    const ps = await compose(cfg, ['ps', '-a', '--format', 'json']);
    const linhas = ps.saida.trim().startsWith('[') ? JSON.parse(ps.saida) : ps.saida.trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return {}; } });
    for (const c of linhas) if (c.Service) estados[c.Service] = c;
  }
  const responde = { banco: s.banco === true, coletor: s.coletor, paineis: s.paineis };
  const servicosParados = [];
  if (!tem('docker')) for (const svc of SVC) {
    const c = estados[svc];
    const rodando = cfg.modo !== 'docker' || (c && c.State === 'running');
    const ok = svc === 'banco' ? (cfg.modo === 'docker' ? rodando && (!s.coletor || s.banco === true) : (!s.coletor || s.banco === true)) : responde[svc] && rodando;
    if (ok) { add('Serviços', 'servico:' + svc, 'ok', G.nomeSvc(svc), `${G.nomeSvc(svc)} rodando e respondendo.`); continue; }
    servicosParados.push(svc);
    const situ = cfg.modo === 'docker' ? (!c ? 'não existe' : c.State !== 'running' ? `está ${c.State === 'exited' ? 'parado' : c.State}` : 'está ligado mas não responde') : 'não responde';
    const extra = cfg.modo !== 'docker' && svc === 'banco'
      ? { orientacao: 'O banco é o PostgreSQL da TI. A TI confere se ele está ligado e aceitando conexões deste servidor.' }
      : { correcao: { id: 'reiniciar:' + (cfg.modo === 'docker' ? svc : 'tudo'), descricao: `Ligar de novo ${cfg.modo === 'docker' ? 'o ' + G.nomeSvc(svc).toLowerCase() : 'o coletor e os painéis'}` } };
    add('Serviços', 'servico:' + svc, 'critico', `${G.nomeSvc(svc)} ${situ}`,
      svc === 'coletor' ? 'Sem o coletor, nenhum dado novo entra.' : svc === 'paineis' ? 'Sem os painéis, ninguém vê os gráficos.' : 'Sem o banco, coletor e painéis param.', extra);
  }

  // 4. banco: estrutura, permissões e leitura pelos painéis
  let contagem = null;
  if (s.banco === true || (cfg.modo === 'docker' && estados.banco?.State === 'running')) {
    try {
      const faltando = await sql(cfg, `SELECT x FROM unnest(ARRAY[${OBJETOS.map(lit).join(',')}]) x WHERE to_regclass(x) IS NULL
        UNION ALL SELECT f FROM unnest(ARRAY[${FUNCOES.map(lit).join(',')}]) f WHERE to_regprocedure(f) IS NULL;`);
      const leitura = await sql(cfg, `SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='grafana_leitura') THEN 'sem_usuario'
        WHEN to_regclass('hh.producao_hora') IS NULL THEN 'ok' WHEN has_table_privilege('grafana_leitura','hh.producao_hora','SELECT') THEN 'ok' ELSE 'sem_permissao' END;`);
      if (faltando.length) add('Banco de dados', 'estrutura', 'critico', 'Faltam partes do banco', `Não encontrei: ${faltando.map(l => l[0]).join(', ')}. Painéis e coleta que usam essas partes param.`,
        { correcao: { id: 'recriar_estrutura', descricao: 'Rodar de novo os scripts de criação do banco. Eles só criam o que falta e não apagam dados.' } });
      else if (leitura[0]?.[0] !== 'ok') add('Banco de dados', 'estrutura', 'critico', 'Painéis sem permissão de leitura no banco', 'O usuário só de leitura dos painéis não existe ou perdeu a permissão.',
        { correcao: { id: 'recriar_estrutura', descricao: 'Rodar de novo os scripts de criação do banco, que refazem o usuário de leitura e as permissões. Não apagam dados.' } });
      else add('Banco de dados', 'estrutura', 'ok', 'Banco de dados', `${OBJETOS.length} tabelas e visões e ${FUNCOES.length} funções conferidas.`);
      if (!faltando.some(l => /equipamento|producao_hora/.test(l[0]))) {
        const r = await sql(cfg, 'SELECT (SELECT count(*) FROM hh.producao_hora), (SELECT count(*) FROM hh.equipamento);');
        contagem = { horas: Number(r[0][0]), equipamentos: Number(r[0][1]) };
      }
    } catch (e) { add('Banco de dados', 'estrutura', 'critico', 'Não consegui consultar o banco', e.message, { orientacao: 'Confira primeiro o item do banco em Serviços.' }); }
  }
  // o usuário de leitura dos painéis consegue entrar no banco com a senha do .env?
  if (env.GRAFANA_DB_SENHA && (s.banco === true || (cfg.modo === 'docker' && estados.banco?.State === 'running'))) {
    let erroLogin = null;
    if (cfg.modo === 'docker') {
      const r = await compose(cfg, ['exec', '-T', '-e', 'PGPASSWORD', 'banco', 'psql', '-h', 'banco', '-U', 'grafana_leitura', '-d', 'controle_hh', '-Atc', 'SELECT 1'],
        { timeout: 60000, env: { ...process.env, PGPASSWORD: env.GRAFANA_DB_SENHA } });
      if (!r.ok) erroLogin = (r.erro || '').trim().split('\n').pop();
    } else {
      const { Client } = require('pg');
      const c = new Client({ host: env.PGHOST, port: Number(env.PGPORT || 5432), user: 'grafana_leitura', password: env.GRAFANA_DB_SENHA, database: 'controle_hh', connectionTimeoutMillis: 8000 });
      try { await c.connect(); await c.query('SELECT 1'); } catch (e) { erroLogin = e.message; } finally { await c.end().catch(() => {}); }
    }
    if (erroLogin) add('Banco de dados', 'login_paineis', 'critico', 'Painéis não conseguem entrar no banco', /password|senha/i.test(erroLogin) ? 'A senha do usuário de leitura dos painéis no banco não é a do .env. Os gráficos ficam vazios ou com erro.' : erroLogin.slice(0, 200),
      { correcao: { id: 'recriar_estrutura', descricao: 'Refazer o usuário de leitura dos painéis com a senha do .env e conferir as permissões. Não apaga dados.' } });
  }
  if (s.paineis && env.GRAFANA_ADMIN_SENHA && !tem('login_paineis')) {
    const auth = 'Basic ' + Buffer.from('admin:' + env.GRAFANA_ADMIN_SENHA).toString('base64');
    try {
      const r = await fetch(`http://127.0.0.1:${cfg.portas.paineis}/api/datasources/uid/hhpg/health`, { headers: { authorization: auth }, signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) add('Banco de dados', 'paineis_banco', 'aviso', 'Não consegui testar a ligação dos painéis com o banco', 'A senha de administrador dos painéis mudou fora do processo.', { orientacao: 'A TI confere a senha GRAFANA_ADMIN_SENHA do .env.' });
      else if (j.status === 'OK') add('Banco de dados', 'paineis_banco', 'ok', 'Painéis lendo o banco', 'Os painéis conseguem ler os dados.');
      else add('Banco de dados', 'paineis_banco', 'critico', 'Painéis não conseguem ler o banco', String(j.message || 'falha na conexão').slice(0, 200),
        { correcao: { id: 'recriar_estrutura', descricao: 'Refazer o usuário de leitura dos painéis com a senha do .env e conferir as permissões. Não apaga dados.' } });
    } catch (e) { add('Banco de dados', 'paineis_banco', 'aviso', 'Não consegui testar a ligação dos painéis com o banco', e.message); }
  }

  // 5. pasta do SIL
  const sit = await G.situacaoPasta(cfg);
  if (!sit.emUso) add('Pasta do SIL', 'pasta_sil', 'ok', 'Pasta do SIL', 'A coleta pela pasta do SIL não está em uso nesta instalação.');
  else if (sit.ok) add('Pasta do SIL', 'pasta_sil', 'ok', 'Pasta do SIL', `Lendo ${sit.atual}. Relatório mais novo de ${quando(sit.novo)}.`);
  else {
    const titulo = sit.existe ? (sit.novo ? `Pasta do SIL sem relatório novo há ${Math.round(sit.horasSem)} h` : 'Pasta do SIL vazia') : 'Pasta do SIL sumiu ou ficou sem acesso';
    const msg = `Lendo de ${sit.atual}.`;
    if (sit.raizes.length === 1) {
      const n = sit.raizes[0];
      add('Pasta do SIL', 'pasta_sil', 'critico', titulo, `${msg} Achei relatórios mais novos em ${n.raiz} (${n.relatorios} relatório(s), mais novo de ${quando(new Date(n.mais_novo))}), dentro das pastas liberadas pela TI.`,
        { correcao: { id: 'trocar_pasta', descricao: `Passar a ler de ${n.raiz} e reiniciar o coletor`, para: n.raiz } });
    } else if (sit.raizes.length > 1) add('Pasta do SIL', 'pasta_sil', 'critico', titulo, `${msg} Há ${sit.raizes.length} pastas com relatórios novos: ${sit.raizes.map(c => c.raiz).join('; ')}.`,
      { orientacao: 'Não dá para escolher sozinho. A TI indica a pasta certa na página de configuração.' });
    else add('Pasta do SIL', 'pasta_sil', sit.existe ? 'aviso' : 'critico', titulo, `${msg} Procurei nas pastas liberadas pela TI e não achei relatórios mais novos.`,
      { orientacao: sit.existe ? 'Pode ser parada da linha ou o extrator do SIL parado. A TI confere o extrator.' : 'A TI confere se a pasta foi movida para fora das pastas liberadas ou se a permissão de leitura mudou.' });
  }

  // 6. dados chegando
  if (s.coletor) {
    if (!s.ultima_importacao) add('Dados', 'dados', 'aviso', 'Nenhum dado chegou ainda', 'O coletor está ligado, mas ainda não leu nenhum relatório.', { orientacao: 'Veja o item da Pasta do SIL.' });
    else {
      const h = (Date.now() - Date.parse(s.ultima_importacao)) / 3600000, lim = cfg.limite_sem_dados_h ?? 3;
      if (h <= lim) add('Dados', 'dados', 'ok', 'Dados chegando', `Último dado recebido às ${quando(new Date(s.ultima_importacao))}.`);
      else add('Dados', 'dados', 'aviso', `Sem dado novo há ${Math.round(h)} h`, `Último dado recebido em ${quando(new Date(s.ultima_importacao))}.`,
        sit.emUso && sit.ok ? { correcao: { id: 'reiniciar:coletor', descricao: 'A pasta tem relatórios novos e o coletor não leu: reiniciar o coletor' } } : { orientacao: 'Veja o item da Pasta do SIL.' });
    }
  }

  // 7. equipamentos
  if (contagem) {
    if (contagem.horas > 0 && contagem.equipamentos === 0) add('Equipamentos', 'equipamentos', 'aviso', 'Equipamentos não cadastrados', `Há ${contagem.horas} horas de produção no banco, mas nenhum equipamento cadastrado nos painéis.`,
      { correcao: { id: 'cadastrar_equipamentos', descricao: 'Ler os dados do SIL e cadastrar as linhas, seções e equipamentos' } });
    else add('Equipamentos', 'equipamentos', 'ok', 'Equipamentos', contagem.equipamentos ? `${contagem.equipamentos} itens cadastrados a partir dos dados do SIL.` : 'Nenhum dado ainda; os equipamentos entram com o primeiro relatório.');
  }

  // 8. disco
  try {
    const st = fs.statfsSync(G.DEST); const livre = st.bavail * st.bsize, pct = livre / (st.blocks * st.bsize) * 100, gb = Math.round(livre / 1024 ** 3 * 10) / 10;
    let dias = 0; try { dias = new Set(fs.readdirSync(G.PASTA_BK(cfg)).filter(n => /^controle_hh-\d{8}-\d{4}\.dump$/.test(n)).map(n => n.slice(12, 20))).size; } catch { /* sem backups */ }
    if (pct >= 15) add('Disco', 'disco', 'ok', 'Espaço em disco', `${gb} GB livres (${pct.toFixed(0)}%).`);
    else add('Disco', 'disco', pct < 5 ? 'critico' : 'aviso', `Pouco espaço em disco: ${gb} GB livres (${pct.toFixed(0)}%)`, 'Com o disco cheio o banco para de gravar.',
      dias > 3 ? { correcao: { id: 'limpar_backups', descricao: `Apagar os backups mais antigos e manter os 3 últimos (hoje há ${dias} dias guardados)` }, orientacao: 'Se ainda faltar espaço, a TI aumenta o disco do servidor.' }
        : { orientacao: `A TI aumenta o disco do servidor${cfg.vm ? ' (na máquina virtual)' : ''}. Há só ${dias} dia(s) de backup guardados.` });
  } catch (e) { add('Disco', 'disco', 'aviso', 'Não consegui ler o espaço em disco', e.message); }

  // 9. backup
  const estado = ler(G.ESTADO_ARQ, {});
  const u = estado.ultimo_backup;
  const arqOk = u && fs.existsSync(path.join(G.PASTA_BK(cfg), u.arquivo));
  if (!u) add('Backup', 'backup', 'aviso', 'Nenhum backup feito ainda', 'Se o banco se perder, não há cópia para voltar.', { correcao: { id: 'backup_agora', descricao: 'Fazer um backup do banco agora' } });
  else if (!arqOk) add('Backup', 'backup', 'critico', 'O arquivo do último backup sumiu', `Esperava ${u.arquivo} na pasta de backups.`, { correcao: { id: 'backup_agora', descricao: 'Fazer um backup do banco agora' } });
  else {
    const h = (Date.now() - Date.parse(u.em)) / 3600000;
    if (h > 30) add('Backup', 'backup', 'aviso', `Último backup há ${Math.round(h)} h`, `Feito em ${quando(new Date(u.em))}. O backup diário não está saindo.`, { correcao: { id: 'backup_agora', descricao: 'Fazer um backup do banco agora' } });
    else add('Backup', 'backup', 'ok', 'Backup', `Último em ${quando(new Date(u.em))} (${Math.round(u.bytes / 1024)} KB).`);
  }

  // 10. guardião
  const ult = estado.ultima?.em;
  const minutos = ult ? (Date.now() - Date.parse(ult)) / 60000 : Infinity;
  const limiteMin = (cfg.intervalo_min || 5) * 3;
  if (minutos <= limiteMin) add('Guardião', 'guardiao', 'ok', 'Guardião', `Última conferência automática às ${quando(new Date(ult))}.`);
  else add('Guardião', 'guardiao', 'aviso', ult ? `Guardião sem rodar há ${Math.round(minutos)} min` : 'O guardião nunca rodou', 'A conferência automática a cada 5 minutos parece parada.',
    { correcao: { id: 'rodar_guardiao', descricao: 'Rodar uma conferência do guardião agora' }, orientacao: `A tarefa agendada "ControleHH-Guardiao" pode ter sido desligada. A TI confere no ${process.platform === 'win32' ? 'Agendador de Tarefas' : 'cron/systemd'}.` });

  const ordem = { critico: 0, aviso: 1, ok: 2 };
  achados.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || AREAS.indexOf(a.area) - AREAS.indexOf(b.area));
  const resumo = { critico: achados.filter(a => a.nivel === 'critico').length, aviso: achados.filter(a => a.nivel === 'aviso').length, ok: achados.filter(a => a.nivel === 'ok').length };
  return { em: iso(), em_txt: quando(new Date()), maquina: cfg.servidor || require('os').hostname(), modo: cfg.modo, vm: cfg.vm || null, resumo, achados };
}

// ---------- correções ----------
const PRIORIDADE = ['restaurar:', 'registrar_arquivos', 'reiniciar:', 'recriar_estrutura', 'trocar_pasta', 'cadastrar_equipamentos', 'limpar_backups', 'backup_agora', 'rodar_guardiao'];
const prioridade = id => PRIORIDADE.findIndex(p => id.startsWith(p));

async function esperarServicos(cfg, ms = 150000) {
  const fim = Date.now() + ms; let s;
  while (Date.now() < fim) { s = await G.estadoServicos(cfg); if (s.coletor && s.paineis && s.banco === true) return s; await new Promise(r => setTimeout(r, 5000)); }
  return s;
}

async function aplicarUma(cfg, id, achado, quem, ctx) {
  if (id.startsWith('restaurar:')) {
    const f = id.slice('restaurar:'.length); const m = ler(G.MANIF_ARQ, {})[f];
    if (!m) throw new Error('arquivo fora da lista protegida');
    const orig = path.join(G.DEST, f), copia = path.join(G.COPIAS, m.copia);
    if (G.sha(copia) !== m.sha256) throw new Error('a cópia de segurança não confere');
    fs.mkdirSync(path.dirname(orig), { recursive: true });
    if (fs.existsSync(orig)) fs.copyFileSync(orig, path.join(G.COPIAS, `${m.copia}.alterado-${iso().replace(/[:.]/g, '-')}`));
    fs.copyFileSync(copia, orig);
    if (CONFIG_IMPORTANTE.test(f)) ctx.reiniciarTudo = true;
    else if (cfg.modo === 'docker' && /^grafana\/dashboards\//.test(f)) ctx.reiniciarPaineis = true; // o Grafana copia os painéis ao ligar
    return `${f} voltou para a versão aprovada.`;
  }
  if (id === 'registrar_arquivos') { const m = await G.fotografar(cfg, quem); return `${Object.keys(m).length} arquivos registrados como versão protegida.`; }
  if (id.startsWith('reiniciar:')) {
    if (ctx.reiniciarTudo) return 'Fica para o reinício geral depois da restauração dos arquivos.';
    const svc = id.slice('reiniciar:'.length);
    if (svc === 'coletor' && ctx.pedidos.includes('trocar_pasta')) return 'Fica para a troca da pasta do SIL, que já reinicia o coletor.';
    const erro = await G.reiniciar(cfg, svc); if (erro) throw new Error(erro);
    ctx.esperar = true; return `${G.nomeSvc(svc)} ligado de novo.`;
  }
  if (id === 'recriar_estrutura') {
    const pasta = path.join(G.DEST, 'postgres', 'init');
    const arqs = fs.readdirSync(pasta).filter(n => n.endsWith('.sql')).sort();
    if (cfg.modo === 'docker') {
      for (const n of arqs) {
        const r = await compose(cfg, ['exec', '-T', 'banco', 'psql', '-U', 'hh_app', '-d', 'controle_hh', '-v', 'ON_ERROR_STOP=1', '-q', '-f', '/docker-entrypoint-initdb.d/' + n], { timeout: 300000 });
        if (!r.ok) throw new Error(`${n}: ${(r.erro || '').trim().split('\n').pop().slice(0, 200)}`);
      }
      const senha = await compose(cfg, ['exec', '-T', 'banco', 'sh', '/docker-entrypoint-initdb.d/03-senha-grafana.sh'], { timeout: 60000 });
      if (!senha.ok) throw new Error('senha do usuário de leitura: ' + (senha.erro || '').trim().slice(-200));
    } else for (const n of arqs) await sql(cfg, fs.readFileSync(path.join(pasta, n), 'utf8'), { escrever: true });
    await sql(cfg, G.SQL_TABELAS, { escrever: true });
    return `${arqs.length} scripts de criação rodados de novo; nenhuma linha de dados foi apagada.`;
  }
  if (id === 'trocar_pasta') {
    const sit = await G.situacaoPasta(cfg);
    const nova = sit.raizes.length === 1 ? sit.raizes[0] : null;
    if (!nova || nova.raiz !== achado.correcao.para) throw new Error('a situação da pasta mudou desde o diagnóstico; rode o Diagnóstico de novo');
    const estado = ler(G.ESTADO_ARQ, { reinicios: {} });
    const erro = await G.trocarPasta(cfg, estado, sit, nova, quem);
    G.gravarJson(G.ESTADO_ARQ, estado);
    if (erro) throw new Error('trocou a pasta, mas o coletor não voltou: ' + erro);
    ctx.esperar = true; return `Agora lendo de ${nova.raiz}.`;
  }
  if (id === 'cadastrar_equipamentos') {
    const r = await sql(cfg, 'SELECT * FROM hh.descobrir_equipamentos();', { escrever: true });
    const [novos, , , total] = (r[0] || []).map(Number);
    return `${novos || 0} itens novos cadastrados; ${total || 0} ativos nos painéis.`;
  }
  if (id === 'limpar_backups') { G.limparBackups(cfg, 3); return 'Backups antigos apagados; ficaram os 3 últimos dias.'; }
  if (id === 'backup_agora') {
    const b = await G.fazerBackup(cfg); if (!b.ok) throw new Error(b.erro);
    const e = ler(G.ESTADO_ARQ, { reinicios: {} }); e.ultimo_backup = { em: iso(), arquivo: path.basename(b.arquivo), bytes: b.bytes }; e.ultimo_backup_dia = new Date().toLocaleDateString('sv-SE'); G.gravarJson(G.ESTADO_ARQ, e);
    return `Backup feito: ${path.basename(b.arquivo)} (${Math.round(b.bytes / 1024)} KB).`;
  }
  if (id === 'rodar_guardiao') { ctx.rodarGuardiao = true; return 'Feita no fim, depois das outras correções.'; }
  throw new Error('correção desconhecida');
}

async function corrigir(ids, quem) {
  if (!quem || !String(quem).trim()) throw new Error('falta o nome de quem autoriza');
  quem = String(quem).trim().slice(0, 80);
  // licença suspensa: coleta e painéis estão parados de propósito; o Diagnóstico não religa nada
  if (G.ler(G.ESTADO_ARQ, {}).suspensa) throw new Error('a licença desta instalação está suspensa: a coleta e os painéis ficam parados até o fornecedor reativar. Nenhum dado foi apagado.');
  const cfg = cfgAtual();
  const antes = await diagnosticar();
  const disponiveis = new Map(antes.achados.filter(a => a.correcao).map(a => [a.correcao.id, a]));
  const pedidos = [...new Set(ids)].sort((a, b) => prioridade(a) - prioridade(b));
  const trava = path.join(G.AQUI, '.rodando');
  fs.writeFileSync(trava, String(process.pid));
  const resultados = [], ctx = { pedidos };
  try {
    for (const id of pedidos) {
      const achado = disponiveis.get(id);
      if (!achado) { resultados.push({ id, ok: true, titulo: id, mensagem: 'Já estava certo no novo diagnóstico; nada a fazer.' }); continue; }
      try { resultados.push({ id, ok: true, titulo: achado.titulo, mensagem: await aplicarUma(cfg, id, achado, quem, ctx) }); }
      catch (e) { resultados.push({ id, ok: false, titulo: achado.titulo, mensagem: e.message }); }
    }
    if (ctx.reiniciarPaineis && !ctx.reiniciarTudo) {
      const rr = await compose(cfg, ['restart', 'paineis'], { timeout: 180000 }); const erro = rr.ok ? null : (rr.erro || '').slice(-200);
      resultados.push({ id: 'reiniciar:paineis', ok: !erro, titulo: 'Recarregar os painéis', mensagem: erro || 'Painéis reiniciados com a versão aprovada.' });
      ctx.esperar = true;
    }
    if (ctx.reiniciarTudo) {
      const erro = await G.reiniciar(cfg, 'tudo');
      resultados.push({ id: 'reiniciar:tudo', ok: !erro, titulo: 'Reiniciar os serviços com a configuração aprovada', mensagem: erro || 'Serviços reiniciados.' });
      ctx.esperar = true;
    }
  } finally { fs.rmSync(trava, { force: true }); }
  if (ctx.esperar) await esperarServicos(cfg);
  if (ctx.rodarGuardiao) {
    const r = await rodar(process.execPath, [path.join(G.AQUI, 'guardiao.js'), 'verificar'], { cwd: G.AQUI, timeout: 600000 });
    const x = resultados.find(y => y.id === 'rodar_guardiao');
    Object.assign(x, r.ok ? { mensagem: 'Conferência do guardião feita agora.' } : { ok: false, mensagem: 'A conferência do guardião falhou: ' + (r.erro || '').slice(-200) });
  }
  log('correcao', { por: quem, pedidos, resultados: resultados.map(r => ({ id: r.id, ok: r.ok, mensagem: r.mensagem })) });
  try {
    await sql(cfg, G.SQL_TABELAS + '\n' + resultados.map(r => `INSERT INTO hh.saude_evento (item,nivel,mensagem,acao) VALUES ('diagnostico',${lit(r.ok ? 'ok' : 'critico')},${lit(`${r.titulo}: ${r.mensagem}`)},${lit(`corrigido pelo Diagnóstico, autorizado por ${quem}`)});`).join('\n'), { escrever: true });
  } catch (e) { log('erro_gravar_banco', { erro: e.message }); }
  const depois = await diagnosticar();
  return { em: iso(), por: quem, resultados, depois };
}

// ---------- histórico ----------
function historico(n = 25) {
  let arqs = []; try { arqs = fs.readdirSync(G.REG).filter(f => /^guardiao-\d{8}\.log$/.test(f)).sort().slice(-7); } catch { return []; }
  const itens = [];
  for (const f of arqs) for (const l of fs.readFileSync(path.join(G.REG, f), 'utf8').split('\n')) {
    if (!l) continue; let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.tipo === 'diagnostico') itens.push({ quando: j.quando, por: j.por || '', texto: `Diagnóstico: ${j.resumo.critico} problema(s), ${j.resumo.aviso} aviso(s)` });
    else if (j.tipo === 'correcao') itens.push({ quando: j.quando, por: j.por, texto: 'Correção: ' + j.resultados.map(r => `${r.ok ? '✓' : '✗'} ${r.mensagem}`).join(' · ') });
    else if (['restaurado', 'reinicio', 'pasta_trocada'].includes(j.tipo)) itens.push({ quando: j.quando, por: j.por || 'guardião', texto: j.tipo === 'restaurado' ? 'Guardião restaurou ' + j.arquivos.map(a => a.f).join(', ') : j.tipo === 'reinicio' ? `Guardião reiniciou ${G.nomeSvc(j.servico)}` : `Pasta do SIL trocada para ${j.para}` });
  }
  return itens.slice(-n).reverse().map(i => ({ ...i, quando_txt: quando(new Date(i.quando)) }));
}

// ---------- página ----------
function servir() {
  const cfg = cfgAtual();
  const porta = Number(process.env.DIAGNOSTICO_PORTA || cfg.portas?.diagnostico || 1990);
  const pagina = () => fs.readFileSync(path.join(G.AQUI, 'diagnostico.html'), 'utf8');
  let ocupado = false; const erros = [];
  const responder = (res, cod, obj, tipo = 'application/json; charset=utf-8') => {
    res.writeHead(cod, { 'content-type': tipo, 'cache-control': 'no-store', 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff' });
    res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
  };
  const corpo = req => new Promise((ok, falha) => { let t = ''; req.on('data', d => { t += d; if (t.length > 20000) { falha(new Error('pedido grande demais')); req.destroy(); } }); req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { falha(new Error('pedido inválido')); } }); });
  const srv = httpMod.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && url.pathname === '/') return responder(res, 200, pagina(), 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/api/ping') return responder(res, 200, { ok: true });
      if (req.method === 'GET' && url.pathname === '/saude') { const f = path.join(G.DEST, 'status.html'); return responder(res, fs.existsSync(f) ? 200 : 404, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 'Ainda sem conferência.', 'text/html; charset=utf-8'); }
      if (req.method === 'GET' && url.pathname === '/api/info') return responder(res, 200, { maquina: cfg.servidor || require('os').hostname(), modo: cfg.modo, vm: cfg.vm || null, senha_exigida: !!lerEnv().CONFIG_SENHA, historico: historico() });
      if (req.method !== 'POST') return responder(res, 404, { erro: 'não encontrado' });
      // pedidos só da própria página (evita que outro site dispare ações pelo navegador de alguém da TI)
      const origem = req.headers.origin; if (origem && new URL(origem).host !== req.headers.host) return responder(res, 403, { erro: 'origem não permitida' });
      if (!/application\/json/.test(req.headers['content-type'] || '')) return responder(res, 415, { erro: 'use JSON' });
      const b = await corpo(req);
      if (ocupado) return responder(res, 409, { erro: 'já há um diagnóstico ou correção em andamento; espere terminar' });
      if (url.pathname === '/api/diagnosticar') {
        if (b.permitido !== true) return responder(res, 400, { erro: 'falta a permissão para diagnosticar' });
        ocupado = true;
        try { const d = await diagnosticar(); log('diagnostico', { por: String(b.nome || '').slice(0, 80), resumo: d.resumo, problemas: d.achados.filter(a => a.nivel !== 'ok').map(a => a.id) }); return responder(res, 200, d); }
        finally { ocupado = false; }
      }
      if (url.pathname === '/api/corrigir') {
        if (b.permitido !== true || !Array.isArray(b.ids) || !b.ids.length) return responder(res, 400, { erro: 'falta a permissão ou a lista do que corrigir' });
        const senha = lerEnv().CONFIG_SENHA;
        const recentes = erros.filter(t => Date.now() - t < 600000); erros.length = 0; erros.push(...recentes);
        if (senha && recentes.length >= 5) return responder(res, 429, { erro: 'muitas senhas erradas; espere 10 minutos' });
        if (senha && b.senha !== senha) { erros.push(Date.now()); log('correcao_negada', { por: String(b.nome || '').slice(0, 80), motivo: 'senha incorreta' }); return responder(res, 401, { erro: 'senha da configuração incorreta' }); }
        if (!b.nome || !String(b.nome).trim()) return responder(res, 400, { erro: 'informe o nome de quem autoriza' });
        ocupado = true;
        try { return responder(res, 200, await corrigir(b.ids.map(String).slice(0, 50), b.nome)); } finally { ocupado = false; }
      }
      return responder(res, 404, { erro: 'não encontrado' });
    } catch (e) { log('erro', { onde: 'diagnostico', erro: e.message }); return responder(res, 500, { erro: e.message }); }
  });
  srv.requestTimeout = 900000;
  srv.listen(porta, cfg.diagnostico_endereco || '0.0.0.0', () => { log('diagnostico_servindo', { porta }); console.log(`Diagnóstico em http://${require('os').hostname()}:${porta}`); });
}

// ---------- terminal ----------
if (require.main === module) (async () => {
  const cmd = process.argv[2] || 'diagnosticar';
  if (cmd === 'servir') return servir();
  if (cmd === 'diagnosticar') {
    const d = await diagnosticar();
    for (const a of d.achados) console.log(`${a.nivel.padEnd(7)} ${a.area.padEnd(15)} ${a.titulo}: ${a.mensagem}${a.correcao ? `\n        corrigir: ${a.correcao.id}  (${a.correcao.descricao})` : ''}${a.orientacao ? `\n        TI: ${a.orientacao}` : ''}`);
    return;
  }
  if (cmd === 'corrigir') {
    const iN = process.argv.indexOf('--nome'); const nome = iN > 0 ? process.argv[iN + 1] : '';
    const ids = process.argv.slice(3).filter((v, i, a) => v !== '--nome' && a[i - 1] !== '--nome');
    if (!nome || !ids.length) throw new Error('use: corrigir ID [ID...] --nome "Nome"');
    const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
    const r = await new Promise(ok => rl.question(`Autoriza corrigir ${ids.join(', ')}? Digite SIM: `, x => { rl.close(); ok(x.trim()); }));
    if (r !== 'SIM') return console.log('Nada foi feito.');
    const c = await corrigir(ids, nome);
    for (const x of c.resultados) console.log(`${x.ok ? 'ok   ' : 'falha'} ${x.titulo}: ${x.mensagem}`);
    return;
  }
  console.log('Comandos: servir | diagnosticar | corrigir ID [ID...] --nome "Nome"'); process.exitCode = 1;
})().catch(e => { log('erro', { onde: 'diagnostico', erro: e.message }); console.error('Erro: ' + e.message); process.exitCode = 1; });

module.exports = { diagnosticar, corrigir, historico };
