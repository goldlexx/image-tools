
// Fetch events for CORS subresources of controlled portal documents.
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'cors' || !paths.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request.url);
    if (cached) return cached;
    const fresh = await fetch(request.url, { mode: 'cors', credentials: 'omit', cache: 'reload', redirect: 'error' });
    if (!await verified(fresh.clone(), request.url)) return Response.error();
    await cache.put(request.url, fresh.clone());
    return fresh;
  })());
});
