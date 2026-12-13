'use strict';
// Trava de só leitura nas pastas da fábrica (pasta de exportação do SIL).
// Depois de travar(), qualquer tentativa deste processo de criar, gravar, mover, renomear, mudar permissão ou apagar
// algo dentro dessas pastas é recusada com erro, mesmo que o sistema operacional permitisse.
// No Docker a pasta também entra montada como só leitura; esta trava cobre a instalação sem Docker.
const fs = require('fs');
const path = require('path');

const travadas = [];
let instalada = false;

const norm = p => {
  let r = path.resolve(String(p instanceof URL ? p.pathname : p));
  try { r = fs.realpathSync.native ? fs.realpathSync.native(r) : fs.realpathSync(r); } catch { /* ainda não existe: usa o caminho pedido */ }
  return process.platform === 'win32' ? r.toLowerCase() : r;
};
function dentro(p) {
  if (p == null || typeof p === 'number') return false; // descritor já aberto
  const alvo = norm(p);
  return travadas.some(t => alvo === t || alvo.startsWith(t + path.sep));
}
function recusar(op, p) {
  const e = new Error(`Bloqueado: o Controle de HH só lê a pasta do SIL (${op} em ${p})`);
  e.code = 'EHH_SO_LEITURA';
  return e;
}
// flags de abertura que gravam
const grava = f => typeof f === 'number' ? (f & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND)) !== 0
  : /[wa+]/.test(String(f || 'r'));

// funções que gravam no primeiro caminho (ou nos dois, para mover/copiar)
const UM = ['writeFile', 'appendFile', 'mkdir', 'mkdtemp', 'rm', 'rmdir', 'unlink', 'chmod', 'chown', 'lchown', 'lchmod', 'utimes', 'lutimes', 'truncate'];
const DOIS = ['rename', 'copyFile', 'link', 'symlink', 'cp'];

function instalar() {
  if (instalada) return;
  instalada = true;
  const embrulhar = (obj, nome, tipo, assinc) => {
    const orig = obj[nome];
    if (typeof orig !== 'function') return;
    obj[nome] = function (...a) {
      const caminhos = tipo === 'dois' ? [a[0], a[1]] : [a[0]];
      // em rename/copy/link só o DESTINO grava na pasta; a origem pode ser lida (copiar do SIL para o kit é permitido),
      // mas rename tira o arquivo da origem, então é bloqueado nos dois lados
      const conferir = tipo === 'dois' && nome.replace(/Sync$/, '') !== 'rename' ? [a[1]] : caminhos;
      if (tipo === 'abrir' && !grava(a[1])) return orig.apply(this, a);
      for (const c of conferir) if (dentro(c)) {
        const e = recusar(nome, c);
        if (assinc === 'cb') { const cb = a[a.length - 1]; if (typeof cb === 'function') return process.nextTick(cb, e); }
        if (assinc === 'promessa') return Promise.reject(e);
        throw e;
      }
      return orig.apply(this, a);
    };
  };
  for (const n of UM) { embrulhar(fs, n, 'um', 'cb'); embrulhar(fs, n + 'Sync', 'um'); embrulhar(fs.promises, n, 'um', 'promessa'); }
  for (const n of DOIS) { embrulhar(fs, n, 'dois', 'cb'); embrulhar(fs, n + 'Sync', 'dois'); embrulhar(fs.promises, n, 'dois', 'promessa'); }
  embrulhar(fs, 'open', 'abrir', 'cb'); embrulhar(fs, 'openSync', 'abrir'); embrulhar(fs.promises, 'open', 'abrir', 'promessa');
  const ws = fs.createWriteStream;
  fs.createWriteStream = function (p, ...r) { if (dentro(p)) throw recusar('createWriteStream', p); return ws.call(this, p, ...r); };
}

// Trava as pastas informadas (vazias são ignoradas). Pode ser chamada mais de uma vez.
function travar(...pastas) {
  for (const p of pastas.flat()) if (p && String(p).trim()) { const n = norm(p); if (!travadas.includes(n)) travadas.push(n); }
  if (travadas.length) instalar();
  return travadas.slice();
}

// Sem gravar nada: o sistema operacional permitiria a este usuário gravar na pasta?
function soLeituraNoSistema(p) {
  if (!p || !fs.existsSync(p)) return { existe: false };
  try { fs.accessSync(p, fs.constants.W_OK); return { existe: true, so_leitura: false }; } catch { return { existe: true, so_leitura: true }; }
}

module.exports = { travar, dentro, soLeituraNoSistema, travadas: () => travadas.slice() };
