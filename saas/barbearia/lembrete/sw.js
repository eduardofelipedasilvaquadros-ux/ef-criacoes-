/* Fenrir Digital · app do cliente: service worker só do lembrete do horário.
   Fica numa pasta própria (lembrete/) para não mexer em nenhuma outra página:
   não controla o site, só recebe o aviso que a função push-lembrete manda
   e abre o link do horário (confirmar, remarcar ou cancelar) ao tocar. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Lembrete do seu horário", {
    body: d.corpo || "Toque para ver seu horário.",
    tag: d.tag || "lembrete",
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: d.url || "" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  // só abre página do próprio site (o link vem da função, mas a regra fica aqui também)
  const raiz = new URL("../", self.registration.scope).href;
  let url = raiz;
  try { const u = new URL((e.notification.data && e.notification.data.url) || raiz); if (u.origin === self.location.origin) url = u.href; } catch (_) {}
  e.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const aba of abas) {
      if (aba.url === url && "focus" in aba) { await aba.focus(); return; }
    }
    await self.clients.openWindow(url);
  })());
});
