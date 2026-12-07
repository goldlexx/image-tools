const prefix = 'image-tools-static-' + new URL(self.registration.scope).pathname + '-';
const cacheName = prefix + version;
const precache = [...shellPrecache, ...photoPrecache];
const paths = new Set(precache);
const pdfPaths = new Set(pdfLazy);
const pdfCacheName = prefix + 'pdf-' + (typeof pdfPackVersion === 'string' ? pdfPackVersion : version);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(precache.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName && name !== pdfCacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  // Only release-verified static assets, never user File/Blob URLs or arbitrary URLs.
  if (pdfPaths.has(path) && !url.search && request.mode !== 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(pdfCacheName);
      const cached = await cache.match(path);
      if (cached) return cached;
      const fresh = await fetch(request);
      if (fresh.ok && !fresh.redirected && fresh.type !== 'opaque') await cache.put(path, fresh.clone());
      return fresh;
    })());
    return;
  }
  const key = request.mode === 'navigate' && !paths.has(path) ? path + '/' : path;
  if (!paths.has(key)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      try {
        const fresh = await fetch(new Request(request, { cache: 'no-cache' }));
        if (fresh.ok) {
          void cache.put(key, fresh.clone());
          return fresh;
        }
      } catch { /* Offline fallback handled via precache lookup below. */ }
      return (await cache.match(key)) ?? fetch(request);
    })());
    return;
  }
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) ?? fetch(request)));
});
