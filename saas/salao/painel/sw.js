/* Fenrir Digital · painel da barbearia: service worker do aviso no celular.
   Só mostra a notificação que o banco manda (push-agendamento) e abre o painel ao tocar. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : "" }; }
  const titulo = d.titulo || "Novo agendamento";
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.corpo || "Abra o painel para ver.",
    tag: "agendamento-" + (d.url || Date.now()),
    renotify: true,
    vibrate: [200, 100, 200],
    icon: "../ef/icones/ef-192.png",
    badge: "../ef/icones/ef-192.png",
    data: { url: d.url || "./" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tela = new URL(url).searchParams.get("tela");
    for (const aba of abas) {
      if (aba.url.startsWith(self.registration.scope) && "focus" in aba) {
        if (tela) aba.postMessage({ tela });   // a aba aberta vai para a tela pedida
        await aba.focus(); return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
