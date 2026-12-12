import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const fixture = file => resolve('qa/fixtures', file);

async function inspectOutput(resultLocator, expectedMime, expectedExt, maxBytes) {
  const actual = await resultLocator.evaluate(async image => {
    await image.decode();
    const blob = await fetch(image.src).then(r => r.blob());
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    const anchor = document.createElement('a');
    return { type: blob.type, size: blob.size, w: image.naturalWidth, h: image.naturalHeight, bytes, tagName: anchor.tagName };
  });
  assert.equal(actual.type, expectedMime);
  assert.ok(actual.size > 0 && actual.size <= maxBytes, `Expected <= ${maxBytes}, got ${actual.size}`);
  const buf = Buffer.from(actual.bytes);
  if (expectedMime === 'image/jpeg') assert.equal(buf.readUInt16BE(0), 0xffd8);
  if (expectedMime === 'image/png') assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  if (expectedMime === 'image/webp') {
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  assert.ok(expectedExt);
  return { ...actual, buf };
}

export async function verifyTargetCompression(page, url, engine, evidence, audit) {
  const picker = page.locator('#tool-file-input');
  const start = page.locator('#compress-start');
  const error = page.locator('#compression-error');
  const downloadBtn = page.locator('#compress-download');
  const tabs = page.locator('#queue-tabs .q-tab');
  const result = page.locator('#comparison-image img');

  // 1. Small files passthrough (byte-for-byte identical) for JPEG, PNG, and WebP
  await page.goto(url + '/compress-target/');
  const smallFiles = [
    { file: 'exif-1.jpg', mime: 'image/jpeg', ext: '.jpg', dims: [960, 640] },
    { file: 'alpha.png', mime: 'image/png', ext: '.png', dims: [72, 48] },
    { file: 'alpha.webp', mime: 'image/webp', ext: '.webp', dims: [72, 48] },
  ];
  await picker.setInputFiles(smallFiles.map(s => fixture(s.file)));
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 3);
  await page.getByRole('button', { name: '100 КиБ' }).click();
  assert.equal(await page.locator('#target-size').inputValue(), '100');
  await start.click();
  await page.waitForFunction(() => /Готово 3 из 3/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  for (let i = 0; i < smallFiles.length; i++) {
    await tabs.nth(i).click();
    const spec = smallFiles[i];
    const orig = await readFile(fixture(spec.file));
    const out = await inspectOutput(result, spec.mime, spec.ext, 100 * 1024);
    assert.deepEqual([out.w, out.h], spec.dims);
    assert.equal(out.buf.equals(orig), true, `${engine} passthrough byte mismatch for ${spec.file}`);
    if (spec.mime === 'image/png') {
      assert.equal(await page.locator('#result-quality').innerText(), 'Без перекодирования · PNG');
    }
    if (engine === 'chromium') {
      const dlPromise = page.waitForEvent('download');
      await downloadBtn.click();
      const dl = await dlPromise;
      assert.ok(dl.suggestedFilename().endsWith('-compressed' + spec.ext));
      assert.equal((await readFile(await dl.path())).equals(orig), true);
    }
  }

  // 2. EXIF 1-8 compression <= 50 KiB (binary search preserves original resolution when allowResize=false)
  await page.goto(url + '/compress-target/');
  await picker.setInputFiles(Array.from({ length: 8 }, (_, i) => fixture(`exif-${i + 1}.jpg`)));
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 8);
  await page.getByRole('button', { name: '50 КиБ' }).click();
  assert.equal(await page.locator('#allow-resize').isChecked(), false);
  await start.click();
  await page.waitForFunction(() => /Готово 8 из 8/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  for (let i = 0; i < 8; i++) {
    await tabs.nth(i).click();
    const out = await inspectOutput(result, 'image/jpeg', '.jpg', 50 * 1024);
    assert.deepEqual([out.w, out.h], i < 4 ? [960, 640] : [640, 960]);
  }
  if (evidence) {
    await tabs.first().click();
    await audit?.(page, 'Target compression result 1440');
    await page.screenshot({ path: resolve(evidence, 'target-after-1440.png'), fullPage: true });
  }

  // 3. Large photo 24 MP: refused without resize consent, succeeds only after explicit consent
  // Also verify 24 MP passthrough shows original preview in all engines including WebKit (DEF-31-01)
  await page.goto(url + '/compress-target/');
  await picker.setInputFiles(fixture('24mp.jpg'));
  await start.waitFor();
  await page.getByRole('button', { name: '500 КиБ' }).click();
  await start.click();
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  await page.locator('#preview-image img').waitFor();
  assert.equal(await page.locator('#result-quality').innerText(), 'Без перекодирования · JPEG');

  await page.goto(url + '/compress-target/');
  await picker.setInputFiles(fixture('24mp.jpg'));
  await start.waitFor();
  await page.getByRole('button', { name: '100 КиБ' }).click();
  await start.click();
  await error.waitFor();
  assert.match(await error.innerText(), /Разрешите уменьшение/);
  assert.equal((await error.innerText()).includes('выберите ширину'), false);
  assert.equal(await downloadBtn.isHidden(), true);
  assert.equal(await result.count(), 0);
  assert.equal(await page.locator('#target-resize-retry').isHidden(), false);
  await page.locator('#target-resize-retry').click();
  assert.equal(await page.locator('#allow-resize').isChecked(), true);
  await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  const out24 = await inspectOutput(result, 'image/jpeg', '.jpg', 100 * 1024);
  assert.ok(out24.w < 6000 && out24.h < 4000);
  const hasOffscreen = await page.evaluate(() =>
    typeof OffscreenCanvas === 'function'
    && Boolean(new OffscreenCanvas(1, 1).getContext('2d'))
    && typeof OffscreenCanvas.prototype.convertToBlob === 'function');
  if (!hasOffscreen) {
    await page.goto(url + '/compress-target/');
    await picker.setInputFiles(fixture('12mp.jpg'));
    await start.waitFor();
    await page.getByRole('button', { name: '100 КиБ' }).click();
    await start.click();
    await error.waitFor();
    assert.match(await error.innerText(), /Разрешите уменьшение/);
    assert.equal((await error.innerText()).includes('выберите ширину'), false);
    assert.equal(await page.locator('#target-resize-retry').isHidden(), false);
  }
  if (evidence) {
    await page.setViewportSize({ width: 320, height: 780 });
    assert.equal(await page.locator('html').evaluate(n => n.scrollWidth), 320);
    await audit?.(page, 'Target compression mobile 320');
    await page.screenshot({ path: resolve(evidence, 'target-320.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 4. PNG resize proposal (DEF-31-02) & impossible targets (no result emitted)
  await page.goto(url + '/compress-target/');
  await picker.setInputFiles([fixture('opaque.png'), fixture('broken-data.webp')]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 2);
  await page.locator('#target-size').fill('1');
  await start.click();
  await page.waitForFunction(() => /Готово 0 из 2/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  assert.match(await error.innerText(), /PNG сжимается без потерь/);
  assert.equal(await page.locator('#target-resize-retry').isHidden(), false);
  assert.equal(await downloadBtn.isHidden(), true);
  assert.equal(await result.count(), 0);
  assert.match(await tabs.nth(1).locator('[data-file-state]').getAttribute('title'), /Не удалось открыть изображение/);
   assert.equal(await tabs.nth(1).locator('[data-file-state]').innerText(), 'Ошибка');

  await page.goto(url + '/compress-target/');
  await picker.setInputFiles(fixture('exif-1.jpg'));
  await page.locator('#target-size').fill('1');
  await page.locator('#allow-resize').check();
  await start.click();
  await error.waitFor();
  assert.equal(await downloadBtn.isHidden(), true);
  assert.equal(await result.count(), 0);

  // 5. MiB unit HTML5 checkValidity + byte conversion (DEF-31-03) + cancellation & retry
  await page.goto(url + '/compress-target/');
  await picker.setInputFiles(fixture('exif-1.jpg'));
  await start.waitFor();
  await page.locator('#target-unit').selectOption('MiB');
  for (const [val, valid, goalRe] of [
    ['0.5', true, /512 КиБ/],
    ['1', true, /1 МиБ/],
    ['2', true, /2 МиБ/],
    ['50', true, /50 МиБ/],
    ['0.005', false, /—/],
    ['50.01', false, /—/],
  ]) {
    await page.locator('#target-size').fill(val);
    assert.equal(await page.locator('#target-size').evaluate(el => el.checkValidity()), valid, `${engine} MiB validity ${val}`);
    assert.match(await page.locator('#target-goal').innerText(), goalRe);
  }
  if (engine === 'chromium') {
    await page.goto(url + '/compress-target/');
    await picker.setInputFiles(Array.from({ length: 10 }, (_, i) => fixture(i % 2 ? 'exif-1.jpg' : 'alpha.webp')));
    await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 10);
    await page.locator('#target-unit').selectOption('MiB');
    await page.locator('#target-size').fill('0.5');
    assert.match(await page.locator('#target-goal').innerText(), /512 КиБ/);
    await start.click();
    await page.waitForFunction(() => /^[1-9] из 10 завершено/.test(document.querySelector('#compression-state').textContent), null, { timeout: 15000 });
    await page.locator('#compress-cancel').click();
    await page.waitForFunction(() => /Отменено/.test(document.querySelector('#compression-state').textContent));
    await start.click();
    await page.waitForFunction(() => /Готово 10 из 10/.test(document.querySelector('#compression-state').textContent), null, { timeout: 30000 });
  }
}
