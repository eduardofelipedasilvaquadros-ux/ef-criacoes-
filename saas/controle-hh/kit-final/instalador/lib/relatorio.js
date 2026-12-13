'use strict';
// Relatório do que o assistente encontrou e do plano, em HTML simples (abre em qualquer navegador, sem internet).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sn = v => v ? 'sim' : 'não';
const dt = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

const CSS = `body{margin:0;font:15px/1.45 system-ui,"Segoe UI",Roboto,sans-serif;background:#f3f4f1;color:#1d2521}
header{background:#16201c;color:#eef3ef;padding:16px 26px}header h1{margin:0;font-size:19px}header p{margin:2px 0 0;color:#a9bab1;font-size:13px}
main{max-width:1060px;margin:0 auto;padding:22px 18px 60px;display:grid;gap:16px}.c{background:#fff;border:1px solid #dfe3de;border-radius:12px;padding:18px 20px}
h2{font-size:16px;margin:0 0 10px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:7px 6px;border-bottom:1px solid #e6e9e5;vertical-align:top}
th{color:#5c6862;font-weight:600;font-size:13px;width:34%}.ok{color:#1e7a3c;font-weight:600}.nao{color:#a8590b;font-weight:600}.erro{color:#b3261e;font-weight:600}
.selo{display:inline-block;padding:3px 10px;border-radius:20px;font-weight:650;font-size:13px}.s-docker,.s-nativo{background:#dff3e5;color:#14552a}.s-bloqueado{background:#fbe9e7;color:#b3261e}
ul{margin:6px 0;padding-left:20px}
.etapas{display:flex;gap:6px;list-style:none;padding:0;margin:0;flex-wrap:wrap}.etapas li{flex:1 1 120px;background:#fff;border:1px solid #dfe3de;border-radius:10px;padding:8px 10px;font-size:12.5px;color:#7a857f;margin:0}
.etapas li b{display:block;font-size:11px;letter-spacing:.04em;text-transform:uppercase}.etapas .feito{border-color:#9fd2ae;color:#14552a;background:#eef8f1}.etapas .agora{border-color:#0f6e5c;color:#0f3f35;box-shadow:0 0 0 2px #0f6e5c33;font-weight:600}
.vm{background:#eef2fb;border:1px solid #c9d4ef;border-radius:10px;padding:10px 12px;margin:8px 0;font-size:14px}
.eqs{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin-top:8px}.eq{border:1px solid #e1e5e0;border-radius:9px;padding:8px 10px;font-size:13px}.eq b{display:block;font-size:14px}.eq span{color:#5c6862}
.kpis{display:flex;gap:10px;flex-wrap:wrap}.kpi{flex:1 1 120px;background:#f3f7f4;border-radius:10px;padding:10px 12px}.kpi b{display:block;font-size:24px;color:#0f6e5c}li{margin:3px 0}.nota{color:#5c6862;font-size:13px}`;

const ETAPAS = ['Verificar servidor', 'Achar os dados', 'Testar rotas', 'Montar o plano', 'Aprovação da TI', 'Instalando', 'Equipamentos e pronto'];
// Linha de etapas no topo das telas: atual = índice (0 a 6) da etapa em andamento; 7 = tudo pronto
function etapasHtml(atual) {
  return `<ol class="etapas" aria-label="Etapas da instalação">${ETAPAS.map((e, i) => `<li class="${i < atual ? 'feito' : i === atual ? 'agora' : ''}"${i === atual ? ' aria-current="step"' : ''}><b>${i < atual ? '✓ ' : ''}Etapa ${i + 1}</b>${esc(e)}</li>`).join('')}</ol>`;
}

