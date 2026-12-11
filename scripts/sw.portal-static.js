
async function staticResponse(url) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(url);
  if (cached) return cached;
  const fresh = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'reload', redirect: 'error' });
  if (!await verified(fresh.clone(), url)) return Response.error();
  await cache.put(url, fresh.clone());
  return fresh;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const { origin, pathname } = new URL(request.url);
  if (origin === self.location.origin) {
    const alias = portalAliases[pathname] ?? (request.mode === 'navigate' ? portalAliases[pathname + '/'] : undefined);
    if (!alias) return;
    const [url, type] = alias;
    event.respondWith((async () => {
      const response = await staticResponse(url);
      if (!response.ok) return Response.error();
      return new Response(response.body, { headers: { 'Content-Type': type } });
    })());
  } else if (request.mode === 'cors' && paths.has(request.url)) {
    // CORS subresources of controlled portal documents.
    event.respondWith(staticResponse(request.url));
  }
});
