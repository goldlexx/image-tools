import assert from 'node:assert/strict';
import { createServer } from 'node:http';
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
      if (phase === 'v2_1') {
        if (rel === 'sw.js') {
          body = Buffer.from(body.toString('utf8').replace('const version = "', 'const version = "21-'), 'utf8');
        } else if (ext === '.html') {
          body = Buffer.from(body.toString('utf8').replace('</head>', '<meta name="qa-release" content="2.1"></head>'), 'utf8');
        }
      }
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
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
    // Wait until new SW activates via skipWaiting + clients.claim and evicts v1 cache
    const deadline = Date.now() + 15000;
    let upgraded = false;
    while (Date.now() < deadline) {
      upgraded = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        const keys = await caches.keys();
        return Boolean(reg?.active) && !reg?.installing && !reg?.waiting && !keys.some(k => k.endsWith('-v1legacy'));
      });
      if (upgraded) break;
      await page.waitForTimeout(100);
    }
    assert.ok(upgraded, 'Upgraded 2.0 service worker must activate and evict legacy v1 cache');

    // Next normal page visit must immediately render 2.0 UI without manual hard refresh
    const freshTab = await context.newPage();
    await freshTab.goto(url + '/');
    await freshTab.locator('#lang-switch').waitFor();
    assert.equal(await freshTab.locator('#v1-marker').count(), 0);
    await freshTab.close();
    await page.close();

    // Phase 3: Active 2.0 user with loaded photo/processing must NOT be interrupted by 2.0 -> 2.1 SW update
    const workPage = await context.newPage();
    await workPage.goto(url + '/compress/');
    await workPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await workPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
    await workPage.waitForFunction(() => document.getElementById('photo-name')?.textContent === 'alpha.png');

    phase = 'v2_1';
    const switchedPromise = workPage.evaluate(() => new Promise(res => {
      navigator.serviceWorker.addEventListener('controllerchange', () => res(true), { once: true });
    }));
    await workPage.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    });
    await switchedPromise;
    // Loaded photo & tool state MUST remain intact without forced reload!
    assert.equal(await workPage.locator('#photo-name').innerText(), 'alpha.png');
    assert.equal(await workPage.locator('meta[name="qa-release"]').count(), 0, 'Busy workspace must not force-reload during photo work');
    await workPage.locator('#compress-start').click();
    await workPage.locator('#compress-download').waitFor({ timeout: 20000 });

    // Clean idle visit in a new tab gets 2.1 immediately via Network-First HTML navigation
    const idlePage = await context.newPage();
    await idlePage.goto(url + '/');
    await idlePage.locator('#lang-switch').waitFor();
    assert.equal(await idlePage.locator('meta[name="qa-release"]').getAttribute('content'), '2.1');

    // Offline resilience still works with the upgraded 2.1 SW
    await context.setOffline(true);
    await idlePage.goto(url + '/en/compress/');
    assert.equal(await idlePage.locator('html').getAttribute('lang'), 'en');
    await idlePage.locator('#compress-start').waitFor({ state: 'attached' });

    await workPage.close();
    await idlePage.close();
  } finally {
    await context.close();
    await new Promise(done => server.close(done));
  }
}
