'use strict';
// Registro (log) que a TI pode ler: uma linha JSON por evento, só acrescenta, nunca apaga.
// Senhas e tokens nunca entram: tudo que parece segredo é mascarado antes de gravar.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

let arquivo = null;
const SEGREDO = /(senha|password|pwd|token|secret|chave)/i;

function mascarar(v, chave = '') {
  if (v == null) return v;
  if (SEGREDO.test(chave)) return v === '' ? '' : '***';
  if (Array.isArray(v)) return v.map(x => mascarar(x));
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mascarar(x, k)]));
  if (typeof v === 'string') return v.replace(/((?:senha|password|pwd)\s*[=:]\s*)[^\s;,"']+/gi, '$1***');
  return v;
}

function iniciar(pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  const d = new Date();
  const dia = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  arquivo = path.join(pasta, `assistente-${dia}.log`);
  return arquivo;
}

function evento(tipo, dados = {}) {
  const linha = JSON.stringify({ quando: new Date().toISOString(), tipo, ...mascarar(dados) });
  if (arquivo) fs.appendFileSync(arquivo, linha + '\n');
  if (process.env.ASSISTENTE_VERBOSO) console.log(linha);
}

// Roda um programa sem shell (nada de concatenar texto em comando), com tempo limite,
// e registra o que foi rodado e como terminou.
function rodar(cmd, args = [], op = {}) {
  return new Promise(resolve => {
    const inicio = Date.now();
    const filho = execFile(cmd, args, { timeout: op.timeout || 15000, windowsHide: true, maxBuffer: 8 * 1024 * 1024, cwd: op.cwd, env: op.env || process.env },
      (err, stdout, stderr) => {
        const r = { ok: !err, codigo: err ? (err.code ?? 1) : 0, saida: String(stdout || ''), erro: String(stderr || (err && err.message) || '') };
        evento('comando', { cmd, args: op.ocultarArgs ? ['(omitidos)'] : args, ok: r.ok, codigo: r.codigo, ms: Date.now() - inicio, erro: r.ok ? undefined : r.erro.slice(0, 300) });
        resolve(r);
      });
    if (op.entrada != null) filho.stdin.end(op.entrada);
  });
}

module.exports = { iniciar, evento, rodar, mascarar, get arquivo() { return arquivo; } };
