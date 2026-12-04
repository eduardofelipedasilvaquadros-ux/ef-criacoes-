/* =========================================================
   Painel admin · C&M Autopeças
   Segurança: quem decide o que pode é o BANCO (regras RLS).
   Esta tela só facilita; mesmo que alguém mexa nela, o banco
   recusa qualquer alteração de quem não é admin.
   ========================================================= */
(() => {
'use strict';

// Não deixa o painel abrir dentro de outro site (contra clickjacking)
if (window.top !== window.self) { document.body.textContent = ''; return; }

const C = window.CM_CONFIG || {};
const $ = s => document.querySelector(s);
const TELAS = ['config', 'login', 'senha', 'painel'];
const mostrar = t => TELAS.forEach(x => { $('#tela-' + x).hidden = x !== t; });
const DISP = ['Disponível', 'Sob consulta', 'Vendida'];
const BUCKET = 'fotos-pecas';
const INATIVIDADE_MS = 30 * 60 * 1000;

/* ---------- 1. Recusa chave secreta no site ---------- */
function chavePublica(k) {
  if (!k || typeof k !== 'string') return false;
  if (/^sb_secret_/.test(k)) return false;
  const partes = k.split('.');
  if (partes.length === 3) { // chave antiga (JWT): só a "anon" serve
    try { return JSON.parse(atob(partes[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; }
    catch (e) { return false; }
  }
  return /^sb_publishable_/.test(k);
}
const URL_OK = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(String(C.SUPABASE_URL || '').replace(/\/+$/, ''));
if (!URL_OK || !chavePublica(C.SUPABASE_CHAVE_PUBLICA)) {
  if (C.SUPABASE_CHAVE_PUBLICA && !chavePublica(C.SUPABASE_CHAVE_PUBLICA)) {
    $('#config-msg').textContent = 'A chave colocada em config.js NÃO é a pública. Tire ela do site e gere uma nova chave secreta no Supabase (a que vazou deve ser apagada).';
  }
  mostrar('config');
  return;
}
const SB_URL = C.SUPABASE_URL.replace(/\/+$/, '');

/* ---------- 2. Link de convite / recuperação de senha ---------- */
// Lê o tipo do link ANTES do Supabase limpar o endereço
const hash = new URLSearchParams(location.hash.slice(1));
let modoSenha = ['invite', 'recovery'].includes(hash.get('type'));
const erroLink = hash.get('error_description');

const sb = supabase.createClient(SB_URL, C.SUPABASE_CHAVE_PUBLICA, {
  auth: {
    storage: window.sessionStorage,   // fechou o navegador, saiu
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'implicit'
  }
});

/* ---------- Avisos ---------- */
let avisoTimer;
function aviso(texto, erro) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.toggle('erro', !!erro);
  el.hidden = false;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { el.hidden = true; }, erro ? 6000 : 2500);
}
function msgErro(error) {
  console.error(error);
  const c = error && (error.code || error.statusCode);
  if (c === '23505') return 'Já existe uma peça com esse código.';
  if (c === '23514' || c === '22P02') return 'Algum campo está fora do formato. Confira e tente de novo.';
  if (c === '42501' || c === 403 || c === '403') return 'Sem permissão. Entre de novo no painel.';
  if (error && error.status === 429) return 'Muitas tentativas. Aguarde alguns minutos.';
  return 'Não deu certo. Confira a internet e tente de novo.';
}

/* ---------- Anti-robô opcional (Cloudflare Turnstile) ---------- */
let captchaId = null;
function captchaToken() {
  if (!C.TURNSTILE_SITEKEY || !window.turnstile || captchaId === null) return undefined;
  return window.turnstile.getResponse(captchaId) || undefined;
}
function captchaReset() { if (window.turnstile && captchaId !== null) window.turnstile.reset(captchaId); }
if (C.TURNSTILE_SITEKEY) {
  window.cmCaptchaPronto = () => {
    captchaId = window.turnstile.render('#captcha', { sitekey: C.TURNSTILE_SITEKEY, language: 'pt-br' });
  };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=cmCaptchaPronto';
  s.async = true;
  document.head.appendChild(s);
}

/* ---------- Roteiro de telas ---------- */
let usuarioAtual = null;
async function roteiro(sessao) {
  const user = sessao && sessao.user;
  $('#topo-acoes').hidden = true;
  if (!user) { usuarioAtual = null; mostrar('login'); return; }
  if (modoSenha) {
    $('#senha-usuario').value = user.email || '';
    $('#senha-titulo').textContent = hash.get('type') === 'invite' ? 'Crie sua senha' : 'Nova senha';
    $('#btn-cancelar-senha').hidden = true;
    mostrar('senha');
    return;
  }
  if (usuarioAtual === user.id && !$('#tela-painel').hidden) return;
  // Confere no banco se essa conta é admin
  const { data, error } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error || !data) {
    await sb.auth.signOut();
    mostrar('login');
    $('#login-msg').textContent = 'Esta conta não tem acesso ao painel.';
    return;
  }
  usuarioAtual = user.id;
  $('#quem').textContent = user.email || '';
  $('#topo-acoes').hidden = false;
  mostrar('painel');
  carregar();
}

sb.auth.onAuthStateChange((evento, sessao) => {
  if (evento === 'PASSWORD_RECOVERY') modoSenha = true;
  if (evento === 'SIGNED_OUT') usuarioAtual = null;
  setTimeout(() => roteiro(sessao), 0); // fora do callback, como pede o Supabase
});
if (erroLink) {
  history.replaceState(null, '', location.pathname);
  setTimeout(() => { $('#login-msg').textContent = 'O link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".'; }, 0);
}

/* ---------- Entrar (com trava de tentativas) ---------- */
let falhas = 0, bloqueadoAte = 0;
$('#form-login').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#login-msg');
  const espera = Math.ceil((bloqueadoAte - Date.now()) / 1000);
  if (espera > 0) { msg.textContent = `Muitas tentativas. Aguarde ${espera} segundos.`; return; }
  const email = $('#login-email').value.trim().toLowerCase();
  const senha = $('#login-senha').value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !senha) { msg.textContent = 'Preencha e-mail e senha.'; return; }
  const btn = $('#btn-entrar');
  btn.disabled = true; msg.textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email, password: senha, options: { captchaToken: captchaToken() } });
  btn.disabled = false; captchaReset();
  if (error) {
    falhas++;
    if (falhas >= 5) bloqueadoAte = Date.now() + Math.min(15 * 60, 30 * 2 ** (falhas - 5)) * 1000;
    // Mensagem genérica: não revela se o e-mail existe
    msg.textContent = error.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos.' : 'E-mail ou senha incorretos.';
    return;
  }
  falhas = 0;
  $('#login-senha').value = '';
});

