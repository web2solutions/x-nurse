// Device-alerts service worker (001/FR-047, 014/FR-061). The payload is generic by design: the
// push service and this worker never see a substance, a dose, a food, or a member name.
const nutritionTopics = ['meal', 'water'];

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const nutrition = nutritionTopics.includes(data.topic);
  event.waitUntil(self.registration.showNotification(data.title || 'Lembrete', {
    body: data.body || '',
    tag: nutrition ? `nutrition-${data.topic}` : 'dose-alert',
    data: { page: nutrition ? 'nutricao' : 'hoje' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const page = event.notification.data?.page || 'hoje';
  const base = new URL('./', self.location.href);
  event.waitUntil(clients.openWindow(new URL(page, base)));
});
