import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import { chromium } from 'playwright';
import { activeDocumentIds } from '../src/documents/registry.ts';
import { tools } from '../src/tools.ts';
import { staticOrigin } from '../scripts/portal-static.mjs';
import { verifyPortalInteraction, waitForPortalWorker } from './portal-browser.mjs';

const sha = process.argv[2];
assert.match(sha ?? '', /^[a-f0-9]{40}$/);
const origin = 'https://tools.goldlexx.ru';
const releaseResponse = await fetch(`${staticOrigin}/portal/releases/${sha}.json`, { signal: AbortSignal.timeout(20_000) });
assert.equal(releaseResponse.status, 200);
const manifest = await releaseResponse.json();
assert.equal(manifest.sha, sha);
const files = Object.keys(manifest.files);
const module = files.find(file => file.endsWith('.js'));
assert.ok(module);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const page = await context.newPage();
  const received = new Set();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.ok() && response.url().startsWith(staticOrigin + '/')) received.add(response.url().slice(staticOrigin.length + 1));
  });

  let url;
  for (let attempt = 1; attempt <= 15; attempt++) {
    const candidate = origin + '/?release=' + sha + '&check=' + attempt;
    const response = await context.request.get(candidate, { timeout: 15_000 });
    const html = response.ok() ? await response.text() : '';
    await response.dispose();
    if (html.includes(`name="goldlexx-release" content="${sha}"`) && html.includes(staticOrigin + '/' + module)) {
      url = candidate;
      break;
    }
    await setTimeout(10_000);
  }
  assert.ok(url, 'PORTAL HTML must reference the published module');
  await page.goto(url);
  await verifyPortalInteraction(page);
  await waitForPortalWorker(page);
  for (const ext of ['.js', '.css', '.woff2']) assert.ok([...received].some(file => file.endsWith(ext) && files.includes(file)), ext);

  await context.setOffline(true);
  for (const lang of ['/', '/en/']) {
    await page.goto(origin + lang);
    await verifyPortalInteraction(page);
  }
  const notice = await page.goto(origin + '/THIRD-PARTY-NOTICES.txt');
  assert.ok(notice.ok());
  assert.match(await notice.text(), /SOURCE DOWNLOADS/);
  assert.deepEqual(errors, []);
  console.log('Production Chromium verified a fresh visit, CSS/JS and fonts, search, themes, mobile menu and offline RU/EN and notices.');

  await context.setOffline(false);
  const redirects = ['', '/en'].flatMap(lang => [
    [lang + '/photo/', 'https://photo.goldlexx.ru' + lang + '/'],
    ...tools.map(({ id }) => [lang + '/' + id + '/', 'https://photo.goldlexx.ru' + lang + '/' + id + '/']),
    [lang + '/documents/', 'https://docs.goldlexx.ru' + lang + '/'],
    ...activeDocumentIds.map(id => [lang + '/documents/' + id + '/', 'https://docs.goldlexx.ru' + lang + '/documents/' + id + '/']),
  ]);
  assert.equal(redirects.length, 54);
  for (const [path, destination] of redirects) {
    const response = await context.request.get(origin + path, { maxRedirects: 0, timeout: 15_000 });
    assert.equal(response.status(), 301, path);
    assert.equal(response.headers().location, destination, path);
    await response.dispose();
  }
  console.log('All 54 production redirects returned HTTP 301 with their expected Location.');
} finally {
  await browser.close();
}
