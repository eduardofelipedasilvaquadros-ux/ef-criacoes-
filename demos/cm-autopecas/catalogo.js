/* Catálogo da C&M Autopeças: filtros e cartões (dados em pecas.js / banco) */
// Volta para a página inicial certa (tradicional ou animada)
if (new URLSearchParams(location.search).get('de') === 'animado') {
  document.querySelectorAll('[data-home]').forEach(a => a.href = 'animado/index.html' + (a.dataset.home || ''));
}

const ICONES = {
  'Motor': '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M8 28h6v-6h8v-5h18v5h8l6 6h4v14h-4l-6 6H22l-8-6H8z"/><path d="M26 17v-5h12v5M2 32v8M24 30h20M24 37h20"/></svg>',
  'Câmbio': '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M14 14v36M32 14v36M50 14v36M14 32h36"/><circle cx="14" cy="11" r="4"/><circle cx="32" cy="11" r="4"/><circle cx="50" cy="11" r="4"/><circle cx="14" cy="53" r="4"/><circle cx="32" cy="53" r="4"/><circle cx="50" cy="53" r="4"/></svg>',
  'Diferencial': '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor"><circle cx="32" cy="32" r="22" stroke-width="6" stroke-dasharray="5.76 5.76"/><circle cx="32" cy="32" r="16" stroke-width="2.5"/><circle cx="32" cy="32" r="6" stroke-width="2.5"/></svg>'
};
ICONES.pistao = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"><path d="M16 8h32v24l-4 4H20l-4-4z"/><path d="M16 14h32M16 19h32"/><circle cx="32" cy="27" r="4"/><path d="M29 31l-5 25h16l-5-25"/><circle cx="32" cy="52" r="5"/></svg>';
ICONES.balancim = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M6 30c8-6 18-8 26-8s18 2 26 8l-2 6c-8-5-16-6-24-6s-16 1-24 6z"/><circle cx="32" cy="27" r="6"/><path d="M10 36v10M54 36v10"/><circle cx="10" cy="49" r="3"/><circle cx="54" cy="49" r="3"/></svg>';
function iconeDa(p){ const n = sem(p.nome); if (n.includes('pist')) return ICONES.pistao; if (n.includes('balanc')) return ICONES.balancim; if (n.includes('engrenagem')) return ICONES['Diferencial']; return ICONES[p.tipo] || ICONES.Motor; }
const real = v => v ? v.toLocaleString('pt-BR', {style:'currency', currency:'BRL', maximumFractionDigits:0}) : 'Sob consulta';
const sem = s => (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Só aceita foto do próprio site ou do armazenamento do Supabase
const fotoOk = u => typeof u === 'string' && (/^fotos\/[a-z0-9-]+\.png$/.test(u) || /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/fotos-pecas\/[A-Za-z0-9_-]+\.(webp|png|jpe?g)$/.test(u));
function classeDisp(d){ d = sem(d); return d.startsWith('dispon') ? 'ok' : d.startsWith('vend') ? 'vend' : 'cons'; }

let PECAS = [];
const f = {tipo:'', marca:'', estado:'', disp:false, busca:''};

function desenhar(){
  const lista = PECAS.filter(p =>
    (!f.tipo || p.tipo === f.tipo) &&
    (!f.marca || p.marca === f.marca) &&
    (!f.estado || sem(p.estado).startsWith(sem(f.estado).slice(0,3))) &&
    (!f.disp || classeDisp(p.disponibilidade) === 'ok') &&
    (!f.busca || sem([p.nome,p.modelo,p.codigo,p.marca].join(' ')).includes(sem(f.busca)))
  );
  document.getElementById('contagem').textContent = lista.length + (lista.length === 1 ? ' peça encontrada' : ' peças encontradas');
  const grade = document.getElementById('grade');
  if (!lista.length) { grade.innerHTML = '<div class="vazio" style="grid-column:1/-1">Nenhuma peça com esses filtros. Chame no WhatsApp que a gente procura para você.</div>'; return; }
  grade.innerHTML = lista.map(p => {
    const cd = classeDisp(p.disponibilidade), nova = sem(p.estado).startsWith('nov');
    const msg = encodeURIComponent(`Olá! Tenho interesse na peça ${p.nome} que vi no site da C&M Autopeças. Qual o valor e ainda está disponível?`);
    return `<article class="peca ${cd==='vend'?'vendida':''}">
      <div class="foto">${fotoOk(p.foto) ? `<img src="${esc(p.foto)}${p.foto.startsWith('fotos/')?'?v=20261204d':''}" alt="${esc(p.nome)}" loading="lazy">${p.ilustrativa?'<span class="tag-ilustr">foto ilustrativa</span>':''}` : iconeDa(p) + '<span class="ilustr">foto em breve</span>'}
        <div class="selos"><span class="selo ${nova?'nova':''}">${nova?'Nova':'Usada'}</span><span class="selo">${esc(p.marca)}</span></div></div>
      <div class="corpo">
        <span class="disp ${cd}">${esc(p.disponibilidade)}</span>
        <h3>${esc(p.nome)}</h3>
        <span class="meta">${p.tipo==='Motor'?'Peça de motor':esc(p.tipo)} · ${esc(p.modelo)}</span>
        <span class="cod">Código ${esc(p.codigo)}</span>
        <div class="preco">${real(p.preco)} ${p.preco?'<small>à vista</small>':''}</div>
        ${cd==='vend'
          ? `<a class="btn btn-linha" style="color:var(--suave);border-color:var(--linha)" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Olá! Vi que a peça '+p.nome+' foi vendida. Vocês têm outra parecida?')}" target="_blank" rel="noopener">Procurar parecida</a>`
          : `<a class="btn btn-zap" href="https://wa.me/${WHATSAPP}?text=${msg}" target="_blank" rel="noopener">Tenho interesse</a>`}
      </div></article>`;
  }).join('');
}

document.querySelectorAll('#f-tipo .f-btn').forEach(b => b.onclick = () => {
  document.querySelectorAll('#f-tipo .f-btn').forEach(x => x.classList.toggle('on', x === b));
  f.tipo = b.dataset.v; desenhar();
});
document.getElementById('f-marca').onchange = e => { f.marca = e.target.value; desenhar(); };
document.getElementById('f-estado').onchange = e => { f.estado = e.target.value; desenhar(); };
document.getElementById('f-disp').onchange = e => { f.disp = e.target.checked; desenhar(); };
document.getElementById('busca').oninput = e => { f.busca = e.target.value.trim(); desenhar(); };

carregarPecas().then(({pecas, erro}) => {
  PECAS = pecas;
  if (erro) {
    document.getElementById('contagem').textContent = '';
    document.getElementById('grade').innerHTML = `<div class="vazio" style="grid-column:1/-1">Não conseguimos carregar o catálogo agora. Chame no <a href="https://wa.me/${WHATSAPP}" target="_blank" rel="noopener">WhatsApp</a> que a gente informa as peças disponíveis.</div>`;
    return;
  }
  desenhar();
});
