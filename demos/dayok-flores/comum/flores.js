// Ilustrações de flores em SVG (provisórias, só para as prévias)
// rosa(t): t=0 botão fechado, t=1 rosa aberta (vista de cima)
function rosa(t, o = {}) {
  const c1 = o.c1 || '#c9566f', c2 = o.c2 || '#e8909f', c3 = o.c3 || '#7a2238';
  const layers = 7;
  let s = '';
  // folhas
  const fl = Math.min(1, t * 1.4);
  [[-35, 1], [150, .9], [250, .8]].forEach(([a, k]) => {
    s += `<g transform="rotate(${a}) translate(0,${-40 - 60 * fl * k})"><path d="M0,0 C${22*k},-${30*k} ${18*k},-${70*k} 0,-${95*k} C-${18*k},-${70*k} -${22*k},-${30*k} 0,0Z" fill="#4f7a4a" opacity="${0.4 + 0.6 * fl}"/><path d="M0,0 L0,-${90*k}" stroke="#3d6139" stroke-width="1.5"/></g>`;
  });
  for (let L = layers - 1; L >= 0; L--) {
    const show = Math.max(0, Math.min(1, t * layers * 1.2 - (layers - 1 - L) * 0.9 + 1));
    if (L < layers - 1 && show <= 0) continue;
    const n = 5 + Math.floor(L / 2);
    const r = (8 + L * 13) * (0.35 + 0.65 * (L === 0 ? 1 : show)) * (0.55 + 0.45 * t);
    const w = r * (0.62 + 0.2 * t);
    const mix = L / (layers - 1);
    const col = L < 2 ? c3 : (mix > 0.6 ? c2 : c1);
    for (let i = 0; i < n; i++) {
      const a = i * 360 / n + L * 23 + t * 25;
      s += `<g transform="rotate(${a})" opacity="${L === 0 ? 1 : show}"><path d="M0,0 C${w},-${r * .25} ${w * .9},-${r} 0,-${r * 1.05} C-${w * .9},-${r} -${w},-${r * .25} 0,0Z" fill="${col}" stroke="${c3}" stroke-opacity=".25" stroke-width="1"/></g>`;
    }
  }
  s += `<circle r="${6 + 4 * t}" fill="${c3}"/>`;
  return s;
}

// flor simples (margarida / girassol / gérbera), vista de cima
function margarida(t, o = {}) {
  const pc = o.p || '#ffffff', cc = o.c || '#f2b33d', n = o.n || 16, R = o.r || 60;
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = i * 360 / n;
    const r = R * (0.15 + 0.85 * t);
    s += `<g transform="rotate(${a})"><ellipse cx="0" cy="${-r * .55}" rx="${R * .14}" ry="${r * .5}" fill="${pc}" stroke="#0002" stroke-width="1"/></g>`;
  }
  s += `<circle r="${R * .26}" fill="${cc}"/><circle r="${R * .26}" fill="url(#dots)" opacity=".35"/>`;
  return s;
}

// flor de perfil com caule (para o campo)
function florCaule(x, y, h, t, cor, tipo) {
  const top = y - h;
  let s = `<path d="M${x},${y} C${x + 8},${y - h * .4} ${x - 6},${y - h * .7} ${x},${top}" stroke="#4f7a4a" stroke-width="3" fill="none"/>`;
  s += `<path d="M${x + 2},${y - h * .45} c18,-6 28,-20 30,-30 c-14,2 -26,12 -30,30z" fill="#5d8a55"/>`;
  const k = 0.3 + 0.7 * t;
  if (tipo === 'tulipa') {
    s += `<path d="M${x - 14 * k},${top} C${x - 18 * k},${top - 30 * k} ${x - 6 * k},${top - 34 * k} ${x},${top - 22 * k} C${x + 6 * k},${top - 34 * k} ${x + 18 * k},${top - 30 * k} ${x + 14 * k},${top} C${x + 8 * k},${top + 8 * k} ${x - 8 * k},${top + 8 * k} ${x - 14 * k},${top}Z" fill="${cor}"/>`;
  } else {
    s += `<g transform="translate(${x},${top}) scale(${0.35 * k})">${margarida(t, { p: cor, c: '#5a3a1a', n: 14, r: 60 })}</g>`;
  }
  return s;
}

