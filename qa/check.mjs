import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import axe from 'axe-core';
import { tools, toolPath } from '../src/tools.ts';
import { detectLangFromPath, getLocale, localizedToolPath, stripLangPrefix } from '../src/i18n.ts';
import './headers.mjs';
import './collage-geometry.mjs';
import { verifyAvif } from './avif.mjs';
import { verifyCompression } from './compression.mjs';
import { verifyD11Ux } from './d11-ux.mjs';
import { verifyHeif } from './heif.mjs';
import { verifyI18nInteractive, verifySeoArtifacts, portalSeoExpected } from './i18n-seo.mjs';
import { verifyRegression } from './regression.mjs';
import { verifyResize } from './resize.mjs';
import { verifyStage8 } from './stage8.mjs';
import { verifyTargetCompression } from './target.mjs';
import { verifyToolsExtra } from './tools-extra.mjs';
import { verifySwUpgrade, verifyPortalSwUpgrade } from './sw-upgrade.mjs';
import { ensureDirectionDist } from './direction-dist.mjs';
import { verifyAnalytics } from './analytics.mjs';
import { toggleTheme } from './theme.mjs';
import { base } from '../scripts/base.mjs';
import { inspectFiles, standardImages, heifImages, maxFileBytes } from '../src/core/files.ts';

const resultDir = resolve(process.env.IMAGE_TOOLS_QA_DIR ?? 'qa-results');
await mkdir(resultDir, { recursive: true });
const dist = resolve('dist');
const mime = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.html': 'text/html; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};
const server = createServer(async (req, res) => {
  const request = new URL(req.url, 'http://localhost');
  if (base !== '/' && request.pathname === base.slice(0, -1)) return res.writeHead(308,{Location:base}).end();
  if (!request.pathname.startsWith(base)) return res.writeHead(404).end();
  const path = resolve(dist, './' + decodeURIComponent(request.pathname.slice(base.length)) + (request.pathname.endsWith('/') ? 'index.html' : ''));
  if (!path.startsWith(dist + sep)) return res.writeHead(404).end();
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': mime['.html'] }).end(await readFile(resolve(dist, '404.html')));
  }
});
await new Promise(ready => server.listen(0, '127.0.0.1', ready));
const origin = 'http://127.0.0.1:' + server.address().port;
const url = origin + base.slice(0, -1);
const report = { base, staticRoutes: 0, layouts: 0, axe: 0, browserSmoke: [], regressions: [], flows: [], issues: [] };
const browsers = [];

function observe(page) {
  page.on('pageerror', error => report.issues.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') report.issues.push(message.text());
  });
  page.on('request', request => {
    const address = new URL(request.url());
    if (address.protocol === 'blob:' || address.protocol === 'data:') return;
    if (address.origin !== origin || !address.pathname.startsWith(base) || request.method() !== 'GET') report.issues.push(request.method() + ' ' + request.url());
  });
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') report.issues.push(request.url() + ' ' + request.failure()?.errorText);
  });
}

async function assertLayout(page, path, width, dark, hasPortal = true) {
  const mode = dark ? 'dark' : 'light';
  assert.equal(await page.locator('html').getAttribute('data-theme'), mode, path);
  const fullPath = base.slice(0, -1) + path;
  const lang = detectLangFromPath(fullPath, base);
  const slug = stripLangPrefix(fullPath, base);
  const t = getLocale(lang);
  assert.equal(await page.locator('html').getAttribute('lang'), lang, path);
  const title = page.getByRole('heading', { level: 1 });
  await title.waitFor();
  const tool = tools.find(item => item.id === slug);
  const portal = hasPortal && (path === '/' || path === '/en/');
  assert.equal(await title.innerText(),portal?portalSeoExpected[lang].heading:tool ? t.tools[tool.id].heading : t.homeH1);
  assert.equal(await page.title(), portal?portalSeoExpected[lang].title:tool ? t.tools[tool.id].seoTitle : t.homeSeoTitle);
  const fonts = await page.evaluate(async () => {
    const loaded = await document.fonts.load('700 16px "Manrope Variable"', 'Фото IMAGE');
    return [getComputedStyle(document.body).fontFamily, loaded.length, loaded.every(face => face.status === 'loaded')];
  });
  assert.match(fonts[0], /Manrope Variable/);
  assert.ok(fonts[1] >= 2 && fonts[2], 'Both Latin and Cyrillic Manrope subsets loaded');
  const scrollWidth = await page.locator('html').evaluate(node => node.scrollWidth);
  assert.ok(scrollWidth <= width, `${path} at ${width}px, ${mode}: ${scrollWidth}px`);
  report.layouts++;
}

