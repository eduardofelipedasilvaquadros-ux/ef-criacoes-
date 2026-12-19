/* TR Oliveira Corridas: funções comuns aos apps do cliente, do motorista e da gestão */
(function () {
  'use strict';
  const SB_URL = 'https://cnmkzgetfsvnpzfqkivb.supabase.co';
  const SB_KEY = 'sb_publishable_AkVi3nRKbVFRp79UxNZcpQ_VlcCANRy'; // chave pública: o acesso é controlado pelas regras do banco
  const FN = SB_URL + '/functions/v1/contas';
  const CENTRO = [-25.0945, -50.1617]; // Ponta Grossa

  const TR = window.TR = { SB_URL, CENTRO, versao: '1.0.0' };

  TR.$ = (s, el) => (el || document).querySelector(s);
  TR.$$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  TR.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  TR.brl = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  TR.num = (n, d = 1) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  TR.hora = t => t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  TR.data = t => t ? new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
  TR.dataHora = t => t ? TR.data(t) + ' ' + TR.hora(t) : '';
  TR.fone = s => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); if (d.startsWith('0')) d = d.slice(1); return /^\d{10,11}$/.test(d) ? d : null; };
  TR.foneFmt = d => { d = String(d || ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  TR.emailDe = (tipo, tel) => `${tipo}${tel}@contas.troliveira.app`;
  TR.ESTADOS = { buscando: 'Procurando motorista', aceita: 'Motorista a caminho', chegou: 'Motorista chegou', em_viagem: 'Em viagem', finalizada: 'Finalizada', cancelada: 'Cancelada', sem_motorista: 'Sem motorista' };
  TR.ATIVOS = ['buscando', 'aceita', 'chegou', 'em_viagem'];
  TR.badge = e => ({ buscando: 'warn', finalizada: 'ok', cancelada: 'bad', sem_motorista: 'bad' }[e] ?? '');
  TR.km = (a, b) => { const R = 6371, r = x => x * Math.PI / 180, dLa = r(b[0] - a[0]), dLo = r(b[1] - a[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

  TR.db = storageKey => window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 5 } }
  });

  // mensagens de erro que vêm do banco ou do servidor, em português claro
  TR.msgErro = e => {
    const m = (e && (e.message || e.erro || e.error_description)) || String(e || '');
    if (/Invalid login credentials/i.test(m)) return 'Telefone ou senha errados.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem internet ou servidor fora do ar. Tente de novo.';
    if (/JWT|token/i.test(m)) return 'Sua sessão expirou. Entre de novo.';
    return m.replace(/^.*?ERROR:\s*/, '') || 'Algo deu errado.';
  };

  TR.conta = async (acao, corpo, sessao) => {
    const h = { 'Content-Type': 'application/json', apikey: SB_KEY };
    if (sessao) h.Authorization = 'Bearer ' + sessao.access_token;
    const r = await fetch(FN, { method: 'POST', headers: h, body: JSON.stringify({ acao, ...corpo }) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok || j.erro) throw new Error(j.erro || ('Erro ' + r.status));
    return j;
  };

  let toastT;
  TR.toast = msg => {
    let t = TR.$('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3600);
  };

  TR.splash = (txt) => { const e = TR.$('#spSt'); if (e && txt) e.textContent = txt; };
  TR.splashFim = () => { const s = TR.$('#splash'); if (!s) return; s.classList.add('out'); setTimeout(() => s.remove(), 500); };

  // ---------- mapa (OpenStreetMap) ----------
  TR.mapa = (el, centro, zoom) => {
    const m = L.map(el, { zoomControl: false, clickTolerance: 10, attributionControl: true }).setView(centro || CENTRO, zoom || 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    return m;
  };
  TR.icone = (tipo, txt) => L.divIcon({ className: '', html: `<div class="pin ${tipo}">${txt || ''}</div>`, iconSize: tipo === 'me' ? [18, 18] : [34, 34], iconAnchor: tipo === 'dest' ? [15, 30] : tipo === 'me' ? [9, 9] : [17, 17] });
  TR.emoji = cat => cat === 'moto' ? '🏍️' : '🚗';

  // ---------- rotas (OSRM público), no máximo 1 pedido por segundo ----------
  const RC = new Map(); let ultimaRota = 0;
  TR.rota = async (a, b) => {
    const k = a.map(v => v.toFixed(4)).join() + '>' + b.map(v => v.toFixed(4)).join();
    if (RC.has(k)) return RC.get(k);
    const espera = Math.max(0, ultimaRota + 1100 - Date.now()); ultimaRota = Date.now() + espera;
    if (espera) await new Promise(r => setTimeout(r, espera));
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1].toFixed(6)},${a[0].toFixed(6)};${b[1].toFixed(6)},${b[0].toFixed(6)}?overview=full&geometries=geojson`);
      const j = await r.json(); const c = j && j.routes && j.routes[0];
      if (!c) throw new Error('sem rota');
      const res = { km: c.distance / 1000, min: Math.max(1, Math.round(c.duration / 60)), pts: c.geometry.coordinates.map(([lo, la]) => [la, lo]) };
      RC.set(k, res); if (RC.size > 200) RC.delete(RC.keys().next().value);
      return res;
    } catch (e) {
      const km = TR.km(a, b) * 1.3; return { km, min: Math.max(1, Math.round(km * 2)), pts: [a, b], estimada: true };
    }
  };

  // ---------- busca de endereço: Photon e, se falhar, Nominatim ----------
  let ultPh = 0, ultGeo = 0;
  async function ph(url) { const e = Math.max(0, ultPh + 400 - Date.now()); ultPh = Date.now() + e; if (e) await new Promise(r => setTimeout(r, e)); const r = await fetch('https://photon.komoot.io/' + url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  async function geo(url) { const e = Math.max(0, ultGeo + 1100 - Date.now()); ultGeo = Date.now() + e; if (e) await new Promise(r => setTimeout(r, e)); const r = await fetch('https://nominatim.openstreetmap.org/' + url + '&format=jsonv2&accept-language=pt-BR'); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  const phNome = f => { const a = f.properties || {}; const rua = a.street ? a.street + (a.housenumber ? ', ' + a.housenumber : '') : ''; return (a.name ? a.name + (rua && a.osm_key !== 'highway' ? ' · ' + rua : '') : rua || a.district || a.city || 'Ponto no mapa').slice(0, 80); };
  const phSub = f => { const a = f.properties || {}; return [a.district || a.locality, a.city].filter(Boolean).join(', '); };
  const curto = j => { const a = j.address || {}; const rua = a.road ? a.road + (a.house_number ? ', ' + a.house_number : '') : ''; return (j.name || rua || a.suburb || a.neighbourhood || (j.display_name || '').split(',')[0] || 'Ponto no mapa').slice(0, 80); };
  TR.buscar = async (q, perto) => {
    const [la, lo] = perto || CENTRO, erros = [];
    try {
      const j = await ph(`api/?q=${encodeURIComponent(q)}&lat=${la.toFixed(5)}&lon=${lo.toFixed(5)}&limit=8&bbox=${(lo - .4).toFixed(3)},${(la - .4).toFixed(3)},${(lo + .4).toFixed(3)},${(la + .4).toFixed(3)}`);
      const fs = (j.features || []).filter(f => f.geometry && f.geometry.coordinates);
      if (fs.length) return fs.slice(0, 6).map(f => ({ lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], nome: phNome(f), sub: phSub(f) }));
    } catch (e) { erros.push('Photon'); }
    try {
      const vb = [lo - .3, la + .3, lo + .3, la - .3].map(v => v.toFixed(4)).join(',');
      const j = await geo(`search?q=${encodeURIComponent(q)}&viewbox=${vb}&countrycodes=br&limit=6&addressdetails=1`);
      return (j || []).map(x => ({ lat: +x.lat, lng: +x.lon, nome: curto(x), sub: (x.address && (x.address.suburb || x.address.city || x.address.town)) || '' }));
    } catch (e) { erros.push('OpenStreetMap'); }
    throw new Error('A busca de endereço não respondeu (' + erros.join(', ') + '). Toque no mapa para marcar.');
  };
  TR.nomeDe = async (lat, lng) => {
    try { const j = await ph(`reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&limit=1`); const f = j.features && j.features[0]; if (f) return phNome(f); } catch (e) {}
    try { const j = await geo(`reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&zoom=18&addressdetails=1`); if (j && !j.error) return curto(j); } catch (e) {}
    return 'Ponto no mapa';
  };

  // ---------- aparelho ----------
  TR.gps = (ok, falha) => {
    if (!navigator.geolocation) { falha && falha(new Error('Este aparelho não tem localização.')); return null; }
    return navigator.geolocation.watchPosition(p => ok([p.coords.latitude, p.coords.longitude], p.coords.accuracy, p.coords),
      e => falha && falha(Object.assign(new Error(e.code === 1 ? 'A localização está bloqueada para este site.' : 'Não consegui pegar sua localização agora.'), { code: e.code })),
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
  };
  // pedido direto (precisa vir de um toque no iPhone quando a permissão ainda não foi dada)
  TR.pedirLocal = (ok, falha) => {
    if (!navigator.geolocation) { falha && falha(Object.assign(new Error('Este aparelho não tem localização.'), { code: 2 })); return; }
    navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude], p.coords.accuracy),
      e => falha && falha(Object.assign(new Error(e.code === 1 ? 'A localização está bloqueada para este site.' : 'Não consegui pegar sua localização agora.'), { code: e.code })),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  };
  TR.permissaoLocal = async () => {
    try { if (navigator.permissions && navigator.permissions.query) return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch (e) {}
    return null;
  };
  TR.iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  TR.ajudaLocal = () => TR.iphone
    ? 'No iPhone: abra Ajustes > Privacidade e Segurança > Serviços de Localização, deixe ligado e, em "Sites do Safari", escolha "Ao Usar o App". Depois, no Safari, toque em "aA" ao lado do endereço > Ajustes do Site > Localização > Permitir, e toque em Tentar de novo.'
    : 'No Android: toque no cadeado ao lado do endereço > Permissões > Localização > Permitir. Confira também se a localização do celular está ligada. Depois toque em Tentar de novo.';
  let lock = null;
  TR.telaLigada = async on => {
    try {
      if (on && 'wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
      if (!on && lock) { await lock.release(); lock = null; }
    } catch (e) {}
  };
  let actx = null;
  TR.somLiga = () => { try { if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); } if (actx && actx.state === 'suspended') actx.resume(); } catch (e) {} };
  // som de corrida gravado (mais alto). No iPhone o som pelo Web Audio fica mudo com a chave de silêncio,
  // então tocamos o arquivo por um elemento de áudio, destravado num toque, e usamos o Web Audio só de reserva.
  const SILENCIO = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  let somBuf = null, somEl = null, silEl = null;
  TR.carregarSom = url => {
    try { if (!somEl) { somEl = new Audio(url); somEl.preload = 'auto'; somEl.setAttribute('playsinline', ''); } } catch (e) {}
    return (async () => { try { TR.somLiga(); const r = await fetch(url); const ab = await r.arrayBuffer(); if (actx) somBuf = await new Promise((ok, no) => actx.decodeAudioData(ab, ok, no)); } catch (e) {} })();
  };
  // chamar dentro de um toque: libera o som para depois tocar sozinho
  TR.destravarSom = soSessao => {
    TR.somLiga();
    try { if (!silEl) { silEl = new Audio(SILENCIO); silEl.setAttribute('playsinline', ''); silEl.loop = false; } const p = silEl.play(); if (p) p.catch(() => {}); } catch (e) {}
    try {
      if (!soSessao && somEl && !somEl.liberado) {
        somEl.muted = true; const p = somEl.play();
        const fim = () => { try { somEl.pause(); somEl.currentTime = 0; } catch (e) {} somEl.muted = false; };
        if (p) p.then(() => { fim(); somEl.liberado = true; }).catch(fim); else fim();
      }
    } catch (e) {}
  };
  function tocarBuffer() {
    try { TR.somLiga(); if (actx && somBuf) { const s = actx.createBufferSource(), g = actx.createGain(); g.gain.value = 1; s.buffer = somBuf; s.connect(g); g.connect(actx.destination); s.start(); } else TR.bip(6); } catch (e) { TR.bip(6); }
  }
  // devolve uma promessa: true se o celular aceitou tocar o arquivo
  TR.somCorrida = () => {
    try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400, 400, 400, 150, 400, 150, 400]); } catch (e) {}
    try {
      if (somEl) {
        somEl.muted = false; somEl.volume = 1; somEl.currentTime = 0;
        const p = somEl.play();
        if (p) return p.then(() => true, () => { tocarBuffer(); return false; });
        return Promise.resolve(true);
      }
    } catch (e) {}
    tocarBuffer(); return Promise.resolve(false);
  };
  TR.bip = (n = 3) => {
    try { TR.somLiga(); if (!actx) return; for (let i = 0; i < n; i++) { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880 + (i % 2) * 220; o.connect(g); g.connect(actx.destination); const t = actx.currentTime + i * 0.28; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.start(t); o.stop(t + 0.26); } } catch (e) {}
    try { navigator.vibrate && navigator.vibrate([300, 120, 300, 120, 300]); } catch (e) {}
  };
  TR.notificar = async (titulo, corpo, tag) => {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) reg.showNotification(titulo, { body: corpo, tag, renotify: true, icon: '../comum/icon-192.png' });
      else new Notification(titulo, { body: corpo, tag });
    } catch (e) {}
  };
  TR.sw = () => { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); };
  // aviso de corrida com o app fechado (Web Push). A chave pública pode ficar no app; a privada fica só no servidor.
  TR.VAPID = 'BCXmk_nodQPQKS-KOvu0KLFRxImWkotDxWG-SlGzjH0_j5Ytr_bSYC-5HcFzRmAobxaOsC75IZTF7GOgD_sKtN0';
  TR.instalado = () => !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
  TR.suportaPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
  TR.inscreverPush = async (db) => {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(TR.VAPID) });
    const j = sub.toJSON();
    const { error } = await db.rpc('salvar_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    return true;
  };

  // telefone e WhatsApp
  TR.ligar = tel => `tel:+55${String(tel || '').replace(/\D/g, '')}`;
  TR.zap = (tel, msg) => `https://wa.me/55${String(tel || '').replace(/\D/g, '')}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;
  TR.mapsLink = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

  // formulário de entrada/cadastro comum (cliente e motorista): login por telefone e senha
  TR.entrar = async (db, tipo, telefone, senha) => {
    const tel = TR.fone(telefone); if (!tel) throw new Error('Telefone inválido. Use DDD e número.');
    const { error } = await db.auth.signInWithPassword({ email: TR.emailDe(tipo, tel), password: senha });
    if (error) throw error;
  };
})();
