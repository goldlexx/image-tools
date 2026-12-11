import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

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

async function interact(page) {
  await page.locator('#portal-title').waitFor();
  await page.locator('#portal-tool-search').fill('HEIC');
  await page.locator('#portal-search-results a[href*="heic-to-jpg"]').first().waitFor();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.locator('#mobile-menu-toggle').click();
  await page.locator('#mobile-drawer').waitFor();
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'true');
  await page.locator('[data-mobile-theme]').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme === 'dark' ? 'light' : 'dark');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'false');
  const fonts = await page.evaluate(async () => {
    const faces = await document.fonts.load('700 16px "Manrope Variable"', 'Фото IMAGE');
    return [getComputedStyle(document.body).fontFamily, faces.length, faces.every(face => face.status === 'loaded')];
  });
  assert.match(fonts[0], /Manrope Variable/);
  assert.ok(fonts[1] >= 2 && fonts[2], 'Both Manrope subsets loaded');
}

const controlled = page => page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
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
  await controlled(old);
  await interact(old);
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
  await interact(first);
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
  await interact(old);

  // Retry after Chromium rejects the corrupt installation.
  corrupt = '';
  assert.equal(await update(old), 'installed');
  assert.equal((await cachesOf(old)).length, 2);
  await active.setOffline(true);
  await old.reload();
  await interact(old);
  await active.setOffline(false);
  await old.close();
  const fresh = await active.newPage();
  await fresh.goto(portal.origin);
  await controlled(fresh);
  await fresh.waitForFunction(async key => !(await caches.keys()).includes(key), oldCaches[0]);
  await active.setOffline(true);
  for (const path of ['/', '/en/']) {
    await fresh.goto(portal.origin + path);
    await interact(fresh);
  }
  await active.close();

  const installed = await browser.newContext(settings);
  const page = await installed.newPage();
  await page.goto(portal.origin);
  await controlled(page);
  await installed.setOffline(true);
  await page.goto(portal.origin + '/en/');
  await interact(page);
  await installed.close();
  console.log('PORTAL Chromium: first visit, CORS/CSP, CSS/JS and fonts, SRI rejection, failed/safe SW updates, offline RU/EN');
} finally {
  await browser.close();
  cdn.server.close();
  portal.server.close();
  await rm(oldDir, { recursive: true, force: true });
}
