'use strict';
// Etapa 2: procurar os relatórios do SIL, só nas pastas que a TI indicou.
// Não varre a rede nem o disco inteiro. Abre cada planilha só para ler os nomes das abas e o cabeçalho;
// o relatório guarda contagens e nomes de abas, nunca os dados de produção.
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { ABAS } = require('../../nodered/coletor/abas');
const { evento } = require('./registro');

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const ABAS_N = Object.fromEntries(Object.entries(ABAS).map(([n, e]) => [norm(n), { nome: n, obrig: e.cols.filter(c => !c.o).map(c => norm(c.c)) }]));
const texto = v => (v && typeof v === 'object') ? (v.richText ? v.richText.map(t => t.text).join('') : (v.text ?? v.result ?? '')) : (v ?? '');

function listar(raiz, op) {
  const achados = []; let vistos = 0; let semAcesso = 0;
  const fila = [{ p: raiz, n: 0 }];
  while (fila.length && vistos < op.max_itens) {
    const { p, n } = fila.shift();
    let itens;
    try { itens = fs.readdirSync(p, { withFileTypes: true }); } catch { semAcesso++; continue; }
    for (const it of itens) {
      if (++vistos > op.max_itens) break;
      const c = path.join(p, it.name);
      if (it.isDirectory() && !it.isSymbolicLink()) { if (n < op.profundidade) fila.push({ p: c, n: n + 1 }); continue; }
      if (!it.isFile() || !/\.xlsx$/i.test(it.name) || it.name.startsWith('~$')) continue;
      try { const st = fs.statSync(c); achados.push({ caminho: c, pasta: p, nome: it.name, bytes: st.size, alterado: st.mtime }); } catch { /* sumiu */ }
    }
  }
  return { achados, vistos, semAcesso, cortado: vistos >= op.max_itens };
}

async function reconhecer(arquivo, maxBytes) {
  if (fs.statSync(arquivo).size > maxBytes) return { erro: 'arquivo grande demais para conferir' };
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(arquivo);
  const abas = [];
  wb.eachSheet(ws => {
    const def = ABAS_N[norm(ws.name)];
    if (!def) return;
    const cab = new Set();
    for (let r = 1; r <= Math.min(6, ws.rowCount); r++) ws.getRow(r).eachCell(c => cab.add(norm(texto(c.value))));
    const faltam = def.obrig.filter(c => !cab.has(c));
    abas.push({ aba: def.nome, completa: faltam.length === 0, faltam });
  });
  return { abas };
}

function podeEscrever(p) { try { fs.accessSync(p, fs.constants.W_OK); return true; } catch { return false; } }

async function procurar(cfg) {
  const op = { profundidade: cfg.procura?.profundidade ?? 3, max_itens: cfg.procura?.max_itens ?? 20000,
    max_arquivos: cfg.procura?.max_arquivos_conferidos ?? 30, dias: cfg.procura?.dias ?? 60, max_bytes: (cfg.procura?.max_mb ?? 40) * 1048576 };
  const pastas = (cfg.pastas_procurar || []).filter(Boolean);
  evento('etapa', { etapa: 'procurar relatórios', pastas, limites: op });
  const res = { pastas: [], limites: op };
  for (const raiz of pastas) {
    const r = { pasta: raiz, existe: fs.existsSync(raiz) };
    if (!r.existe) { r.motivo = 'pasta não encontrada ou sem acesso'; res.pastas.push(r); continue; }
    const l = listar(raiz, op);
    const recentes = l.achados.filter(a => Date.now() - a.alterado.getTime() < op.dias * 86400000).sort((a, b) => b.alterado - a.alterado);
    Object.assign(r, { itens_vistos: l.vistos, subpastas_sem_acesso: l.semAcesso, busca_cortada: l.cortado, xlsx: l.achados.length, xlsx_recentes: recentes.length });
    const porPasta = {};
    for (const a of recentes.slice(0, op.max_arquivos)) {
      let rec;
      try { rec = await reconhecer(a.caminho, op.max_bytes); } catch (e) { rec = { erro: 'não abriu: ' + e.message.slice(0, 120) }; }
      const tipo = !rec.abas ? null : rec.abas.some(x => x.aba === 'Intervenções' && x.completa) ? 'apontamento_hh'
        : rec.abas.filter(x => x.aba !== 'Intervenções' && x.completa).length >= 1 ? 'relatorio_sil' : null;
      const pp = porPasta[a.pasta] ||= { pasta: a.pasta, relatorios: 0, apontamentos: 0, outros: 0, mais_novo: null, mais_antigo: null, abas: new Set(), incompletas: new Set() };
      if (tipo === 'relatorio_sil') pp.relatorios++; else if (tipo === 'apontamento_hh') pp.apontamentos++; else pp.outros++;
      if (tipo) {
        if (!pp.mais_novo || a.alterado > pp.mais_novo) pp.mais_novo = a.alterado;
        if (!pp.mais_antigo || a.alterado < pp.mais_antigo) pp.mais_antigo = a.alterado;
        rec.abas.forEach(x => (x.completa ? pp.abas : pp.incompletas).add(x.aba));
      }
    }
    r.onde = Object.values(porPasta).filter(p => p.relatorios || p.apontamentos).map(p => {
      const dias = p.mais_novo && p.mais_antigo ? Math.max(1, (p.mais_novo - p.mais_antigo) / 86400000) : 1;
      return { pasta: p.pasta, relatorios: p.relatorios, apontamentos: p.apontamentos, mais_novo: p.mais_novo, por_dia: Math.round((p.relatorios + p.apontamentos) / dias * 10) / 10,
        abas: [...p.abas], abas_incompletas: [...p.incompletas].filter(x => !p.abas.has(x)), pode_gravar: podeEscrever(p.pasta) };
    }).sort((a, b) => b.relatorios - a.relatorios || b.mais_novo - a.mais_novo);
    res.pastas.push(r);
  }
  const todos = res.pastas.flatMap(p => p.onde || []);
  // Escolha entre todas as pastas indicadas: primeiro a que recebe relatório mais recente (é onde o extrator grava agora),
  // depois a que tem mais relatórios. Pastas antigas (cópias, arquivo morto) ficam como alternativa no plano.
  const recente = p => (p.mais_novo ? new Date(p.mais_novo).getTime() : 0);
  const comRel = todos.filter(p => p.relatorios > 0).sort((a, b) => recente(b) - recente(a) || b.relatorios - a.relatorios);
  res.melhor = comRel[0] || null;
  res.alternativas = comRel.slice(1, 4).map(p => ({ pasta: p.pasta, relatorios: p.relatorios, mais_novo: p.mais_novo }));
  // duas pastas recebendo relatório nas últimas 24 h: avisa a TI em vez de escolher calado
  res.ambigua = comRel.length > 1 && recente(comRel[1]) > recente(comRel[0]) - 86400000;
  res.apontamento_hh = todos.filter(p => p.apontamentos > 0).sort((a, b) => recente(b) - recente(a))[0] || null;
  evento('procura', { pastas: res.pastas.map(p => ({ pasta: p.pasta, xlsx: p.xlsx, reconhecidas: (p.onde || []).length })), melhor: res.melhor && res.melhor.pasta, ambigua: res.ambigua });
  return res;
}

module.exports = { procurar };