$('#btn-esqueci').addEventListener('click', async () => {
  const email = $('#login-email').value.trim().toLowerCase();
  const msg = $('#login-msg');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Digite seu e-mail acima e clique de novo.'; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + location.pathname,
    captchaToken: captchaToken()
  });
  captchaReset();
  if (error && error.status === 429) { msg.textContent = 'Muitos pedidos. Aguarde alguns minutos.'; return; }
  msg.classList.add('ok');
  msg.textContent = 'Se este e-mail tiver acesso, chega um link para criar a nova senha.';
  setTimeout(() => msg.classList.remove('ok'), 8000);
});

/* ---------- Criar / trocar senha ---------- */
$('#form-senha').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#senha-msg');
  const a = $('#senha-nova').value, b = $('#senha-repete').value;
  if (a.length < 10 || !/[A-Za-z]/.test(a) || !/\d/.test(a)) { msg.textContent = 'A senha precisa de pelo menos 10 caracteres, com letras e números.'; return; }
  if (a !== b) { msg.textContent = 'As duas senhas não são iguais.'; return; }
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) {
    console.error(error);
    msg.textContent = error.code === 'same_password' ? 'Use uma senha diferente da atual.'
      : error.code === 'weak_password' ? 'Senha fraca. Use uma mais longa e diferente.'
      : error.code === 'reauthentication_needed' ? 'Por segurança, saia e entre de novo antes de trocar a senha.'
      : 'Não consegui salvar a senha. Tente de novo.';
    return;
  }
  $('#senha-nova').value = $('#senha-repete').value = '';
  msg.textContent = '';
  modoSenha = false;
  history.replaceState(null, '', location.pathname);
  aviso('Senha salva.');
  const { data } = await sb.auth.getSession();
  usuarioAtual = null;
  roteiro(data.session);
});
$('#btn-trocar-senha').addEventListener('click', () => {
  modoSenha = true;
  $('#senha-titulo').textContent = 'Trocar senha';
  $('#btn-cancelar-senha').hidden = false;
  $('#topo-acoes').hidden = true;
  mostrar('senha');
});
$('#btn-cancelar-senha').addEventListener('click', async () => {
  modoSenha = false;
  const { data } = await sb.auth.getSession();
  usuarioAtual = null;
  roteiro(data.session);
});
$('#btn-sair').addEventListener('click', () => sb.auth.signOut());

