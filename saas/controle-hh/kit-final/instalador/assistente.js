#!/usr/bin/env node
'use strict';
/*
 * Assistente de instalação do Controle de HH
 *   node assistente.js analisar   olha o servidor, procura os relatórios, testa as rotas e gera o relatório (não instala nada)
 *   node assistente.js tela       abre a tela de aprovação só nesta máquina (127.0.0.1); a TI revisa e aprova ali
 *   node assistente.js aplicar    instala pelo terminal, pedindo nome de quem aprova e a palavra INSTALAR
 * Opções: --config arquivo.json (padrão: assistente.json ao lado deste arquivo), --porta N (tela)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const readline = require('readline');
const registro = require('./lib/registro');
const { verificar } = require('./lib/verificar');
const { procurar } = require('./lib/procurar');
const { testarRotas } = require('./lib/rotas');
const { montarPlano } = require('./lib/plano');
const { conferirLicenca } = require('./lib/licenca');
const { aplicar } = require('./lib/aplicar');
const { relatorioHtml, etapasHtml, esc, CSS } = require('./lib/relatorio');

const args = process.argv.slice(2);
const opcao = (n, p) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : p; };
const comando = args[0] || 'tela';
const AQUI = __dirname;
const SAIDA = path.join(AQUI, 'saida');

function lerConfig() {
  const arq = path.resolve(opcao('config', path.join(AQUI, 'assistente.json')));
  if (!fs.existsSync(arq)) throw new Error(`não achei ${arq}. Copie assistente.exemplo.json para assistente.json e preencha com a TI.`);
  const c = JSON.parse(fs.readFileSync(arq, 'utf8'));
  c.portas = { paineis: [3000, 3300, 8300], coletor: [1880, 18800, 8880], diagnostico: [1990, 19900, 8990], ...(c.portas || {}) };
  c.pasta_instalacao = c.pasta_instalacao || (process.platform === 'win32' ? 'C:\\ControleHH' : '/opt/controle-hh');
  return { c, arq };
}

async function analisar(cfg, segredos) {
  const servidor = await verificar(cfg);
  const procura = await procurar(cfg);
  const rotas = await testarRotas(cfg, procura, segredos);
  const licenca = await conferirLicenca(cfg);
  const plano = montarPlano(cfg, servidor, procura, rotas, licenca);
  const a = { quando: new Date().toISOString(), servidor, procura, rotas, plano };
  fs.mkdirSync(SAIDA, { recursive: true });
  const marca = a.quando.replace(/[:.]/g, '-').slice(0, 19);
  fs.writeFileSync(path.join(SAIDA, `relatorio-${marca}.json`), JSON.stringify(a, null, 2));
  fs.writeFileSync(path.join(SAIDA, `relatorio-${marca}.html`), relatorioHtml(a));
  registro.evento('relatorio', { arquivo: `relatorio-${marca}.html`, modo: plano.modo });
  return a;
}

function resumo(a) {
  const p = a.plano;
  return [`Plano: ${p.modo === 'bloqueado' ? 'BLOQUEADO' : 'instalar ' + (p.modo === 'docker' ? 'com Docker' : 'sem Docker')}`,
    `Dados: ${p.coleta.principal}`, ...p.faltam.map(f => '  falta: ' + f), ...p.ti_precisa.map(f => '  TI: ' + f)].join('\n');
}

// ---------------- tela de aprovação ----------------
function pagina(token, estado) {
  const a = estado.analise;
  const form = !a || estado.rodando ? '' : a.plano.modo === 'bloqueado'
    ? `<section class="c"><h2>Aprovação</h2><p class="erro">Não dá para instalar enquanto faltar algo da lista acima. Ajuste e analise de novo.</p></section>`
    : estado.resultado ? resultadoHtml(estado.resultado)
    : `<section class="c"><h2>Aprovação da TI</h2><p class="nota">Só instala depois que alguém da TI revisar este plano e aprovar aqui. A aprovação fica no registro.</p>
      <form method="post" action="/aplicar?t=${token}"><table>
      <tr><th>Nome de quem aprova</th><td><input name="nome" required style="width:100%;padding:8px"></td></tr>
      <tr><th>Cargo ou área</th><td><input name="cargo" style="width:100%;padding:8px"></td></tr>
      <tr><th>Confirmação</th><td><label><input type="checkbox" name="li" value="sim" required> Revisei o plano e autorizo a instalação neste servidor.</label></td></tr>
      ${a.servidor.vm && a.servidor.vm.virtual ? `<tr><th>Snapshot da VM</th><td><label><input type="checkbox" name="snapshot" value="sim" required> Tirei um snapshot desta VM (${esc(a.servidor.vm.tipo)}) agora, antes da instalação.</label></td></tr>` : ''}
      <tr><th>Digite INSTALAR</th><td><input name="palavra" required pattern="INSTALAR" style="width:100%;padding:8px"></td></tr></table>
      <p><button style="padding:10px 18px;border:0;border-radius:8px;background:#0f6e5c;color:#fff;font-weight:600">Aprovar e instalar</button></p></form></section>`;
  const andamento = estado.passos.length ? `<section class="c"><h2>Andamento</h2><ol>${estado.passos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>${estado.erro ? `<p class="erro">Parou: ${esc(estado.erro)}</p><p class="nota">Detalhes no registro ${esc(registro.arquivo)}.</p>` : ''}${estado.rodando ? '<p class="nota">Instalando… esta página atualiza sozinha.</p><meta http-equiv="refresh" content="3">' : ''}</section>` : '';
  const analisar = `<section class="c"><h2>${a ? 'Analisar de novo' : 'Analisar o servidor'}</h2><p class="nota">Olha este servidor, procura os relatórios nas pastas do arquivo ${esc(path.basename(estado.arqConfig))} e testa as rotas. Não instala nada. As senhas abaixo ficam só na memória deste programa, nunca no registro nem em arquivo, até a instalação gravar o .env.</p>
    <form method="post" action="/analisar?t=${token}"><table>
    <tr><th>Senha do usuário só de leitura do SIL (se houver)</th><td><input type="password" name="sil_banco_senha" autocomplete="off" style="width:100%;padding:8px"></td></tr>
    <tr><th>Senha OPC UA (se houver)</th><td><input type="password" name="opc_senha" autocomplete="off" style="width:100%;padding:8px"></td></tr>
    <tr><th>Senha do administrador do PostgreSQL (só sem Docker)</th><td><input type="password" name="pg_admin_senha" autocomplete="off" style="width:100%;padding:8px"></td></tr></table>
    <p><button ${estado.rodando ? 'disabled' : ''} style="padding:10px 18px;border:0;border-radius:8px;background:#e7ebe7;font-weight:600">Analisar</button></p></form></section>`;
  if (!a) return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Controle de HH · Assistente</title><style>${CSS}</style></head><body><header><h1>Controle de HH · Assistente de instalação</h1><p>Tela local: só abre nesta máquina.</p></header><main>${etapasHtml(0)}${andamento}${analisar}</main></body></html>`;
  const atual = estado.resultado ? 7 : estado.rodando ? (estado.passos.some(p => /equipamentos|guardião/i.test(p)) ? 6 : 5) : a.plano.modo === 'bloqueado' ? 3 : 4;
  // Instalando ou instalado: andamento e resultado vêm primeiro (antes do relatório da análise)
  return estado.resultado || estado.rodando ? relatorioHtml(a, '', atual).replace(/(<ol class="etapas"[\s\S]*?<\/ol>)/, '$1' + andamento + form) : relatorioHtml(a, andamento + form + (estado.rodando ? '' : analisar), atual);
}

function resultadoHtml(r) {
  const eq = r.equipamentos || { lista: [] }, g = r.guardiao || {};
  const grupos = {};
  for (const e of eq.lista || []) (grupos[e.linha || '—'] = grupos[e.linha || '—'] || []).push(e);
  const cartoes = Object.entries(grupos).map(([linha, l]) => {
    const ln = l.find(e => e.tipo === 'Linha');
    return `<div class="eq"><b>${esc(ln ? ln.nome : 'Linha ' + linha)}</b><span>${ln && ln.gly_pct != null ? `GLY ${esc(ln.gly_pct)}% · ` : ''}${l.filter(e => e.tipo === 'Seção').length} seções · ${l.filter(e => e.tipo === 'Equipamento').length} equipamentos</span>
      <br><span>${esc(l.filter(e => e.tipo === 'Equipamento').map(e => e.nome).slice(0, 6).join(', '))}</span></div>`;
  }).join('');
  return `<section class="c"><h2>Pronto: instalado e já lendo os dados</h2><table><tr><th>Painel de demonstração (dados fictícios)</th><td>${esc(r.demo || '—')}</td></tr><tr><th>Painéis de HH, MTBF, MTTR e perdas</th><td>${esc(r.paineis)}</td></tr><tr><th>Configuração da coleta</th><td>${esc(r.configuracao)}</td></tr><tr><th>Senhas</th><td>no arquivo ${esc(r.senhas_em)} (só a conta que instalou lê)</td></tr>${r.observacao ? `<tr><th>Observação</th><td>${esc(r.observacao)}</td></tr>` : ''}</table></section>
  <section class="c"><h2>Equipamentos encontrados nos dados do SIL</h2>${eq.aviso ? `<p class="nao">${esc(eq.aviso)}</p>` : ''}
  <div class="kpis"><div class="kpi"><b>${eq.linhas || 0}</b>linhas</div><div class="kpi"><b>${eq.secoes || 0}</b>seções</div><div class="kpi"><b>${eq.equipamentos || 0}</b>equipamentos</div></div>
  <div class="eqs">${cartoes}</div><p class="nota">Cadastrados sozinhos e já ligados aos gráficos e indicadores. Os que aparecerem depois entram sozinhos; os que sumirem ficam inativos com o histórico guardado. Para revisar ou renomear: página de configuração, card Equipamentos.</p></section>
  <section class="c"><h2>Guardião</h2><table><tr><th>Agendado</th><td>${g.agendado?.ok ? `<span class="ok">sim</span> · ${esc(g.agendado.como)}` : `<span class="nao">não</span> · ${esc(g.agendado?.erro || '')}${g.agendado?.comando ? `<br>Comando para a TI: <code>${esc(g.agendado.comando)}</code>` : ''}`}</td></tr>
  <tr><th>Primeiro backup</th><td>${esc(g.primeiro_backup || '—')}</td></tr><tr><th>Primeira conferência</th><td>${(g.primeira_rodada || []).map(esc).join('<br>')}</td></tr>
  <tr><th>Situação</th><td>arquivo ${esc(g.status || '')} e painel Saúde do sistema</td></tr>
  <tr><th>Diagnóstico</th><td>${g.diagnostico?.ok ? `<span class="ok">no ar</span> · ${esc(g.diagnostico.url)}` : `<span class="nao">não subiu</span> · ${esc(g.diagnostico?.url || '')}`}<br><span class="nota">Página para a TI clicar em Diagnosticar, ver o que está errado e autorizar cada correção.</span></td></tr></table></section>`;
}

function lerCorpo(req) {
  return new Promise((res, rej) => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => res(Object.fromEntries(new URLSearchParams(d)))); req.on('error', rej); });
}

async function tela(cfg, arqConfig) {
  const token = crypto.randomBytes(16).toString('hex');
  const estado = { analise: null, passos: [], rodando: false, erro: null, resultado: null, segredos: {}, arqConfig };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const responder = (cod, html, cab = {}) => { res.writeHead(cod, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', ...cab }); res.end(html); };
    if (u.searchParams.get('t') !== token) return responder(403, 'Acesso só pelo endereço mostrado no terminal.');
    const voltar = () => responder(303, '', { location: '/?t=' + token });
    try {
      if (req.method === 'GET' && u.pathname === '/') return responder(200, pagina(token, estado));
      if (req.method === 'GET' && u.pathname === '/estado.json') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ rodando: estado.rodando, passos: estado.passos, erro: estado.erro, resultado: estado.resultado, modo: estado.analise?.plano.modo })); }
      if (req.method === 'POST' && u.pathname === '/analisar' && !estado.rodando) {
        const f = await lerCorpo(req);
        estado.segredos = Object.fromEntries(['sil_banco_senha', 'opc_senha', 'pg_admin_senha'].filter(k => f[k]).map(k => [k, f[k]]));
        estado.passos = []; estado.erro = null; estado.resultado = null;
        estado.analise = await analisar(lerConfigAtual(arqConfig, cfg), estado.segredos);
        return voltar();
      }
      if (req.method === 'POST' && u.pathname === '/aplicar' && !estado.rodando) {
        const f = await lerCorpo(req);
        if (!estado.analise) return voltar();
        if (!f.nome || f.li !== 'sim' || f.palavra !== 'INSTALAR') return responder(400, 'Faltou o nome, a confirmação ou a palavra INSTALAR. <a href="/?t=' + token + '">Voltar</a>');
        if (estado.analise.servidor.vm?.virtual && f.snapshot !== 'sim') return responder(400, 'Falta confirmar o snapshot da VM. <a href="/?t=' + token + '">Voltar</a>');
        estado.rodando = true; estado.passos = []; estado.erro = null;
        const aprov = { nome: f.nome.trim().slice(0, 120), cargo: (f.cargo || '').trim().slice(0, 120), confirmado: true, snapshot_vm: f.snapshot === 'sim' };
        aplicar(lerConfigAtual(arqConfig, cfg), estado.analise.plano, estado.analise.rotas, estado.segredos, aprov, p => estado.passos.push(p))
          .then(r => { estado.resultado = r; estado.segredos = {}; })
          .catch(e => { estado.erro = e.message; })
          .finally(() => { estado.rodando = false; });
        return voltar();
      }
      return voltar();
    } catch (e) { registro.evento('erro_tela', { erro: e.message }); return responder(500, 'Erro: ' + esc(e.message) + ' <a href="/?t=' + token + '">Voltar</a>'); }
  });
  const porta = Number(opcao('porta', 0));
  srv.listen(porta, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${srv.address().port}/?t=${token}`;
    registro.evento('tela', { porta: srv.address().port });
    console.log(`Tela do assistente (só nesta máquina): ${url}`);
    if (process.env.ASSISTENTE_URL_ARQUIVO) fs.writeFileSync(process.env.ASSISTENTE_URL_ARQUIVO, url);
  });
}

function lerConfigAtual(arq, padrao) { try { return lerConfig().c; } catch { return padrao; } }

function perguntar(q, oculto = false) {
  return new Promise(res => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) rl._writeToOutput = () => {};
    rl.question(q, r => { rl.close(); if (oculto) process.stdout.write('\n'); res(r.trim()); });
  });
}

(async () => {
  registro.iniciar(path.join(AQUI, 'registros'));
  registro.evento('inicio', { comando, versao: require('./package.json').version, plataforma: process.platform });
  const { c, arq } = lerConfig();
  if (comando === 'analisar') {
    const a = await analisar(c, {});
    console.log(resumo(a)); console.log(`Relatório: ${SAIDA}`); console.log(`Registro: ${registro.arquivo}`);
  } else if (comando === 'tela') {
    await tela(c, arq);
  } else if (comando === 'aplicar') {
    if (!process.stdin.isTTY) throw new Error('a aplicação pelo terminal precisa de alguém digitando. Use a tela: node assistente.js tela');
    const segredos = {};
    if (c.banco_sil && c.banco_sil.host) segredos.sil_banco_senha = await perguntar('Senha do usuário só de leitura do SIL (Enter se não houver): ', true);
    if (c.postgres_existente && c.postgres_existente.host) segredos.pg_admin_senha = await perguntar('Senha do administrador do PostgreSQL: ', true);
    const a = await analisar(c, segredos);
    console.log(resumo(a));
    if (a.plano.modo === 'bloqueado') { console.log('Nada foi instalado.'); process.exit(2); }
    const nome = await perguntar('Nome de quem aprova (TI): ');
    const cargo = await perguntar('Cargo ou área: ');
    const palavra = await perguntar('Para instalar, digite INSTALAR: ');
    if (!nome || palavra !== 'INSTALAR') { console.log('Nada foi instalado.'); process.exit(1); }
    const r = await aplicar(c, a.plano, a.rotas, segredos, { nome, cargo, confirmado: true }, p => console.log('· ' + p));
    console.log(`Instalado.\nPainel de demonstração: ${r.demo}\nPainéis: ${r.paineis}\nConfiguração: ${r.configuracao}\nSenhas: ${r.senhas_em}`);
  } else { console.log('Comandos: analisar | tela | aplicar'); process.exit(1); }
})().catch(e => { registro.evento('erro', { erro: e.message }); console.error('Erro: ' + e.message); process.exit(1); });
