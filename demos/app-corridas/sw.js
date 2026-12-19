// versão antiga do teste: só leva quem tinha o app salvo para o app novo do passageiro
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.openWindow('./cliente/')); });