/* ---------- Sai sozinho depois de 30 min parado ---------- */
let inatividade;
function zerarInatividade() {
  clearTimeout(inatividade);
  inatividade = setTimeout(async () => {
    if (!usuarioAtual) return;
    await sb.auth.signOut();
    $('#login-msg').textContent = 'Você saiu por ficar 30 minutos sem usar o painel.';
  }, INATIVIDADE_MS);
}
['click', 'keydown', 'touchstart', 'scroll'].forEach(e => document.addEventListener(e, zerarInatividade, { passive: true }));
zerarInatividade();

/* ---------- Peças ---------- */
let PECAS = [];
const sem = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const classeDisp = d => d === 'Disponível' ? 'ok' : d === 'Vendida' ? 'vend' : 'cons';
const RE_FOTO_BUCKET = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/fotos-pecas\/([A-Za-z0-9_-]+\.(?:webp|png|jpe?g))$/;
function urlFoto(f) {
  if (!f) return '';
  if (/^fotos\/[a-z0-9-]+\.png$/.test(f)) return '../' + f;
  return RE_FOTO_BUCKET.test(f) ? f : '';
}
const nomeNoBucket = f => { const m = RE_FOTO_BUCKET.exec(f || ''); return m ? m[1] : null; };

async function carregar() {
  const { data, error } = await sb.from('pecas')
    .select('id,codigo,nome,tipo,marca,modelo,estado,preco,disponibilidade,foto,ilustrativa,ativo,ordem')
    .order('ordem').order('codigo');
  if (error) { aviso(msgErro(error), true); return; }
  PECAS = data || [];
  desenhar();
}

function el(tag, props, filhos) {
  const e = document.createElement(tag);
  Object.entries(props || {}).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v; // nunca innerHTML com dados
    else if (k.includes('-')) e.setAttribute(k, v);
    else e[k] = v;
  });
  (filhos || []).forEach(f => f && e.appendChild(f));
  return e;
}

function desenhar() {
  const termo = sem($('#busca').value.trim());
  const lista = PECAS.filter(p => !termo || sem(p.nome + ' ' + p.codigo + ' ' + p.modelo).includes(termo));
  const visiveis = PECAS.filter(p => p.ativo).length;
  $('#resumo').textContent = `${PECAS.length} peças cadastradas, ${visiveis} aparecendo no site.`;
  const ul = $('#lista');
  ul.replaceChildren();
  lista.forEach(p => {
    const src = urlFoto(p.foto);
    const thumb = src ? el('img', { class: 'thumb', src, alt: '', loading: 'lazy' }) : el('div', { class: 'thumb vazia', text: 'sem foto' });

    const sel = el('select', { class: classeDisp(p.disponibilidade), 'aria-label': 'Disponibilidade' },
      DISP.map(d => el('option', { value: d, text: d, selected: d === p.disponibilidade })));
    sel.addEventListener('change', () => salvarCampo(p, { disponibilidade: sel.value }, sel));

    const chk = el('input', { type: 'checkbox', checked: p.ativo });
    chk.addEventListener('change', () => salvarCampo(p, { ativo: chk.checked }, chk));

    const editar = el('button', { type: 'button', class: 'btn-link', text: 'Editar' });
    editar.addEventListener('click', () => abrirForm(p));
    const excluir = el('button', { type: 'button', class: 'btn-link btn-perigo', text: 'Excluir' });
    excluir.addEventListener('click', () => excluirPeca(p));

    ul.appendChild(el('li', { class: 'item' + (p.ativo ? '' : ' oculta') }, [
      thumb,
      el('div', {}, [
        el('h3', { text: p.nome }),
        el('div', { class: 'cod', text: `Código ${p.codigo} · ${p.preco > 0 ? Number(p.preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Sob consulta'}` }),
        el('div', { class: 'controles' }, [sel, el('label', { class: 'check' }, [chk, document.createTextNode('No site')]), editar, excluir])
      ])
    ]));
  });
}
$('#busca').addEventListener('input', desenhar);