function vmHtml(vm) {
  if (!vm || !vm.virtual) return '';
  const ip = (vm.ip || []).map(i => `${esc(i.ip)} (${i.fixo === true ? 'fixo' : i.fixo === false ? 'DHCP, pode mudar' : 'não deu para saber'})`).join(', ');
  return `<div class="vm"><b>Máquina virtual detectada: ${esc(vm.tipo)}${vm.simulado ? ' (simulado)' : ''}.</b> Nome na rede: ${esc(vm.nome_dns)} · IP: ${ip || '—'}.
  Antes de aprovar, a TI tira um snapshot da VM; o guardião faz backup diário do banco e a VM entra no backup da TI.</div>`;
}

function relatorioHtml(a, extra = '', atual = 4) {
  const { servidor: s, procura: p, rotas: r, plano: pl } = a;
  const linhaRota = (nome, x, uso) => `<tr><th>${esc(nome)}</th><td><span class="${x.disponivel ? 'ok' : 'nao'}">${x.disponivel ? 'disponível' : 'não disponível'}</span> · ${esc(x.motivo)}${uso ? `<br><b>Uso:</b> ${esc(uso)}` : ''}</td></tr>`;
  const uso = c => c.usar === true || c.usar === 'ligado' ? (c.ritmo || 'ligado') : c.usar === 'preparado' ? 'preparado e desligado: ' + c.motivo : c.motivo || 'não usado';
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Controle de HH · Relatório do assistente</title><style>${CSS}</style></head><body>
<header><h1>Controle de HH · Assistente de instalação</h1><p>Relatório de ${esc(dt(a.quando))} no servidor ${esc(s.vm?.nome_dns || s.sistema.computador)}. Nada foi instalado até a aprovação da TI.</p></header><main>
${etapasHtml(atual)}
<section class="c"><h2>Plano</h2>${vmHtml(s.vm)}<p><span class="selo s-${esc(pl.modo)}">${pl.modo === 'docker' ? 'Instalar com Docker' : pl.modo === 'nativo' ? 'Instalar sem Docker' : 'Bloqueado'}</span> ${esc(pl.motivo_modo)}</p>
${pl.faltam.length ? `<p class="erro">O que falta:</p><ul>${pl.faltam.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
${pl.passos.length ? `<p><b>Passos, se aprovado:</b></p><ol>${pl.passos.map(f => `<li>${esc(f)}</li>`).join('')}</ol>` : ''}
<table><tr><th>Endereço dos painéis</th><td>${pl.portas.paineis ? `porta ${pl.portas.paineis}` : '—'}</td></tr><tr><th>Página de configuração</th><td>${pl.portas.coletor ? `porta ${pl.portas.coletor}` : '—'}</td></tr>
<tr><th>De onde vêm os dados</th><td><b>${esc(pl.coleta.principal)}</b></td></tr></table></section>
<section class="c"><h2>Coleta: rotas testadas</h2><table>
${linhaRota('Pasta do SIL', r.pasta, uso(pl.coleta.pasta))}${linhaRota('Banco do SIL (só leitura)', r.banco, uso(pl.coleta.banco))}
${linhaRota('Paradas por OPC UA', r.opc, uso(pl.coleta.opc))}${linhaRota('API da Vertech', r.api, pl.coleta.api.motivo)}${linhaRota('Envio manual', r.manual, 'sempre disponível')}<tr><th>Apontamento de HH</th><td>${esc(pl.coleta.apontamento_hh.encontrado ? pl.coleta.apontamento_hh.encontrado + ': ' : '')}${esc(pl.coleta.apontamento_hh.uso)}</td></tr></table>
${r.banco.detalhes?.tabelas?.length ? `<p class="nota">Tabelas do SIL que parecem ter produção por hora (só nomes, nenhum dado lido): ${r.banco.detalhes.tabelas.map(t => esc(t.nome)).join(', ')}.</p>` : ''}</section>
${pl.ti_precisa.length ? `<section class="c"><h2>O que a TI precisa fazer</h2><ul>${pl.ti_precisa.map(f => `<li>${esc(f)}</li>`).join('')}</ul></section>` : ''}
<section class="c"><h2>Relatórios encontrados</h2><table>${p.pastas.map(x => `<tr><th>${esc(x.pasta)}</th><td>${x.existe ? `${x.xlsx} planilha(s), ${x.xlsx_recentes} recente(s)${x.busca_cortada ? ' · busca parou no limite de itens' : ''}${x.subpastas_sem_acesso ? ` · ${x.subpastas_sem_acesso} subpasta(s) sem acesso` : ''}
${(x.onde || []).map(o => `<br><b>${esc(o.pasta)}</b>: ${o.relatorios} relatório(s) do SIL, ${o.apontamentos} apontamento(s) de HH, cerca de ${o.por_dia} por dia, mais novo ${esc(dt(o.mais_novo))}, ${o.pode_gravar ? 'o servidor teria permissão de gravar, mas o programa só lê' : 'só leitura'}. Abas: ${esc(o.abas.join(', '))}${o.abas_incompletas.length ? ` · incompletas: ${esc(o.abas_incompletas.join(', '))}` : ''}`).join('')}` : `<span class="nao">${esc(x.motivo)}</span>`}</td></tr>`).join('') || '<tr><td>Nenhuma pasta indicada.</td></tr>'}</table></section>
<section class="c"><h2>Servidor</h2><table>
<tr><th>Sistema</th><td>${esc(s.sistema.nome)} ${esc(s.sistema.versao)} ${esc(s.sistema.descricao)} (${esc(s.sistema.arquitetura)})</td></tr>
<tr><th>Máquina</th><td>${s.vm && s.vm.virtual ? `virtual (${esc(s.vm.tipo)})` : 'física ou não identificada'} · nome ${esc(s.vm?.nome_dns || s.sistema.computador)}</td></tr>
<tr><th>Processadores e memória</th><td>${s.cpu} núcleos · ${s.memoria_gb.total} GB (livre ${s.memoria_gb.livre} GB)</td></tr>
<tr><th>Disco da instalação</th><td>${esc(s.disco.pasta)}: ${s.disco.livre_gb ?? '?'} GB livres · pode gravar: ${sn(s.pode_escrever_na_pasta_de_instalacao)}</td></tr>
<tr><th>Conta</th><td>${esc(s.usuario)} · administrador: ${sn(s.administrador)}</td></tr>
<tr><th>Docker</th><td>${s.docker.instalado ? `instalado ${esc(s.docker.cliente || '')} · rodando: ${sn(s.docker.rodando)} · compose: ${esc(s.docker.compose || 'não')}` : 'não instalado'}${s.docker.simulado ? ' (simulado)' : ''}</td></tr>
<tr><th>Node.js / Python / psql</th><td>${esc(s.node.no_sistema || '—')} / ${esc(s.python || '—')} / ${esc(s.psql || '—')}</td></tr>
<tr><th>Drivers ODBC</th><td>${esc((s.odbc || []).join(', ') || 'nenhum')}</td></tr>
<tr><th>Firewall</th><td>${esc(s.firewall.situacao)} (só leitura; o assistente não altera)</td></tr>
<tr><th>Portas nesta máquina</th><td>${Object.entries(s.portas).map(([k, v]) => `${k}: ${v}`).join(' · ')}</td></tr>
<tr><th>Internet</th><td>${typeof s.internet === 'string' ? esc(s.internet) : `Docker Hub: ${sn(s.internet.docker_hub)} · npm: ${sn(s.internet.npm)}`}</td></tr>
<tr><th>Programas do SIL nesta máquina</th><td>${s.programas_sil.observacao ? esc(s.programas_sil.observacao) : esc([...s.programas_sil.pastas, ...s.programas_sil.processos].join(', ') || 'nenhum encontrado')}</td></tr></table></section>
<section class="c"><h2>Segurança</h2><ul>${pl.seguranca.map(f => `<li>${esc(f)}</li>`).join('')}</ul></section>
${extra}</main></body></html>`;
}

module.exports = { relatorioHtml, etapasHtml, vmHtml, esc, CSS };
