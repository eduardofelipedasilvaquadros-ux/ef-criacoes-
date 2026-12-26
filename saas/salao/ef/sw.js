/* Fenrir Digital · Fenrir Clientes: service worker do aviso no celular.
   Só mostra o aviso que o banco manda (função ef-aviso) e abre a ficha do cliente ao tocar. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Fenrir Clientes", {
    body: d.corpo || "Abra o Fenrir Clientes para ver.",
    tag: d.tag || "ef-" + Date.now(),
    renotify: true,
    vibrate: [200, 100, 200],
    icon: "icones/ef-192.png",
    badge: "icones/ef-192.png",
    data: { url: d.url || "./" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const ficha = new URL(url).searchParams.get("c");
    const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const aba of abas) {
      if (aba.url.startsWith(self.registration.scope) && "focus" in aba) {
        if (ficha) aba.postMessage({ ficha });   // o app aberto abre a ficha do cliente
        await aba.focus(); return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
