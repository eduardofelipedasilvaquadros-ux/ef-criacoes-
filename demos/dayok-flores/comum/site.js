/* =========================================================
   Dayok Flores · script comum dos 3 sites (A, B e C)
   Mexa só no bloco DADOS abaixo.
   ========================================================= */
const DADOS = {
  whatsapp: '5542999999999',   // TROCAR pelo WhatsApp real da Dayok (55 + DDD + número)
  instagram: '',               // ex.: 'dayokflores' (sem @). Vazio = esconde o link
  endereco: 'Colônia Dona Luiza · Ponta Grossa/PR'
};

// Desenhos usados enquanto as fotos reais não estão na pasta fotos/
const DESENHO = {
  rosa: () => rosa(.9),
  rosaclara: () => rosa(.85, { c1: '#e8909f', c2: '#f6c3cb', c3: '#a8485e' }),
  laranja: () => rosa(.85, { c1: '#e48a3c', c2: '#f5b77a', c3: '#9a4a14' }),
  margarida: () => margarida(1, { p: '#ffffff', r: 110 }),
  girassol: () => margarida(1, { p: '#f7c948', c: '#5a3a1a', n: 20, r: 110 }),
  lilas: () => margarida(1, { p: '#c9a3e6', c: '#5a3a1a', n: 16, r: 110 }),
  buque: () => `<g transform="translate(0,40) scale(.55)">${buque(1)}</g>`
};

function linkWhats(msg) {
  return 'https://wa.me/' + DADOS.whatsapp + '?text=' + encodeURIComponent(msg || 'Olá! Vi o site da Dayok Flores e quero fazer um pedido.');
}

document.addEventListener('DOMContentLoaded', () => {
  // Botões de WhatsApp: <a data-whats="mensagem opcional">
  document.querySelectorAll('[data-whats]').forEach(a => {
    a.href = linkWhats(a.dataset.whats);
    a.target = '_blank'; a.rel = 'noopener';
  });
  document.querySelectorAll('[data-insta]').forEach(a => {
    if (!DADOS.instagram) a.style.display = 'none';
    else { a.href = 'https://instagram.com/' + DADOS.instagram; a.textContent = '@' + DADOS.instagram; }
  });
  document.querySelectorAll('[data-endereco]').forEach(e => e.textContent = DADOS.endereco);

  // Fotos: <div class="foto" data-foto="rosas-1" data-desenho="rosa"></div>
  // Procura ../fotos/rosas-1.jpg; se não existir, mostra o desenho.
  document.querySelectorAll('[data-foto]').forEach(box => {
    const img = new Image();
    img.alt = box.dataset.alt || '';
    img.onload = () => { box.innerHTML = ''; box.appendChild(img); box.classList.add('tem-foto'); };
    img.onerror = () => {
      const d = DESENHO[box.dataset.desenho] || DESENHO.rosa;
      box.innerHTML = svg(300, 300, d());
      box.classList.add('sem-foto');
    };
    img.src = '../fotos/' + box.dataset.foto + '.jpg';
  });

  // Revelar ao rolar
  const obs = new IntersectionObserver(itens => itens.forEach(it => {
    if (it.isIntersecting) { it.target.classList.add('visivel'); obs.unobserve(it.target); }
  }), { threshold: .12 });
  document.querySelectorAll('.revelar').forEach((el, i) => { el.style.transitionDelay = (i % 3) * .1 + 's'; obs.observe(el); });

  iniciarSequencia();
});

/* ===== Animação no scroll (sequência de quadros) =====
   Cada página define window.SEQ = { total, velocidade } antes deste arquivo.
   Para trocar pelo vídeo do Kling: ezgif video-to-jpg e colocar em frames/ */
function iniciarSequencia() {
  const secao = document.getElementById('seq');
  if (!secao) return;
  const C = Object.assign({ pasta: 'frames/', prefixo: 'ezgif-frame-', extensao: 'jpg', digitos: 3, total: 60, velocidade: 4, inverter: false, suavidade: 0.12, v: '2' }, window.SEQ || {});
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const textos = secao.querySelectorAll('[data-de]');
  const barra = document.getElementById('carregou');
  secao.style.height = (C.velocidade * 100) + 'vh';
  const pulo = (innerWidth < 700 && C.total > 80) ? 2 : 1;
  const nums = [];
  for (let n = 1; n <= C.total; n += pulo) nums.push(n);
  if (C.inverter) nums.reverse();
  const fotos = []; let ok = 0;
  const fim = () => { const c = document.getElementById('carregando'); if (c) c.classList.add('fim'); };
  nums.forEach(n => {
    const img = new Image();
    img.onload = img.onerror = () => {
      ok++; if (barra) barra.style.width = (ok / nums.length * 100) + '%';
      if (img === fotos[0] && img.naturalWidth) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; desenhar(atualP); }
      if (ok === nums.length) { fim(); desenhar(atualP); }
    };
    img.src = C.pasta + C.prefixo + String(n).padStart(C.digitos, '0') + '.' + C.extensao + '?v=' + (C.v || '1');
    fotos.push(img);
  });
  setTimeout(fim, 6000);
  function progresso() { const r = secao.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))); }
  // Movimento suavizado: o quadro mostrado "persegue" a rolagem e mistura dois quadros vizinhos
  let alvo = 0, atualP = 0, rodando = false;
  function desenhar(p) {
    const pos = p * (fotos.length - 1), i = Math.floor(pos), f = pos - i;
    const a = fotos[i], b = fotos[Math.min(i + 1, fotos.length - 1)];
    if (!a || !a.complete || !a.naturalWidth) return;
    ctx.globalAlpha = 1; ctx.drawImage(a, 0, 0, canvas.width, canvas.height);
    if (f > 0.01 && b && b.complete && b.naturalWidth) { ctx.globalAlpha = f; ctx.drawImage(b, 0, 0, canvas.width, canvas.height); ctx.globalAlpha = 1; }
  }
  function quadro() {
    atualP += (alvo - atualP) * (C.suavidade || 0.12);
    if (Math.abs(alvo - atualP) < 0.0004) atualP = alvo;
    desenhar(atualP);
    if (atualP !== alvo) requestAnimationFrame(quadro); else rodando = false;
  }
  function atualizar() {
    alvo = progresso();
    textos.forEach(t => {
      const de = parseFloat(t.dataset.de), ate = parseFloat(t.dataset.ate || 2);
      t.classList.toggle('on', alvo >= de && alvo < ate);
    });
    secao.style.setProperty('--p', alvo.toFixed(3));
    if (!rodando) { rodando = true; requestAnimationFrame(quadro); }
  }
  addEventListener('scroll', atualizar, { passive: true });
  addEventListener('resize', atualizar);
  atualizar();
}
