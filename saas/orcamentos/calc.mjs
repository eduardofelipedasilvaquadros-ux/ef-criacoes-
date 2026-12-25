// Cálculo e regras do app de orçamentos de serviços (sem visual).
// Sem banco, sem rede: funções puras, testáveis no Node.

export const AREAS = {
  eletrica:    { nome: 'Elétrica',        campos: ['pontos', 'quadro', 'material'] },
  pintura:     { nome: 'Pintura',         campos: ['metragem', 'demaos', 'preparacao', 'tinta'] },
  encanamento: { nome: 'Encanamento',     campos: ['pontos', 'material'] },
  obra:        { nome: 'Obra e reforma',  campos: ['etapas'] },
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// Um item: { descricao, qtd, valorUnitario, tipo: 'material' | 'mao_de_obra' }
export function totalItem(item) {
  return Math.round(num(item.qtd) * num(item.valorUnitario) * 100) / 100;
}

// Etapa de obra: { nome, itens: [...] }. Material e mão de obra separados.
export function totalEtapa(etapa) {
  const itens = etapa.itens || [];
  const material = itens.filter(i => i.tipo !== 'mao_de_obra').reduce((s, i) => s + totalItem(i), 0);
  const mao = itens.filter(i => i.tipo === 'mao_de_obra').reduce((s, i) => s + totalItem(i), 0);
  return { material: r2(material), maoDeObra: r2(mao), total: r2(material + mao) };
}

// Orçamento: { area[], itens[], etapas[], descontoReais }
export function totalOrcamento(orc) {
  const itens = orc.itens || [];
  const etapas = orc.etapas || [];
  const bruto = itens.reduce((s, i) => s + totalItem(i), 0)
    + etapas.reduce((s, e) => s + totalEtapa(e).total, 0);
  const desconto = Math.min(num(orc.descontoReais), bruto);
  return { bruto: r2(bruto), desconto: r2(desconto), total: r2(bruto - desconto) };
}

// Pintura: área de parede + teto, litros de tinta pelo rendimento (m²/L) e demãos.
export function litrosTinta({ metragem, demaos, rendimentoM2PorL = 10 }) {
  const m2 = num(metragem) * num(demaos);
  const rend = num(rendimentoM2PorL) || 10;
  return Math.ceil(m2 / rend);
}

// Versões: quando o cliente pede mudança ou o valor muda, vira nova versão e pede nova aprovação.
// historico: [{ versao, total, aprovadoEm }]
export function precisaNovaAprovacao(aprovacaoAnterior, orcNovo) {
  if (!aprovacaoAnterior) return true;
  const t = totalOrcamento(orcNovo).total;
  return t !== aprovacaoAnterior.total || orcNovo.versao !== aprovacaoAnterior.versao;
}

// Link de WhatsApp (wa.me), sem API. Número só com dígitos, com DDI 55.
export function linkWhatsapp(telefone, texto) {
  const dig = String(telefone || '').replace(/\D/g, '');
  if (dig.length < 10) return null;
  const fone = dig.startsWith('55') ? dig : '55' + dig;
  return 'https://wa.me/' + fone + '?text=' + encodeURIComponent(texto);
}

function r2(n) { return Math.round(n * 100) / 100; }
