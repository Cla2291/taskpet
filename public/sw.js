const CACHE_NAME = 'taskpet-shell-v3';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Strategia Network-First: gli aggiornamenti compaiono subito, offline usa la cache
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('supabase')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});

// Ricezione Web Push anche ad app chiusa
self.addEventListener('push', (event) => {
  let payload = { title: 'TaskPet', body: 'Hai una novità su TaskPet!', url: './#notifications' };
  try {
    const parsed = event.data?.json();
    if (parsed && typeof parsed === 'object') payload = { ...payload, ...parsed };
  } catch {
    const text = event.data?.text();
    if (text) payload.body = text;
  }

  const iconUrl = new URL('./icon-192.png', self.registration.scope).href;
  event.waitUntil(
    self.registration.showNotification(payload.title || 'TaskPet', {
      body: payload.body || '',
      icon: iconUrl,
      badge: iconUrl,
      data: { url: payload.url || './#notifications' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const relUrl = event.notification.data?.url || './#notifications';
  const targetUrl = new URL(relUrl, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
