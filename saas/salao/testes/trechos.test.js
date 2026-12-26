// Teste sem tela: os trechos de um serviço e a checagem de horário livre (nucleo.js).
// Rodar com: node saas/salao/testes/trechos.test.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "nucleo.js"), "utf8");
const bloco = src.slice(src.indexOf("// TRECHOS-INICIO"), src.indexOf("// TRECHOS-FIM"));
const trechosDe = new Function(bloco + "\nreturn trechosDe;")();

// T1) serviço comum: um intervalo só, igual a hoje
assert.deepStrictEqual(trechosDe({ duracao: 45 }, 600), [[600, 645]]);
// T2) química 60 + pausa 40 + 50: dois intervalos de trabalho
const quimica = { duracao: 150, trechos: [{ min: 60 }, { pausa: 40 }, { min: 50 }] };
assert.deepStrictEqual(trechosDe(quimica, 600), [[600, 660], [700, 750]]);

// Checagem de ocupação, igual à do nucleo.js (aqui só a regra de sobreposição por trecho)
const cabe = (s, t, occ) => trechosDe(s, t, s.duracao).every(([i, f]) => !occ.some(([a, z]) => i < z && f > a));
const occQuimica = [[600, 660], [700, 750]]; // Coloração das 10:00: aplicação e finalização; pausa 11:00-11:40 livre

// T3) serviço comum igual a hoje: 9:00 de 45 min livre antes da coloração
assert.strictEqual(cabe({ duracao: 45 }, 540, occQuimica), true);
assert.strictEqual(cabe({ duracao: 45 }, 600, occQuimica), false);
// T4) escova de 40 min cabe na pausa (11:00-11:40)
assert.strictEqual(cabe({ duracao: 40 }, 660, occQuimica), true);
// T5) escova de 60 min não cabe na pausa (bate na finalização das 11:40)
assert.strictEqual(cabe({ duracao: 60 }, 660, occQuimica), false);

console.log("trechos: 5 de 5 ok");
