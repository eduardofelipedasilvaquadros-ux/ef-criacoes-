// TR Oliveira Motorista: recebe o aviso de corrida nova mesmo com o app fechado (Web Push)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Nova corrida', {
    body: d.corpo || 'Abra o app para ver a corrida.', tag: d.tag || 'oferta', renotify: true, requireInteraction: true,
    vibrate: [300, 120, 300, 120, 300], icon: '../comum/icon-192.png', badge: '../comum/icon-192.png',
    data: { url: d.url || './' }
  }).then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .then(ws => ws.forEach(w => w.postMessage({ tipo: 'oferta' }))));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ('focus' in w) { w.postMessage({ tipo: 'oferta' }); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
