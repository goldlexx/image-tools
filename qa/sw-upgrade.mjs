import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { EventEmitter, once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const MIME = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

export async function verifySwUpgrade(distDir, base, browser) {
  const rootDir = resolve(distDir);
  let phase = 'v1';
  const activations = new EventEmitter();
  const waitForActivation = version => once(activations,version,{signal:AbortSignal.timeout(15000)});
  const v1Html = `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>OLD 1.x</title></head>
<body><h1 id="v1-marker">IMAGE TOOLS 1.x Legacy</h1>
<script>if('serviceWorker'in navigator){navigator.serviceWorker.register('${base}sw.js',{scope:'${base}'});}</script>
</body></html>`;
  const v1Sw = `const cacheName = 'image-tools-static-${base}-v1legacy';
const precache = ['${base}'];
self.addEventListener('install', e => e.waitUntil(caches.open(cacheName).then(c => c.addAll(precache))));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate' && u.pathname === '${base}') {
    e.respondWith(caches.open(cacheName).then(async c => (await c.match('${base}')) || fetch(e.request)));
  }
});`;

  const server = createServer(async (req, res) => {
    const request = new URL(req.url, 'http://localhost');
    if (base !== '/' && request.pathname === base.slice(0, -1)) {
      return res.writeHead(308, { Location: base }).end();
    }
    if (!request.pathname.startsWith(base)) return res.writeHead(404).end();
    const rel = decodeURIComponent(request.pathname.slice(base.length));
    if(rel==='qa-activation/') { res.writeHead(204).end();activations.emit(request.searchParams.get('version'));return; }

    if (phase === 'v1') {
      if (rel === 'sw.js') {
        return res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }).end(v1Sw);
      }
      if (rel === '' || rel === 'index.html') {
        return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(v1Html);
      }
    }

    const filePath = resolve(rootDir, './' + rel + (request.pathname.endsWith('/') ? 'index.html' : ''));
    if (!filePath.startsWith(rootDir + sep)) return res.writeHead(404).end();
    try {
      let body = await readFile(filePath);
      const ext = extname(filePath);
      if (rel === 'sw.js') {
        let sw=body.toString('utf8');
        if(phase==='v2_1')sw=sw.replace('const version = "','const version = "21-');
        body=Buffer.from(sw+`\nself.addEventListener('activate',event=>event.waitUntil(fetch(${JSON.stringify(base+'qa-activation/?version='+phase)})));`);
      }
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-QA-Release': phase,
      }).end(body);
    } catch {
      const notFound = await readFile(resolve(rootDir, '404.html'));
      res.writeHead(404, { 'Content-Type': MIME['.html'] }).end(notFound);
    }
  });

  await new Promise(ready => server.listen(0, '127.0.0.1', ready));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + base.slice(0, -1);
  const context = await browser.newContext({ colorScheme: 'light' });

  try {
    // Phase 1: Install legacy v1.x Cache-First SW without skipWaiting
    const page = await context.newPage();
    await page.goto(url + '/');
    await page.locator('#v1-marker').waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const v1Caches = await page.evaluate(() => caches.keys());
    assert.ok(v1Caches.some(name => name.endsWith('-v1legacy')), 'Legacy 1.x cache must exist');

    // Phase 2: Publish 2.0 on server; simulate normal visit upgrading from 1.x cache
    phase = 'v2';
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    });
    await page.waitForFunction(async()=> (await navigator.serviceWorker.getRegistration())?.waiting?.state==='installed');
    assert.equal(await page.locator('#v1-marker').count(),1);
    assert.ok((await page.evaluate(()=>caches.keys())).some(key=>key.endsWith('-v1legacy')));
    const v2Active=waitForActivation('v2');
    await page.close();
    await v2Active;
    const freshTab=await context.newPage();
    assert.equal((await freshTab.goto(url+'/')).headers()['x-qa-release'],'v2');
    assert.equal(await freshTab.locator('#v1-marker').count(),0);
    assert.ok(!(await freshTab.evaluate(()=>caches.keys())).some(key=>key.endsWith('-v1legacy')));
    await freshTab.close();

    // Phase 3: Active 2.0 user with loaded photo/processing must NOT be interrupted by 2.0 -> 2.1 SW update
    const workPage = await context.newPage();
    await workPage.goto(url + '/compress/');
    await workPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await workPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
    await workPage.waitForFunction(() => document.getElementById('photo-name')?.textContent === 'alpha.png');

    phase = 'v2_1';
    await workPage.evaluate(async()=>{ await (await navigator.serviceWorker.getRegistration()).update(); });
    await workPage.waitForFunction(async()=> (await navigator.serviceWorker.getRegistration())?.waiting?.state==='installed');
    assert.equal(await workPage.locator('#photo-name').innerText(),'alpha.png');
    await workPage.locator('#compress-start').click();
    await workPage.locator('#compress-download').waitFor({timeout:20000});
    const v21Active=waitForActivation('v2_1');
    await workPage.close();
    await v21Active;
    const idlePage=await context.newPage();
    assert.equal((await idlePage.goto(url+'/')).headers()['x-qa-release'],'v2_1');

    // Offline resilience still works with the upgraded 2.1 SW
    await context.setOffline(true);
    await idlePage.goto(url + '/en/compress/');
    assert.equal(await idlePage.locator('html').getAttribute('lang'), 'en');
    await idlePage.locator('#compress-start').waitFor({ state: 'attached' });

    await idlePage.close();
  } finally {
    await context.close();
    await new Promise(done => server.close(done));
  }
}