async function salvarCampo(p, mudanca, controle) {
  controle.disabled = true;
  const { data, error } = await sb.from('pecas').update(mudanca).eq('id', p.id).select('id');
  controle.disabled = false;
  if (error || !data || data.length !== 1) { aviso(error ? msgErro(error) : 'Sem permissão para alterar.', true); carregar(); return; }
  Object.assign(p, mudanca);
  desenhar();
  aviso('Salvo. Já está no site.');
}

async function excluirPeca(p) {
  if (!confirm(`Excluir de vez a peça "${p.nome}"?\n\nSe ela só foi vendida, prefira marcar "Vendida" ou desmarcar "No site".`)) return;
  const { data, error } = await sb.from('pecas').delete().eq('id', p.id).select('id');
  if (error || !data || data.length !== 1) { aviso(error ? msgErro(error) : 'Sem permissão para excluir.', true); return; }
  const arq = nomeNoBucket(p.foto);
  if (arq) await sb.storage.from(BUCKET).remove([arq]);
  aviso('Peça excluída.');
  carregar();
}

/* ---------- Foto: valida, reduz e regrava a imagem ---------- */
// Regravar no navegador tira dados escondidos (GPS do celular, etc.)
// e garante que o arquivo enviado é mesmo uma imagem.
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
async function prepararFoto(arquivo) {
  if (!TIPOS_FOTO.includes(arquivo.type)) throw new Error('Use foto JPG, PNG ou WEBP.');
  if (arquivo.size > 15 * 1024 * 1024) throw new Error('Foto grande demais (máximo 15 MB).');
  let img;
  try { img = await createImageBitmap(arquivo); } catch (e) { throw new Error('Não consegui abrir essa imagem.'); }
  const escala = Math.min(1, 1200 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * escala)), h = Math.max(1, Math.round(img.height * escala));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); // fundo preto, padrão do catálogo
  ctx.drawImage(img, 0, 0, w, h);
  img.close && img.close();
  const gerar = (tipo, q) => new Promise(r => cv.toBlob(r, tipo, q));
  let blob = await gerar('image/webp', 0.85);
  if (!blob || blob.type !== 'image/webp') blob = await gerar('image/jpeg', 0.88); // Safari antigo
  if (blob && blob.size > 2 * 1024 * 1024) blob = await gerar('image/jpeg', 0.7);
  if (!blob || blob.size > 2 * 1024 * 1024) throw new Error('Não consegui reduzir a foto. Tente outra.');
  return blob;
}

/* ---------- Formulário nova / editar ---------- */
const dlg = $('#dlg-peca');
let editando = null, fotoNova = null, previaURL = null;
function limparPrevia() { if (previaURL) URL.revokeObjectURL(previaURL); previaURL = null; }

function abrirForm(p) {
  editando = p || null; fotoNova = null; limparPrevia();
  $('#peca-titulo').textContent = p ? 'Editar peça' : 'Nova peça';
  $('#p-nome').value = p ? p.nome : '';
  $('#p-codigo').value = p ? p.codigo : '';
  $('#p-preco').value = p && p.preco > 0 ? p.preco : '';
  $('#p-tipo').value = p ? p.tipo : 'Motor';
  $('#p-marca').value = p ? p.marca : 'Scania';
  $('#p-modelo').value = p ? p.modelo : '';
  $('#p-estado').value = p ? p.estado : 'Usada';
  $('#p-disp').value = p ? p.disponibilidade : 'Disponível';
  $('#p-ordem').value = p ? p.ordem : (PECAS.reduce((m, x) => Math.max(m, x.ordem), 0) + 10);
  $('#p-ilustr').checked = p ? p.ilustrativa : false;
  $('#p-ativo').checked = p ? p.ativo : true;
  $('#p-foto').value = '';
  const src = p ? urlFoto(p.foto) : '';
  $('#p-previa').hidden = !src;
  if (src) $('#p-previa').src = src;
  $('#peca-msg').textContent = '';
  dlg.showModal();
}
$('#btn-nova').addEventListener('click', () => abrirForm(null));
$('#btn-cancelar-peca').addEventListener('click', () => { limparPrevia(); dlg.close(); });

