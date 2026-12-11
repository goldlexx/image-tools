const prefix = 'image-tools-static-' + new URL(self.registration.scope).pathname + '-';
const cacheName = prefix + version;
const precache = [...shellPrecache, ...photoPrecache];
const paths = new Set(precache);
const pdfPaths = new Set(pdfLazy);
const pdfCacheName = prefix + 'pdf-' + (typeof pdfPackVersion === 'string' ? pdfPackVersion : version);

const pdfManifestPath = new URL('pdf-engine-manifest.json', self.registration.scope).pathname;
function fromRelease(response, path) {
  if (path !== pdfManifestPath) return response;
  const headers = new Headers(response.headers);
  headers.set('X-Goldlexx-PDF-Cache', pdfCacheName);
  return new Response(response.body, { headers });
}

function isRedirectResponse(response) {
  return Boolean(
    response && (
      response.type === 'opaqueredirect' ||
      response.redirected ||
      (response.status >= 300 && response.status < 400)
    )
  );
}

async function verified(response, path) {
  if (!response?.ok || isRedirectResponse(response) || response.type === 'opaque') return false;
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === assetHashes[path];
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      await cache.addAll(precache.map(path => new Request(path, { cache: 'reload' })));
      for (const path of precache) {
        if (!await verified(await cache.match(path), path)) throw new Error('Release asset changed: ' + path);
      }
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
    // The browser activates after the last client of the previous release closes.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    if (!self.registration.installing && !self.registration.waiting) {
      await Promise.all(
        names
          .filter(name => name.startsWith(prefix) && name !== cacheName && (pdfPaths.size === 0 || name !== pdfCacheName))
          .map(name => caches.delete(name))
      );
    }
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
      if (cached && await verified(cached.clone(), path)) return cached;
      const fresh = await fetch(new Request(request, { cache: 'reload' }));
      if (isRedirectResponse(fresh)) return fresh;
      if (!await verified(fresh.clone(), path)) return Response.error();
      await cache.put(path, fresh.clone());
      return fresh;
    })());
    return;
  }
  const key = request.mode === 'navigate' && !paths.has(path) ? path + '/' : path;
  if (!paths.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(key);
    if (cached) return fromRelease(cached, key);
    // An evicted entry can only be restored with the bytes of this release; pass redirects through untouched.
    const fetchOptions = request.redirect === 'manual'
      ? { cache: 'reload', redirect: 'manual' }
      : { cache: 'reload' };
    const fresh = await fetch(new Request(key, fetchOptions));
    if (isRedirectResponse(fresh)) return fresh;
    if (!await verified(fresh.clone(), key)) return Response.error();
    await cache.put(key, fresh.clone());
    return fromRelease(fresh, key);
  })());
});
