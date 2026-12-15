// Device-alerts service worker (001/FR-047; XNU-62). The payload is generic by design — the
// push service and this worker never see a substance, a dose, or a member name.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || 'Lembrete', {
    body: data.body || '',
    tag: 'dose-alert',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('/hoje'));
});
