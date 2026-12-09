import {directionPath} from '../src/directions.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DEFAULT_SITE_ORIGIN, SUPPORT_DONATE_URL, getLocale, localizedToolPath } from '../src/i18n.ts';
import { tools } from '../src/tools.ts';
import { activeDocumentIds, documentsPath, documentToolPath } from '../src/documents/registry.ts';

export const portalSeoExpected = {
  ru:{title:'GOLDLEXX TOOLS — инструменты для фото и PDF онлайн',heading:'Инструменты для фото и PDF онлайн',description:'Бесплатно сжимайте, обрезайте и конвертируйте фото, объединяйте, разделяйте и защищайте PDF. Без регистрации и загрузки файлов на сервер.'},
  en:{title:'GOLDLEXX TOOLS — online photo and PDF tools',heading:'Online photo and PDF tools',description:'Free online tools to compress, crop and convert images, and merge, split and protect PDFs. No account needed. Files stay on your device.'},
};

export async function verifySeoArtifacts(distDir, base, originUrl) {
  const siteOrigin = (process.env.SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/$/, '');
  const baseNoSlash = base.slice(0, -1);

  const robotsRes = await fetch(originUrl + '/robots.txt');
  assert.equal(robotsRes.status, 200, 'robots.txt status');
  const robotsTxt = await robotsRes.text();
  assert.match(robotsTxt, /Allow:\s*\//);
  assert.match(robotsTxt, new RegExp(`Sitemap:\\s*${siteOrigin.replaceAll('.', '\\.')}${base.replaceAll('/', '\\/')}sitemap\\.xml`));

  const sitemapRes = await fetch(originUrl + '/sitemap.xml');
  assert.equal(sitemapRes.status, 200, 'sitemap.xml status');
  const sitemapXml = await sitemapRes.text();
  const locCount = (sitemapXml.match(/<loc>/g) ?? []).length;
  assert.equal(locCount, 56, 'sitemap should list 26 photo and home URLs, 2 document catalogs, 2 portal URLs and 26 PDF tool URLs');
  assert.ok(!sitemapXml.includes('<lastmod>'), 'sitemap must omit synthetic per-build lastmod tags');

  // Preserve the exact existing 56 URLs, not merely the count.
  const pathFactories=[l=>directionPath('portal',l),l=>directionPath('images',l),...tools.map(t=>l=>localizedToolPath(t.id,l)),l=>documentsPath(l),...activeDocumentIds.map(id=>l=>documentToolPath(id,l))];
  const canonicalFor=(path,l)=>siteOrigin+baseNoSlash+path(l);
  const expectedUrls=pathFactories.flatMap(path=>['ru','en'].map(l=>canonicalFor(path,l)));
  assert.equal(new Set(expectedUrls).size,56);
  assert.deepEqual([...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]).sort(),expectedUrls.sort());
  for(const path of pathFactories)for(const lang of ['ru','en']){
    const entry=[...sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m=>m[1]).find(x=>x.includes('<loc>'+canonicalFor(path,lang)+'</loc>'));
    assert(entry);
    for(const [code,l] of [['ru','ru'],['en','en'],['x-default','ru']])assert(entry.includes('hreflang="'+code+'" href="'+canonicalFor(path,l)+'"'));
  }

  for(const lang of ['ru','en']){
    const expected=portalSeoExpected[lang],rel=directionPath('portal',lang);
    const response=await fetch(originUrl+rel);
    assert.equal(response.status,200);
    const html=await response.text();
    const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;');
    assert(html.includes('<title>'+esc(expected.title)+'</title>'));
    assert(html.includes('<h1 id="portal-title">'+esc(expected.heading)+'</h1>'));
    assert.equal((html.match(/<h1\b/g)??[]).length,1);
    assert(html.includes('name="description" content="'+esc(expected.description)+'"'));
    assert(html.includes('property="og:title" content="'+esc(expected.title)+'"'));
    assert(html.includes('property="og:description" content="'+esc(expected.description)+'"'));
    const canonical=siteOrigin+baseNoSlash+rel;
    assert(html.includes('<link rel="canonical" href="'+canonical+'">'));
    assert(html.includes('property="og:url" content="'+canonical+'"'));
    for(const [code,l] of [['ru','ru'],['en','en'],['x-default','ru']])assert(html.includes('hreflang="'+code+'" href="'+siteOrigin+baseNoSlash+directionPath('portal',l)+'"'));
    for(const direction of ['images','documents'])assert(html.includes('href="'+baseNoSlash+directionPath(direction,lang)+'"'));
    const localLinks=[...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>m[1]).filter(h=>h.startsWith('/'));
    for(const href of new Set(localLinks)){
      assert(href.startsWith(base),href);
      assert(expectedUrls.includes(siteOrigin+href)||href===base+'THIRD-PARTY-NOTICES.txt',href);
      assert.equal((await fetch(new URL(href,originUrl))).status,200,href);
    }
  }

  for (const ogLang of ['ru', 'en']) {
    const ogRes = await fetch(`${originUrl}/og-${ogLang}.png`);
    assert.equal(ogRes.status, 200, `og-${ogLang}.png status`);
    assert.match(ogRes.headers.get('content-type') ?? '', /image\/png/);
    const buf = Buffer.from(await ogRes.arrayBuffer());
    assert.equal(buf.readUInt32BE(16), 1200, `og-${ogLang}.png width must be 1200`);
    assert.equal(buf.readUInt32BE(20), 630, `og-${ogLang}.png height must be 630`);
  }

  const noticesRes = await fetch(originUrl + '/THIRD-PARTY-NOTICES.txt');
  assert.equal(noticesRes.status, 200, 'THIRD-PARTY-NOTICES.txt status');
  const noticesTxt = await noticesRes.text();
  assert.match(noticesTxt, /libheif-js/);
  assert.match(noticesTxt, /LGPL-3\.0|GNU LESSER GENERAL PUBLIC LICENSE/i);

  const favRes = await fetch(originUrl + '/favicon.svg');
  assert.equal(favRes.status, 200, 'favicon.svg status');

  const notFoundHtml = await readFile(resolve(distDir, '404.html'), 'utf8');
  assert.match(notFoundHtml, /name="robots"\s+content="noindex,nofollow"/);

  for (const lang of ['ru', 'en']) {
    const t = getLocale(lang);
    const ids = ['home', ...tools.map(tool => tool.id)];
    for (const id of ids) {
      const urlPath = baseNoSlash + (id==='home'?directionPath('images',lang):localizedToolPath(id,lang));
      const rel = (lang === 'en' ? 'en/' : '') + (id === 'home' ? 'photo/' : `${id}/`) + 'index.html';
      const html = await readFile(resolve(distDir, rel), 'utf8');
      assert.match(html, new RegExp(`<html lang="${lang}"`), `${rel} html lang`);
      const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
      const expectedTitle = esc(id === 'home' ? t.homeSeoTitle : t.tools[id].seoTitle);
      const expectedDesc = esc(id === 'home' ? t.homeSeoDescription : t.tools[id].seoDescription);
      assert.ok(html.includes(`<title>${expectedTitle}</title>`), `${rel} title`);
      assert.ok(html.includes(`content="${expectedDesc}"`), `${rel} meta description`);
      const ruHref = siteOrigin + baseNoSlash + (id==='home'?directionPath('images','ru'):localizedToolPath(id,'ru'));
      const enHref = siteOrigin + baseNoSlash + (id==='home'?directionPath('images','en'):localizedToolPath(id,'en'));
      const canonical = lang === 'en' ? enHref : ruHref;
      assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), `${rel} canonical`);
      assert.ok(html.includes(`<link rel="alternate" hreflang="ru" href="${ruHref}">`), `${rel} hreflang ru`);
      assert.ok(html.includes(`<link rel="alternate" hreflang="en" href="${enHref}">`), `${rel} hreflang en`);
      assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="${ruHref}">`), `${rel} hreflang x-default`);
      assert.ok(html.includes('<meta name="robots" content="index,follow">'), `${rel} robots index,follow`);
      const ogImage = `${siteOrigin}${base}og-${lang}.png`;
      assert.ok(html.includes(`<meta property="og:image" content="${ogImage}">`), `${rel} og:image`);
      assert.ok(html.includes('<meta property="og:image:width" content="1200">'), `${rel} og:image:width`);
      assert.ok(html.includes('<meta property="og:image:height" content="630">'), `${rel} og:image:height`);
      assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), `${rel} twitter summary_large_image`);
      assert.ok(html.includes(`<meta name="twitter:image" content="${ogImage}">`), `${rel} twitter:image`);
      assert.ok(html.includes('application/ld+json'), `${rel} json-ld`);
      if (id !== 'home') {
        assert.ok(html.includes('<div class="u-howto workspace-help">'), `${rel} SSR how-to instructions`);
        assert.ok(html.includes('<div class="u-faq">'), `${rel} SSR FAQ`);
        assert.ok(html.includes('<nav class="u-related"'), `${rel} SSR related internal links`);
      }
      assert.ok(html.includes(SUPPORT_DONATE_URL), `${rel} support url`);
      assert.ok(sitemapXml.includes(`<loc>${canonical}</loc>`), `sitemap includes ${canonical}`);
    }
  }
}

export async function verifyI18nInteractive(page, url, axeCheck) {
  await page.goto(url + '/en/photo/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), getLocale('en').homeH1);
  assert.equal(await page.locator('#u-featured-grid a').count(), 4);
  assert.equal(await page.locator('#support-link').getAttribute('href'), SUPPORT_DONATE_URL);
  await axeCheck(page, 'EN Home 1440');

  // Switch EN -> RU and back on a tool while preserving current tool slug.
  await page.goto(url + '/compress/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  assert.equal(await page.locator('#support-link').getAttribute('href'), SUPPORT_DONATE_URL);
  assert.equal(await page.locator('#support-link').isVisible(), true);
  await page.locator('#lang-switch [data-lang-switch="en"]').click();
  await page.waitForURL('**/en/compress/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal(await page.locator('#support-link').getAttribute('href'), SUPPORT_DONATE_URL);
  assert.equal(await page.locator('#support-link').isVisible(), true);
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), getLocale('en').tools.compress.heading);
  assert.equal(await page.locator('#compress-start').innerText(), getLocale('en').tools.compress.actionLabel);

  // Localized error message check on EN route.
  await page.locator('#tool-file-input').setInputFiles({
    name: 'bad.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  const errText = await page.getByRole('alert').innerText();
  assert.match(errText, /bad\.svg/);
  assert.match(errText, /File format is not supported by this tool/i);

  // End-to-end English compression run.
  await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.webp'));
  await page.locator('#compress-start').click();
  await page.locator('#compress-download').waitFor();
  assert.match(await page.locator('#compression-state').innerText(), /Done 1 of 1/);
  await axeCheck(page, 'EN Compress 1440');

  // Language switch back to RU on crop.
  await page.goto(url + '/en/crop/');
  await page.locator('#lang-switch [data-lang-switch="ru"]').click();
  await page.waitForURL(u => !u.pathname.includes('/en/') && u.pathname.endsWith('/crop/'));
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');

  // Mobile drawer auto-closes when viewport widens past breakpoint (DEF-F7).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#mobile-menu-toggle').click();
  assert.equal(await page.locator('#mobile-drawer').isHidden(), false);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.waitForFunction(() => getComputedStyle(document.getElementById('mobile-drawer')).display === 'none');
  await page.setViewportSize({ width: 1440, height: 900 });
}
