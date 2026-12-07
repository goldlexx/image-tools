import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readHeader } from '../src/core/headers.ts';
import { inspectMetadataPresence } from '../src/core/metadata.ts';

function pngChunk(kind, data = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(kind), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), out.length - 4);
  return out;
}

function jpegSegment(marker, payload) {
  const out = Buffer.alloc(4 + payload.length);
  out[0] = 0xff;
  out[1] = marker;
  out.writeUInt16BE(payload.length + 2, 2);
  payload.copy(out, 4);
  return out;
}

function buildInjectedJpeg(baseJpeg) {
  assert.equal(baseJpeg.readUInt16BE(0), 0xffd8);
  // Strip any existing APP1 from base so our synthetic metadata is deterministic.
  const segments = [Buffer.from([0xff, 0xd8])];
  const app1Exif = jpegSegment(0xe1, Buffer.from('Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x01\0\0\0\0\0\0\0', 'binary'));
  const app1Xmp = jpegSegment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude=55.75</x:xmpmeta>', 'utf8'));
  const app13Iptc = jpegSegment(0xed, Buffer.from('Photoshop 3.0\0\x38\x42\x49\x4d\x04\x04\0\0\0\0\0\x06test', 'binary'));
  const comSeg = jpegSegment(0xfe, Buffer.from('Camera Model XYZ Software 1.0', 'utf8'));
  const iccData = Buffer.alloc(24);
  Buffer.from('ICC_PROFILE\0').copy(iccData, 0);
  iccData[12] = 1;
  iccData[13] = 1;
  const app2Icc = jpegSegment(0xe2, iccData);
  segments.push(app1Exif, app1Xmp, app13Iptc, comSeg, app2Icc, baseJpeg.subarray(2));
  return Buffer.concat(segments);
}

function buildInjectedPng(basePng) {
  const ihdr = basePng.subarray(0, 33);
  const rest = basePng.subarray(33);
  const srgb = pngChunk('sRGB', Buffer.from([0]));
  const exif = pngChunk('eXIf', Buffer.from('II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x01\0\0\0\0\0\0\0', 'binary'));
  const text = pngChunk('tEXt', Buffer.from('Author\0Alice PhoneCam', 'latin1'));
  const itxt = pngChunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>', 'utf8'));
  const timeBuf = Buffer.alloc(7);
  timeBuf.writeUInt16BE(2026, 0);
  timeBuf[2] = 12; timeBuf[3] = 6; timeBuf[4] = 10; timeBuf[5] = 30; timeBuf[6] = 0;
  return Buffer.concat([ihdr, srgb, exif, text, itxt, pngChunk('tIME', timeBuf), rest]);
}

function buildInjectedWebp(baseWebp) {
  assert.equal(baseWebp.toString('ascii', 0, 4), 'RIFF');
  assert.equal(baseWebp.toString('ascii', 8, 12), 'WEBP');
  // Inspect existing chunks after byte 12.
  const chunks = [];
  let at = 12;
  let hasVp8x = false;
  let widthMinus1 = 0;
  let heightMinus1 = 0;
  let flags = 0x10; // alpha
  while (at + 8 <= baseWebp.length) {
    const kind = baseWebp.toString('ascii', at, at + 4);
    const len = baseWebp.readUInt32LE(at + 4);
    const padded = len + (len % 2);
    const raw = baseWebp.subarray(at, at + 8 + padded);
    if (kind === 'VP8X') {
      hasVp8x = true;
      flags = raw[8];
      widthMinus1 = raw.readUIntLE(12, 3);
      heightMinus1 = raw.readUIntLE(15, 3);
    } else if (kind === 'VP8 ' || kind === 'VP8L' || kind === 'ALPH') {
      chunks.push(raw);
    }
    at += 8 + padded;
  }
  if (!hasVp8x) {
    // Parse VP8L dimensions
    const bits = baseWebp.readUInt32LE(21);
    widthMinus1 = bits & 0x3fff;
    heightMinus1 = (bits >>> 14) & 0x3fff;
  }
  const makeChunk = (tag, data) => {
    const pad = data.length % 2;
    const out = Buffer.alloc(8 + data.length + pad);
    out.write(tag, 0, 'ascii');
    out.writeUInt32LE(data.length, 4);
    data.copy(out, 8);
    return out;
  };
  const vp8xPayload = Buffer.alloc(10);
  vp8xPayload[0] = flags | 0x20 | 0x08 | 0x04; // ICCP + EXIF + XMP (+ existing Alpha)
  vp8xPayload.writeUIntLE(widthMinus1, 4, 3);
  vp8xPayload.writeUIntLE(heightMinus1, 7, 3);
  const iccp = makeChunk('ICCP', Buffer.from('FAKE_ICC_DATA_FOR_QA'));
  const exif = makeChunk('EXIF', Buffer.from('II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x01\0\0\0\0\0\0\0', 'binary'));
  const xmp = makeChunk('XMP ', Buffer.from('<x:xmpmeta>secret</x:xmpmeta>'));
  const body = Buffer.concat([makeChunk('VP8X', vp8xPayload), iccp, ...chunks, exif, xmp]);
  const out = Buffer.alloc(12 + body.length);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(4 + body.length, 4);
  out.write('WEBP', 8, 'ascii');
  body.copy(out, 12);
  return out;
}

