'use strict';
// Abas e colunas que o coletor reconhece. Usado pelo coletor e pelo assistente de instalação (sem dependências).
// c: nome da coluna no SIL | k: campo | t: tipo | o: opcional | e: valores aceitos
const ABAS = {
  'Resumo': { tabela: 'resumo', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Cortes', k: 'cortes', t: 'num' },
    { c: 'Volume (garrafas)', k: 'volume', t: 'num' },
    { c: 'GLY consolidado (%)', k: 'gly_pct', t: 'num' }] },
  'Diferenças por hora': { tabela: 'producao_hora', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Data/hora', k: 'data_hora', t: 'dh' },
    { c: 'Turno', k: 'turno', t: 'txt', o: 1, e: ['A', 'B', 'C'] },
    { c: 'Dif. inspetores (%)', k: 'dif_inspetores_pct', t: 'num', o: 1 },
    { c: 'Dif. boca (%)', k: 'dif_boca_pct', t: 'num', o: 1 },
    { c: 'GLY (%)', k: 'gly_pct', t: 'num', o: 1 },
    { c: 'Spoilage (%)', k: 'spoilage_pct', t: 'num', o: 1 },
    { c: 'Bulks', k: 'bulks', t: 'num', o: 1 },
    { c: 'Volume', k: 'volume', t: 'num' }] },
  'Impactos e defeitos': { tabela: 'defeito', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Data/hora', k: 'data_hora', t: 'dh' },
    { c: 'Classificação', k: 'classificacao', t: 'txt', e: ['defeito_real', 'falso_rejeito'] },
    { c: 'Defeito', k: 'defeito', t: 'txt' },
    { c: 'Molde', k: 'molde', t: 'txt', o: 1 },
    { c: 'Seção', k: 'secao', t: 'txt', o: 1 },
    { c: 'Cavidade', k: 'cavidade', t: 'txt', o: 1 },
    { c: 'Quantidade rejeitada', k: 'qtd_rejeitada', t: 'num' },
    { c: 'Impacto (%)', k: 'impacto_pct', t: 'num', o: 1 }] },
  'Impacto por seção': { tabela: 'impacto_secao', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Seção', k: 'secao', t: 'txt', o: 1 },
    { c: 'Quantidade rejeitada', k: 'qtd_rejeitada', t: 'num' },
    { c: 'Participação (%)', k: 'participacao_pct', t: 'num', o: 1 }] },
  'Justificativas': { tabela: 'justificativa', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Data/hora', k: 'data_hora', t: 'dh' },
    { c: 'Perna', k: 'perna', t: 'txt', o: 1 },
    { c: 'Causa', k: 'causa', t: 'txt' },
    { c: 'Classificação', k: 'classificacao', t: 'txt', o: 1, e: ['defeito_real', 'falso_rejeito'] }] },
  'Paradas manuais': { tabela: 'parada_manual', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Data/hora', k: 'data_hora', t: 'dh' },
    { c: 'Perna', k: 'perna', t: 'txt', o: 1 },
    { c: 'Status', k: 'status', t: 'txt', e: ['rodando', 'parada'] }] },
  'Apontamentos': { tabela: 'apontamento', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Data/hora', k: 'data_hora', t: 'dh' },
    { c: 'Causa GLY', k: 'causa_gly', t: 'txt', o: 1 },
    { c: 'Bulks manual', k: 'bulks_manual', t: 'num', o: 1 },
    { c: 'Refugo manual (min)', k: 'refugo_manual_min', t: 'num', o: 1 }] },
  'Navios OPC': { tabela: 'parada_opc', cols: [
    { c: 'Linha', k: 'linha', t: 'txt' },
    { c: 'Início', k: 'inicio', t: 'dh' },
    { c: 'Fim', k: 'fim', t: 'dh', o: 1 },
    { c: 'Duração (min)', k: 'duracao_min', t: 'num', o: 1 },
    { c: 'Equipamento', k: 'equipamento', t: 'txt', o: 1 },
    { c: 'Causa', k: 'causa', t: 'txt', o: 1 }] },
  // Apontamento de manutenção (modelo próprio até conhecermos a exportação do SILXMaint)
  'Intervenções': { tabela: 'intervencao', cols: [
    { c: 'OS', k: 'os', t: 'txt', o: 1 },
    { c: 'Linha', k: 'linha', t: 'txt', o: 1 },
    { c: 'Equipamento', k: 'equipamento', t: 'txt', o: 1 },
    { c: 'Tipo', k: 'tipo', t: 'txt', e: ['corretiva', 'preventiva', 'preditiva', 'melhoria', 'outra'] },
    { c: 'Falha', k: 'falha', t: 'bool', o: 1 },
    { c: 'Início', k: 'inicio', t: 'dh' },
    { c: 'Fim', k: 'fim', t: 'dh' },
    { c: 'Técnicos', k: 'tecnicos', t: 'num', o: 1 },
    { c: 'Especialidade', k: 'especialidade', t: 'txt', o: 1 },
    { c: 'Descrição', k: 'descricao', t: 'txt', o: 1 }] }
};
module.exports = { ABAS };