async function axeCheck(page, context) {
  if (!await page.evaluate(() => Boolean(window.axe))) await page.evaluate(axe.source);
  const result = await page.evaluate(() => window.axe.run({
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  }));
  assert.deepEqual(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), [], context);
  report.axe++;
}

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DQAAAEgQGALFXOsAAAAABJRU5ErkJggg==', 'base64');
const photo = { name: 'Фото.png', mimeType: 'image/png', buffer: png };
const corrupt = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([137,80,78,71,13,10,26,10,0]) };

try {
  assert.equal(tools.length, 12);
  assert.equal(new Set(tools.map(tool => tool.id)).size, tools.length);
  const ruPaths = ['/', '/photo/', ...tools.map(tool => toolPath(tool.id))];
  const enPaths = ['/en/','/en/photo/', ...tools.map(tool => localizedToolPath(tool.id, 'en'))];
  const allRoutePaths = [...ruPaths, ...enPaths];
  for (const path of allRoutePaths) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /\/assets\/(?:index|portal)-.*\.js/);
    report.staticRoutes++;
  }
  await verifySeoArtifacts(dist, base, url);
  report.flows.push('SEO artifacts verified: 28 RU/EN static HTML pages, canonical/hreflang, JSON-LD, sitemap.xml, robots.txt, LGPL-3.0 notices');
  for (const path of ['/unknown/', '/en/unknown/', '/compare/', '/variant-a/', '/variant-c/']) {
    assert.equal((await fetch(url + path)).status, 404, path);
  }

  const sampleAvifBytes = await readFile(resolve('qa/fixtures/sample.avif'));
  const validations = await inspectFiles([
    new File([png], 'aliased.bin', { type: 'image/svg+xml' }),
    new File([sampleAvifBytes], 'modern.heic'),
    new File([], 'empty.jpg'),
    new File([Buffer.from('<svg></svg>')], 'renamed.jpg'),
  ], standardImages, 4);
  assert.deepEqual(validations.photos.map(item => item.mime), ['image/png', 'image/avif']);
  assert.deepEqual(validations.issues.map(item => item.code), ['empty-file', 'unsupported-format']);
  assert.deepEqual((await inspectFiles([new File([png], 'a.png')], heifImages, 1)).issues.map(item => item.code), ['unsupported-format']);
  assert.deepEqual((await inspectFiles([new File([png], 'a.png')], standardImages, 0)).issues.map(item => item.code), ['file-limit']);
  assert.deepEqual((await inspectFiles([new File([new Uint8Array(maxFileBytes + 1)], 'huge.png')], standardImages, 1)).issues.map(item => item.code), ['file-too-large']);
  report.flows.push('File signatures, spoofed MIME, size and count limits');

  const chrome = await chromium.launch();
  browsers.push(chrome);
  const d11 = await chrome.newPage({serviceWorkers:'block'});
  observe(d11);
  await verifyD11Ux(d11, url);
  await d11.close();
  report.flows.push('D11 intake states, PDF chooser and drop, warning before processing, theme icon coordinates');
  const missing = await chrome.newPage({serviceWorkers:'block'});
  assert.equal((await missing.goto(url + '/unknown/')).status(),404);
  await missing.getByRole('heading',{name:'Страница не найдена'}).waitFor();
  await missing.getByRole('link',{name:'Все инструменты',exact:true}).click();
  await missing.waitForURL(url + '/photo/');
  await missing.close();
  const paths = ['/', '/photo/', '/en/photo/', ...tools.map(tool => toolPath(tool.id)), '/en/', '/en/compress/', '/en/crop/', '/en/heic-to-jpg/'];
  for (const dark of [false, true]) {
    const context = await chrome.newContext({ colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
    const page = await context.newPage();
    observe(page);
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of paths) {
        const response = await page.goto(url + path);
        assert.equal(response.status(), 200);
        await assertLayout(page, path, width, dark);
        if (width === 390 || width === 1440) {
          await axeCheck(page, `${path} ${width} ${dark ? 'dark' : 'light'}`);
          if (['/', '/compress/', '/crop/'].includes(path)) {
            await page.screenshot({ path: resolve(resultDir, `${path.split('/')[1] || 'catalog'}-${width}-${dark ? 'dark' : 'light'}.png`) });
          }
        }
      }
    }
    await context.close();
  }

  const context = await chrome.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', colorScheme: 'light', acceptDownloads: true });
  await context.addInitScript(() => {
    const revoke = URL.revokeObjectURL;
    window.revokedPhotoUrls = [];
    URL.revokeObjectURL = url => {
      window.revokedPhotoUrls.push(url);
      revoke(url);
    };
  });
  const page = await context.newPage();
  observe(page);
  const downloads = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await page.goto(url + '/photo/');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('class'), 'skip-link');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'main-content');
  await page.keyboard.press('/');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'global-tool-search');
  await page.locator('#global-tool-search').fill('HEIC');
  await page.locator('#tool-search-dialog [data-nav=heic-to-jpg]').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/heic-to-jpg/');
  await page.locator('#tool-title:focus').waitFor();
  await page.goBack();
  await page.locator('#tool-search-toggle').click();
  await page.locator('#global-tool-search').fill('неизвестный-запрос');
  assert.equal(await page.locator('#tool-search-dialog .search-result').count(),0);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#u-featured-grid a').count(), 4);
  await page.getByRole('button', { name: 'Конвертация (2)' }).click();
  assert.equal(await page.locator('#u-compact-grid a').count(), 2);

  await page.locator('#home-file-input').setInputFiles([photo, { ...photo, name: '<img src=x>.png' }]);
  await page.waitForURL('**/compress/');
  await page.getByRole('img', { name: 'Оригинал выбранного фото' }).waitFor();
  assert.equal(await page.locator('#photo-dimensions').innerText(), '1 × 1 px');
  assert.equal(await page.locator('.u-tag').evaluate(node => getComputedStyle(node).position), 'absolute');
  assert.equal(await page.locator('#photo-name').innerText(), 'Фото.png');
  assert.equal(await page.locator('#queue-tabs .q-tab').count(), 2);
  assert.equal(await page.locator('#compress-start').isEnabled(), true);
  assert.match(await page.locator('#metrics').innerText(), /Результат\s*—/);
  await page.locator('#queue-tabs .q-tab').nth(1).click();
  await page.getByRole('img', { name: 'Оригинал выбранного фото' }).waitFor();
  assert.equal(await page.locator('#photo-name').innerText(), '<img src=x>.png');
  assert.equal(await page.locator('#photo-name img').count(), 0);
  assert.match(await page.locator('#queue-tabs .q-tab:focus').innerText(), /^<img src=x>\.png/);
  await axeCheck(page, 'Preview and file queue');
  await page.screenshot({ path: resolve(resultDir, 'compress-loaded-1440-light.png') });
  await page.locator('#remove-photo').click();
  await page.getByRole('img', { name: 'Оригинал выбранного фото' }).waitFor();
  assert.equal(await page.locator('#photo-name').innerText(), 'Фото.png');
  const old = await page.locator('#preview-image img').getAttribute('src');
  await page.locator('#tool-file-input').setInputFiles({ name: 'invalid.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  assert.match(await page.getByRole('alert').innerText(), /invalid.svg/);
  assert.equal(await page.locator('#preview-image img').getAttribute('src'), old);
  await page.locator('#tool-file-input').setInputFiles(corrupt);
  await page.getByText('Заголовок изображения повреждён', { exact: false }).waitFor();
  const replaced = await page.locator('#preview-image img').getAttribute('src');
  // D7 replaces the old tool shortcuts in the header with direction links.
  // Navigate within the photo SPA via its workspace back link and catalog.
  const backToPhotos=page.locator('#view-tool .subbar a[data-nav="home"]');
  assert.equal(await backToPhotos.getAttribute('href'),base.slice(0,-1)+'/photo/');
  await backToPhotos.click();
  await page.waitForURL(url+'/photo/');
  await page.locator('#utility-title:focus').waitFor();
  // Keep the original URL-disposal assertion in the same JavaScript realm.
  assert.ok(await page.evaluate(objectUrl => window.revokedPhotoUrls.includes(objectUrl), replaced));
  await page.locator('#u-cat-tabs button[data-cat="all"]').click();
  const cropCard=page.locator('#view-home :is(#u-featured-grid,#u-compact-grid) a[data-nav="crop"]');
  assert.equal(await cropCard.count(),1);
  assert.equal(await cropCard.getAttribute('href'),base.slice(0,-1)+toolPath('crop'));
  await cropCard.click();
  await page.waitForURL(url+toolPath('crop'));
  await page.locator('#tool-title:focus').waitFor();
  assert.equal(await page.locator('#tool-title').innerText(),getLocale('ru').tools.crop.heading);
  await page.locator('#tool-file-input').setInputFiles(photo);
  await page.getByRole('img', { name: 'Оригинал выбранного фото' }).waitFor();
  const pngBytes = [...png];
  await page.locator('#preview').evaluate((target, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], 'drop.png', { type: 'image/png' }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, pngBytes);
  await page.waitForFunction(() => document.getElementById('photo-name').textContent === 'drop.png');
  await page.getByRole('img', { name: 'Оригинал выбранного фото' }).waitFor();
  assert.equal(await page.locator('#queue').isHidden(), true);
  await page.screenshot({ path: resolve(resultDir, 'crop-loaded-1440-light.png') });
  await page.setViewportSize({ width: 320, height: 780 });
  await assertLayout(page, '/crop/', 320, false);
  await axeCheck(page, 'Mobile crop with photo');
  // D7 puts language/theme controls inside the mobile drawer.
  const menuButton = page.getByRole('button', { name: 'Меню', exact: true });
  const drawer = page.locator('#mobile-drawer');
  const darkButton = drawer.getByRole('button', { name: getLocale('ru').themeToDark, exact: true });
  const lightButton = drawer.getByRole('button', { name: getLocale('ru').themeToLight, exact: true });
  assert(await page.locator('#theme-toggle').isHidden());
  assert.equal(await menuButton.getAttribute('aria-expanded'), 'false');
  assert(await drawer.isHidden());
  await menuButton.click();
  assert.equal(await menuButton.getAttribute('aria-expanded'), 'true');
  await darkButton.waitFor({state:'visible'});
  assert(await darkButton.isEnabled());
  assert.equal(await darkButton.getAttribute('type'), 'button');
  assert.equal(await darkButton.getAttribute('data-mobile-theme'), '');
  const themeBounds = await darkButton.boundingBox();
  assert.ok(themeBounds && themeBounds.width >= 44 && themeBounds.height >= 44);
  await darkButton.focus();
  assert(await darkButton.evaluate(el => document.activeElement === el));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'mobile-menu-toggle');
  assert.equal(await menuButton.getAttribute('aria-expanded'), 'false');
  assert(await drawer.isHidden());
  await toggleTheme(page);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await page.evaluate(() => localStorage.getItem('image-tools-theme')), 'dark');
  assert.equal(await menuButton.getAttribute('aria-expanded'), 'false');
  assert(await drawer.isHidden());
  await page.reload();
  await assertLayout(page, '/crop/', 320, true);
  assert.equal(await menuButton.getAttribute('aria-expanded'), 'false');
  await menuButton.click();
  await lightButton.waitFor({state:'visible'});
  assert(await lightButton.isEnabled());
  await menuButton.click();
  assert(await drawer.isHidden());
  assert.equal(await page.getByRole('img', { name: 'Оригинал выбранного фото' }).count(), 0);
  assert.deepEqual(downloads, []);
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({colorScheme:'light'});
  await page.evaluate(() => localStorage.clear());
  await verifyCompression(page, url, resultDir, axeCheck);
  await verifyTargetCompression(page, url, 'chromium', resultDir, axeCheck);
  await verifyResize(page, url, 'chromium', resultDir, axeCheck);
  await verifyAvif(page, url, 'chromium', resultDir, axeCheck);
  await verifyHeif(page, url, 'chromium', resultDir, axeCheck);
  await verifyStage8(page, url, 'chromium', resultDir, axeCheck);
  await verifyToolsExtra(page, url, resultDir);
  await verifyI18nInteractive(page, url, axeCheck);
  report.regressions.push(await verifyRegression(page, url, 'chromium', resultDir));
  report.flows.push('All remaining 5 tools (crop keyboard/drag, rotate, adjust, photo-to-pdf, watermark), batch ZIP download, dirty-settings guard and mobile sticky dock');
  report.flows.push('RU/EN localization switching, tool preservation, English processing, error localization and mobile drawer resize close');
  report.flows.push('HEIC to JPG: ISOBMFF header/irot/msf1 checks, lazy libheif-js WASM codec, alpha white fill, exif-6 orientation, quality, batch/errors');
  report.flows.push('AVIF: ISOBMFF header/irot/animated checks, lazy WASM codec, AVIF<->JPG/PNG/WebP/AVIF, alpha, quality, batch/errors');
  report.flows.push('Remove EXIF: lossless JPEG/PNG/WebP metadata strip, ICC preservation/removal, EXIF orientation baking, alpha preservation');
  report.flows.push('Collage: 2-9 limits, reorder/clear, horizontal/vertical/grid, gap 0-40px, background color, contain/cover, JPG/PNG/WebP export');
  report.flows.push('Resize: pixels, aspect lock/fit/stretch, percent 25–200% & 100% passthrough, 5 presets, EXIF 1–8, alpha, limits');
  report.flows.push('Target-size compression: presets, KB/MB, binary search, resize consent, lossless PNG, batch/cancel/retry');
  report.flows.push('Native JPEG, PNG and WebP, EXIF 1–8, alpha, worker cancellation/retry, individual download, limits and replacement');
  report.flows.push('Keyboard, search, filters, history, file queue, literal file names, decode error, URL cleanup, single-file drag/drop, theme persistence');
  await context.close();

  const offline = await chrome.newContext({ colorScheme: 'light' });
  const offlinePage = await offline.newPage();
  observe(offlinePage);
  await offlinePage.goto(url + '/');
  await offlinePage.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await offlinePage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  assert.equal(await offlinePage.evaluate(() => navigator.serviceWorker.ready.then(worker => worker.scope)), url + '/');
  await offline.setOffline(true);
  for (const path of ['/', '/en/']) {
    await offlinePage.goto(url + path);
    await assertLayout(offlinePage, path, 1280, false, true);
  }
  await offlinePage.locator('#portal-tool-search').fill('HEIC');
  assert.ok(await offlinePage.locator('#portal-search-results a').count() >= 1);
  const portalCachePaths = await offlinePage.evaluate(async () => {
    const keys = await caches.keys();
    const cache = await caches.open(keys.find(key => key.startsWith('image-tools-static-')));
    return (await cache.keys()).map(request => new URL(request.url).pathname);
  });
  assert.ok(portalCachePaths.every(path => path.startsWith(base)));
  assert.deepEqual(
    portalCachePaths.map(path => path.slice(base.length - 1)).filter(path => !/^\/(assets|fonts)\//.test(path)).sort(),
    ['/', '/THIRD-PARTY-NOTICES.txt', '/en/', '/favicon.svg']
  );
  await offline.close();

  await verifyPortalSwUpgrade(dist, base, chrome);
  report.flows.push('Combined/portal SW migration: / and /en/ offline preserved, 54 legacy routes pass to network & 301 safely, stale caches purged');

  const photoDist = ensureDirectionDist('photo', base);
  const photoServer = createServer(async (req, res) => {
    const request = new URL(req.url, 'http://localhost');
    if (base !== '/' && request.pathname === base.slice(0, -1)) return res.writeHead(308, { Location: base }).end();
    if (!request.pathname.startsWith(base)) return res.writeHead(404).end();
    const filePath = resolve(photoDist, './' + decodeURIComponent(request.pathname.slice(base.length)) + (request.pathname.endsWith('/') ? 'index.html' : ''));
    if (!filePath.startsWith(photoDist + sep)) return res.writeHead(404).end();
    try {
      res.writeHead(200, { 'Content-Type': mime[extname(filePath)] ?? 'application/octet-stream' }).end(await readFile(filePath));
    } catch {
      res.writeHead(404, { 'Content-Type': mime['.html'] }).end(await readFile(resolve(photoDist, '404.html')));
    }
  });
  await new Promise(ready => photoServer.listen(0, '127.0.0.1', ready));
  const photoOrigin = 'http://127.0.0.1:' + photoServer.address().port;
  const photoUrl = photoOrigin + base.slice(0, -1);
  try {
    const photoOffline = await chrome.newContext({ colorScheme: 'light' });
    const photoPage = await photoOffline.newPage();
    await photoPage.goto(photoUrl + '/');
    await photoPage.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await photoPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    assert.equal(await photoPage.evaluate(() => navigator.serviceWorker.ready.then(worker => worker.scope)), photoUrl + '/');
    await photoOffline.setOffline(true);
    for (const path of ['/', '/compress-target/', '/photo-to-pdf/', '/en/', '/en/compress/', '/heic-to-jpg/']) {
      await photoPage.goto(photoUrl + path);
      await assertLayout(photoPage, path, 1280, false, false);
    }
    await photoPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/sample.heic'));
    await photoPage.locator('#compress-start').click();
    await photoPage.locator('#compress-download').waitFor();
    await photoPage.locator('#tool-file-input').setInputFiles({
      name: 'preview.heif', mimeType: 'image/heif',
      buffer: Buffer.from('00000018667479706d696631000000006d69663168656963', 'hex'),
    });
    await photoPage.getByText('Заголовок изображения повреждён', { exact: false }).waitFor();
    await photoPage.goto(photoUrl + '/compress/');
    await photoPage.locator('#tool-file-input').setInputFiles(photo);
    await photoPage.locator('#compress-start').click();
    await photoPage.locator('#compress-download').waitFor();
    await photoPage.goto(photoUrl + '/convert/');
    await photoPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.avif'));
    await photoPage.locator('[data-convert-format="image/png"]').click();
    await photoPage.locator('#compress-start').click();
    await photoPage.locator('#compress-download').waitFor();
    await photoPage.locator('[data-convert-format="image/avif"]').click();
    await photoPage.locator('#compress-start').click();
    await photoPage.locator('#compress-download').waitFor();
    const cachePaths = await photoPage.evaluate(async () => {
      const keys = await caches.keys();
      const cache = await caches.open(keys.find(key => key.startsWith('image-tools-static-')));
      return (await cache.keys()).map(request => new URL(request.url).pathname);
    });
    assert.ok(cachePaths.every(path => path.startsWith(base)));
    const expectedPhotoPages = ['/', '/en/', ...tools.flatMap(t => [toolPath(t.id), localizedToolPath(t.id, 'en')]), '/favicon.svg', '/THIRD-PARTY-NOTICES.txt'].sort();
    assert.deepEqual(cachePaths.map(path => path.slice(base.length - 1)).filter(path => !/^\/(assets|fonts)\//.test(path)).sort(), expectedPhotoPages);
    await photoOffline.close();

    await verifySwUpgrade(photoDist, base, chrome);
    report.flows.push('PHOTO SW (dist-photo): 26-route offline allowlist, offline HEIC/Compress/AVIF, and 1.x -> 2.0 -> 2.1 non-disruptive upgrade verified');
  } finally {
    photoServer.closeAllConnections();
    await new Promise(done => photoServer.close(done));
  }

  await verifyAnalytics(chrome, url, base);
  report.flows.push('Analytics privacy & goals: 0 requests before consent, no 114826862, Webvisor/clickmap/trackLinks disabled, tool_open/tool_process/tool_download/support_click verified without filename/photo leakage');

  const fallback = await chrome.newContext({serviceWorkers:'block'});
  await fallback.addInitScript(() => {
    window.Worker = class {
      constructor() { throw new Error('Worker disabled by QA'); }
    };
  });
  const fallbackPage = await fallback.newPage();
  observe(fallbackPage);
  await fallbackPage.goto(url + '/compress/');
  await fallbackPage.locator('#tool-file-input').setInputFiles(['alpha.png','12mp.jpg'].map(file => resolve('qa/fixtures', file)));
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#compression-state').textContent));
  assert.match(await fallbackPage.locator('#queue-tabs .q-tab').nth(1).locator('[data-file-state]').getAttribute('title'), /безопасный путь/);
  await fallbackPage.locator('#compress-download').waitFor();
  await fallbackPage.goto(url + '/collage/');
  await fallbackPage.locator('#tool-file-input').setInputFiles(['alpha.png', 'alpha.webp'].map(file => resolve('qa/fixtures', file)));
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  await fallbackPage.locator('#compress-download').waitFor();
  await fallbackPage.goto(url + '/remove-exif/');
  await fallbackPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures', 'exif-1.jpg'));
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  await fallbackPage.locator('#compress-download').waitFor();
  await fallbackPage.goto(url + '/convert/');
  await fallbackPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures', 'alpha.avif'));
  await fallbackPage.locator('[data-convert-format="image/png"]').click();
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  await fallbackPage.locator('#compress-download').waitFor();
  await fallbackPage.locator('[data-convert-format="image/avif"]').click();
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  await fallbackPage.locator('#compress-download').waitFor();
  await fallbackPage.goto(url + '/heic-to-jpg/');
  await fallbackPage.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.heic'));
  await fallbackPage.locator('#compress-start').click();
  await fallbackPage.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  await fallbackPage.locator('#compress-download').waitFor();
  report.flows.push('Forced DOM Canvas fallback up to 4 MP; large source refused');
  await fallback.close();

  for (const engine of [firefox, webkit]) {
    try { await access(engine.executablePath()); }
    catch {
      report.browserSmoke.push(engine.name() + ' skipped: browser binary missing');
      continue;
    }
    const browser = await engine.launch();
    browsers.push(browser);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', serviceWorkers: 'block' });
    observe(page);
    for (const path of ['/', '/photo/', '/en/', '/en/photo/', '/crop/', '/en/compress/', '/convert/', '/heic-to-jpg/']) {
      const response = await page.goto(url + path);
      assert.equal(response.status(), 200);
      await assertLayout(page, path, 390, true);
    }
    await verifyCompression(page, url);
    await verifyTargetCompression(page, url, engine.name());
    await verifyResize(page, url, engine.name());
    await verifyAvif(page, url, engine.name());
    await verifyHeif(page, url, engine.name());
    report.regressions.push(await verifyRegression(page, url, engine.name(), resultDir));
    report.browserSmoke.push(engine.name() + ' ' + browser.version());
  }

  report.browserSmoke.unshift(chromium.name() + ' ' + chrome.version());
  assert.deepEqual(report.issues, []);
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  await Promise.all(browsers.map(browser => browser.close()));
  await new Promise(done => server.close(done));
  await writeFile(resolve(resultDir, 'audit.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