$('#p-foto').addEventListener('change', async e => {
  const f = e.target.files[0];
  const msg = $('#peca-msg');
  fotoNova = null; msg.textContent = '';
  if (!f) return;
  try {
    fotoNova = await prepararFoto(f);
    limparPrevia();
    previaURL = URL.createObjectURL(fotoNova);
    $('#p-previa').src = previaURL;
    $('#p-previa').hidden = false;
  } catch (err) { e.target.value = ''; msg.textContent = err.message; }
});

function lerForm() {
  const v = {
    nome: $('#p-nome').value.trim().replace(/\s+/g, ' '),
    codigo: $('#p-codigo').value.trim(),
    tipo: $('#p-tipo').value,
    marca: $('#p-marca').value,
    modelo: $('#p-modelo').value.trim().replace(/\s+/g, ' '),
    estado: $('#p-estado').value,
    preco: $('#p-preco').value === '' ? 0 : Number($('#p-preco').value),
    disponibilidade: $('#p-disp').value,
    ordem: Number($('#p-ordem').value || 100),
    ilustrativa: $('#p-ilustr').checked,
    ativo: $('#p-ativo').checked
  };
  // Mesmas regras do banco, para avisar antes
  if (v.nome.length < 3 || v.nome.length > 140) throw new Error('O nome precisa ter de 3 a 140 letras.');
  if (!/^[A-Za-z0-9./-]{1,30}$/.test(v.codigo)) throw new Error('O código só pode ter letras, números, ponto, barra e traço.');
  if (!['Motor', 'Câmbio', 'Diferencial'].includes(v.tipo)) throw new Error('Tipo inválido.');
  if (!['Scania', 'Volvo', 'Mercedes-Benz'].includes(v.marca)) throw new Error('Marca inválida.');
  if (!['Nova', 'Usada'].includes(v.estado)) throw new Error('Estado inválido.');
  if (!DISP.includes(v.disponibilidade)) throw new Error('Disponibilidade inválida.');
  if (v.modelo.length > 80) throw new Error('O modelo pode ter até 80 letras.');
  if (!Number.isFinite(v.preco) || v.preco < 0 || v.preco >= 1e7) throw new Error('Preço inválido.');
  if (!Number.isInteger(v.ordem) || v.ordem < 0 || v.ordem > 100000) throw new Error('Ordem inválida.');
  return v;
}

$('#form-peca').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#peca-msg');
  let v;
  try { v = lerForm(); } catch (e) { msg.textContent = e.message; return; }
  const btn = $('#btn-salvar-peca');
  btn.disabled = true; msg.textContent = 'Salvando...';
  let enviada = null;
  try {
    if (fotoNova) {
      const ext = fotoNova.type === 'image/webp' ? 'webp' : 'jpg';
      enviada = crypto.randomUUID() + '.' + ext; // nome aleatório, nunca o nome do arquivo do usuário
      const up = await sb.storage.from(BUCKET).upload(enviada, fotoNova, { contentType: fotoNova.type, upsert: false, cacheControl: '31536000' });
      if (up.error) { enviada = null; throw up.error; }
      v.foto = sb.storage.from(BUCKET).getPublicUrl(enviada).data.publicUrl;
    }
    const q = editando
      ? sb.from('pecas').update(v).eq('id', editando.id).select('id')
      : sb.from('pecas').insert(v).select('id');
    const { data, error } = await q;
    if (error || !data || data.length !== 1) throw error || { code: '42501' };
    // Foto antiga trocada: apaga do armazenamento
    if (enviada && editando) { const antiga = nomeNoBucket(editando.foto); if (antiga) await sb.storage.from(BUCKET).remove([antiga]); }
    limparPrevia();
    dlg.close();
    aviso(editando ? 'Peça atualizada.' : 'Peça incluída no site.');
    carregar();
  } catch (err) {
    if (enviada) await sb.storage.from(BUCKET).remove([enviada]);
    msg.textContent = msgErro(err);
  } finally {
    btn.disabled = false;
  }
});

})();
