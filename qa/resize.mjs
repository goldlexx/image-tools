import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const fixture = file => resolve('qa/fixtures', file);

async function inspectResult(resultLocator, expectedMime, expectedDims) {
  const actual = await resultLocator.evaluate(async image => {
    await image.decode();
    const blob = await fetch(image.src).then(r => r.blob());
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    return { type: blob.type, size: blob.size, w: image.naturalWidth, h: image.naturalHeight, bytes };
  });
  assert.equal(actual.type, expectedMime);
  assert.deepEqual([actual.w, actual.h], expectedDims);
  const buf = Buffer.from(actual.bytes);
  if (expectedMime === 'image/jpeg') assert.equal(buf.readUInt16BE(0), 0xffd8);
  if (expectedMime === 'image/png') assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  if (expectedMime === 'image/webp') {
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  return { ...actual, buf };
}

export async function verifyResize(page, url, engine, evidence, audit) {
  const picker = page.locator('#tool-file-input');
  const start = page.locator('#compress-start');
  const error = page.locator('#compression-error');
  const downloadBtn = page.locator('#compress-download');
  const tabs = page.locator('#queue-tabs .q-tab');
  const result = page.locator('#comparison-image img');

  // 1. Pixels mode: width auto-recalculates height, height auto-recalculates width, EXIF 1-8
  await page.goto(url + '/resize/');
  await picker.setInputFiles(Array.from({ length: 8 }, (_, i) => fixture(`exif-${i + 1}.jpg`)));
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 8);
  await page.locator('#resize-width').fill('480');
  assert.equal(await page.locator('#resize-height').inputValue(), '320');
  await page.locator('#resize-height').fill('400');
  assert.equal(await page.locator('#resize-width').inputValue(), '600');
  await page.locator('#resize-width').fill('480');
  assert.equal(await page.locator('#resize-height').inputValue(), '320');
  await start.click();
  await page.waitForFunction(() => /Готово 8 из 8/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });

  const corners = [[0,1,2,3],[1,0,3,2],[3,2,1,0],[2,3,0,1],[0,2,1,3],[2,0,3,1],[3,1,2,0],[1,3,0,2]];
  const colors = [[197,22,40],[18,106,65],[20,72,219],[238,186,33]];
  for (let i = 0; i < 8; i++) {
    await tabs.nth(i).click();
    const expectedDims = i < 4 ? [480, 320] : [480, 720];
    const out = await inspectResult(result, 'image/jpeg', expectedDims);
    assert.ok(out.size > 0);
    const rgba = await result.evaluate(async image => {
      await image.decode();
      const bitmap = await createImageBitmap(await fetch(image.src).then(r => r.blob()));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 2;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) {
          ctx.drawImage(bitmap, Math.floor((x ? 0.99 : 0.01) * bitmap.width), Math.floor((y ? 0.99 : 0.01) * bitmap.height), 1, 1, x, y, 1, 1);
        }
        return [...ctx.getImageData(0, 0, 2, 2).data];
      } finally {
        bitmap.close();
      }
    });
    corners[i].forEach((index, pos) => colors[index].forEach((c, ch) =>
      assert.ok(Math.abs(c - rgba[pos * 4 + ch]) < 32, `resize orientation ${i + 1} ${rgba}`)));
  }

  if (evidence) {
    await tabs.first().click();
    await audit?.(page, 'Resize result 1440');
    await page.screenshot({ path: resolve(evidence, 'resize-after-1440.png'), fullPage: true });
  }

  // 2. Fit-into-bounds with keepAspect=true vs non-proportional stretch warning with keepAspect=false
  await page.goto(url + '/resize/');
  await picker.setInputFiles([fixture('exif-1.jpg'), fixture('exif-5.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 2);
  await page.locator('#resize-fit-bounds').check();
  await page.locator('#resize-width').fill('500');
  await page.locator('#resize-height').fill('500');
  await start.click();
  await page.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await tabs.nth(0).click();
  await inspectResult(result, 'image/jpeg', [500, 333]);
  await tabs.nth(1).click();
  await inspectResult(result, 'image/jpeg', [333, 500]);

  await page.locator('#resize-keep-aspect').uncheck();
  await page.locator('#resize-width').fill('300');
  await page.locator('#resize-height').fill('300');
  assert.equal(await page.locator('#resize-distortion-warning').isHidden(), false);
  await start.click();
  await page.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await inspectResult(result, 'image/jpeg', [300, 300]);

  // 3. Percent mode: 100% passthrough byte-for-byte for JPEG, PNG, WebP; plus 200% upscale & transparency
  await page.goto(url + '/resize/');
  const passthroughSet = [
    { file: 'exif-1.jpg', mime: 'image/jpeg', ext: '.jpg', dims: [960, 640] },
    { file: 'alpha.png', mime: 'image/png', ext: '.png', dims: [72, 48] },
    { file: 'alpha.webp', mime: 'image/webp', ext: '.webp', dims: [72, 48] },
  ];
  await picker.setInputFiles(passthroughSet.map(s => fixture(s.file)));
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 3);
  await page.getByRole('button', { name: 'Проценты', exact: true }).click();
  await page.getByRole('button', { name: '100%', exact: true }).click();
  await start.click();
  await page.waitForFunction(() => /Готово 3 из 3/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  for (let i = 0; i < passthroughSet.length; i++) {
    await tabs.nth(i).click();
    const spec = passthroughSet[i];
    const orig = await readFile(fixture(spec.file));
    const out = await inspectResult(result, spec.mime, spec.dims);
    assert.equal(out.buf.equals(orig), true, `${engine} resize 100% byte mismatch for ${spec.file}`);
    assert.match(await page.locator('#result-quality').innerText(), /Без перекодирования/);
    if (engine === 'chromium') {
      const [dl] = await Promise.all([page.waitForEvent('download'), downloadBtn.click()]);
      assert.ok(dl.suggestedFilename().endsWith('-resized' + spec.ext));
      assert.equal((await readFile(await dl.path())).equals(orig), true);
    }
  }

  // Upscale 200% + alpha preservation on PNG & WebP
  await tabs.nth(1).click();
  assert.equal(await page.locator('#resize-advanced').isHidden(), true);
  await page.getByRole('button', { name: '200%', exact: true }).click();
  await start.click();
  await page.waitForFunction(() => /Готово 3 из 3/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await tabs.nth(1).click();
  await inspectResult(result, 'image/png', [144, 96]);
  await tabs.nth(2).click();
  await inspectResult(result, 'image/webp', [144, 96]);

  // Decimal comma & dot input + strict validation in percent mode
  await tabs.nth(0).click();
  const pctInput = page.locator('#resize-percent');
  assert.equal(await pctInput.getAttribute('inputmode'), 'decimal');
  await pctInput.fill('33,5');
  assert.equal(await page.locator('#resize-preview-dims').innerText(), '322 × 214 px');
  await pctInput.fill('0,5');
  await start.click();
  await error.waitFor();
  assert.match(await error.innerText(), /от 1 до 1000/);
  await pctInput.fill('33,,5');
  await start.click();
  await error.waitFor();
  await pctInput.fill('33,5');
  await start.click();
  await page.waitForFunction(() => /Готово 3 из 3/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await tabs.nth(0).click();
  await inspectResult(result, 'image/jpeg', [322, 214]);

  // 4. Presets & limits: 24 MP -> 12 MP limit refusal, then HD preset succeeds without cropping
  await page.goto(url + '/resize/');
  await picker.setInputFiles(fixture('24mp.jpg'));
  await start.waitFor();
  await page.getByRole('button', { name: 'Проценты', exact: true }).click();
  await page.getByRole('button', { name: '100%', exact: true }).click();
  await start.click();
  await error.waitFor();
  assert.match(await error.innerText(), /12 Мп/);
  assert.equal(await downloadBtn.isHidden(), true);

  await page.getByRole('button', { name: 'Пресеты', exact: true }).click();
  await page.getByRole('button', { name: /HD · до 1280 × 720/ }).click();
  await start.click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await inspectResult(result, 'image/jpeg', [1080, 720]);

  if (evidence) {
    await page.setViewportSize({ width: 320, height: 780 });
    assert.equal(await page.locator('html').evaluate(n => n.scrollWidth), 320);
    await audit?.(page, 'Resize mobile 320');
    await page.screenshot({ path: resolve(evidence, 'resize-320.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}
