// Notification-only Service Worker for Otaku MOD
// Intentionally omits any fetch/CacheStorage handlers to preserve live direct-fetch behavior.

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const linkTo = typeof data.linkTo === 'string' ? data.linkTo : '';
  const metadata = data.metadata || null;
  const notifId = typeof data.notifId === 'string' ? data.notifId : '';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            try {
              await client.focus();
            } catch {}
            try {
              client.postMessage({
                type: 'otaku-notification-click',
                linkTo,
                metadata,
                notifId,
              });
            } catch {}
            return;
          }
        }

        const targetUrl = new URL('./', self.location.origin);
        if (linkTo) {
          targetUrl.searchParams.set('notifLink', linkTo);
        }
        if (notifId) {
          targetUrl.searchParams.set('notifId', notifId);
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl.toString());
        }
      }),
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'اوتاكو MOD', body: event.data.text() };
  }

  const title = payload.title || 'اوتاكو MOD ⚡';
  const options = {
    body: payload.body || '',
    icon: payload.icon || './app_icon.png',
    badge: './app_icon.png',
    image: payload.imageUrl || payload.image || undefined,
    dir: 'rtl',
    tag: payload.tag || undefined,
    data: {
      linkTo: payload.linkTo || '',
      metadata: payload.metadata || null,
      notifId: payload.notifId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});
