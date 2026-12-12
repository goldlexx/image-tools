import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function verifyD11Ux(page, url) {
  // Hold actual file reads at the boundary so the test observes intake without
  // adding artificial waiting time to production or relying on slow hardware.
  await page.addInitScript(() => {
    const slice = Blob.prototype.slice;
    const read = Blob.prototype.arrayBuffer;
    const held = new WeakMap();
    const pending = new Map();
    window.d11Release = name => pending.get(name)?.();
    Blob.prototype.slice = function (start, end, type) {
      const result = slice.call(this, start, end, type);
      if (this instanceof File && this.name.startsWith('d11-') && start === 0 && [1024, 4096].includes(end)) held.set(result, this.name);
      return result;
    };
    Blob.prototype.arrayBuffer = async function () {
      const name = held.get(this);
      if (name && !pending.has(name)) await new Promise(resolve => pending.set(name, resolve));
      return read.call(this);
    };
  });
  const png = await readFile(new URL('./fixtures/alpha.png', import.meta.url));
  const pdf = await readFile(new URL('./fixtures/d3/standard.pdf', import.meta.url));
  const waitText = (selector, text) => page.waitForFunction(([selector, text]) =>
    document.querySelector(selector)?.textContent.includes(text), [selector, text]);

  for (const [width, prefix] of [[390, ''], [1440, '/en']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url + prefix + '/photo/');
    const protectTab = page.locator('button[data-cat="protect"]');
    assert.equal((await protectTab.innerText()).trim(), prefix ? 'PDF & Protection (3)' : 'PDF и защита (3)');
    const compressCard = page.locator('.tool-card').filter({hasText: prefix ? 'Compress Photos' : 'Сжать фото'});
    assert.equal(await compressCard.count(), 1);
    assert.match(await compressCard.innerText(), prefix ? /Multiple files in a ZIP/ : /Несколько файлов — в ZIP/);
    const exifCard = page.locator('.tool-card').filter({hasText: prefix ? 'Remove EXIF & GPS Metadata' : 'Удалить EXIF и GPS-метаданные'});
    assert.match(await exifCard.innerText(), prefix ? /does not need to be rotated/ : /Если фото не нужно поворачивать/);
    assert.ok(!(await page.locator('body').innerText()).includes('Обьед'));
    assert.match(await page.locator('#privacy-strong').innerText(), prefix ? /never uploaded/ : /не отправляются на сервер/);
    assert.match(await page.locator('#privacy-body').innerText(), prefix ? /^Photo tools work offline/ : /^Фотоинструменты работают без интернета/);
    await page.goto(url + prefix + '/compress/');
    const status = '#photo-intake-status';
    const input = page.locator('#tool-file-input');
    const ready = count => prefix ? `Ready to process: ${count}.` : `Готово к обработке: ${count}.`;
    await input.setInputFiles([
      { name: 'd11-photo.png', mimeType: 'image/png', buffer: png },
      { name: 'd11-bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') },
    ]);
    await waitText(status, '0 / 2');
    assert.ok(await page.locator(status).evaluate(node => node.classList.contains('is-checking')));
    await page.evaluate(() => window.d11Release('d11-photo.png'));
    await waitText(status, '1 / 2');
    await page.evaluate(() => window.d11Release('d11-bad.png'));
    await waitText(status, ready(1));
    assert.ok(!await page.locator(status).evaluate(node => node.classList.contains('is-checking')));
    assert.ok(await page.getByRole('alert').getByText(/d11-bad.png/).isVisible());
    assert.ok(await page.locator('#compress-start').isEnabled());

    await page.reload();
    await input.setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: png });
    await waitText(status, ready(1));
    await input.setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: png });
    await waitText(status, ready(2));
    await input.setInputFiles({ name: 'rejected.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await page.getByRole('alert').getByText(/rejected.png/).waitFor();
    assert.equal(await page.locator(status).textContent(), ready(2));

    const chooser = page.waitForEvent('filechooser');
    await page.locator('#replace-photo').click();
    await (await chooser).setFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: png });
    await waitText('#photo-name', 'replacement.png');
    assert.equal(await page.locator(status).textContent(), ready(2));
    await page.locator('#remove-photo').click();
    assert.equal(await page.locator(status).textContent(), ready(1));
    await page.locator('#remove-photo').click();
    assert.equal(await page.locator(status).textContent(), '');
  }

  for (const [width, prefix] of [[390, ''], [1440, '/en']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url + prefix + '/documents/');
    const imageExportCard = page.locator('.tool-card').filter({hasText: prefix ? 'Convert to JPG/PNG' : 'Конвертировать в JPG/PNG'});
    assert.match(await imageExportCard.innerText(), prefix ? /Images in a ZIP · 96 \/ 150 \/ 300 DPI/ : /Изображения в ZIP · 96 \/ 150 \/ 300 DPI/);
    const documentsText = await page.locator('body').innerText();
    assert.ok(documentsText.includes(prefix ? 'Merge PDF' : 'Объединить PDF'));
    assert.ok(!documentsText.includes('Обьед'));

    await page.goto(url + prefix + '/documents/pdf-compress-target/');
    await page.locator('[data-doc-input]').setInputFiles({ name: 'target.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.locator('[data-doc-unit]').waitFor();
    const units = prefix ? /KB or MB/ : /КБ или МБ/;
    assert.equal(await page.locator('#tool-title').innerText(), prefix ? 'Compress PDF to a target size' : 'Сжать PDF до заданного размера');
    assert.match(await page.locator('.workspace-intro').innerText(), units);
    assert.match(await page.locator('meta[name="description"]').getAttribute('content'), units);
    assert.deepEqual(await page.locator('[data-doc-unit] option').allTextContents(), prefix ? ['MB', 'KB'] : ['МБ', 'КБ']);
    assert.deepEqual(await page.locator('[data-doc-unit] option').evaluateAll(options => options.map(option => option.value)), ['MiB', 'KiB']);
    await page.locator('[data-doc-target]').fill('1');
    for (const [unit, bytes] of [['KiB', '1024'], ['MiB', '1048576']]) {
      await page.locator('[data-doc-unit]').selectOption(unit);
      assert.equal((await page.locator('[data-doc-target-exact]').innerText()).replace(/\D/g, ''), bytes);
    }
    await page.goto(url + prefix + '/documents/pdf-split/');
    const input = page.locator('[data-doc-input]');
    await input.waitFor({ state: 'attached' });
    const accept = (await input.getAttribute('accept')).split(',');
    assert.ok(accept.includes('application/pdf') && accept.includes('.pdf'));
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.doc-file-picker').click();
    await (await chooser).setFiles({ name: 'd11-valid.pdf', mimeType: 'application/octet-stream', buffer: pdf });
    const checking = prefix ? 'Checking PDF…' : 'Проверяем PDF…';
    await waitText('[data-doc-status]', checking);
    assert.ok(await page.locator('[data-doc-progress]').isVisible());
    assert.ok(await page.locator('[data-doc-run]').isDisabled());
    await page.evaluate(() => window.d11Release('d11-valid.pdf'));
    await waitText('[data-doc-status]', prefix ? 'Ready to configure' : 'Готово к настройке');
    assert.ok(await page.locator('[data-doc-progress]').isHidden());
    const warning = page.locator('.doc-warning');
    assert.ok(await warning.isVisible());
    assert.match(await warning.innerText(), prefix ? /Bookmarks, forms and internal links.*excluded pages/s : /Закладки, формы и внутренние ссылки.*исключённые страницы/s);
    await page.locator('[data-doc-ranges]').fill('1');
    assert.ok(await page.locator('[data-doc-run]').isDisabled());
    await page.locator('[data-doc-ack]').check();
    assert.ok(await page.locator('[data-doc-run]').isEnabled());

    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['not a PDF'], 'd11-bad.pdf', { type: 'application/pdf' }));
      return data;
    });
    await page.locator('[data-doc-drop]').dispatchEvent('drop', { dataTransfer: transfer });
    await transfer.dispose();
    await waitText('[data-doc-status]', checking);
    await page.evaluate(() => window.d11Release('d11-bad.pdf'));
    await waitText('[data-doc-error]', prefix ? 'Unable to read PDF.' : 'Не удалось прочитать PDF.');
    assert.ok(await page.locator('[data-doc-progress]').isHidden());
  }

  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url + '/');
    const menu = page.locator('#mobile-menu-toggle');
    const mobile = await menu.isVisible();
    if (mobile) await menu.click();
    const button = page.locator(mobile ? '[data-mobile-theme]' : '#theme-toggle');
    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    for (let toggle = 0; toggle < 2; toggle++) {
      const outer = await button.boundingBox();
      const inner = await button.locator('svg').boundingBox();
      assert.ok(Math.abs(outer.x + outer.width / 2 - inner.x - inner.width / 2) <= .5, `Theme icon x at ${width}px`);
      assert.ok(Math.abs(outer.y + outer.height / 2 - inner.y - inner.height / 2) <= .5, `Theme icon y at ${width}px`);
      await button.click();
      assert.equal(await html.getAttribute('data-theme'), toggle ? before : before === 'dark' ? 'light' : 'dark');
    }
  }
}
