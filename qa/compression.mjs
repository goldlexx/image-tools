import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const fixture = file => resolve('qa/fixtures', file);
export async function verifyCompression(page, url, evidence, audit) {
  await page.goto(url + '/compress/');
  const picker = page.locator('#tool-file-input');
  const state = page.locator('#compression-state');
  const run = page.locator('#compress-start');
  const tabs = page.locator('#queue-tabs .q-tab');
  const result = page.locator('#comparison-image img');
  await picker.setInputFiles(Array.from({length: 8}, (_, i) => fixture(`exif-${i + 1}.jpg`)));
  await run.waitFor();
  if (evidence) {
    await page.locator('#preview-image img').waitFor();
    await page.screenshot({path: resolve(evidence, 'compression-before.png'), fullPage:true});
    await page.locator('#quality').fill('45');
    await page.evaluate(() => {
      document.querySelector('#compress-start').click();
      document.querySelector('#theme-toggle').click();
      document.querySelector('#compress-cancel').click();
    });
    await page.waitForFunction(() => /Отменено/.test(document.querySelector('#compression-state').textContent));
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.locator('#theme-toggle').click();
  }
  await run.click();
  await page.waitForFunction(() => /Готово \d+ из 8/.test(document.querySelector('#compression-state').textContent), null, {timeout:30000});
  assert.match(await state.innerText(), /Готово 8 из 8/);
  const corners = [[0,1,2,3],[1,0,3,2],[3,2,1,0],[2,3,0,1],[0,2,1,3],[2,0,3,1],[3,1,2,0],[1,3,0,2]];
  const colors = [[197,22,40],[18,106,65],[20,72,219],[238,186,33]];
  for (let i=0; i<8; i++) {
    await tabs.nth(i).click();
    const actual = await result.evaluate(async image => {
      await image.decode();
      const bitmap = await createImageBitmap(await fetch(image.src).then(response => response.blob()));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 2;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        for (let x=0; x<2; x++) for (let y=0; y<2; y++) {
          ctx.drawImage(bitmap, Math.floor((x ? .99:.01)*bitmap.width), Math.floor((y ? .99:.01)*bitmap.height), 1,1,x,y,1,1);
        }
        return {dims:[image.naturalWidth,image.naturalHeight], rgba:[...ctx.getImageData(0,0,2,2).data]};
      } finally {
        bitmap.close();
      }
    });
    assert.deepEqual(actual.dims, i<4 ? [960,640] : [640,960]);
    corners[i].forEach((index, pos) => colors[index].forEach((c, channel) =>
      assert.ok(Math.abs(c-actual.rgba[pos*4+channel])<32, 'orientation '+(i+1)+' '+actual.rgba)));
  }
  if (evidence) {
    await tabs.first().click();
    const before = await readFile(fixture('exif-1.jpg'));
    const output = await result.evaluate(async image => {
      const blob = await fetch(image.src).then(response => response.blob());
      return [blob.type, blob.size];
    });
    assert.equal(output[0], 'image/jpeg');
    assert.ok(output[1] < before.length);
    assert.equal((await page.locator('#result-size').getAttribute('title')).replace(/\s/g,''), output[1]+'Б');
    await page.locator('#comparison-position').fill('27');
    assert.match(await result.evaluate(img => getComputedStyle(img).clipPath), /27%/);
    const downloaded = page.waitForEvent('download');
    await page.locator('#compress-download').click();
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), 'exif-1-compressed.jpg');
    assert.equal((await readFile(await file.path())).length, output[1]);
    assert.deepEqual(await readFile(fixture('exif-1.jpg')), before);
    await page.screenshot({path: resolve(evidence, 'compression-after.png'),fullPage:true});
    await page.setViewportSize({width:320,height:780});
    assert.equal(await page.locator('html').evaluate(node => node.scrollWidth),320);
    await audit?.(page, 'Compression result and comparison on mobile');
    await page.screenshot({path: resolve(evidence, 'compression-320.png'),fullPage:true});
  }
  await page.goto(url + '/compress/');
  await picker.setInputFiles(['alpha.png','opaque.png','alpha.webp','broken-data.webp'].map(fixture));
  await run.click();
  await page.waitForFunction(() => /Готово \d+ из 4/.test(document.querySelector('#compression-state').textContent));
  assert.match(await state.innerText(), /Готово 3 из 4/);
  for (let i=0; i<3; i++) {
    await tabs.nth(i).click();
    const actual = await result.evaluate(async image => {
      await image.decode();
      const blob = await fetch(image.src).then(response => response.blob());
      const bitmap = await createImageBitmap(blob);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        const alpha = [.15,.50,.85].map(x => ctx.getImageData(Math.floor(x*canvas.width),10,1,1).data[3]);
        return [blob.type,...alpha];
      } finally {
        bitmap.close();
      }
    });
    assert.deepEqual(actual, i===1 ? ['image/png',255,255,255] : [i===2 ? 'image/webp' : 'image/png',0,128,255]);
  }
  assert.match(await tabs.nth(3).locator('[data-file-state]').getAttribute('title'), /Не удалось открыть изображение/);

  // A highly optimized, valid 1-bit grayscale PNG must be returned byte-for-byte
  // if re-encoding cannot reduce it. Exercise the same worker/fallback path as normal uploads.
  const chunk = (type, payload) => {
    const body = Buffer.concat([Buffer.from(type), payload]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(payload.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), out.length - 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(256, 0);
  ihdr.writeUInt32BE(256, 4);
  ihdr[8] = 1; // 1-bit grayscale, no interlace.
  const original = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(256 * (1 + 256 / 8)), {level: 9})),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  await page.goto(url + '/compress/');
  await picker.setInputFiles({name:'optimized.png', mimeType:'image/png', buffer:original});
  await run.click();
  await page.locator('#compress-download').waitFor();
  const downloadedOriginal = page.waitForEvent('download');
  await page.locator('#compress-download').click();
  const output = await downloadedOriginal;
  assert.deepEqual(await readFile(await output.path()), original, 'Optimized PNG must remain byte-identical');
  assert.match(await page.locator('#size-warning').innerText(), /Возвращён исходный файл без изменений/);

  // Use two palette entries, one transparent. Pure compression must keep the
  // bytes when the browser's encode is larger, but a requested resize must run.
  ihdr.writeUInt32BE(1280, 0);
  ihdr.writeUInt32BE(64, 4);
  ihdr[9] = 3; // Indexed color.
  const row = Buffer.alloc(161);
  row.fill(255, 81);
  const transparent = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('PLTE', Buffer.from([0, 0, 0, 255, 0, 0])),
    chunk('tRNS', Buffer.from([0])),
    chunk('IDAT', deflateSync(Buffer.concat(Array(64).fill(row)), {level: 9})),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  await page.goto(url + '/compress/');
  await picker.setInputFiles({name:'optimized-alpha.png', mimeType:'image/png', buffer:transparent});
  await run.click();
  const downloadAlpha = page.waitForEvent('download');
  await page.locator('#compress-download').click();
  assert.deepEqual(await readFile(await (await downloadAlpha).path()), transparent);
  await page.locator('#max-width').selectOption('1200');
  await run.click();
  const downloadResize = page.waitForEvent('download');
  await page.locator('#compress-download').click();
  const resized = await readFile(await (await downloadResize).path());
  assert.equal(resized.readUInt32BE(16), 1200, 'Requested resizing must not return the original');
  const alpha = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type:'image/png'}));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return [context.getImageData(5, 5, 1, 1).data[3], context.getImageData(1190, 5, 1, 1).data[3]];
  }, [...resized]);
  assert.deepEqual(alpha, [0, 255], 'Transparency survives requested resizing');

  if (evidence) {
    await page.goto(url + '/compress/');
    await picker.setInputFiles(['12mp.jpg','24mp.jpg','48mp.jpg','wide.jpg','oversize-header.png','animated.png','animated.webp'].map(fixture));
    await run.click();
    assert.match(await page.getByRole('alert').innerText(), /48mp.jpg/);
    assert.match(await page.getByRole('alert').innerText(), /oversize-header.png/);
    assert.match(await page.getByRole('alert').innerText(), /анимированный WebP/);
    await page.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#compression-state').textContent));
    assert.match(await tabs.nth(1).locator('[data-file-state]').getAttribute('title'), /Явно выберите меньшую ширину/);
    await page.locator('#max-width').selectOption('1200');
    await run.click();
    await page.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#compression-state').textContent));
    await tabs.nth(1).click();
    assert.match(await page.locator('#result-size').innerText(), /1200 × 800/);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#replace-photo').click();
    await (await chooser).setFiles(fixture('alpha.png'));
    await page.waitForFunction(() => document.querySelector('#photo-name').textContent === 'alpha.png');
    assert.equal(await tabs.count(), 2);

    await page.goto(url + '/compress/');
    await picker.setInputFiles(fixture('alpha.png'));
    assert.equal(await page.locator('#quality-wrap').isHidden(), true);
  }
}
