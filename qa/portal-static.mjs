import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { verifyPortalInteraction, waitForPortalWorker } from './portal-browser.mjs';

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript',
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.svg': 'image/svg+xml',
};
const oldDir = await mkdtemp(join(tmpdir(), 'goldlexx-portal-'));
let phase = 'old';
let corrupt = '';

async function serve(directory, cors = false) {
  const server = createServer(async (req, res) => {
    const root = resolve(directory());
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!cors && phase === 'new' && (path === '/THIRD-PARTY-NOTICES.txt' ||
      (['/', '/en/'].includes(path) && req.headers['sec-fetch-dest'] !== 'document'))) {
      return res.writeHead(503).end();
    }
    if (!cors && path === '/compress/') return res.writeHead(301, { Location: '/qa-redirect-landing/' }).end();
    if (!cors && path === '/qa-redirect-landing/') return res.writeHead(200).end('redirect landed');
    const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
    try {
      assert.ok(file.startsWith(root + sep));
      let bytes = await readFile(file);
      if (cors && path === corrupt) bytes = Buffer.concat([bytes, Buffer.from('\n/* QA changed bytes */\n')]);
      res.writeHead(200, {
        'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
        ...(cors ? { 'Access-Control-Allow-Origin': '*' } : {}),
      }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  return { server, origin: 'http://127.0.0.1:' + server.address().port };
}

function build(staticHost = '') {
  const env = {
    ...process.env, IMAGE_TOOLS_BASE: '/', IMAGE_TOOLS_DIRECTION: 'portal',
    IMAGE_TOOLS_READY_DIRECTIONS: 'photo,documents', IMAGE_TOOLS_PORTAL_STATIC_ORIGIN: staticHost,
  };
  for (const args of [['node_modules/vite/bin/vite.js', 'build'], ['scripts/static.mjs']]) {
    execFileSync(process.execPath, args, { env, stdio: 'inherit' });
  }
}

const cachesOf = page => page.evaluate(() => caches.keys());
const update = page => page.evaluate(async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  const result = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No SW update result')), 15_000);
    registration.addEventListener('updatefound', () => {
      const { installing } = registration;
      installing.addEventListener('statechange', () => {
        if (['installed', 'redundant'].includes(installing.state)) {
          clearTimeout(timer);
          resolve(installing.state);
        }
      });
    }, { once: true });
  });
  await registration.update();
  return result;
});

const cdn = await serve(() => 'dist-portal-static', true);
const portal = await serve(() => phase === 'old' ? oldDir : 'dist-portal');
const browser = await chromium.launch();
const settings = { viewport: { width: 390, height: 844 }, colorScheme: 'light' };

try {
  build();
  await cp('dist-portal', oldDir, { recursive: true });
  build(cdn.origin);
  const active = await browser.newContext(settings);
  const old = await active.newPage();
  await old.goto(portal.origin);
  await waitForPortalWorker(old);
  await verifyPortalInteraction(old);
  const oldCaches = await cachesOf(old);
  assert.equal(oldCaches.length, 1);
  phase = 'new';

  const clean = await browser.newContext({ ...settings, serviceWorkers: 'block' });
  const first = await clean.newPage();
  const consoleErrors = [];
  const cdnResponses = new Map();
  first.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  first.on('response', response => {
    if (response.url().startsWith(cdn.origin + '/')) cdnResponses.set(new URL(response.url()).pathname, response);
  });
  await first.goto(portal.origin);
  await verifyPortalInteraction(first);
  assert.deepEqual(consoleErrors, []);
  const paths = [...cdnResponses.keys()];
  for (const ext of ['.js', '.css', '.woff2']) assert.ok(paths.some(path => path.endsWith(ext)), ext);
  for (const response of cdnResponses.values()) {
    assert.equal(response.status(), 200);
    assert.equal((await response.allHeaders())['access-control-allow-origin'], '*');
  }
  for (const ext of ['.js', '.css']) {
    corrupt = paths.find(path => path.endsWith(ext));
    const rejected = first.waitForEvent('console', { predicate: message => message.text().includes('integrity') &&
      message.text().includes(corrupt), timeout: 5000 });
    await first.reload();
    await rejected;
  }
  await clean.close();

  corrupt = paths.find(path => path.endsWith('.woff2'));
  assert.equal(await update(old), 'redundant', 'Modified font must fail worker installation');
  assert.deepEqual(await cachesOf(old), oldCaches);
  await verifyPortalInteraction(old);

  // Retry after Chromium rejects the corrupt installation.
  corrupt = '';
  assert.equal(await update(old), 'installed');
  assert.equal((await cachesOf(old)).length, 2);
  await active.setOffline(true);
  await old.reload();
  await verifyPortalInteraction(old);
  await active.setOffline(false);
  await old.close();
  const fresh = await active.newPage();
  await fresh.goto(portal.origin);
  await waitForPortalWorker(fresh);
  await fresh.waitForFunction(async key => !(await caches.keys()).includes(key), oldCaches[0]);
  await active.setOffline(true);
  for (const path of ['/', '/en/']) {
    await fresh.goto(portal.origin + path);
    await verifyPortalInteraction(fresh);
  }
  const notice = await (await fresh.goto(portal.origin + '/THIRD-PARTY-NOTICES.txt')).text();
  assert.equal(notice, await readFile('dist-portal/THIRD-PARTY-NOTICES.txt', 'utf8'));
  await active.close();

  const installed = await browser.newContext(settings);
  const page = await installed.newPage();
  await page.goto(portal.origin);
  await waitForPortalWorker(page);
  const landed = await page.goto(portal.origin + '/compress/');
  assert.equal(landed.url(), portal.origin + '/qa-redirect-landing/');
  assert.equal((await landed.request().redirectedFrom().response()).status(), 301);
  await installed.setOffline(true);
  await page.goto(portal.origin + '/en/');
  await verifyPortalInteraction(page);
  await installed.close();
  console.log('PORTAL Chromium: first visit, CORS/CSP, CSS/JS and fonts, SRI rejection, failed/safe SW updates, offline RU/EN and notices');
} finally {
  await browser.close();
  cdn.server.close();
  portal.server.close();
  await rm(oldDir, { recursive: true, force: true });
}
