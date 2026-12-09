import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readHeader } from '../src/core/headers.ts';

async function captureDownloadBytes(page, engine) {
  await page.evaluate(isFirefox => {
    window.__heifDl = undefined;
    const handler = event => {
      const target = event.target;
      if (target instanceof Element && target.matches('a[download]')) {
        if (isFirefox) event.preventDefault();
        window.__heifDl = { url: target.getAttribute('href'), name: target.getAttribute('download') };
        document.removeEventListener('click', handler, true);
      }
    };
    document.addEventListener('click', handler, true);
  }, engine === 'firefox');
  await page.locator('#compress-download').focus();
  await page.keyboard.press('Enter');
  const info = await page.evaluate(async () => {
    const dl = window.__heifDl;
    if (!dl?.url) return null;
    const res = await fetch(dl.url);
    const blob = await res.blob();
    return { name: dl.name, type: blob.type, bytes: [...new Uint8Array(await blob.arrayBuffer())] };
  });
  assert.ok(info && info.bytes.length > 0, 'Expected downloaded bytes');
  return { name: info.name, type: info.type, bytes: Buffer.from(info.bytes) };
}

async function decodePixels(page, bytes, mime) {
  return page.evaluate(async ({ data, type }) => {
    const blob = new Blob([new Uint8Array(data)], { type });
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const sample = (x, y) => {
      const i = (y * c.width + x) * 4;
      return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
    };
    return {
      width: c.width,
      height: c.height,
      left: sample(10, 30),
      right: sample(60, 30),
      topCenter: sample(Math.floor(c.width / 2), 6),
      bottomCenter: sample(Math.floor(c.width / 2), Math.max(0, c.height - 10)),
    };
  }, { data: [...bytes], type: mime });
}

