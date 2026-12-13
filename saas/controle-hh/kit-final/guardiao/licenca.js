'use strict';
/*
 * Licença e sinal de vida do Controle de HH.
 * A cada rodada do guardião (5 min), manda ao fornecedor só sinais de funcionamento (nenhum dado de produção)
 * e recebe a situação da licença, assinada pelo fornecedor. Só o fornecedor consegue assinar; o kit só confere.
 *   ativa      tudo funciona normalmente
 *   suspensa   coleta e painéis param e mostram um aviso; NADA é apagado; volta sozinho quando reativar
 * Sem conseguir falar com o fornecedor: aviso a partir de 3 dias, pausa com 15 dias.
 * Fábrica sem internet: o fornecedor emite um arquivo licenca-offline.json assinado, com data de validade.
 * A última mensagem enviada fica em ultimo-sinal.json, para a TI conferir o que saiu.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');

const AQUI = __dirname;
const ESTADO = path.join(AQUI, 'licenca-estado.json');
const OFFLINE = path.join(AQUI, 'licenca-offline.json');
const ULTIMO_SINAL = path.join(AQUI, 'ultimo-sinal.json');
const DIA = 86400000;
const ler = (f, p) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return p; } };
const gravar = (f, v) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); };

// confere a assinatura Ed25519 do fornecedor; devolve os dados ou null
function conferirAssinado(env, chavePublica) {
  try {
    if (!env || typeof env.dados !== 'string' || typeof env.assinatura !== 'string') return null;
    const chave = crypto.createPublicKey({ key: Buffer.from(chavePublica, 'base64'), format: 'der', type: 'spki' });
    if (!crypto.verify(null, Buffer.from(env.dados), chave, Buffer.from(env.assinatura, 'base64'))) return null;
    return JSON.parse(env.dados);
  } catch { return null; }
}

// POST JSON por HTTPS, passando pelo proxy da empresa (HTTPS_PROXY) quando houver
function postar(url, corpo, ms = 15000) {
  return new Promise((ok, falha) => {
    const u = new URL(url), dados = Buffer.from(JSON.stringify(corpo));
    const op = { method: 'POST', hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, timeout: ms,
      headers: { 'content-type': 'application/json', 'content-length': dados.length } };
    const enviar = sock => {
      const r = https.request({ ...op, ...(sock ? { socket: sock, agent: false, servername: u.hostname } : {}) }, res => {
        let b = ''; res.on('data', c => (b += c)); res.on('end', () => { try { ok({ status: res.statusCode, corpo: JSON.parse(b) }); } catch { falha(new Error(`resposta inválida (${res.statusCode})`)); } });
      });
      r.on('timeout', () => r.destroy(new Error('tempo esgotado'))); r.on('error', falha); r.end(dados);
    };
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    if (!proxy || u.protocol !== 'https:') return u.protocol === 'https:' ? enviar(null) : falha(new Error('o endereço da licença precisa ser https'));
    const p = new URL(proxy);
    const auth = p.username ? { 'proxy-authorization': 'Basic ' + Buffer.from(decodeURIComponent(p.username) + ':' + decodeURIComponent(p.password)).toString('base64') } : {};
    const c = http.request({ host: p.hostname, port: p.port || 80, method: 'CONNECT', path: `${u.hostname}:${op.port}`, headers: auth, timeout: ms });
    c.on('connect', (res, sock) => res.statusCode === 200 ? enviar(sock) : falha(new Error(`proxy recusou (${res.statusCode})`)));
    c.on('timeout', () => c.destroy(new Error('proxy: tempo esgotado'))); c.on('error', falha); c.end();
  });
}

// o sinal de vida: SÓ isto sai da fábrica (lista fechada; ver TRANSPARENCIA.md)
const NIVEIS = { ok: 0, aviso: 1, critico: 2 };
// só o nome do item conferido e a cor dele; nunca mensagem, caminho, nome de arquivo ou valor de produção
function resumoSaude(itens) {
  const r = {};
  for (const i of itens || []) {
    let k = String(i.item ?? i.id ?? '');
    if (k.startsWith('arquivo:')) k = 'arquivos';
    if (!/^(servico:(banco|coletor|paineis)|[a-z_]{2,24})$/.test(k) || !(i.nivel in NIVEIS)) continue;
    if (!(k in r) || NIVEIS[i.nivel] > NIVEIS[r[k]]) r[k] = i.nivel;
  }
  return r;
}
const inteiro = v => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
const hora = v => (v && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
// relatório de monitorados: só contagens e o estado da ligação de cada tipo de fonte; sem nomes nem valores
function limparMonitorados(m) {
  if (!m || typeof m !== 'object') return null;
  const par = o => ({ ativos: inteiro(o?.ativos), inativos: inteiro(o?.inativos) });
  const fontes = {};
  for (const f of Array.isArray(m.fontes) ? m.fontes : []) {
    if (!['pasta', 'banco', 'opc'].includes(f?.tipo)) continue;
    const a = fontes[f.tipo] || { ok: true, ultima_leitura: null, erros_seguidos: 0 };
    a.ok = a.ok && !!f.ok;
    const u = hora(f.ultima_leitura); if (u && (!a.ultima_leitura || u > a.ultima_leitura)) a.ultima_leitura = u;
    a.erros_seguidos = Math.max(a.erros_seguidos, inteiro(f.erros_seguidos));
    fontes[f.tipo] = a;
  }
  return { linhas: par(m.linhas), secoes: par(m.secoes), equipamentos: par(m.equipamentos), fontes };
}
function montarSinal(cfg, s, itens) {
  return {
    versao: cfg.versao || null,
    modo: cfg.modo || null,
    maquina_virtual: cfg.vm ? true : false,
    servicos: { banco: s?.banco ?? null, coletor: s?.coletor ?? null, paineis: s?.paineis ?? null },
    ultimo_dado_em: s?.ultima_importacao || null,
    problemas_abertos: (itens || []).filter(i => i.nivel === 'critico' || i.nivel === 'aviso').length,
    suspensa_aqui: !!(s && s.suspensa),
    saude: resumoSaude(itens),
    saude_em: hora(s?.saude_em),
    monitorados: limparMonitorados(s?.monitorados)
  };
}

// diagnóstico pedido à distância: só leitura; aqui só se guarda o resumo (nomes dos itens e cores)
function guardarDiagnostico(pedido, achados) {
  const st = ler(ESTADO, {});
  st.diagnostico_resposta = { pedido: String(pedido).slice(0, 40), em: new Date().toISOString(), saude: resumoSaude(achados) };
  st.diagnostico_pedido = null;
  gravar(ESTADO, st);
}

/*
 * Uma rodada. Devolve { situacao: 'ativa'|'suspensa'|'sem_licenca', motivo, aviso }.
 * enviar=false só calcula a situação sem contatar (usado pelo Diagnóstico).
 */
