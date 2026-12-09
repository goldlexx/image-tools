import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { build } from 'vite';
import { CONSENT_STORAGE_KEY } from '../src/core/analytics.ts';
import { SUPPORT_DONATE_URL } from '../src/i18n.ts';

const MIME = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

export async function verifyAnalytics(browser, cleanDistUrl, base) {
  // 1. Clean production build (no VITE_YM_ID configured) must make 0 external Yandex Metrica requests.
  const cleanCtx = await browser.newContext({ serviceWorkers: 'block' });
  const cleanPage = await cleanCtx.newPage();
  let cleanYmRequests = 0;
  cleanPage.on('request', req => {
    if (req.url().includes('mc.yandex.ru')) cleanYmRequests++;
  });
  await cleanPage.goto(cleanDistUrl + '/photo/');
  await cleanPage.locator('#privacy-settings-btn').click();
  await cleanPage.locator('#privacy-allow-btn').click();
  await cleanPage.locator('#privacy-close-btn').click();
  await cleanPage.locator('#u-featured-grid a[data-nav=compress]').click();
  await cleanPage.waitForURL('**/compress/');
  assert.equal(cleanYmRequests, 0, 'Unconfigured VITE_YM_ID must make 0 Yandex Metrica requests');
  await cleanCtx.close();

  // 2. Instrumented ephemeral Vite build (into OS temp dir, never touching dist/) verifies full consent & goal contract.
  const tmpOut = await mkdtemp(resolve(tmpdir(), 'image-tools-analytics-qa-'));
  const prevYm = process.env.VITE_YM_ID;
  process.env.VITE_YM_ID = '99999999';
  let server;
  let ctx;
  try {
    await build({
      base,
      logLevel: 'silent',
      build: { outDir: tmpOut, emptyOutDir: true },
    });

    server = createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (base !== '/' && u.pathname === base.slice(0, -1)) return res.writeHead(308, { Location: base }).end();
      if (!u.pathname.startsWith(base)) return res.writeHead(404).end();
      const rel = decodeURIComponent(u.pathname.slice(base.length));
      // MPA fallback to built index.html for any route in temp Vite test dir.
      let fp = resolve(tmpOut, './' + rel + (u.pathname.endsWith('/') ? 'index.html' : ''));
      if (!fp.startsWith(tmpOut + sep)) return res.writeHead(404).end();
      try {
        const body = await readFile(fp);
        return res.writeHead(200, { 'Content-Type': MIME[extname(fp)] ?? 'application/octet-stream' }).end(body);
      } catch {
        const shell = await readFile(resolve(tmpOut, 'index.html'));
        return res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(shell);
      }
    });
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    const url = 'http://127.0.0.1:' + server.address().port + base.slice(0, -1);

    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
    let tagRequests = 0;
    const ymCalls = [];

    await ctx.route('https://mc.yandex.ru/**', async route => {
      tagRequests++;
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
        body: `
          (function(){
            var prev = window.ym && window.ym.a ? window.ym.a.slice() : [];
            window.__qaYmLog = window.__qaYmLog || [];
            window.ym = function() {
              window.__qaYmLog.push(Array.prototype.slice.call(arguments));
            };
            for (var i = 0; i < prev.length; i++) {
              window.ym.apply(null, Array.prototype.slice.call(prev[i]));
            }
          })();
        `,
      });
    });
    await ctx.route(SUPPORT_DONATE_URL + '**', route => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));

    const page = await ctx.newPage();
    // Phase A: Before consent -> ZERO Yandex Metrica requests & calls even after full workflow
    await page.goto(url + '/photo/');
    await page.locator('#tool-search-toggle').click();
    await page.locator('#global-tool-search').fill('Сжатие фотографий');
    await page.locator('#tool-search-dialog [data-nav=compress]').click();
    await page.locator('#tool-file-input').waitFor({ state: 'attached' });
    await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
    await page.locator('#compress-start').click();
    await page.locator('#compress-download').waitFor();
    const dl0 = page.waitForEvent('download');
    await page.locator('#compress-download').click();
    await dl0;
    assert.equal(tagRequests, 0, 'Zero Yandex Metrica requests allowed before user consent');
    assert.equal(await page.evaluate(() => Boolean(window.ym)), false, 'window.ym must stay undefined before consent');

    // Phase B: Grant consent -> script loads with strict privacy config AND sends first pageview hit for current page without duplicates
    await page.locator('#privacy-settings-btn').click();
    await page.locator('#privacy-allow-btn').click();
    await page.waitForFunction(() => Array.isArray(window.__qaYmLog) && window.__qaYmLog.some(c => c[1] === 'hit'));
    await page.locator('#privacy-close-btn').click();
    await page.waitForTimeout(50);
    assert.equal(tagRequests, 1);
    const phaseBLog = await page.evaluate(() => window.__qaYmLog);
    const phaseBHits = phaseBLog.filter(c => c[1] === 'hit').map(c => c[2]);
    assert.equal(phaseBHits.length, 1, `Expected single initial hit after consent, got: ${JSON.stringify(phaseBHits)}`);
    assert.ok(phaseBHits[0].endsWith('/compress/'), `First hit should target /compress/, got ${phaseBHits[0]}`);

    // Phase C: Navigate, direct-open /resize/, upload a distinctly named sensitive file, process, download & support click
    const secretFile = await readFile(resolve('qa/fixtures/alpha.png'));
    await page.goto(url + '/resize/?document=private-query');
    await page.waitForFunction(() => Array.isArray(window.__qaYmLog) && window.__qaYmLog.some(c => c[1] === 'reachGoal' && c[2] === 'tool_open'));
    await page.locator('#tool-file-input').setInputFiles({
      name: 'secret-passport-scan-123.png',
      mimeType: 'image/png',
      buffer: secretFile,
    });
    await page.locator('#resize-width').fill('8');
    await page.locator('#compress-start').click();
    await page.locator('#compress-download').waitFor();
    const dl1 = page.waitForEvent('download');
    await page.locator('#compress-download').click();
    await dl1;

    const popupPromise = page.waitForEvent('popup');
    await page.locator('#support-link').click();
    const popup = await popupPromise;
    await popup.close();

    const captured = await page.evaluate(() => window.__qaYmLog);
    const serialized = JSON.stringify(captured);
    assert.ok(!/secret-passport|passport|\.png/i.test(serialized), 'Analytics must never transmit filenames or image data');
    assert.ok(!serialized.includes('private-query'), 'Analytics must never send URL query values');
    assert.ok(!serialized.includes('114826862'), 'Must never reference unrelated counter ID');

    const initCall = captured.find(c => c[0] === 99999999 && c[1] === 'init');
    assert.ok(initCall, 'ym init call missing');
    assert.equal(initCall[2].webvisor, false);
    assert.equal(initCall[2].clickmap, false);
    assert.equal(initCall[2].trackLinks, false);
    assert.equal(initCall[2].sendTitle, false);
    assert.equal(initCall[2].disableYtm, true);

    const goals = captured.filter(c => c[1] === 'reachGoal').map(c => [c[2], c[3]]);
    const toolOpen = goals.find(([g, p]) => g === 'tool_open' && p?.tool === 'resize');
    const toolProcess = goals.find(([g, p]) => g === 'tool_process' && p?.tool === 'resize' && p?.files === 1);
    const toolDownload = goals.find(([g, p]) => g === 'tool_download' && p?.tool === 'resize');
    const supportClick = goals.find(([g]) => g === 'support_click');
    assert.ok(toolOpen && toolProcess && toolDownload && supportClick, `Expected all 4 goals, got: ${JSON.stringify(goals)}`);

    // Phase D: Revoke consent -> destruct called & zero subsequent hits/goals sent
    const countBeforeDeny = captured.length;
    await page.locator('#privacy-settings-btn').click();
    await page.locator('#privacy-deny-btn').click();
    await page.locator('#privacy-close-btn').click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), CONSENT_STORAGE_KEY), 'denied');
    await page.locator('#tool-search-toggle').click();
    await page.locator('#global-tool-search').fill('Сжатие фотографий');
    await page.locator('#tool-search-dialog [data-nav=compress]').click();
    await page.waitForURL('**/compress/');
    await page.waitForTimeout(100);
    const afterDeny = await page.evaluate(() => window.__qaYmLog);
    assert.equal(afterDeny[countBeforeDeny]?.[1], 'destruct');
    assert.equal(afterDeny.length, countBeforeDeny + 1, 'No hits or goals may fire after consent revocation');

    // Phase E: Re-grant consent -> re-initializes and sends fresh hit for current route without duplicates
    await page.locator('#privacy-settings-btn').click();
    await page.locator('#privacy-allow-btn').click();
    await page.waitForFunction(prevLen => Array.isArray(window.__qaYmLog) && window.__qaYmLog.filter(c => c[1] === 'hit').length > prevLen, afterDeny.filter(c => c[1] === 'hit').length);
    await page.locator('#privacy-close-btn').click();
    await page.waitForTimeout(50);
    const afterReallow = await page.evaluate(startIdx => window.__qaYmLog.slice(startIdx), afterDeny.length);
    assert.equal(afterReallow.filter(c => c[1] === 'init').length, 1, 'Should re-init counter on re-consent');
    const reallowHits = afterReallow.filter(c => c[1] === 'hit').map(c => c[2]);
    assert.equal(reallowHits.length, 1, `Expected single hit on re-consent, got ${JSON.stringify(reallowHits)}`);
    assert.ok(reallowHits[0].endsWith('/compress/'), `Re-consent hit should target /compress/, got ${reallowHits[0]}`);
    assert.equal(tagRequests, 2, 'Should reuse loaded tag.js without a third network fetch on re-consent');
    // Hold the opt-in request open while consent is revoked.
    await page.evaluate(key => localStorage.setItem(key, 'denied'), CONSENT_STORAGE_KEY);
    await page.reload();
    let release, started;
    const requested = new Promise(resolve => { started = resolve; });
    const held = new Promise(resolve => { release = resolve; });
    await ctx.route('https://mc.yandex.ru/**', async route => {
      started();
      await held;
      await route.fulfill({status:200, body:'window.__lateCounter = true;'}).catch(() => undefined);
    });
    try {
      await page.locator('#privacy-settings-btn').click();
      await page.locator('#privacy-allow-btn').click();
      await requested;
      await page.locator('#privacy-deny-btn').click();
      assert.equal(await page.locator('script[src*="mc.yandex.ru"]').count(), 0);
    } finally { release(); }

  } finally {
    if (prevYm === undefined) delete process.env.VITE_YM_ID;
    else process.env.VITE_YM_ID = prevYm;
    await ctx?.close();
    if (server) await new Promise(done => server.close(done));
    await rm(tmpOut, { recursive: true, force: true });
  }
}
