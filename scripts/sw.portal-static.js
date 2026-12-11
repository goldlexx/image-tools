
async function staticResponse(url) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(url);
  if (cached) return cached;
  const fresh = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'reload', redirect: 'error' });
  if (!await verified(fresh.clone(), url)) return Response.error();
  await cache.put(url, fresh.clone());
  return fresh;
}

const portalNoticePath = new URL('THIRD-PARTY-NOTICES.txt', self.registration.scope);
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.url === portalNoticePath.href) {
    event.respondWith((async () => {
      const notice = await staticResponse(portalNotice);
      if (!notice.ok) return Response.error();
      // Serve the cached CORS body at the existing same-origin legal address.
      return new Response(notice.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
  } else if (request.mode === 'cors' && paths.has(request.url)) {
    // CORS subresources of controlled portal documents.
    event.respondWith(staticResponse(request.url));
  }
});
