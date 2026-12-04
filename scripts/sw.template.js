const prefix = 'image-tools-static-' + new URL(self.registration.scope).pathname + '-';
const cacheName = prefix + version;
const paths = new Set(precache);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    precache.map(path => new Request(path, { cache: 'reload' })),
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  const key = request.mode === 'navigate' && !paths.has(path) ? path + '/' : path;
  if (!paths.has(key)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) ?? fetch(request)));
});
