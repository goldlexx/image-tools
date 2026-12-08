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