function svg(w, h, inner, extra = '') {
  return `<svg viewBox="${-w / 2} ${-h / 2} ${w} ${h}" xmlns="http://www.w3.org/2000/svg" ${extra}><defs><pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.2" fill="#000"/></pattern></defs>${inner}</svg>`;
}

// buquê: p (0..1) quantas flores já entraram
function buque(p) {
  const itens = [
    [0, -40, 1.0, 'rosa', '#d6456a'], [-70, -10, .8, 'marg', '#ffffff'], [70, -15, .85, 'rosa', '#f08a4b'],
    [-35, -95, .75, 'marg', '#f7c948'], [40, -100, .8, 'rosa', '#e86f9a'], [-100, -70, .6, 'rosa', '#b23a5a'],
    [105, -75, .6, 'marg', '#ffd1dc'], [0, -140, .7, 'marg', '#ffffff'], [-60, -140, .55, 'rosa', '#f2a65a'], [65, -150, .55, 'rosa', '#d6456a']
  ];
  let s = '';
  // papel
  const pap = Math.min(1, p * 1.5);
  s += `<path d="M-120,-20 L0,230 L120,-20 Z" fill="#f3e3cf" opacity="${pap}"/><path d="M-120,-20 L0,230 L-40,-30Z" fill="#e8d2b6" opacity="${pap}"/>`;
  // folhagem
  for (let i = 0; i < 9; i++) {
    const a = -80 + i * 20;
    s += `<g transform="translate(0,20) rotate(${a})" opacity="${Math.min(1, p * 2)}"><path d="M0,0 C22,-40 18,-120 0,-${150 + (i % 3) * 20} C-18,-120 -22,-40 0,0Z" fill="${i % 2 ? '#4f7a4a' : '#6b9a5e'}"/></g>`;
  }
  itens.forEach(([x, y, k, tp, c], i) => {
    const on = Math.max(0, Math.min(1, p * itens.length * 1.1 - i));
    if (on <= 0) return;
    const dy = (1 - on) * -260;
    s += `<g transform="translate(${x},${y + dy}) scale(${k * .8})" opacity="${on}">${tp === 'rosa' ? rosa(.85, { c1: c, c2: c + 'cc', c3: '#00000055' }) : margarida(1, { p: c, n: 18, r: 58 })}</g>`;
  });
  // laço
  if (p > .9) {
    const l = (p - .9) * 10;
    s += `<g transform="translate(0,120) scale(${l})"><path d="M0,0 C-40,-30 -60,10 -10,8Z M0,0 C40,-30 60,10 10,8Z" fill="#c9566f"/><path d="M-4,4 L-30,60 M4,4 L30,60" stroke="#c9566f" stroke-width="6"/><circle r="9" fill="#a83a55"/></g>`;
  }
  return s;
}

function campo(p, w = 1200, h = 500) {
  let s = '';
  const cores = ['#e86f9a', '#f7c948', '#ffffff', '#f08a4b', '#b23a5a', '#c9a3e6'];
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let row = 0; row < 4; row++) {
    const y = h / 2 - 20 - row * 55, sc = 1 - row * .18;
    for (let i = 0; i < 26; i++) {
      const x = -w / 2 + (i + rnd()) * w / 26;
      const t = Math.max(0, Math.min(1, p * 1.6 - rnd() * .6));
      s = florCaule(x, y, (90 + rnd() * 70) * sc, t, cores[Math.floor(rnd() * cores.length)], rnd() > .5 ? 'tulipa' : 'marg') + s;
    }
  }
  return s;
}
