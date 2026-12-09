import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function verifyToolsExtra(page, url, resultDir) {
  // 1. DEF-C2 stale-result tracking + DEF-F1 batch ZIP download + DEF-F5 clean status
  await page.goto(url + '/compress/');
  await page.locator('#tool-file-input').setInputFiles([
    resolve('qa/fixtures/exif-1.jpg'),
    resolve('qa/fixtures/alpha.webp'),
  ]);
  await page.locator('#compress-start').click();
  await page.locator('#compress-download-all').waitFor();
  assert.equal(await page.locator('#compress-download-all').isHidden(), false);
  assert.match(await page.locator('#compress-download-all').innerText(), /Скачать все \(2 ZIP\)/);

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#compress-download-all').click(),
  ]);
  assert.match(zipDownload.suggestedFilename(), /\.zip$/);
  const zipPath = await zipDownload.path();
  assert.ok(zipPath, 'ZIP download path missing');
  const zipBytes = await readFile(zipPath);
  assert.equal(zipBytes.readUInt32LE(0), 0x04034b50, 'Downloaded file is not a valid ZIP archive');

  // Change quality slider after run -> DEF-C2 must hide stale downloads & prompt re-run
  await page.locator('#quality').fill('55');
  await page.locator('#quality').dispatchEvent('input');
  assert.equal(await page.locator('#compress-download').isHidden(), true);
  assert.equal(await page.locator('#compress-download-all').isHidden(), true);
  assert.match(await page.locator('#compression-state').innerText(), /Настройки изменены/);

  // 2. Crop tool: DEF-F2 keyboard Arrow nudge + pointer drag + processing
  await page.goto(url + '/crop/');
  await page.locator('#crop-width').waitFor();
  await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/exif-1.jpg'));
  // DEF-F3: single-input tool must not show duplicate replace-photo button
  assert.equal(await page.locator('#replace-photo').isHidden(), true);

  await page.locator('#crop-width').fill('80');
  await page.locator('#crop-width').dispatchEvent('input');
  await page.locator('.u-crop-box').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowDown');
  const leftStyle = await page.locator('.u-crop-box').evaluate(el => el.style.left);
  assert.notEqual(leftStyle, '0%', 'Keyboard Shift+ArrowRight should nudge crop box');
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();

  // 3. Rotate tool
  await page.goto(url + '/rotate/');
  await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
  await page.locator('#rotate-flip-h').click();
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();

  assert.equal(await page.locator('#preview').evaluate(el => el.classList.contains('has-side-comparison')), true);
  assert.equal(await page.locator('#comparison-controls').isHidden(), true);
  assert.equal(await page.locator('#comparison-divider').isHidden(), true);
  assert.notEqual(await page.locator('#preview').evaluate(el => getComputedStyle(el).backgroundImage), 'none');

  // 4. Adjust tool
  await page.goto(url + '/adjust/');
  await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.webp'));
  await page.locator('#adjust-brightness').fill('15');
  await page.locator('#adjust-brightness').dispatchEvent('input');
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();

  // 5. Photo to PDF tool
  await page.goto(url + '/photo-to-pdf/');
  await page.locator('#tool-file-input').setInputFiles([
    resolve('qa/fixtures/alpha.png'),
    resolve('qa/fixtures/exif-1.jpg'),
  ]);
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#compress-download').click(),
  ]);
  const pdfBytes = await readFile(await pdfDownload.path());
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-', 'Downloaded output must be valid PDF');

  // 6. Watermark tool
  await page.goto(url + '/watermark/');
  await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
  await page.locator('#wm-text').fill('QA CHECK');
  await page.locator('#wm-text').dispatchEvent('input');
  await page.locator('[data-wm-color="#0f172a"]').click();
  assert.equal(await page.locator('[data-wm-color="#0f172a"]').getAttribute('aria-pressed'), 'true');
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();

  // 7. Mobile navigation and tool actions
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + '/photo/');
  await page.locator('#u-cat-tabs').waitFor({state:'visible'});
  // At mobile widths D7 hides the desktop settings; measure the actual
  // accessible language link in the open mobile drawer.
  const menu = page.locator('#mobile-menu-toggle');
  const drawer = page.locator('#mobile-drawer');
  assert(await page.locator('#lang-switch').isHidden());
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  const english = drawer.getByRole('link', {name:'EN', exact:true});
  await english.waitFor({state:'visible'});
  assert.equal(await english.getAttribute('href'), new URL(url+'/en/photo/').pathname);
  const languageButton = await english.boundingBox();
  assert.ok(languageButton && languageButton.height >= 44 && languageButton.width >= 44);
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert(await drawer.isHidden());
  assert.equal(await page.locator('#u-cat-tabs').evaluate(el => getComputedStyle(el).scrollbarWidth), 'none');

  await verifyMobileCompression(page, url, resultDir);
  await page.setViewportSize({ width: 1440, height: 900 });
}

export async function verifyMobileCompression(page, url, resultDir) {
  await page.goto(url + '/compress/');
  const input = page.locator('#tool-file-input');
  const dock = page.locator('#mobile-dock');
  const actions = page.locator('.u-controls-panel .u-compress-actions');
  const start = actions.getByRole('button', { name: 'Сжать фото', exact: true });
  const download = actions.getByRole('button', { name: 'Скачать результат', exact: true });
  const downloadAll = actions.locator('#compress-download-all');
  await input.setInputFiles(resolve('qa/fixtures/alpha.png'));
  await start.waitFor();
  assert(await dock.isHidden());
  assert(await download.isHidden());

  await start.click();
  await download.waitFor();
  assert(await start.isHidden(), 'Download should replace the compression button');
  assert(await dock.isHidden());
  await page.screenshot({ path: resolve(resultDir, 'mobile-390-compress-download.png') });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  assert.match(file.suggestedFilename(), /\.png$/);

  await page.locator('#max-width').selectOption('1200');
  await start.waitFor();
  assert(await download.isHidden());
  await start.click();
  await download.waitFor();

  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#replace-photo').click(),
  ]);
  await picker.setFiles(resolve('qa/fixtures/exif-1.jpg'));
  await start.waitFor();
  assert(await download.isHidden());

  await input.setInputFiles(resolve('qa/fixtures/alpha.png'));
  await start.click();
  await downloadAll.waitFor();
  assert(await start.isHidden());
  assert(await download.isHidden());

  await page.goto(url + '/rotate/');
  await input.setInputFiles(resolve('qa/fixtures/alpha.png'));
  await dock.waitFor();
}
