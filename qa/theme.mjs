export async function toggleTheme(page) {
  const desktop=page.locator('#theme-toggle');
  if(await desktop.isVisible())return desktop.click();
  const menu=page.locator('#mobile-menu-toggle');
  const wasOpen=await menu.getAttribute('aria-expanded')==='true';
  if(!wasOpen)await menu.click();
  await page.locator('[data-mobile-theme]').click();
  if(!wasOpen)await menu.click();
}