async function decodeImagePixels(page, bytes, mime) {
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
    const hasAlpha = img.data.some((_, idx) => idx % 4 === 3 && img.data[idx] < 255);
    return { width: c.width, height: c.height, hasAlpha, sampleTopLeft: sample(0, 0), sampleCenter: sample(Math.floor(c.width / 2), Math.floor(c.height / 2)), pixels: Array.from(img.data) };
  }, { data: [...bytes], type: mime });
}

async function makeSolidPng(page, width, height, rgba) {
  const arr = await page.evaluate(async ({ w, h, color }) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, { w: width, h: height, color: rgba });
  return Buffer.from(arr);
}

export async function verifyStage8(page, url, engine, resultDir, axeCheck) {
  const fixture = name => resolve('qa/fixtures', name);

  // 1. /remove-exif/ verification
  await page.goto(url + '/remove-exif/');
  const baseJpg = await readFile(fixture('exif-1.jpg'));
  const jpgWithMeta = buildInjectedJpeg(baseJpg);
  const basePng = await readFile(fixture('alpha.png'));
  const pngWithMeta = buildInjectedPng(basePng);
  const baseWebp = await readFile(fixture('alpha.webp'));
  const webpWithMeta = buildInjectedWebp(baseWebp);
  const exif6Jpg = await readFile(fixture('exif-6.jpg'));

  const jpgOrigHeader = await readHeader(new Blob([jpgWithMeta], { type: 'image/jpeg' }), 'image/jpeg');
  const pngOrigHeader = await readHeader(new Blob([pngWithMeta], { type: 'image/png' }), 'image/png');
  const webpOrigHeader = await readHeader(new Blob([webpWithMeta], { type: 'image/webp' }), 'image/webp');
  const exif6OrigHeader = await readHeader(new Blob([exif6Jpg], { type: 'image/jpeg' }), 'image/jpeg');

  await page.locator('#tool-file-input').setInputFiles([
    { name: 'meta.jpg', mimeType: 'image/jpeg', buffer: jpgWithMeta },
    { name: 'meta.png', mimeType: 'image/png', buffer: pngWithMeta },
    { name: 'meta.webp', mimeType: 'image/webp', buffer: webpWithMeta },
    { name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: exif6Jpg },
    { name: 'clean.png', mimeType: 'image/png', buffer: await readFile(fixture('opaque.png')) },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 5);
  if (axeCheck) await axeCheck(page, 'remove-exif loaded');

  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 5 из 5/.test(document.querySelector('#compression-state').textContent));
  assert.ok(await page.locator('#compression-error').isHidden(), engine + ' remove-exif error');

  const dl = async () => {
    if(engine==='firefox')await page.evaluate(()=>{
      window.stage8Link=undefined;
      document.addEventListener('click',function capture(event){
        if(!event.target.matches('a[download]'))return;
        window.stage8Link={name:event.target.download,url:event.target.href};
        if(event.target.download.endsWith('.webp'))event.preventDefault();
        document.removeEventListener('click',capture,true);
      },true);
    });
    const button=page.locator('#compress-download');
    if(engine==='firefox')await button.focus();
    const [item]=await Promise.all([
      page.waitForEvent('download',{timeout:5000}).catch(()=>undefined),
      engine==='firefox'?page.keyboard.press('Enter'):button.click()
    ]);
    if(item)return {name:item.suggestedFilename(),bytes:await readFile(await item.path())};
    // The Firefox Windows runner can stall on WebP navigation. Validate the real download link and Blob.
    if(engine!=='firefox')return null;
    const link=await page.evaluate(async()=>{
      const link=window.stage8Link;
      if(!link?.name.endsWith('.webp')||!link.url.startsWith('blob:'))return null;
      const response=await fetch(link.url);
      if(!response.ok)throw Error('Missing local WebP download');
      return {name:link.name,bytes:Array.from(new Uint8Array(await response.arrayBuffer()))};
    });
    return link?{name:link.name,bytes:Buffer.from(link.bytes)}:null;
  };

  // Check item 0: JPEG with EXIF/GPS/XMP/IPTC/COM + ICC
  await page.locator('#queue-tabs .q-tab').nth(0).click();
  assert.match(await page.locator('#result-quality').innerText(), /Без перекодирования/);
  assert.match(await page.locator('#result-quality').innerText(), /ICC сохранён/);
  const jpgOut = await dl();
  assert.ok(jpgOut && /-clean\.jpg$/.test(jpgOut.name));
  const jpgOutHeader = await readHeader(new Blob([jpgOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([jpgOutHeader.width, jpgOutHeader.height, jpgOutHeader.orientation], [jpgOrigHeader.width, jpgOrigHeader.height, 1]);
  const jpgMetaCheck = await inspectMetadataPresence(new Blob([jpgOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual(jpgMetaCheck.segments, []);
  assert.equal(jpgMetaCheck.hasIcc, true);

  // Check item 1: PNG with eXIf/tEXt/iTXt/tIME + sRGB + alpha
  await page.locator('#queue-tabs .q-tab').nth(1).click();
  assert.match(await page.locator('#result-quality').innerText(), /Без перекодирования/);
  const pngOut = await dl();
  assert.ok(pngOut && /-clean\.png$/.test(pngOut.name));
  const pngOutHeader = await readHeader(new Blob([pngOut.bytes], { type: 'image/png' }), 'image/png');
  assert.deepEqual([pngOutHeader.width, pngOutHeader.height, pngOutHeader.orientation], [pngOrigHeader.width, pngOrigHeader.height, 1]);
  const pngMetaCheck = await inspectMetadataPresence(new Blob([pngOut.bytes], { type: 'image/png' }), 'image/png');
  assert.deepEqual(pngMetaCheck.segments, []);
  assert.equal(pngMetaCheck.hasIcc, true);
  const pngPixels = await decodeImagePixels(page, pngOut.bytes, 'image/png');
  assert.equal(pngPixels.hasAlpha, true, 'PNG transparency must be preserved');

  // Check item 2: WebP with VP8X + EXIF + XMP + ICCP + alpha
  await page.locator('#queue-tabs .q-tab').nth(2).click();
  assert.match(await page.locator('#result-quality').innerText(), /Без перекодирования/);
  const webpOut = await dl();
  assert.ok(webpOut && /-clean\.webp$/.test(webpOut.name));
  const webpOutHeader = await readHeader(new Blob([webpOut.bytes], { type: 'image/webp' }), 'image/webp');
  assert.deepEqual([webpOutHeader.width, webpOutHeader.height, webpOutHeader.orientation], [webpOrigHeader.width, webpOrigHeader.height, 1]);
  const webpMetaCheck = await inspectMetadataPresence(new Blob([webpOut.bytes], { type: 'image/webp' }), 'image/webp');
  assert.deepEqual(webpMetaCheck.segments, []);
  assert.equal(webpMetaCheck.hasIcc, true);
  // Check VP8X EXIF/XMP bits are cleared (0x08 | 0x04 === 0)
  assert.equal(webpOut.bytes.toString('ascii', 12, 16), 'VP8X');
  assert.equal(webpOut.bytes[20] & (0x08 | 0x04), 0);
  const webpPixels = await decodeImagePixels(page, webpOut.bytes, 'image/webp');
  assert.equal(webpPixels.hasAlpha, true, 'WebP transparency must be preserved');

  // Check item 3: JPEG with EXIF Orientation 6 -> rotated upright, orientation=1, zero EXIF
  await page.locator('#queue-tabs .q-tab').nth(3).click();
  assert.match(await page.locator('#result-quality').innerText(), /Поворот EXIF/);
  assert.match(await page.locator('#size-warning').innerText(), /EXIF-ориентацию/);
  const rotOut = await dl();
  assert.ok(rotOut);
  const rotOutHeader = await readHeader(new Blob([rotOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual([rotOutHeader.width, rotOutHeader.height, rotOutHeader.orientation], [exif6OrigHeader.height, exif6OrigHeader.width, 1]);
  const rotMetaCheck = await inspectMetadataPresence(new Blob([rotOut.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.deepEqual(rotMetaCheck.segments, []);

  // Check item 4: clean PNG with no metadata
  await page.locator('#queue-tabs .q-tab').nth(4).click();
  assert.match(await page.locator('#savings').innerText(), /0 Б/);

  // Test unchecking ICC preservation strips ICC too
  await page.locator('#exif-keep-icc').uncheck();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Готово 5 из 5/.test(document.querySelector('#compression-state').textContent));
  await page.locator('#queue-tabs .q-tab').nth(0).click();
  const jpgNoIcc = await dl();
  assert.ok(jpgNoIcc);
  const noIccCheck = await inspectMetadataPresence(new Blob([jpgNoIcc.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.equal(noIccCheck.hasIcc, false);

  if (resultDir && engine === 'chromium') {
    await page.screenshot({ path: resolve(resultDir, 'remove-exif-1440.png') });
  }

  // 2. /collage/ verification
  await page.goto(url + '/collage/');
  const redPng = await makeSolidPng(page, 160, 120, '#ff0000');
  const greenPng = await makeSolidPng(page, 120, 160, '#00ff00');
  const bluePng = await makeSolidPng(page, 200, 100, '#0000ff');

  // Minimum 2 files check
  await page.locator('#tool-file-input').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: redPng });
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 1);
  assert.equal(await page.locator('#compress-start').isDisabled(), true);
  assert.match(await page.locator('#compression-state').innerText(), /Добавьте ещё фото/);

  // Max 9 files check
  const tenFiles = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.png`, mimeType: 'image/png', buffer: redPng }));
  await page.locator('#tool-file-input').setInputFiles(tenFiles);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 9);
  assert.match(await page.locator('#tool-alert').innerText(), /лимит файлов/);

  // Clear queue
  await page.locator('#queue-clear').click();
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 0);

  // Load 3 distinct photos (mixed orientation & aspect ratios)
  await page.locator('#tool-file-input').setInputFiles([
    { name: 'red.png', mimeType: 'image/png', buffer: redPng },
    { name: 'green.png', mimeType: 'image/png', buffer: greenPng },
    { name: 'blue.png', mimeType: 'image/png', buffer: bluePng },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#queue-tabs .q-tab').length === 3);
  await page.locator('#collage-preview-canvas').waitFor({ state: 'visible' });
  if (axeCheck) await axeCheck(page, 'collage loaded');

  // Active layout icon must contrast with its button background.
  const iconColors = await page.locator('[data-collage-layout="grid"]').evaluate(el => ({bg:getComputedStyle(el).backgroundColor,icon:getComputedStyle(el.querySelector('.u-collage-icon')).color}));
  assert.notEqual(iconColors.bg,iconColors.icon);
  await page.locator('[data-collage-tab="format"]').click();
  await page.locator('[data-collage-aspect="custom"]').click();
  await page.locator('#collage-ratio-w').fill('99');
  await page.locator('#collage-ratio-h').fill('1');
  assert.ok(await page.locator('#compress-start').isDisabled());
  assert.equal(await page.locator('#collage-size-preview').innerText(),await page.locator('#collage-ratio-error').innerText());
  await page.locator('#collage-aspect-label').waitFor({state:'visible'});
  await page.locator('[data-collage-aspect="auto"]').click();
  assert.ok(await page.locator('#compress-start').isEnabled());
  await page.locator('[data-collage-tab="layout"]').click();
  // History is not cleared by changing the photo queue. Settings remain undoable.
  await page.locator('[data-collage-tab="borders"]').click();
  const oldGap = await page.locator('#collage-gap').inputValue();
  await page.locator('#collage-gap').fill('24');
  await page.locator('#collage-gap').dispatchEvent('change');
  await page.locator('[data-collage-tab="layout"]').click();
  // Reorder: move 'red.png' (index 0) after 'green.png' -> order becomes green, red, blue
  await page.locator('#collage-move-next').click();
  const orderAfterMove = await page.locator('#queue-tabs .q-tab').allInnerTexts();
  assert.match(orderAfterMove[0], /^1\. green\.png/);
  assert.match(orderAfterMove[1], /^2\. red\.png/);
  assert.match(orderAfterMove[2], /^3\. blue\.png/);
  assert.ok(await page.locator('#collage-undo').isEnabled());
  await page.locator('#collage-undo').click();
  assert.equal(await page.locator('#collage-gap').inputValue(),oldGap);
  await page.locator('#collage-redo').click();
  assert.equal(await page.locator('#collage-gap').inputValue(),'24');
  assert.match((await page.locator('#queue-tabs .q-tab').allInnerTexts())[0],/^1\. green\.png/);

  // Horizontal layout, cover fit, gap 20, background #112233, PNG
  await page.locator('[data-collage-layout="horizontal"]').click();
  await page.locator('[data-collage-fit="cover"]').click();
  await page.locator('[data-collage-tab="borders"]').click();
  await page.locator('#collage-gap').fill('20');
  await page.locator('#collage-gap').dispatchEvent('input');
  await page.locator('[data-collage-tab="background"]').click();
  await page.locator('#collage-bg').fill('#112233');
  await page.locator('#collage-bg').dispatchEvent('input');
  await page.locator('[data-collage-format="image/png"]').click();

  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  assert.ok(await page.locator('#compression-error').isHidden());
  const collagePng = await dl();
  assert.ok(collagePng && collagePng.name === 'collage.png');
  const collagePngHdr = await readHeader(new Blob([collagePng.bytes], { type: 'image/png' }), 'image/png');
  assert.ok(collagePngHdr.width > collagePngHdr.height, 'Horizontal collage must be wider than tall');

  const decodedPng = await decodeImagePixels(page, collagePng.bytes, 'image/png');
  // Top-left (4,4) is inside 20px border -> background #112233 = (17, 34, 51)
  const bgPx = [decodedPng.pixels[(4 * decodedPng.width + 4) * 4], decodedPng.pixels[(4 * decodedPng.width + 4) * 4 + 1], decodedPng.pixels[(4 * decodedPng.width + 4) * 4 + 2]];
  assert.deepEqual(bgPx, [17, 34, 51]);
  // Sample mid-height of each of the 3 horizontal cells: green, red, blue
  const midY = Math.floor(decodedPng.height / 2);
  const sampleAt = (x) => {
    const idx = (midY * decodedPng.width + x) * 4;
    return [decodedPng.pixels[idx], decodedPng.pixels[idx + 1], decodedPng.pixels[idx + 2]];
  };
  const col0 = sampleAt(Math.floor(decodedPng.width * 0.18));
  const col1 = sampleAt(Math.floor(decodedPng.width * 0.50));
  const col2 = sampleAt(Math.floor(decodedPng.width * 0.82));
  assert.ok(col0[1] > 200 && col0[0] < 50, `First cell should be green, got ${col0}`);
  assert.ok(col1[0] > 200 && col1[1] < 50, `Second cell should be red, got ${col1}`);
  assert.ok(col2[2] > 200 && col2[0] < 50, `Third cell should be blue, got ${col2}`);

  // Vertical layout, contain fit, gap 0, WebP
  await page.locator('[data-collage-tab="layout"]').click();
  await page.locator('[data-collage-layout="vertical"]').click();
  await page.locator('[data-collage-fit="contain"]').click();
  await page.locator('[data-collage-tab="borders"]').click();
  await page.locator('#collage-gap').fill('0');
  await page.locator('#collage-gap').dispatchEvent('input');
  await page.locator('[data-collage-format="image/webp"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const collageWebp = await dl();
  assert.ok(collageWebp && collageWebp.name === 'collage.webp');
  const collageWebpHdr = await readHeader(new Blob([collageWebp.bytes], { type: 'image/webp' }), 'image/webp');
  assert.ok(collageWebpHdr.height > collageWebpHdr.width, 'Vertical collage must be taller than wide');

  // Grid layout, JPG
  await page.locator('[data-collage-tab="layout"]').click();
  await page.locator('[data-collage-layout="grid"]').click();
  await page.locator('[data-collage-format="image/jpeg"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const collageJpg = await dl();
  assert.ok(collageJpg && collageJpg.name === 'collage.jpg');
  const collageJpgHdr = await readHeader(new Blob([collageJpg.bytes], { type: 'image/jpeg' }), 'image/jpeg');
  assert.ok(collageJpgHdr.width > 0 && collageJpgHdr.height > 0);

  // Collage 2: fixed aspect, featured layout, independent margin, rounded clips,
  // gradient and transparent export. Inspect actual downloaded pixels.
  await page.locator('[data-collage-tab="format"]').click();
  await page.locator('[data-collage-aspect="1:1"]').click();
  await page.locator('[data-collage-tab="layout"]').click();
  await page.locator('[data-collage-layout="hero-left"]').click();
  await page.locator('[data-collage-fit="cover"]').click();
  await page.locator('[data-collage-tab="borders"]').click();
  await page.locator('#collage-auto-padding').uncheck();
  await page.locator('#collage-padding').fill('20');
  await page.locator('#collage-radius').fill('12');
  await page.locator('[data-collage-tab="background"]').click();
  await page.locator('[data-collage-bg-mode="gradient"]').click();
  assert.ok(await page.locator('#collage-bg').evaluate(el => Boolean(el.compareDocumentPosition(document.querySelector('#collage-gradient-end')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'First color precedes second color');
  await page.locator('[data-collage-gradient="0"]').click();
  await page.locator('[data-collage-format="image/png"]').click();
  await page.locator('#collage-frame-settings summary').click();
  await page.locator('#collage-zoom').fill('180');
  await page.locator('#collage-rotate').click();
  await page.locator('#collage-undo').click();
  assert.ok(await page.locator('#collage-redo').isEnabled());
  await page.locator('#collage-redo').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const featured = await dl();
  assert.ok(featured);
  const featuredHeader = await readHeader(new Blob([featured.bytes], {type:'image/png'}), 'image/png');
  assert.equal(featuredHeader.width, featuredHeader.height);
  const featuredPixels = await decodeImagePixels(page, featured.bytes, 'image/png');
  const top = featuredPixels.pixels.slice(0, 3);
  const bottom = featuredPixels.pixels.slice((featuredPixels.width * featuredPixels.height - 1) * 4, (featuredPixels.width * featuredPixels.height - 1) * 4 + 3);
  assert.notDeepEqual(top, bottom, 'Gradient must be rendered into exported image');
  // Procedural texture must appear in the downloaded margin, not only in UI.
  await page.locator('[data-collage-bg-mode="texture"]').click();
  await page.locator('#collage-bg').fill('#ffffff');
  await page.locator('#collage-texture').selectOption('grid');
  await page.locator('#collage-texture-color').fill('#000000');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const texture = await dl();
  assert.ok(texture);
  const texturePixels = await decodeImagePixels(page, texture.bytes, 'image/png');
  const firstRow = Array.from({length: texturePixels.width}, (_,x)=>texturePixels.pixels[x*4]);
  assert.ok(Math.min(...firstRow) < 150 && Math.max(...firstRow) === 255, 'Grid lines must be present in the exported margin');
  // Use any loaded photo as the background, and verify history and actual pixels.
  await page.locator('[data-collage-bg-mode="photo"]').click();
  const initialBackgroundPhoto = await page.locator('#collage-bg-photo').inputValue();
  await page.locator('#collage-bg-photo').selectOption('2');
  await page.locator('#collage-undo').click();
  assert.equal(await page.locator('#collage-bg-photo').inputValue(), initialBackgroundPhoto);
  await page.locator('#collage-redo').click();
  assert.equal(await page.locator('#collage-bg-photo').inputValue(), '2');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const photoBackground = await dl();
  assert.ok(photoBackground);
  const photoPixels = await decodeImagePixels(page, photoBackground.bytes, 'image/png');
  assert.deepEqual(photoPixels.pixels.slice(0, 4), [0, 0, 255, 255], 'Selected blue photo must fill the outer margin');
  await page.locator('[data-collage-bg-mode="transparent"]').click();
  assert.ok(await page.locator('[data-collage-format="image/jpeg"]').isDisabled());
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const transparent = await dl();
  assert.ok(transparent);
  const transparentPixels = await decodeImagePixels(page, transparent.bytes, 'image/png');
  assert.equal(transparentPixels.pixels[3], 0, 'Outer margin remains transparent');
  await page.locator('#collage-edit').click();
  await page.locator('#collage-preview-canvas').waitFor({state:'visible'});
  assert.ok(await page.locator('#compress-download').isHidden(), 'Editing invalidates stale export');
  if (resultDir && engine === 'chromium') {
    await page.screenshot({ path: resolve(resultDir, 'collage-1440.png') });
  }

  // The same x coordinate crosses a diagonal boundary at different heights.
  await page.locator('[data-collage-tab="layout"]').click();
  await page.locator('[data-collage-layout="diagonal"]').click();
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const diagonal = await dl();
  assert.ok(diagonal);
  const diagonalPixels = await decodeImagePixels(page, diagonal.bytes, 'image/png');
  const diagonalSample = (x,y) => {
    const i = (Math.floor(y*diagonalPixels.height)*diagonalPixels.width + Math.floor(x*diagonalPixels.width))*4;
    return diagonalPixels.pixels.slice(i,i+4);
  };
  assert.deepEqual(diagonalSample(.32,.20), [255,0,0,255]);
  assert.deepEqual(diagonalSample(.32,.80), [0,255,0,255]);
  await page.locator('[data-collage-layout="hero-left"]').click();

  // Shape masking must affect the real exported PNG; compare center and corners.
  await page.locator('[data-collage-layout="horizontal"]').click();
  await page.locator('[data-collage-tab="borders"]').click();
  await page.locator('#collage-padding').fill('0');
  await page.locator('#collage-gap').fill('0');
  await page.locator('#collage-radius').fill('0');
  await page.locator('#collage-shape').selectOption('ellipse');
  await page.locator('#compress-start').click();
  await page.waitForFunction(() => /Коллаж готов/.test(document.querySelector('#compression-state').textContent));
  const shaped = await dl();
  assert.ok(shaped);
  const shapePixels = await decodeImagePixels(page, shaped.bytes, 'image/png');
  assert.equal(shapePixels.pixels[3], 0, 'Ellipse corner must be transparent');
  assert.equal(shapePixels.pixels[(Math.floor(shapePixels.height/2)*shapePixels.width + Math.floor(shapePixels.width/6))*4+3],255,'Ellipse center must retain photo');
  await page.locator('#collage-shape').selectOption('rectangle');
  await page.locator('#collage-padding').fill('20');
  await page.locator('#collage-radius').fill('12');
  await page.locator('[data-collage-tab="layout"]').click();
  await page.locator('[data-collage-layout="hero-left"]').click();

  // Touch event sequence at a mobile viewport. These are synthetic browser
  // pointer events, not a physical-device test.
  const previousViewport = page.viewportSize();
  // A sticky mobile preview must not cover most of a short phone screen.
  for (const [width,height] of [[320,568],[320,780],[360,660],[390,844],[430,932]]) {
    await page.setViewportSize({width,height});
    await page.locator('[data-collage-tab="borders"]').click();
    const radius = page.locator('#collage-radius');
    await radius.evaluate(el => el.scrollIntoView({block:'center'}));
    const geometry = await page.locator('#collage-sticky').evaluate(el => {
      const r=el.getBoundingClientRect();return {height:r.height, top:r.top, bottom:r.bottom, position:getComputedStyle(el).position};
    });
    assert.equal(geometry.position,'sticky');
    assert.ok(geometry.height <= height * .45, 'Compact sticky preview on '+width+'x'+height);
    assert.ok(Math.abs(geometry.top-55)<=2, 'Preview stays pinned while adjusting borders');
    assert.ok(height-geometry.bottom >= height*.5, 'At least half the viewport remains available for controls');
    await page.locator('#collage-shape').focus();
    await page.keyboard.press('Tab');
    // WebKit's platform tab preferences can skip some controls; explicitly
    // focus the slider in that case, preserving keyboard focus modality.
    if (!(await radius.evaluate(el=>document.activeElement===el))) await radius.focus();
    await page.waitForFunction(()=>{
      const target=document.querySelector('#collage-radius');
      const sticky=document.querySelector('#collage-sticky');
      const r=target.getBoundingClientRect(), p=sticky.getBoundingClientRect();
      return document.activeElement===target && r.top>=p.bottom-1 && r.bottom<=innerHeight+1;
    });
    assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth),width);
    await page.locator('[data-collage-tab="background"]').click();
    await page.locator('[data-collage-bg-mode="solid"]').click();
    const swatch=await page.locator('[data-collage-bg]').first().boundingBox();
    assert.ok(swatch.width>=44&&swatch.height>=44,'Mobile palette touch targets');
    await page.locator('[data-collage-bg-mode="transparent"]').click();
  }
  await page.setViewportSize({width:390,height:844});
  for (const section of ['format','layout','borders','background']) {
    await page.locator('[data-collage-tab="' + section + '"]').click();
    assert.equal(await page.locator('html').evaluate(el => el.scrollWidth), 390, 'Collage mobile overflow: ' + section);
  }
  await page.locator('[data-collage-tab="layout"]').click();
  const canvas = page.locator('#collage-preview-canvas');
  await canvas.scrollIntoViewIfNeeded();
  await canvas.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const emit = (type,id,x,y) => el.dispatchEvent(new PointerEvent(type, {
      pointerId:id, pointerType:'touch', button:0, buttons:type === 'pointerup' ? 0 : 1,
      clientX:rect.left + rect.width*x, clientY:rect.top + rect.height*y, bubbles:true, cancelable:true,
    }));
    emit('pointerdown',1,.62,.5);
    emit('pointermove',1,.71,.5);
    emit('pointerup',1,.71,.5);
  });
  assert.ok(Number(await page.locator('#collage-hero').inputValue()) > 62, 'Touch divider must change the layout');
  await canvas.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const emit = (type,id,x,y) => el.dispatchEvent(new PointerEvent(type, {
      pointerId:id,pointerType:'touch',button:0,buttons:type === 'pointerup' ? 0 : 1,
      clientX:rect.left+rect.width*x,clientY:rect.top+rect.height*y,bubbles:true,cancelable:true,
    }));
    emit('pointerdown',2,.18,.5);
    emit('pointerdown',3,.37,.5);
    emit('pointermove',3,.51,.5);
    emit('pointerup',3,.51,.5);
    emit('pointerup',2,.18,.5);
  });
  assert.ok(Number(await page.locator('#collage-zoom').inputValue()) > 100, 'Two-pointer zoom must update the selected photo');
  await page.locator('#collage-undo').click();
  assert.equal(await page.locator('#collage-zoom').inputValue(),'100','Undo restores pre-gesture framing');
  await page.locator('#collage-redo').click();
  assert.ok(Number(await page.locator('#collage-zoom').inputValue()) > 100,'Redo restores gesture');
  if (axeCheck) await axeCheck(page, 'Collage 2 mobile with photos and gesture settings');
  if (resultDir && engine === 'chromium') await page.screenshot({path:resolve(resultDir,'collage-390.png')});
  if (previousViewport) await page.setViewportSize(previousViewport);
}
