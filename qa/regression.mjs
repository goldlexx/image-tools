import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function verifyRegression(page, url, engine, resultDir) {
  const fixtures = process.env.IMAGE_TOOLS_AUDIT_FIXTURES;
  const actual = name => resolve(fixtures || 'qa/fixtures', name);
  const picker = page.locator('#tool-file-input');
  const start = page.locator('#compress-start');
  const queue = page.locator('#queue-tabs .q-tab');
  const error = page.locator('#compression-error');
  const progress = page.locator('#compression-progress');

  async function load(files) {
    await page.goto(url + '/compress/');
    await picker.setInputFiles(files);
    await page.waitForFunction(() => document.querySelector('#tool-alert:not([hidden])') || !document.querySelector('#compress-start').disabled);
  }
  async function apply(width, count) {
    await page.locator('#max-width').selectOption(width);
    await start.click();
    await page.waitForFunction(count => new RegExp('(?:Готово \\d+ из ' + count + '(?: |$)|Ошибка обработки)').test(
      document.querySelector('#compression-state').textContent), count, {timeout:30000});
  }
  async function verifySize(width,height) {
    assert.ok(await error.isHidden(),engine + ': ' + await error.textContent());
    const actual = await page.locator('#comparison-image img').evaluate(async image => {
      await image.decode();
      return [image.naturalWidth,image.naturalHeight];
    });
    assert.deepEqual(actual,[width,height]);
  }
  async function download() {
    await page.locator('#compress-download').focus();
    const pending = page.waitForEvent('download',{timeout:2500}).catch(() => undefined);
    await page.keyboard.press('Enter');
    return await pending;
  }

  await load(actual(fixtures ? '12mp-photo.jpg' : '12mp.jpg'));
  await apply('1200',1);
  await verifySize(1200,900);
  await page.evaluate(() => {
    window.downloadRefs = [];
    window.revokedRefs = [];
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = url => { window.revokedRefs.push(url); revoke(url); };
    document.addEventListener('click', event => {
      if (event.target.matches('a[download]')) window.downloadRefs.push(event.target.href);
    },true);
  });
  const first = await download();
  assert.ok(first,engine + ' JPEG download');
  const firstBytes = await readFile(await first.path());
  assert.equal(firstBytes.readUInt16BE(),0xffd8);
  await page.waitForFunction(() => window.downloadRefs.length===1);
  await page.waitForTimeout(1100);
  assert.equal(await page.evaluate(() => window.revokedRefs.includes(window.downloadRefs[0])),false);
  const second = await download();
  assert.ok(second,engine + ' repeated download');
  assert.deepEqual(await readFile(await second.path()),firstBytes);
  assert.ok(await page.evaluate(() => window.downloadRefs[0]===window.downloadRefs[1]));
  await page.locator('#remove-photo').click();
  assert.ok(await page.evaluate(() => window.revokedRefs.includes(window.downloadRefs[0])));

  await load(actual(fixtures ? '24mp-exif6.jpg' : '24mp.jpg'));
  await apply('1200',1);
  await verifySize(1200, fixtures ? 1800 : 800);
  const hasOffscreen = await page.evaluate(() =>
    typeof OffscreenCanvas === 'function'
    && Boolean(new OffscreenCanvas(1, 1).getContext('2d'))
    && typeof OffscreenCanvas.prototype.convertToBlob === 'function');
  if (!hasOffscreen) {
    await page.locator('#max-width').selectOption('2560');
    await start.click();
    await error.waitFor();
    assert.match(await error.innerText(),/В этом браузере выберите ширину/);
  }
  await load(actual(fixtures ? '48mp-photo.jpg' : '48mp.jpg'));
  assert.match(await page.locator('#tool-alert').innerText(),/превышают лимит/);

  await load(actual(fixtures ? 'quality-alpha.webp' : 'alpha.webp'));
  await apply('0',1);
  await page.evaluate(() => {
    window.webpDownload = undefined;
    document.addEventListener('click', event => {
      if (event.target.matches('a[download]')) window.webpDownload={url:event.target.href,name:event.target.download};
    },true);
  });
  const webp = await download();
  const link = await page.evaluate(async () => {
    const blob = await fetch(window.webpDownload.url).then(res => res.blob());
    const signature = new TextDecoder().decode((await blob.arrayBuffer()).slice(8,12));
    return {name:window.webpDownload.name, type:blob.type, signature, bytes:blob.size};
  });
  assert.match(link.name,/-compressed\.webp$/);
  assert.deepEqual([link.type,link.signature],['image/webp','WEBP']);
  if (webp) assert.equal((await readFile(await webp.path())).length,link.bytes);
  else assert.equal(engine,'firefox');

  if (fixtures && engine !== 'webkit') {
    const cases = [
      ['12mp-photo.png','0',4000,3000],
      ['24mp-landscape-q99.jpg','2560',2560,1707],
      ['24mp-portrait-q85.jpg','1920',1920,2880],
      ['24mp-portrait-q85.jpg','1200',1200,1800],
      ['24mp-8kchunks.png','1200',1200,800],
      ['large-metadata-600k.jpg','0',2000,1500],
    ];
    for (const [file,width,w,h] of cases) {
      await load(actual(file));
      await apply(width,1);
      await verifySize(w,h);
    }
    await load(actual('24mp-portrait-q85.jpg'));
    await apply('2560',1);
    assert.match(await error.innerText(),/бюджет памяти/);
  }

  if (engine === 'chromium') {
    if (fixtures) {
      await load(actual('3mp-photo.jpg'));
      await apply('0',1);
      await verifySize(2000,1500);
    }
    const batch = fixtures
      ? (await readdir(actual('batch20'))).sort().map(file => resolve(actual('batch20'),file))
      : await Promise.all(Array.from({length:20},async (_,i) => {
        const [file,mimeType] = [['exif-1.jpg','image/jpeg'],['alpha.png','image/png'],['alpha.webp','image/webp']][i%3];
        return {name:i+'-'+file,mimeType,buffer:await readFile(actual(file))};
      }));
    for (const count of [5,10,20]) {
      await load(batch.slice(0,count));
      await apply('0',count);
      assert.match(await page.locator('#compression-state').innerText(),new RegExp('Готово '+count+' из '+count));
      assert.equal(await queue.count(),count);
    }
    assert.ok(await page.locator('#pick-in-panel').isDisabled());
    await load(actual(fixtures ? '12mp-photo.png' : '12mp.jpg'));
    if (fixtures) assert.equal(await page.locator('#quality-presets').isHidden(),true);
    for (const width of [320,360,390,430,768,1024]) {
      await page.setViewportSize({width,height:740});
      await load(actual(fixtures ? '24mp-portrait-q85.jpg' : '24mp.jpg'));
      await start.scrollIntoViewIfNeeded();
      await apply('0',1);
      assert.match(await error.innerText(),/выберите меньшую ширину/);
      const box = await error.boundingBox();
      assert.ok(box.y>=0 && box.y+box.height<=740,engine+' error visible '+width);
      if (width===360) await page.screenshot({path:resolve(resultDir,'mobile-360-error.png')});
      await page.locator('#max-width').selectOption('1200');
      await start.click();
      const p = await progress.boundingBox();
      assert.ok(p && p.y>=0 && p.y+p.height<=740,engine+' progress visible '+width);
      if (width===390) await page.screenshot({path:resolve(resultDir,'mobile-390-processing.png')});
      await page.waitForFunction(() => /Готово 1 из 1/.test(document.querySelector('#compression-state').textContent));
    }
    await load(actual(fixtures ? 'quality-alpha.png' : 'alpha.png'));
    await page.evaluate(() => {
      const input=document.querySelector('#tool-file-input');
      input.click=()=>{};
      document.querySelector('#replace-photo').click();
      document.querySelector('#pick-in-panel').click();
    });
    assert.ok(await picker.evaluate(input => input.multiple),'ordinary picker recovers even without cancel event');
  }

  return {engine,webpEvent:Boolean(webp),webpBytes:link.bytes,independentFixtures:Boolean(fixtures)};
}
