import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readHeader } from '../src/core/headers.ts';

async function captureDownloadBytes(page, engine) {
  await page.evaluate(isFirefox => {
    window.__avifDl = undefined;
    const handler = event => {
      const target = event.target;
      if (target instanceof Element && target.matches('a[download]')) {
        if (isFirefox) event.preventDefault();
        window.__avifDl = { url: target.getAttribute('href'), name: target.getAttribute('download') };
        document.removeEventListener('click', handler, true);
      }
    };
    document.addEventListener('click', handler, true);
  }, engine === 'firefox');
  await page.locator('#compress-download').focus();
  await page.keyboard.press('Enter');
  const info = await page.evaluate(async () => {
    const dl = window.__avifDl;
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
      left: sample(8, 24),
      mid: sample(36, 24),
      right: sample(60, 24),
      topRight: sample(c.width - 10, 10),
      bottomLeft: sample(10, c.height - 10),
    };
  }, { data: [...bytes], type: mime });
}

export async function verifyAvif(page, url, engine, resultDir, axeCheck) {
  const fixture = name => resolve('qa/fixtures', name);

  // Check lazy loading: home page must not load WASM or avif codec chunks.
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
    assert.equal(requested.some(u => /\.wasm$|avif/i.test(u)), false, 'Home page must not eagerly load AVIF/WASM');
  }

  await page.goto(url + '/convert/');
  const sampleAvif = await readFile(fixture('sample.avif'));
  const alphaAvif = await readFile(fixture('alpha.avif'));
  const irot6Avif = await readFile(fixture('irot-6.avif'));
  const alphaPng = await readFile(fixture('alpha.png'));
  const alphaWebp = await readFile(fixture('alpha.webp'));
  const exif1Jpg = await readFile(fixture('exif-1.jpg'));
  const exif6Jpg = await readFile(fixture('exif-6.jpg'));

  // 1. AVIF -> JPG (white background for transparent pixels)
  await page.locator('#tool-file-input').setInputFiles({ name: 'alpha.avif', mimeType: 'image/avif', buffer: alphaAvif });
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 1);
  if (axeCheck) await axeCheck(page, 'convert avif loaded');
  await page.locator('[data-convert-format="image/jpeg"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  assert.ok(await page.locator('#compression-error').isHidden(), engine + ' AVIF->JPG error');
  const jpgOut = await captureDownloadBytes(page, engine);
  assert.match(jpgOut.name, /-converted\.jpg$/);
  const jpgHdr = await readHeader(new Blob([jpgOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([jpgHdr.width, jpgHdr.height], [72, 48]);
  const jpgPx = await decodePixels(page, jpgOut.bytes, 'image/jpeg');
  assert.ok(jpgPx.left[0] > 240 && jpgPx.left[1] > 240 && jpgPx.left[2] > 240 && jpgPx.left[3] === 255, 'Transparent area in AVIF->JPG must be white');

  // 2. AVIF -> PNG (alpha preserved)
  await page.locator('[data-convert-format="image/png"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const pngOut = await captureDownloadBytes(page, engine);
  assert.match(pngOut.name, /-converted\.png$/);
  const pngHdr = await readHeader(new Blob([pngOut.bytes], { type: 'image/png' }), 'image/png');
  assert.deepEqual([pngHdr.width, pngHdr.height], [72, 48]);
  const pngPx = await decodePixels(page, pngOut.bytes, 'image/png');
  assert.ok(pngPx.left[3] <= 10, `AVIF->PNG transparent alpha expected <= 10, got ${pngPx.left[3]}`);
  assert.ok(pngPx.mid[3] > 90 && pngPx.mid[3] < 170, `AVIF->PNG semi alpha expected ~128, got ${pngPx.mid[3]}`);
  assert.ok(pngPx.right[3] >= 245, `AVIF->PNG opaque alpha expected >= 245, got ${pngPx.right[3]}`);

  // 3. AVIF -> WebP (alpha preserved)
  await page.locator('[data-convert-format="image/webp"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const webpOut = await captureDownloadBytes(page, engine);
  assert.match(webpOut.name, /-converted\.webp$/);
  const webpHdr = await readHeader(new Blob([webpOut.bytes], { type: 'image/webp' }), 'image/webp');
  assert.deepEqual([webpHdr.width, webpHdr.height], [72, 48]);
  const webpPx = await decodePixels(page, webpOut.bytes, 'image/webp');
  assert.ok(webpPx.left[3] <= 10 && webpPx.mid[3] > 90 && webpPx.mid[3] < 170);

  // 4. JPG / PNG / WebP -> AVIF (batch + alpha + quality + EXIF orientation)
  await page.locator('#remove-photo').click();
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 0);
  await page.locator('#tool-file-input').setInputFiles([
    { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: exif1Jpg },
    { name: 'alpha.png', mimeType: 'image/png', buffer: alphaPng },
    { name: 'alpha.webp', mimeType: 'image/webp', buffer: alphaWebp },
    { name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: exif6Jpg },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 4);
  await page.locator('[data-convert-format="image/avif"]').click();
  await page.locator('#convert-quality').fill('40');
  await page.locator('#convert-quality').dispatchEvent('input');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 4 из 4/.test(document.querySelector('#compression-state').textContent), null, { timeout: 60000 });
  assert.ok(await page.locator('#compression-error').isHidden(), engine + ' batch->AVIF error');

  // Verify JPG -> AVIF quality 40 vs 90
  await page.locator('#queue-tabs .q-tab').nth(0).click();
  const avifQ40 = await captureDownloadBytes(page, engine);
  assert.match(avifQ40.name, /-converted\.avif$/);
  const avifJpgHdr = await readHeader(new Blob([avifQ40.bytes], { type: 'image/avif' }), 'image/avif');
  const origJpgHdr = await readHeader(new Blob([exif1Jpg], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([avifJpgHdr.width, avifJpgHdr.height], [origJpgHdr.width, origJpgHdr.height]);

  // Verify PNG -> AVIF preserves alpha
  await page.locator('#queue-tabs .q-tab').nth(1).click();
  const avifFromPng = await captureDownloadBytes(page, engine);
  const avifPngHdr = await readHeader(new Blob([avifFromPng.bytes], { type: 'image/avif' }), 'image/avif');
  assert.deepEqual([avifPngHdr.width, avifPngHdr.height], [72, 48]);
  // Check via AVIF->PNG roundtrip in browser if WebKit doesn't decode AVIF natively in createImageBitmap
  if (engine !== 'webkit') {
    const px = await decodePixels(page, avifFromPng.bytes, 'image/avif');
    assert.ok(px.left[3] <= 15 && px.mid[3] > 90 && px.mid[3] < 170, 'PNG->AVIF must preserve alpha');
  }

  // Verify WebP -> AVIF
  await page.locator('#queue-tabs .q-tab').nth(2).click();
  const avifFromWebp = await captureDownloadBytes(page, engine);
  const avifWebpHdr = await readHeader(new Blob([avifFromWebp.bytes], { type: 'image/avif' }), 'image/avif');
  assert.deepEqual([avifWebpHdr.width, avifWebpHdr.height], [72, 48]);

  // Verify EXIF orientation 6 JPG -> AVIF preserves visual dimensions
  await page.locator('#queue-tabs .q-tab').nth(3).click();
  const avifFromExif6 = await captureDownloadBytes(page, engine);
  const avifExif6Hdr = await readHeader(new Blob([avifFromExif6.bytes], { type: 'image/avif' }), 'image/avif');
  const origExif6Hdr = await readHeader(new Blob([exif6Jpg], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([avifExif6Hdr.width, avifExif6Hdr.height], [origExif6Hdr.height, origExif6Hdr.width]);

  // Verify higher quality produces larger AVIF for photo.jpg
  await page.locator('#convert-quality').fill('95');
  await page.locator('#convert-quality').dispatchEvent('input');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 4 из 4/.test(document.querySelector('#compression-state').textContent), null, { timeout: 60000 });
  await page.locator('#queue-tabs .q-tab').nth(0).click();
  const avifQ95 = await captureDownloadBytes(page, engine);
  assert.ok(avifQ95.bytes.length > avifQ40.bytes.length, `Expected q95 (${avifQ95.bytes.length}) > q40 (${avifQ40.bytes.length})`);

  // 5. AVIF irot-6 orientation -> PNG (verify rotated 64x96 and red corner moved to top-right)
  await page.locator('#queue-clear').click();
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 0);
  await page.locator('#tool-file-input').setInputFiles({ name: 'irot-6.avif', mimeType: 'image/avif', buffer: irot6Avif });
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 1);
  await page.locator('[data-convert-format="image/png"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
  const irotOut = await captureDownloadBytes(page, engine);
  const irotPngHdr = await readHeader(new Blob([irotOut.bytes], { type: 'image/png' }), 'image/png');
  assert.deepEqual([irotPngHdr.width, irotPngHdr.height], [64, 96]);
  const irotPx = await decodePixels(page, irotOut.bytes, 'image/png');
  assert.ok(irotPx.topRight[0] > 180 && irotPx.topRight[1] < 70, `irot=3 top-right must be red, got ${irotPx.topRight}`);
  assert.ok(irotPx.bottomLeft[2] > 170 && irotPx.bottomLeft[0] < 70, `irot=3 bottom-left must be cyan-blue, got ${irotPx.bottomLeft}`);

  // 6. Error isolation: animated AVIF + broken AVIF + valid sample.avif
  await page.locator('#remove-photo').click();
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 0);
  const animatedAvif = Buffer.from('000000186674797061766973000000006176697361766966', 'hex');
  const brokenAvif = Buffer.from('00000018667479706176696600000000617669666d696631', 'hex');
  await page.locator('#tool-file-input').setInputFiles([
    { name: 'anim.avif', mimeType: 'image/avif', buffer: animatedAvif },
    { name: 'broken.avif', mimeType: 'image/avif', buffer: brokenAvif },
    { name: 'sample.avif', mimeType: 'image/avif', buffer: sampleAvif },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 1);
  assert.match(await page.locator('#tool-alert').innerText(), /anim\.avif/);
  await page.locator('#tool-alert').getByText(/broken\.avif/).waitFor();
  await page.locator('[data-convert-format="image/avif"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));

  // Verify AVIF->AVIF roundtrip works too
  const avifRoundtrip = await captureDownloadBytes(page, engine);
  const avifRtHdr = await readHeader(new Blob([avifRoundtrip.bytes], { type: 'image/avif' }), 'image/avif');
  assert.deepEqual([avifRtHdr.width, avifRtHdr.height], [96, 64]);

  if (resultDir && engine === 'chromium') {
    await page.screenshot({ path: resolve(resultDir, 'convert-avif-1440.png') });
  }
}
