import assert from 'node:assert/strict';

export const waitForPortalWorker = page => page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

export async function verifyPortalInteraction(page) {
  await page.locator('#portal-title').waitFor();
  await page.locator('#portal-tool-search').fill('HEIC');
  await page.locator('#portal-search-results a[href*="heic-to-jpg"]').first().waitFor();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.locator('#mobile-menu-toggle').click();
  await page.locator('#mobile-drawer').waitFor();
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'true');
  await page.locator('[data-mobile-theme]').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme === 'dark' ? 'light' : 'dark');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'false');
  const fonts = await page.evaluate(async () => {
    const faces = await document.fonts.load('700 16px "Manrope Variable"', 'Фото IMAGE');
    return [getComputedStyle(document.body).fontFamily, faces.length, faces.every(face => face.status === 'loaded')];
  });
  assert.match(fonts[0], /Manrope Variable/);
  assert.ok(fonts[1] >= 2 && fonts[2], 'Both Manrope subsets loaded');
}