async function rodada(cfg, s, itens, { enviar = true, postarFn = postar } = {}) {
  const lic = cfg.licenca || {};
  const st = ler(ESTADO, {});
  const agora = Date.now();
  st.instalada_em ||= new Date(agora).toISOString();
  // relógio voltado para trás não ganha prazo: usa a maior hora já vista
  const efetivo = Math.max(agora, st.maior_hora_vista ? Date.parse(st.maior_hora_vista) : 0);
  if (!lic.url || !lic.codigo || !lic.chave_publica) { gravar(ESTADO, st); return { situacao: 'sem_licenca', motivo: 'instalação sem código de licença' }; }
  const instalacao = String(lic.codigo).split('-').slice(1, 6).join('-');

  if (enviar) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const sinal = montarSinal(cfg, s, itens);
    if (st.diagnostico_resposta) sinal.diagnostico = st.diagnostico_resposta;
    gravar(ULTIMO_SINAL, { enviado_em: new Date(agora).toISOString(), para: lic.url, sinal });
    try {
      const r = await postarFn(lic.url, { codigo: lic.codigo, nonce, sinal });
      const d = conferirAssinado(r.corpo, lic.chave_publica);
      if (!d) st.ultimo_erro = `resposta sem assinatura válida (${r.status})`;
      else if (d.nonce !== nonce || d.instalacao !== instalacao) st.ultimo_erro = 'resposta não é para esta instalação';
      else {
        st.ultimo_contato_ok = new Date(agora).toISOString();
        st.situacao = d.situacao === 'suspensa' ? 'suspensa' : 'ativa';
        st.mensagem = typeof d.mensagem === 'string' ? d.mensagem.slice(0, 300) : '';
        if (d.hora_servidor && Date.parse(d.hora_servidor) > efetivo) st.maior_hora_vista = d.hora_servidor;
        delete st.ultimo_erro;
        // pedido de diagnóstico vem assinado; só dispara a leitura se ainda não foi respondido
        const ped = typeof d.pedir_diagnostico === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(d.pedir_diagnostico) ? d.pedir_diagnostico : null;
        st.diagnostico_pedido = ped && ped !== st.diagnostico_resposta?.pedido ? ped : null;
      }
    } catch (e) { st.ultimo_erro = e.message; }
  }
  st.maior_hora_vista = new Date(Math.max(efetivo, st.maior_hora_vista ? Date.parse(st.maior_hora_vista) : 0)).toISOString();

  let res;
  const off = conferirAssinado(ler(OFFLINE, null), lic.chave_publica);
  const offValida = off && off.instalacao === instalacao && Date.parse(off.valido_ate) > efetivo;
  if (st.situacao === 'suspensa' && st.ultimo_contato_ok && (!offValida || Date.parse(st.ultimo_contato_ok) >= Date.parse(off.emitida_em || 0))) {
    res = { situacao: 'suspensa', motivo: st.mensagem || 'licença suspensa pelo fornecedor' };
  } else if (offValida && off.situacao === 'suspensa') {
    res = { situacao: 'suspensa', motivo: 'licença suspensa (arquivo do fornecedor)' };
  } else if (offValida) {
    res = { situacao: 'ativa', motivo: `licença por arquivo, válida até ${off.valido_ate.slice(0, 10)}` };
  } else {
    const desde = Date.parse(st.ultimo_contato_ok || st.instalada_em);
    const dias = Math.floor((Math.max(efetivo, Date.parse(st.maior_hora_vista)) - desde) / DIA);
    const pausa = cfg.licenca_dias_pausa ?? 15, aviso = cfg.licenca_dias_aviso ?? 3;
    if (dias >= pausa) res = { situacao: 'suspensa', motivo: `sem falar com o fornecedor há ${dias} dias (${st.ultimo_erro || 'sem resposta'})` };
    else res = { situacao: 'ativa', motivo: 'licença ativa', aviso: dias >= aviso ? `Sem falar com o fornecedor da licença há ${dias} dias (${st.ultimo_erro || 'sem resposta'}). Com ${pausa} dias a coleta pausa. Confira a internet ou o proxy deste computador.` : null };
  }
  if (st.diagnostico_pedido && res.situacao !== 'suspensa') res.diagnostico_pedido = st.diagnostico_pedido;
  st.ultima_situacao = res.situacao;
  gravar(ESTADO, st);
  return res;
}

module.exports = { rodada, conferirAssinado, montarSinal, resumoSaude, limparMonitorados, guardarDiagnostico, postar, ESTADO, OFFLINE, ULTIMO_SINAL };
