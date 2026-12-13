'use strict';
// Confere o código de licença ANTES de instalar. Sem licença válida, o plano fica bloqueado.
// O kit traz licenca.json (endereço da função e chave pública do fornecedor); o código vem de quem instala.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { conferirAssinado, postar } = require('../../guardiao/licenca');
const KIT = path.resolve(__dirname, '..', '..');

async function conferirLicenca(cfg, postarFn = postar) {
  const base = (() => { try { return JSON.parse(fs.readFileSync(path.join(KIT, 'licenca.json'), 'utf8')); } catch { return null; } })();
  if (!base?.url || !base?.chave_publica) return { ok: false, motivo: 'este kit não tem a chave da licença do fornecedor (licenca.json)' };
  const codigo = String(cfg.codigo_licenca || process.env.HH_CODIGO_LICENCA || '').trim();
  const m = /^HH-([0-9a-f-]{36})-[0-9a-f]{36}$/i.exec(codigo);
  if (!m) return { ok: false, motivo: 'informe o código de licença (HH-...) que o fornecedor passou' };
  const id = m[1].toLowerCase(), lic = { url: base.url, chave_publica: base.chave_publica, codigo };
  const off = conferirAssinado((() => { try { return JSON.parse(fs.readFileSync(path.join(KIT, 'guardiao', 'licenca-offline.json'), 'utf8')); } catch { return null; } })(), base.chave_publica);
  if (off && off.instalacao === id && off.situacao === 'ativa' && Date.parse(off.valido_ate) > Date.now()) return { ok: true, como: `arquivo de licença válido até ${off.valido_ate.slice(0, 10)}`, lic };
  const nonce = crypto.randomBytes(16).toString('hex');
  try {
    const r = await postarFn(base.url, { codigo, nonce, sinal: { versao: cfg.versao || null, modo: 'instalando' } });
    if (r.status === 404) return { ok: false, motivo: 'código de licença não encontrado no fornecedor' };
    const d = conferirAssinado(r.corpo, base.chave_publica);
    if (!d || d.nonce !== nonce || d.instalacao !== id) return { ok: false, motivo: 'a resposta da licença não tem a assinatura do fornecedor' };
    if (d.situacao !== 'ativa') return { ok: false, motivo: 'licença suspensa pelo fornecedor' + (d.mensagem ? ': ' + d.mensagem : '') };
    return { ok: true, como: 'licença conferida com o fornecedor', lic };
  } catch (e) { return { ok: false, motivo: `não consegui falar com o fornecedor da licença (${e.message}). Sem internet, peça o arquivo de licença ao fornecedor.` }; }
}
module.exports = { conferirLicenca };