export async function verifyHeif(page, url, engine, resultDir, axeCheck) {
  const fixture = name => resolve('qa/fixtures', name);

  // Lazy loading: home page must not eagerly load libheif or WASM chunks.
  if (engine === 'chromium') {
    const requested = [];
    const listener = req => requested.push(req.url());
    page.on('request', listener);
    await page.goto(url + '/');
    await page.waitForLoadState('networkidle');
    await page.goto(url + '/photo/');
    await page.locator('#u-cat-tabs').waitFor({state:'visible'});
    await page.waitForLoadState('networkidle');
    page.off('request', listener);
    assert.equal(requested.some(u => /libheif|heif\.js|\.wasm$/i.test(u)), false, 'Home page must not eagerly load HEIC/WASM');
  }

  await page.goto(url + '/heic-to-jpg/');
  const sampleHeic = await readFile(fixture('sample.heic'));
  const sampleHeif = await readFile(fixture('sample.heif'));
  const alphaHeic = await readFile(fixture('alpha.heic'));
  const exif6Heic = await readFile(fixture('exif-6.heic'));

  // 1. alpha.heic -> JPG: preview renders, draggable comparison divider works, transparent pixels become white
  await page.locator('#tool-file-input').setInputFiles({ name: 'alpha.heic', mimeType: 'image/heic', buffer: alphaHeic });
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 1);
  await page.locator('#preview-image img').evaluate(img => img.decode());
  assert.match(await page.locator('#photo-dimensions').innerText(), /80 × 60 px/);
  assert.notEqual(await page.locator('#source-size').innerText(), '');
  if (axeCheck) await axeCheck(page, 'heic loaded');

  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  assert.ok(await page.locator('#compression-error').isHidden(), engine + ' HEIC->JPG error');
  assert.match(await page.locator('#result-size').innerText(), /80 × 60 px · JPEG/);

  // Test draggable comparison divider
  const divider = page.locator('#comparison-divider');
  await divider.waitFor({ state: 'visible' });
  await divider.scrollIntoViewIfNeeded();
  const box = await divider.boundingBox();
  assert.ok(box && box.width > 0);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 40, box.y + box.height / 2);
  await page.mouse.up();
  assert.notEqual(await divider.getAttribute('aria-valuenow'), '50');

  if (resultDir && engine === 'chromium') {
    await page.screenshot({ path: resolve(resultDir, 'heic-to-jpg-1440-light.png') });
  }

  const alphaOut = await captureDownloadBytes(page, engine);
  assert.match(alphaOut.name, /-converted\.jpg$/);
  const alphaHdr = await readHeader(new Blob([alphaOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([alphaHdr.width, alphaHdr.height], [80, 60]);
  const alphaPx = await decodePixels(page, alphaOut.bytes, 'image/jpeg');
  assert.ok(alphaPx.left[0] > 240 && alphaPx.left[1] > 240 && alphaPx.left[2] > 240 && alphaPx.left[3] === 255, 'Transparent area in alpha.heic -> JPG must be white');
  assert.ok(alphaPx.right[2] > 180 && alphaPx.right[0] < 80, 'Opaque blue half must be preserved');

  // 2. EXIF / irot orientation 6: portrait 40x60 with red bar on top
  await page.locator('#queue-tabs .q-remove').first().click();
  await page.locator('#tool-file-input').setInputFiles({ name: 'exif-6.heic', mimeType: 'image/heic', buffer: exif6Heic });
  await page.waitForFunction(() => /40 × 60 px/.test(document.querySelector('#photo-dimensions').textContent));
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const exif6Out = await captureDownloadBytes(page, engine);
  const exif6Px = await decodePixels(page, exif6Out.bytes, 'image/jpeg');
  assert.deepEqual([exif6Px.width, exif6Px.height], [40, 60]);
  assert.ok(exif6Px.topCenter[0] > 180 && exif6Px.topCenter[2] < 80, 'EXIF 6 portrait top bar must be red');
  assert.ok(exif6Px.bottomCenter[2] > 150 && exif6Px.bottomCenter[0] < 80, 'EXIF 6 portrait bottom must be blue');

  // 3. Quality slider effect: 40% vs 95% on rich sample.heic
  await page.locator('#remove-photo').click();
  await page.locator('#tool-file-input').setInputFiles({ name: 'sample.heic', mimeType: 'image/heic', buffer: sampleHeic });
  await page.locator('#heif-quality').fill('40');
  await page.locator('#heif-quality').dispatchEvent('input');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const q40Out = await captureDownloadBytes(page, engine);

  await page.locator('#heif-quality').fill('95');
  await page.locator('#heif-quality').dispatchEvent('input');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const q95Out = await captureDownloadBytes(page, engine);
  assert.ok(q95Out.bytes.length > q40Out.bytes.length, `Expected JPG q95 (${q95Out.bytes.length}) > q40 (${q40Out.bytes.length})`);

  // 4. Batch: sample.heic + sample.heif (mif1) + corrupt mdat bitstream (header valid, decode fails cleanly)
  const mdatPos = sampleHeic.indexOf('mdat');
  assert.ok(mdatPos > 0);
  const corruptBitstream = Buffer.from(sampleHeic);
  for (let i = mdatPos + 8; i < corruptBitstream.length; i++) corruptBitstream[i] = 0;

  await page.locator('#remove-photo').click();
  await page.locator('#tool-file-input').setInputFiles([
    { name: 'sample.heic', mimeType: 'image/heic', buffer: sampleHeic },
    { name: 'sample.heif', mimeType: 'image/heif', buffer: sampleHeif },
    { name: 'broken-frame.heic', mimeType: 'image/heic', buffer: corruptBitstream },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 3);
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 2 из 3/.test(document.querySelector('#compression-state').textContent));
  assert.equal(await page.locator('#queue-tabs .q-tab').nth(2).locator('[data-file-state]').innerText(), 'Ошибка');
  assert.match(await page.locator('#queue-tabs .q-tab').nth(2).locator('[data-file-state]').getAttribute('title'), /Не удалось открыть изображение/);

  // Switch to sample.heif tab and download JPG
  await page.locator('#queue-tabs .q-tab').nth(1).click();
  const heifOut = await captureDownloadBytes(page, engine);
  assert.match(heifOut.name, /^sample-converted\.jpg$/);
  const heifHdr = await readHeader(new Blob([heifOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([heifHdr.width, heifHdr.height], [80, 60]);

  // Animated msf1 sequence rejection & clear queue
  await page.locator('#tool-file-input').setInputFiles({
    name: 'seq.heif', mimeType: 'image/heif',
    buffer: Buffer.from('00000018667479706d736631000000006d7366316d696631', 'hex'),
  });
  await page.waitForFunction(() => /серии HEIC\/HEIF/i.test(document.querySelector('#tool-alert').textContent));
  await page.locator('#queue-clear').click();
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 0);
}