/**
 * Verifies Phase 1 portal SW migration on `combined` (`dist`):
 * 1) Active old tab finishes safely before new SW activates;
 * 2) Old app & PDF caches are removed while unrelated caches remain;
 * 3) `/` & `/en/` remain offline-ready while the 54 legacy routes pass to network and handle 301 without Response.error().
 */
export async function verifyPortalSwUpgrade(distDir, base, browser) {
  const rootDir = resolve(distDir);
  let phase = 'legacy';
  const activations = new EventEmitter();
  const waitForActivation = tag => once(activations, tag, { signal: AbortSignal.timeout(15000) });

  const legacySw = `
const prefix = 'image-tools-static-${base}-';
const cacheName = prefix + 'v1combined';
const precache = ['${base}', '${base}en/', '${base}compress/', '${base}documents/pdf-merge/'];
self.addEventListener('install', e => e.waitUntil(caches.open(cacheName).then(c => c.addAll(precache))));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate' && precache.includes(u.pathname)) {
    e.respondWith(caches.open(cacheName).then(async c => (await c.match(u.pathname)) || fetch(e.request)));
  }
});`;

  const redirectTarget = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><html><body><h1 id="redirect-landed">${req.url}</h1></body></html>`);
  });
  await new Promise(ready => redirectTarget.listen(0, '127.0.0.1', ready));
  const redirectPort = redirectTarget.address().port;

  const networkNavHits = [];
  const server = createServer(async (req, res) => {
    const request = new URL(req.url, 'http://localhost');
    if (base !== '/' && request.pathname === base.slice(0, -1)) {
      return res.writeHead(308, { Location: base }).end();
    }
    if (!request.pathname.startsWith(base)) return res.writeHead(404).end();
    const rel = decodeURIComponent(request.pathname.slice(base.length));
    if (rel === 'qa-portal-activation/') {
      res.writeHead(204).end();
      activations.emit(request.searchParams.get('tag'));
      return;
    }
    networkNavHits.push({ phase, path: request.pathname });

    if (phase === 'new-301' && (rel === 'compress/' || rel === 'photo/' || rel === 'documents/pdf-merge/')) {
      return res.writeHead(301, {
        Location: `http://127.0.0.1:${redirectPort}/${rel}`,
        'Cache-Control': 'no-store',
      }).end();
    }
    if (phase === 'legacy' && rel === 'sw.js') {
      return res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }).end(legacySw);
    }

    const filePath = resolve(rootDir, './' + rel + (request.pathname.endsWith('/') ? 'index.html' : ''));
    if (!filePath.startsWith(rootDir + sep)) return res.writeHead(404).end();
    try {
      let body = await readFile(filePath);
      const ext = extname(filePath);
      if (rel === 'sw.js') {
        body = Buffer.from(body.toString('utf8') + `\nself.addEventListener('activate',e=>e.waitUntil(fetch(${JSON.stringify(base + 'qa-portal-activation/?tag=phase1')})));`);
      }
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': MIME['.html'] }).end(await readFile(resolve(rootDir, '404.html')));
    }
  });

  await new Promise(ready => server.listen(0, '127.0.0.1', ready));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + base.slice(0, -1);
  const context = await browser.newContext({ colorScheme: 'light' });

  try {
    const page = await context.newPage();
    await page.goto(url + '/');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.evaluate(async b => {
      await caches.open('unrelated-preserve').then(c => c.put('/keep', new Response('ok')));
      await caches.open('image-tools-static-' + b + '-pdf-oldpack').then(c => c.put('/old.wasm', new Response('1')));
    }, base);

    phase = 'new-200';
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state === 'installed');
    // Old controller must remain intact until last client closes.
    assert.ok((await page.evaluate(() => caches.keys())).some(k => k.endsWith('-v1combined')));

    const active = waitForActivation('phase1');
    await page.close();
    await active;

    const fresh = await context.newPage();
    await fresh.goto(url + '/');
    await fresh.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const keys = await fresh.evaluate(() => caches.keys());
    assert.ok(!keys.some(k => k.endsWith('-v1combined')), 'Old combined cache removed');
    assert.ok(!keys.some(k => k.includes('-pdf-oldpack')), 'Orphaned portal PDF cache removed');
    assert.ok(keys.includes('unrelated-preserve'), 'Unrelated cache preserved');

    // Legacy routes are not Cache-First and go directly to the network (HTTP 200 pre-301).
    for (const rel of ['/photo/', '/compress/', '/documents/pdf-merge/']) {
      networkNavHits.length = 0;
      const res = await fresh.goto(url + rel);
      assert.equal(res.status(), 200);
      assert.ok(networkNavHits.some(h => h.path === base.slice(0, -1) + rel));
    }

    // PORTAL / and /en/ continue working offline.
    await context.setOffline(true);
    for (const portalRel of ['/', '/en/']) {
      await fresh.goto(url + portalRel);
      await fresh.locator('#portal-title').waitFor();
    }
    await context.setOffline(false);

    // After 301 is turned on, legacy routes pass through SW to receive real HTTP 301 without Response.error().
    phase = 'new-301';
    for (const rel of ['photo/', 'compress/', 'documents/pdf-merge/']) {
      const seen = [];
      const onResp = r => { if (r.url().includes(rel)) seen.push(r.status()); };
      fresh.on('response', onResp);
      await fresh.goto(url + '/' + rel);
      fresh.off('response', onResp);
      assert.ok(seen.includes(301), `Expected HTTP 301 for ${rel}: ${JSON.stringify(seen)}`);
      assert.equal(await fresh.locator('#redirect-landed').innerText(), '/' + rel);
    }

    await fresh.close();
  } finally {
    await context.close();
    server.closeAllConnections();
    redirectTarget.closeAllConnections();
    await new Promise(done => server.close(done));
    await new Promise(done => redirectTarget.close(done));
  }
}
