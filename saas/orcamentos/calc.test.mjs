import assert from 'node:assert/strict';
import * as c from './calc.mjs';

assert.equal(c.totalItem({ qtd: 8, valorUnitario: 12.5 }), 100);
assert.deepEqual(c.totalEtapa({ itens: [
  { qtd: 2, valorUnitario: 50, tipo: 'material' },
  { qtd: 1, valorUnitario: 300, tipo: 'mao_de_obra' },
]}), { material: 100, maoDeObra: 300, total: 400 });
assert.deepEqual(c.totalOrcamento({ itens: [{ qtd: 1, valorUnitario: 200 }], etapas: [], descontoReais: 50 }),
  { bruto: 200, desconto: 50, total: 150 });
assert.equal(c.totalOrcamento({ itens: [{ qtd: 1, valorUnitario: 100 }], descontoReais: 999 }).total, 0);
assert.equal(c.litrosTinta({ metragem: 60, demaos: 2, rendimentoM2PorL: 10 }), 12);
assert.equal(c.precisaNovaAprovacao(null, { itens: [] }), true);
const ap = { versao: 1, total: 100 };
assert.equal(c.precisaNovaAprovacao(ap, { versao: 1, itens: [{ qtd: 1, valorUnitario: 100 }] }), false);
assert.equal(c.precisaNovaAprovacao(ap, { versao: 2, itens: [{ qtd: 1, valorUnitario: 100 }] }), true);
assert.equal(c.precisaNovaAprovacao(ap, { versao: 1, itens: [{ qtd: 1, valorUnitario: 120 }] }), true);
assert.equal(c.linkWhatsapp('(42) 99133-9702', 'oi'), 'https://wa.me/5542991339702?text=oi');
assert.equal(c.linkWhatsapp('123', 'x'), null);
console.log('calc: todos os testes passaram');
