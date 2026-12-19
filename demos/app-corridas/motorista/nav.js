/* TR Oliveira Motorista: navegação dentro do app.
   Mapa vetorial do OpenStreetMap (MapLibre + OpenFreeMap, grátis e sem chave), rota do OSRM com os passos,
   instruções faladas em português pela voz do próprio celular e recálculo automático ao sair da rota. */
(function () {
  'use strict';
  const ML_JS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js';
  const ML_CSS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
  const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';
  const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  const FORA_M = 45, FORA_SEGUIDAS = 3, RECALC_MIN_MS = 8000, CHEGOU_M = 30;

  /* ---------- geometria (metros numa projeção local) ---------- */
  const R = 6371000, rad = d => d * Math.PI / 180, grau = r => r * 180 / Math.PI;
  function dist(a, b) { // [lng,lat]
    const dLa = rad(b[1] - a[1]), dLo = rad(b[0] - a[0]);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function rumo(a, b) {
    const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
    const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
    return (grau(Math.atan2(y, x)) + 360) % 360;
  }
  function projetar(p, a, b) { // devolve {t, d}
    const k = Math.cos(rad(p[1])) * 111320, m = 110540;
    const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * m, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * m;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx, y = ay + t * dy;
    return { t, d: Math.sqrt(x * x + y * y) };
  }
  function prepararRota(rt) {
    const c = rt.geometry.coordinates, cum = [0];
    for (let i = 1; i < c.length; i++) cum[i] = cum[i - 1] + dist(c[i - 1], c[i]);
    const passos = []; let j = 0;
    for (const s of rt.legs[0].steps) {
      const loc = s.maneuver.location; let melhor = j, md = Infinity;
      for (let i = j; i < Math.min(c.length, j + 400); i++) { const d = dist(c[i], loc); if (d < md) { md = d; melhor = i; } if (d < 1) break; }
      j = melhor; passos.push({ ...s, idx: melhor, em: cum[melhor] });
    }
    return { c, cum, passos, total: cum[cum.length - 1], dur: rt.duration };
  }
  // onde o carro está na rota: segmento, distância percorrida e distância até a linha
  function situar(rota, p, ultimo) {
    const c = rota.c; let best = { i: 0, t: 0, d: Infinity };
    const ini = Math.max(0, ultimo - 8), fim = Math.min(c.length - 1, ultimo + 120);
    for (let i = ini; i < fim; i++) { const r = projetar(p, c[i], c[i + 1]); if (r.d < best.d) best = { i, t: r.t, d: r.d }; }
    if (best.d > 120) for (let i = 0; i < c.length - 1; i++) { const r = projetar(p, c[i], c[i + 1]); if (r.d < best.d) best = { i, t: r.t, d: r.d }; }
    const seg = rota.cum[best.i + 1] - rota.cum[best.i];
    return { i: best.i, fora: best.d, andado: rota.cum[best.i] + best.t * seg, rumo: rumo(c[best.i], c[Math.min(c.length - 1, best.i + 1)]) };
  }

  /* ---------- textos em português ---------- */
  const LADO = { left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita', 'sharp left': 'acentuadamente à esquerda', 'sharp right': 'acentuadamente à direita' };
  const ORD = ['', 'primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava'];
  function instrucao(s, ultimo) {
    const m = s.maneuver, mod = m.modifier || '', lado = LADO[mod] || '', nome = (s.name || '').trim();
    const na = nome ? (/^(rua|avenida|av\.|alameda|travessa|estrada|rodovia|praça)/i.test(nome) ? ' na ' + nome : ' em ' + nome) : '';
    const pela = nome ? ' pela ' + nome : '';
    switch (m.type) {
      case 'depart': return 'Siga' + (pela || ' em frente');
      case 'arrive': return ultimo ? 'Você chegou ao destino' : 'Você chegou ao ponto da parada';
      case 'roundabout': case 'rotary': case 'roundabout turn': case 'exit roundabout': case 'exit rotary':
        return m.exit ? `Na rotatória, pegue a ${ORD[m.exit] || m.exit + 'ª'} saída${pela && m.type.startsWith('exit') ? '' : (nome ? ' para a ' + nome : '')}` : 'Entre na rotatória';
      case 'fork': return `Na bifurcação, mantenha-se ${mod.includes('left') ? 'à esquerda' : 'à direita'}${pela}`;
      case 'merge': return 'Entre' + (pela || ' na via');
      case 'on ramp': return `Pegue o acesso ${lado || ''}`.trim() + pela;
      case 'off ramp': return `Pegue a saída ${lado || ''}`.trim() + pela;
      case 'end of road': return `No fim da rua, vire ${mod.includes('left') ? 'à esquerda' : 'à direita'}${na}`;
      case 'continue': case 'new name': case 'notification':
        if (mod === 'uturn') return 'Faça o retorno' + pela;
        if (lado && !mod.startsWith('slight')) return 'Vire ' + lado + na;
        return 'Continue' + (pela || ' em frente');
      default:
        if (mod === 'uturn') return 'Faça o retorno' + pela;
        if (mod === 'straight') return 'Siga em frente' + pela;
        return lado ? 'Vire ' + lado + na : 'Continue' + pela;
    }
  }
  const textoPasso = (s, ultimo) => ultimo && s.maneuver.type === 'arrive' && N && N.op.chegada ? N.op.chegada : instrucao(s, ultimo);
  function seta(s) {
    if (!s) return 0; const m = s.maneuver, mod = m.modifier || 'straight';
    if (m.type === 'arrive') return 'fim';
    if (/roundabout|rotary/.test(m.type)) return 'rot';
    return { straight: 0, 'slight right': 40, right: 90, 'sharp right': 135, uturn: 180, 'sharp left': -135, left: -90, 'slight left': -40 }[mod] || 0;
  }
  const fmtDist = m => m >= 1000 ? (m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km' : (m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10)) + ' m';
  const falaDist = m => m >= 1000 ? `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} quilômetros` : `${m >= 100 ? Math.round(m / 50) * 50 : Math.round(m / 10) * 10} metros`;

  /* ---------- voz do celular ---------- */
  // No iPhone a voz só sai se a primeira fala acontecer dentro de um toque, e o som obedece à chave de silêncio.
  // Por isso: um áudio mudo tocado no toque (põe o celular em modo de reprodução), a primeira fala no próprio toque,
  // e um aviso na tela se a fala não começar.
  const SILENCIO = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let voz = null, mudo = localStorage.getItem('tr-nav-mudo') === '1', silEl = null, falouAlgumaVez = false;
  const temVoz = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  function escolherVoz() { try { const v = speechSynthesis.getVoices(); voz = v.find(x => /pt[-_]BR/i.test(x.lang)) || v.find(x => /^pt/i.test(x.lang)) || voz; } catch (e) {} }
  function destravar() { // dentro de um toque
    try { if (!silEl) { silEl = new Audio(SILENCIO); silEl.setAttribute('playsinline', ''); } const p = silEl.play(); if (p) p.catch(() => {}); } catch (e) {}
    try { if (window.TR && TR.destravarSom) TR.destravarSom(true); } catch (e) {}
    try { if (temVoz && speechSynthesis.paused) speechSynthesis.resume(); } catch (e) {}
  }
  function enunciado(t, aoComecar) {
    const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; if (!voz) escolherVoz(); if (voz) u.voice = voz; u.rate = 1.02; u.volume = 1;
    u.onstart = () => { falouAlgumaVez = true; if (aoComecar) aoComecar(); };
    return u;
  }
  function falar(t, urgente) {
    if (mudo || !temVoz) return;
    try {
      if (urgente && (speechSynthesis.speaking || speechSynthesis.pending)) { speechSynthesis.cancel(); setTimeout(() => { try { speechSynthesis.speak(enunciado(t)); } catch (e) {} }, 120); }
      else speechSynthesis.speak(enunciado(t));
    } catch (e) {}
  }
  // fala na hora (no toque) e avisa se não sair som
  function testarVoz(frase, aoFalhar) {
    if (!temVoz) { if (aoFalhar) aoFalhar('Este celular não tem voz para ler as instruções. As instruções continuam na tela.'); return; }
    let ok = false;
    try { speechSynthesis.speak(enunciado(frase, () => { ok = true; })); } catch (e) {}
    setTimeout(() => { if (!ok && aoFalhar) aoFalhar(IPHONE ? 'A voz não tocou. Tire o iPhone do modo silencioso (chave na lateral), suba o volume e toque em Testar som.' : 'A voz não tocou. Suba o volume e toque em Testar som.'); }, 2500);
  }
  if (temVoz) { escolherVoz(); try { speechSynthesis.addEventListener('voiceschanged', escolherVoz); } catch (e) { try { speechSynthesis.onvoiceschanged = escolherVoz; } catch (e2) {} } }

  /* ---------- carregar o MapLibre só quando precisar ---------- */
  const temWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } };
  function carregarJS(src, css) {
    if (css && !document.querySelector(`link[href="${css}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = css; document.head.appendChild(l); }
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Não deu para abrir o mapa. Confira a internet.')); document.head.appendChild(s); });
  }
  let carregando = null;
  function carregarML() {
    if (window.maplibregl) return Promise.resolve();
    if (carregando) return carregando;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = ML_CSS; document.head.appendChild(css);
    carregando = new Promise((ok, no) => { const s = document.createElement('script'); s.src = ML_JS; s.onload = ok; s.onerror = () => { carregando = null; no(new Error('Não deu para abrir o mapa. Confira a internet.')); }; document.head.appendChild(s); });
    return carregando;
  }

  const CSS = `
#trnav{position:fixed;inset:0;z-index:3000;background:#e9e6df;display:flex;flex-direction:column;font-family:Figtree,system-ui,sans-serif}
#trnav .nm{position:absolute;inset:0;z-index:0}
#trnav .topo,#trnav .depois,#trnav .base,#trnav .centro,#trnav .msg{z-index:1100}#trnav .cx{z-index:1200!important}
#trnav .topo{position:absolute;left:10px;right:10px;top:calc(10px + env(safe-area-inset-top));background:#5A0D10;color:#fff;border-radius:18px;padding:12px 14px;display:flex;gap:12px;align-items:center;box-shadow:0 6px 20px #0004}
#trnav .seta{width:54px;height:54px;flex:none;display:flex;align-items:center;justify-content:center;font-size:30px}
#trnav .seta svg{width:46px;height:46px;transition:transform .3s}
#trnav .dist{font-size:30px;font-weight:800;line-height:1}
#trnav .instr{font-size:17px;font-weight:600;line-height:1.25;margin-top:3px}
#trnav .depois{position:absolute;left:24px;top:calc(100px + env(safe-area-inset-top));background:#3d0709;color:#fff;border-radius:0 0 12px 12px;padding:6px 12px;font-size:14px;font-weight:600}
#trnav .base{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:20px 20px 0 0;padding:12px 14px calc(12px + env(safe-area-inset-bottom));box-shadow:0 -6px 20px #0002}
#trnav .info{display:flex;align-items:baseline;gap:10px;margin-bottom:10px}
#trnav .info b{font-size:24px;font-weight:800;color:#1d8a4e}
#trnav .info span{color:#555;font-size:15px}
#trnav .bts{display:flex;gap:8px}
#trnav .bts button{flex:1;padding:0 4px;min-height:48px;border-radius:14px;border:1px solid #ddd;background:#f6f6f6;font:600 15px Figtree,system-ui,sans-serif;color:#222}
#trnav .bts .sair{background:#fdeaea;border-color:#f3c1c1;color:#8E1B1F}
#trnav .centro{position:absolute;right:12px;bottom:150px;min-height:44px;padding:0 14px;border-radius:22px;border:0;background:#fff;box-shadow:0 3px 12px #0003;font:700 15px Figtree,system-ui,sans-serif;color:#5A0D10}
#trnav .msg{position:absolute;left:12px;right:12px;bottom:150px;background:#222;color:#fff;border-radius:12px;padding:10px 12px;font-size:15px}
#trnav .carro{width:44px;height:44px}
#trnav .cx{position:absolute;inset:0;background:#0007;display:flex;align-items:flex-end;z-index:5}
#trnav .cx>div{background:#fff;width:100%;border-radius:20px 20px 0 0;padding:18px 16px calc(16px + env(safe-area-inset-bottom))}
#trnav .cx>div{color:#222}#trnav .cx h3{margin:0 0 8px;font-size:19px;color:#222}#trnav .cx p{margin:0 0 14px;color:#444;font-size:15px;line-height:1.4}
#trnav .cx .bts .ok{background:#5A0D10;color:#fff;border-color:#5A0D10}
#trnav [hidden]{display:none!important}
#trnav .trcar{width:44px;height:44px;transition:transform .5s}
#trnav .pin.dest{width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#8E1B1F;border:3px solid #fff;box-shadow:0 2px 6px #0005}
#trnav .leaflet-container{background:#e9e6df}`;
  const SETA = '<svg viewBox="0 0 48 48"><path d="M24 4 38 20h-9v22h-10V20h-9z" fill="#fff"/></svg>';
  const CARRO = '<svg class="carro" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="#fff" opacity=".9"/><path d="M22 6 34 36 22 29 10 36z" fill="#8E1B1F" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';

  /* ---------- mapas: 3D (MapLibre) ou plano (Leaflet) para celular sem WebGL ---------- */
  function mapa3D(div, centro, fim, aoArrastar) {
    const m = new maplibregl.Map({ container: div, style: ESTILO, center: centro, zoom: 16, pitch: 60, bearing: 0, attributionControl: { compact: true }, maxPitch: 70 });
    let pronto = false, pendente = null;
    m.on('dragstart', aoArrastar);
    m.on('rotatestart', e => { if (e.originalEvent) aoArrastar(); });
    const carro = new maplibregl.Marker({ element: el(CARRO), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(centro);
    new maplibregl.Marker({ color: '#8E1B1F' }).setLngLat(fim).addTo(m);
    const linha = c => m.getSource('rota').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: c } });
    m.on('load', () => {
      m.addSource('rota', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } } });
      m.addLayer({ id: 'rota-borda', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3d0709', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 18, 18] } });
      m.addLayer({ id: 'rota', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d4272d', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 18, 13] } });
      pronto = true; if (pendente) linha(pendente);
    });
    return {
      tipo: '3d',
      rota: c => { if (pronto) linha(c); else pendente = c; },
      carro: (p, r) => carro.setLngLat(p).setRotation(r || 0).addTo(m),
      camera: (p, r, rapido) => m.easeTo({ center: p, bearing: r || 0, pitch: 60, zoom: 17, padding: { top: 120, bottom: 220 }, duration: rapido ? 600 : 950, easing: x => x }),
      remover: () => m.remove(),
    };
  }
  function mapa2D(div, centro, fim, aoArrastar) {
    const ll = p => [p[1], p[0]];
    const m = L.map(div, { zoomControl: false, attributionControl: true }).setView(ll(centro), 16);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
    m.on('dragstart', aoArrastar);
    const borda = L.polyline([], { color: '#3d0709', weight: 11, opacity: .9 }).addTo(m), linha = L.polyline([], { color: '#d4272d', weight: 7 }).addTo(m);
    L.marker(ll(fim), { icon: L.divIcon({ className: '', html: '<div class="pin dest"></div>', iconSize: [34, 34], iconAnchor: [15, 30] }) }).addTo(m);
    const carro = L.marker(ll(centro), { icon: L.divIcon({ className: '', html: '<div class="trcar">' + CARRO + '</div>', iconSize: [44, 44], iconAnchor: [22, 22] }), zIndexOffset: 1000 });
    return {
      tipo: '2d',
      rota: c => { const x = c.map(ll); borda.setLatLngs(x); linha.setLatLngs(x); },
      carro: (p, r) => { carro.setLatLng(ll(p)); if (!m.hasLayer(carro)) carro.addTo(m); const e = carro.getElement(); if (e) e.firstChild.style.transform = `rotate(${r || 0}deg)`; },
      camera: (p) => { const pt = m.project(ll(p), 17).add([0, 60]); m.setView(m.unproject(pt, 17), 17, { animate: true, duration: .8 }); },
      remover: () => m.remove(),
    };
  }
  async function criarMapa(div, centro, fim, aoArrastar) {
    if (temWebGL()) {
      try { await carregarML(); return mapa3D(div, centro, fim, aoArrastar); } catch (e) {}
    }
    if (!window.L) await carregarJS('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css');
    return mapa2D(div, centro, fim, aoArrastar);
  }

  /* ---------- a navegação ---------- */
  let N = null;
  function el(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }

  async function abrir(op) {
    // op: { alvo:[lat,lng], nome, rotulo, sim, aoFechar, aoChegar }
    if (N) fechar();
    if (!document.getElementById('trnav-css')) { const s = document.createElement('style'); s.id = 'trnav-css'; s.textContent = CSS; document.head.appendChild(s); }
    destravar(); // ainda dentro do toque: libera o som no iPhone
    const raiz = el(`<div id="trnav" role="dialog" aria-label="Navegação">
      <div class="nm"></div>
      <div class="topo"><div class="seta">${SETA}</div><div style="flex:1;min-width:0"><div class="dist">…</div><div class="instr">Calculando a rota</div></div></div>
      <div class="depois" hidden></div>
      <div class="msg" hidden></div>
      <button class="centro" hidden>Centralizar</button>
      <div class="base"><div class="info"><b class="min">–</b><span class="resto"></span></div>
        <div class="bts"><button class="sair">Sair</button><button class="som"></button><button class="teste">Testar som</button><button class="waze">Waze</button></div></div>
    </div>`);
    document.body.appendChild(raiz);
    N = { op, raiz, seguir: true, ultimo: 0, foraSeguidas: 0, ultRecalc: 0, falados: {}, chegou: false, pos: null, rumo: 0 };
    const $ = s => raiz.querySelector(s);
    N.$ = $;
    const somTxt = () => { $('.som').textContent = mudo ? 'Voz: não' : 'Voz: sim'; };
    somTxt();
    $('.som').onclick = () => { mudo = !mudo; localStorage.setItem('tr-nav-mudo', mudo ? '1' : '0'); somTxt(); if (mudo) { try { speechSynthesis.cancel(); } catch (e) {} } else { destravar(); testarVoz('Voz ligada.', mensagem); } };
    $('.teste').onclick = () => { destravar(); if (mudo) { mudo = false; localStorage.setItem('tr-nav-mudo', '0'); somTxt(); } mensagem(''); testarVoz('Teste de som. As instruções vão ser faladas assim.', mensagem); };
    if (!mudo) testarVoz('Navegação iniciada.', mensagem); else if (IPHONE) mensagem('A voz está desligada. Toque em Voz para ligar.');
    $('.sair').onclick = () => fechar(true);
    $('.centro').onclick = () => { N.seguir = true; $('.centro').hidden = true; if (N.pos) camera(true); };
    $('.waze').onclick = () => avisoWaze();
    if (window.TR && TR.telaLigada) TR.telaLigada(true);
    const centro = op.inicio ? [op.inicio[1], op.inicio[0]] : [op.alvo[1], op.alvo[0]];
    // rota e posição não esperam o mapa
    if (op.inicio) calcular(centro);
    if (op.sim) iniciarSimulacao(op);
    else N.gps = TR.gps((p, prec, extra) => novaPosicao([p[1], p[0]], extra), e => mensagem(e.message));
    try {
      const M = await criarMapa($('.nm'), centro, [op.alvo[1], op.alvo[0]], () => { if (N) { N.seguir = false; $('.centro').hidden = false; } });
      if (!N || N.raiz !== raiz) { M.remover(); return; }
      N.M = M; raiz.dataset.mapa = M.tipo;
      if (N.rota) desenharRota();
      if (N.pos) { M.carro(N.posNaRota || N.pos, N.rumo); camera(true); } else M.camera(centro, 0, true);
    } catch (e) { mensagem(e.message); }
  }

  async function calcular(de) {
    if (!N) return; const ag = Date.now(); if (N.calculando) return; N.calculando = true; N.ultRecalc = ag;
    const para = [N.op.alvo[1], N.op.alvo[0]];
    try {
      const r = await fetch(`${OSRM}${de[0].toFixed(6)},${de[1].toFixed(6)};${para[0].toFixed(6)},${para[1].toFixed(6)}?overview=full&geometries=geojson&steps=true`);
      const j = await r.json(); if (!j.routes || !j.routes[0]) throw new Error('sem rota');
      if (!N) return;
      const recalculo = !!N.rota;
      N.rota = prepararRota(j.routes[0]); N.ultimo = 0; N.falados = {}; N.foraSeguidas = 0;
      mensagem(recalculo ? 'Rota recalculada' : ''); if (recalculo) setTimeout(() => { if (N && N.$('.msg').textContent === 'Rota recalculada') mensagem(''); }, 4000);
      desenharRota();
      if (!N.pos) N.pos = de;
      atualizar(true);
    } catch (e) { mensagem('Não deu para calcular a rota agora. Tentando de novo…'); setTimeout(() => { if (N) { N.calculando = false; calcular(N.pos || de); } }, 4000); return; }
    finally { if (N) N.calculando = false; }
  }

  function desenharRota() {
    if (!N.M || !N.rota) return;
    const sit = N.sit, c = N.rota.c;
    N.M.rota(sit ? [N.posNaRota || c[sit.i], ...c.slice(sit.i + 1)] : c);
  }

  function novaPosicao(p, extra) {
    if (!N) return;
    const ant = N.pos; N.pos = p;
    if (extra && extra.heading != null && !isNaN(extra.heading) && (extra.speed || 0) > 2) N.rumoGps = extra.heading; else N.rumoGps = null;
    if (!N.rota) { if (!N.calculando) calcular(p); if (N.M) { N.M.carro(p, 0); camera(); } return; }
    if (ant && dist(ant, p) < 0.5 && !N.sim) return;
    atualizar(false);
  }

  function atualizar(novaRota) {
    const rota = N.rota, p = N.pos; if (!rota || !p) return;
    const sit = situar(rota, p, N.ultimo); N.sit = sit; N.ultimo = sit.i;
    // fora da rota?
    if (sit.fora > FORA_M) N.foraSeguidas++; else N.foraSeguidas = 0;
    if (N.foraSeguidas >= FORA_SEGUIDAS && Date.now() - N.ultRecalc > RECALC_MIN_MS && !N.chegou) {
      N.foraSeguidas = 0; falar('Recalculando a rota.', true); mensagem('Recalculando a rota…'); calcular(p); return;
    }
    const c = rota.c, seg = rota.cum[sit.i + 1] - rota.cum[sit.i];
    const t = seg ? (sit.andado - rota.cum[sit.i]) / seg : 0;
    N.posNaRota = sit.fora < FORA_M ? [c[sit.i][0] + (c[sit.i + 1] ? (c[sit.i + 1][0] - c[sit.i][0]) * t : 0), c[sit.i][1] + (c[sit.i + 1] ? (c[sit.i + 1][1] - c[sit.i][1]) * t : 0)] : p;
    N.rumo = N.rumoGps != null ? N.rumoGps : sit.rumo;
    const resto = Math.max(0, rota.total - sit.andado);
    // próxima manobra
    const passos = rota.passos; let k = passos.findIndex((s, i) => i > 0 && s.em > sit.andado + 3);
    if (k < 0) k = passos.length - 1;
    const s = passos[k], ate = Math.max(0, s.em - sit.andado), ultimo = k === passos.length - 1;
    const txt = textoPasso(s, ultimo), $ = N.$;
    $('.dist').textContent = ultimo && ate < CHEGOU_M ? 'Chegou' : fmtDist(ate);
    $('.instr').textContent = txt;
    const a = seta(s), sv = $('.seta');
    if (a === 'fim') sv.textContent = '🏁'; else if (a === 'rot') sv.textContent = '⟳'; else { if (!sv.querySelector('svg')) sv.innerHTML = SETA; sv.querySelector('svg').style.transform = `rotate(${a}deg)`; }
    const s2 = passos[k + 1], dep = $('.depois');
    if (s2 && s2.em - s.em < 150 && !ultimo) { dep.hidden = false; dep.textContent = 'Depois: ' + textoPasso(s2, k + 1 === passos.length - 1); } else dep.hidden = true;
    const min = Math.max(1, Math.round(rota.dur * (resto / Math.max(1, rota.total)) / 60));
    const hora = new Date(Date.now() + min * 60000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    $('.min').textContent = min + ' min'; $('.resto').textContent = `${fmtDist(resto)} · chega às ${hora}${N.op.rotulo ? ' · ' + N.op.rotulo : ''}`;
    // voz
    const f = N.falados[k] || (N.falados[k] = {});
    if (novaRota && !f.ini) { f.ini = 1; falar(ate > 60 ? `${instrucao(passos[0], false)}. Em ${falaDist(ate)}, ${txt.charAt(0).toLowerCase() + txt.slice(1)}.` : txt + '.', true); }
    else if (ate > 900 && !f.longe && k > 0 && ate < 2200 && ate > 1500) { f.longe = 1; falar(`Em ${falaDist(ate)}, ${txt.charAt(0).toLowerCase() + txt.slice(1)}.`); }
    else if (ate <= 450 && ate > 220 && !f.medio) { f.medio = 1; falar(`Em ${falaDist(ate)}, ${txt.charAt(0).toLowerCase() + txt.slice(1)}.`); }
    else if (ate <= (ultimo ? 40 : 90) && !f.agora) { f.agora = 1; f.medio = 1; falar(txt + (s2 && !ultimo && s2.em - s.em < 150 ? '. Depois, ' + textoPasso(s2, k + 1 === passos.length - 1).toLowerCase() : '') + '.', true); }
    // chegada
    if (!N.chegou && (resto < CHEGOU_M || dist(p, [N.op.alvo[1], N.op.alvo[0]]) < CHEGOU_M)) {
      N.chegou = true; $('.dist').textContent = 'Chegou'; $('.instr').textContent = N.op.chegada || 'Você chegou ao destino'; $('.depois').hidden = true;
      if (!f.agora) falar(N.op.chegada || 'Você chegou ao destino.', true);
      $('.sair').textContent = 'Fechar mapa';
      if (N.op.aoChegar) N.op.aoChegar();
    }
    if (N.M) { N.M.carro(N.posNaRota, N.rumo); camera(); desenharRota(); }
  }

  function camera(forcar) {
    if (!N || !N.M || (!N.seguir && !forcar) || !N.pos) return;
    N.M.camera(N.posNaRota || N.pos, N.rumo, forcar);
  }

  function mensagem(t) { if (!N) return; const m = N.$('.msg'); m.hidden = !t; m.textContent = t || ''; }

  function avisoWaze() {
    const a = N.op.alvo, cx = el(`<div class="cx"><div><h3>Abrir no Waze?</h3>
      <p>Enquanto você estiver no Waze, o passageiro deixa de ver o carro chegando no mapa. Volte para este app assim que puder.</p>
      <div class="bts"><button class="fica">Ficar aqui</button><button class="ok">Abrir no Waze</button></div></div></div>`);
    N.raiz.appendChild(cx);
    cx.querySelector('.fica').onclick = () => cx.remove();
    cx.querySelector('.ok').onclick = () => { cx.remove(); location.href = `https://waze.com/ul?ll=${a[0]},${a[1]}&navigate=yes`; };
  }

  /* ---------- simulação para teste: o carro anda sozinho pela rota ---------- */
  function iniciarSimulacao(op) {
    N.sim = true; const v = op.sim.velocidade || 12; let andado = 0, desviou = false, rotaSim = null, ultimoT = Date.now();
    N.simId = setInterval(() => {
      if (!N) return;
      if (!N.rota || N.simPausa) return;
      if (rotaSim !== N.rota) { rotaSim = N.rota; andado = 0; }
      const agora = Date.now(), dt = (agora - ultimoT) / 1000; ultimoT = agora;
      // desvio de propósito, para testar o recálculo
      if (op.sim.desvioEm && !desviou && N.sit && N.sit.andado > op.sim.desvioEm) {
        desviou = true; N.simPausa = true; const p = N.pos, b = rad((N.rumo + 90) % 360);
        const pts = []; for (let i = 1; i <= 6; i++) pts.push([p[0] + Math.sin(b) * i * 18 / (111320 * Math.cos(rad(p[1]))), p[1] + Math.cos(b) * i * 18 / 110540]);
        let n = 0; const id = setInterval(() => { if (!N || n >= pts.length) { clearInterval(id); if (N) N.simPausa = false; return; } novaPosicao(pts[n++], { speed: v, heading: N.rumo }); }, 900);
        return;
      }
      if (desviou && (N.calculando || (N.sit && N.sit.fora > FORA_M))) { ultimoT = Date.now(); return; } // espera o recálculo
      andado += v * Math.min(2, dt);
      const r = N.rota; if (andado >= r.total) andado = r.total;
      let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < andado) i++;
      const seg = r.cum[i + 1] - r.cum[i], t = seg ? (andado - r.cum[i]) / seg : 0;
      const p = [r.c[i][0] + (r.c[i + 1][0] - r.c[i][0]) * t, r.c[i][1] + (r.c[i + 1][1] - r.c[i][1]) * t];
      novaPosicao(p, { speed: v, heading: rumo(r.c[i], r.c[i + 1]) });
      if (andado >= r.total) { clearInterval(N.simId); }
    }, 1000);
  }

  function fechar(peloBotao) {
    if (!N) return; const n = N; N = null;
    try { if (n.gps != null) navigator.geolocation.clearWatch(n.gps); } catch (e) {}
    if (n.simId) clearInterval(n.simId);
    try { speechSynthesis.cancel(); } catch (e) {}
    try { n.M && n.M.remover(); } catch (e) {}
    n.raiz.remove();
    if (n.op.aoFechar) n.op.aoFechar(!!peloBotao);
  }

  // teste do som fora da navegação (página de teste): fala e toca o som de corrida
  function testarSom(aoFalhar) { destravar(); testarVoz('Teste de som. As instruções vão ser faladas assim.', aoFalhar); }
  window.TRNav = { abrir, fechar, testarSom, aberta: () => !!N, alvo: () => N && N.op.alvo, _t: { dist, situar, prepararRota, instrucao, fmtDist, falaDist } };
})();
