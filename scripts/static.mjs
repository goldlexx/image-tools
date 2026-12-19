import { directionPath } from '../src/directions.ts';
import { renderPortal } from '../src/portal-content.ts';
import { verifyAvifAssets } from './verify-avif.mjs';
import { writeReleaseNotices } from './legal-notices.mjs';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { getLocale, localizedToolPath } from '../src/i18n.ts';
import { tools } from '../src/tools.ts';
import { icon } from '../src/ui/icons.ts';
import { renderPhotoCatalogSections, renderCategoryTabsHtml } from '../src/ui/catalog.ts';
import { catalogIntro, faqBody } from '../src/ui/catalog-components.ts';
import { renderHeader, renderFooter, workspaceHeading } from '../src/ui/shell.ts';
import { renderCropSsr, renderToolSeoSection } from '../src/ui/workspace.ts';
import { direction, base, includeDocuments, includePhotos, includePortal, includeAudio, includeVideo, outDir, siteOrigin as origin } from './base.mjs';
import { documentToolPath, activeDocumentTools, isActiveDocumentId } from '../src/documents/registry.ts';
import { renderDocumentHtml } from '../src/documents/catalog.ts';
import { documentCsp, documentPrivacyHead } from '../src/documents/privacy.ts';
import { verifiedPdfAssets, approvedPdfAssets, sha256 } from './pdf-assets.mjs';
import { buildPortalStatic } from './portal-static.mjs';

// AUDIO preview has its own static pipeline and no legacy engine precache.
if (includeAudio) {
  await import('./audio-static.mjs');
  process.exit(0);
}
if (includeVideo) {
  await import('./video-static.mjs');
  process.exit(0);
}

const dist = new URL('../' + outDir + '/', import.meta.url);
// Refuse any production build whose accepted engine pack is missing.
const verifiedEngines = includeDocuments ? await verifiedPdfAssets(new URL('pdf-engines/', dist)) : [];
if (!includeDocuments) await rm(new URL('pdf-engines/', dist), {recursive:true, force:true});
if (includeDocuments && verifiedEngines.length !== Object.keys(approvedPdfAssets).length) throw new Error('D2 requires both approved PDF engines. Run npm run build to stage them.');
const googleVerification = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
const yandexVerification = (process.env.YANDEX_VERIFICATION || '').trim();
const cleanShell = includePhotos ? stripBaseHeadMeta(await readFile(new URL('index.html', dist), 'utf8')) : '';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function stripBaseHeadMeta(html) {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/i, '');
}

function replaceElementInnerById(html, id, inner) {
  const pattern = new RegExp(`(<([a-z0-9-]+)[^>]*\\bid="${id}"[^>]*>)([\\s\\S]*?)(<\\/\\2>)`, 'i');
  return html.replace(pattern, `$1${inner}$4`);
}

function setAttrById(html, id, attr, value) {
  const escaped = escapeHtml(value);
  const elRe = new RegExp(`(<[a-z0-9-]+[^>]*\\bid="${id}"[^>]*>)`, 'i');
  return html.replace(elRe, tag => {
    const attrRe = new RegExp(`\\s${attr}="[^"]*"`, 'i');
    if (attrRe.test(tag)) return tag.replace(attrRe, ` ${attr}="${escaped}"`);
    return tag.slice(0, -1) + ` ${attr}="${escaped}">`;
  });
}

function replaceSlot(html,id,content) {
  const slot='<div id="'+id+'"></div>';
  if(!html.includes(slot))throw new Error('Missing shared UI slot: '+id);
  return html.replace(slot,()=>content);
}
function renderHomeSections(html, lang) {
  const t=getLocale(lang);
  let out=replaceElementInnerById(html,'u-cat-tabs',renderCategoryTabsHtml(lang));
  out=replaceSlot(out,'catalog-sections-slot',renderPhotoCatalogSections(lang,base));
  out=replaceElementInnerById(out,'home-faq',faqBody(t.faqTitle,t.homeFaq,'home-faq-title'));
  return out;
}

function renderToolSsr(tool, lang) {
  if (tool.panel === 'crop') return renderCropSsr(tool, lang, base);
  const t = getLocale(lang);
  const loc = t.tools[tool.id];
  const homeHref = base.slice(0, -1) + directionPath('images',lang);
  return `
    ${workspaceHeading(loc.heading,t.backToCatalog,homeHref,{nav:'home',description:loc.description})}
    <div class="container ws-body">
      <div class="u-drop-panel">
        <div class="u-dropzone">
          <div class="u-dropzone__head"><span class="u-dropzone__icon">${icon('upload', 20)}</span><h2>${escapeHtml(loc.title)}</h2></div>
          <p>${escapeHtml(loc.description)}</p>
          <p class="u-note">${escapeHtml(loc.note)}</p>
        </div>
      </div>
      ${renderToolSeoSection(tool, lang, base, direction==='photo')}
    </div>`;
}

function demoteHeading(html, id) {
  const pattern = new RegExp(`<h1([^>]*\\bid="${id}"[^>]*)>([\\s\\S]*?)<\\/h1>`, 'i');
  return html.replace(pattern, '<p$1>$2</p>');
}

function applyLocaleToShell(html, lang, tool, isNotFound = false) {
  const t = getLocale(lang);
  let out = html.replace(/<html lang="[^"]*"/i, `<html lang="${lang}"`);

  out = replaceElementInnerById(out, 'skip-link', escapeHtml(t.skipLink));
  const privateView=tool?.id==='photo-to-pdf';
  if(privateView)out=out.replace('data-direction="images"','data-direction="documents"');
  out=replaceSlot(out,'shared-header-slot',renderHeader(lang,base,'images',tool?.id));

  out = replaceSlot(out, 'catalog-intro-slot', catalogIntro(t.homeH1, t.homeSub));
  out = setAttrById(out, 'u-cat-tabs', 'aria-label', t.catTabsAria);
  out = replaceElementInnerById(out, 'privacy-strong', escapeHtml(t.privacyStrong));
  out = replaceElementInnerById(out, 'privacy-body', escapeHtml(t.privacyBody));

  out = replaceElementInnerById(out, 'not-found-title', escapeHtml(t.notFoundTitle));
  out = replaceElementInnerById(out, 'not-found-body', escapeHtml(t.notFoundBody));
  out = replaceElementInnerById(out, 'not-found-home', escapeHtml(t.mobileAllTools));
  out = setAttrById(out, 'not-found-home', 'href', base.slice(0, -1) + directionPath('images',lang));

  out=replaceSlot(out,'shared-footer-slot',renderFooter(lang,base,privateView));
  out = renderHomeSections(out, lang);

  if (tool && !isNotFound) {
    out = demoteHeading(demoteHeading(out, 'utility-title'), 'not-found-title');
    out = out
      .replace('<section id="view-home" ', '<section id="view-home" hidden ')
      .replace('<section id="view-tool" aria-labelledby="tool-title" hidden></section>',
        `<section id="view-tool" aria-labelledby="tool-title">${renderToolSsr(tool, lang)}</section>`);
  } else if (isNotFound) {
    out = demoteHeading(out, 'utility-title');
    out = out
      .replace('<section id="view-home" ', '<section id="view-home" hidden ')
      .replace('<section id="view-not-found" ', '<section id="view-not-found" ');
    out = out.replace(
      /(<section id="view-not-found"[^>]*)\shidden/i,
      '$1',
    );
  } else {
    out = demoteHeading(out, 'not-found-title');
  }
  return out;
}

function buildSeoHead(lang, tool, isNotFound = false) {
  const t = getLocale(lang);
  if (isNotFound) {
    return [
      `<title>${escapeHtml(t.notFoundSeoTitle)}</title>`,
      `<meta name="description" content="${escapeHtml(t.homeSeoDescription)}">`,
      `<meta name="robots" content="noindex,nofollow">`,
    ].join('\n  ');
  }
  const title = tool ? t.tools[tool.id].seoTitle : t.homeSeoTitle;
  const desc = tool ? t.tools[tool.id].seoDescription : t.homeSeoDescription;
  const navId = tool ? tool.id : 'home';
  const ruPath = base.slice(0, -1) + (navId==='home'?directionPath('images','ru'):localizedToolPath(navId,'ru'));
  const enPath = base.slice(0, -1) + (navId==='home'?directionPath('images','en'):localizedToolPath(navId,'en'));
  const ruUrl = origin + ruPath;
  const enUrl = origin + enPath;
  const canonicalUrl = lang === 'en' ? enUrl : ruUrl;

  const faqEntries = (tool ? t.tools[tool.id].faq : t.homeFaq).map(([q, a]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  }));

  const schemas = [];
  if (tool) {
    const loc = t.tools[tool.id];
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: `${loc.title} — IMAGE TOOLS`,
      url: canonicalUrl,
      inLanguage: lang,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires HTML5 Canvas / WebAssembly',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: lang === 'ru' ? 'RUB' : 'USD' },
      description: desc,
    });
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: t.navCatalog, item: lang === 'en' ? origin + base.slice(0, -1) + '/en/' : origin + base },
        { '@type': 'ListItem', position: 2, name: loc.heading, item: canonicalUrl },
      ],
    });
  } else {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'IMAGE TOOLS',
      url: canonicalUrl,
      inLanguage: lang,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: lang === 'ru' ? 'RUB' : 'USD' },
      description: desc,
    });
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: t.allTitle,
      itemListElement: tools.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: t.tools[item.id].title,
        url: origin + base.slice(0, -1) + localizedToolPath(item.id, lang),
      })),
    });
  }
  schemas.push({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqEntries,
  });

  const verificationMeta = [
    googleVerification ? `<meta name="google-site-verification" content="${escapeHtml(googleVerification)}">` : '',
    yandexVerification ? `<meta name="yandex-verification" content="${escapeHtml(yandexVerification)}">` : '',
  ].filter(Boolean);
  const ogImage = `${origin}${base}og-${lang}.png`;
  const jsonLd = JSON.stringify(schemas).replaceAll('<', '\\u003c');
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}">`,
    `<meta name="robots" content="index,follow">`,
    ...verificationMeta,
    `<link rel="canonical" href="${canonicalUrl}">`,
    `<link rel="alternate" hreflang="ru" href="${ruUrl}">`,
    `<link rel="alternate" hreflang="en" href="${enUrl}">`,
    `<link rel="alternate" hreflang="x-default" href="${ruUrl}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="IMAGE TOOLS">`,
    `<meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}">`,
    `<meta property="og:locale:alternate" content="${lang === 'ru' ? 'en_US' : 'ru_RU'}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(desc)}">`,
    `<meta property="og:url" content="${canonicalUrl}">`,
    `<meta property="og:image" content="${ogImage}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:alt" content="${escapeHtml(t.ogImageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(desc)}">`,
    `<meta name="twitter:image" content="${ogImage}">`,
    `<meta name="twitter:image:alt" content="${escapeHtml(t.ogImageAlt)}">`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join('\n  ');
}

// Allow only the pre-existing consent-gated counter, only in configured
// builds. Photo-to-PDF and format landings always keep the private policy.
const counter = Number(process.env.VITE_YM_ID);
// Editors and byte-level verification read local blob URLs. No network host
// is needed for this, and the stricter document routes remain unchanged.
const strictPhoto = process.env.VITE_YM_PROFILE === 'photo-opt-in';
// The vendor selects a regional collector. Only these exact fetch endpoints
// are necessary for the tested page view and JavaScript goals. Do not open
// image-based cookie sync, advertising pixels, JSONP, or replay frames.
const photoWatch = ['mc.yandex.ru', 'mc.yandex.com'].flatMap(host =>
  [`https://${host}/watch/${counter}`, `https://${host}/watch/${counter}/1`]).join(' ');
const photoPolicy = (Number.isInteger(counter) && counter > 0
  ? strictPhoto ? documentCsp
      .replace("script-src 'self'", "script-src 'self' https://mc.yandex.ru/metrika/tag.js")
      .replace("connect-src 'self'", "connect-src 'self' " + photoWatch)
    : documentCsp
      .replace("script-src 'self'", "script-src 'self' https://mc.yandex.ru")
      .replace("img-src 'self'", "img-src 'self' https://mc.yandex.ru")
      .replace("connect-src 'self'", "connect-src 'self' https://mc.yandex.ru")
  : documentCsp).replace("connect-src 'self'", "connect-src 'self' blob:");
const photoPrivacyHead = documentPrivacyHead.replace(documentCsp, photoPolicy);

function buildPageHtml(shellTemplate, lang, tool, isNotFound = false) {
  const localized = applyLocaleToShell(shellTemplate, lang, tool, isNotFound);
  const headMeta = buildSeoHead(lang, tool, isNotFound);
  const policy = tool?.id === 'photo-to-pdf' ? documentPrivacyHead : photoPrivacyHead;
  const protectedHtml = localized.replace(/(<head[^>]*>)/i, '$1' + policy);
  if (!protectedHtml.includes(policy)) throw new Error('Photo CSP missing');
  return protectedHtml.replace('</head>', `  ${headMeta}\n</head>`);
}

const precache = new Map();
const sitemapEntries = [];

if (includePhotos) for (const lang of ['ru', 'en']) {
  const homeUrlPath = base.slice(0, -1) + directionPath('images',lang);
  const homeRelDir = directionPath('images',lang).slice(1);
  if (homeRelDir) await mkdir(new URL(homeRelDir, dist), { recursive: true });
  await writeFile(new URL(homeRelDir + 'index.html', dist), buildPageHtml(cleanShell, lang, undefined, false));
  // Combined portal builds keep legacy HTML on disk/sitemap for now, but must not Cache-First precache them.
  if (!includePortal) precache.set(homeUrlPath, homeRelDir + 'index.html');
  sitemapEntries.push({ id: 'home', lang, urlPath: homeUrlPath });

  for (const tool of tools) {
    const toolUrlPath = base.slice(0, -1) + localizedToolPath(tool.id, lang);
    const relDir = (lang === 'en' ? 'en/' : '') + tool.id + '/';
    await mkdir(new URL(relDir, dist), { recursive: true });
    await writeFile(new URL(relDir + 'index.html', dist), buildPageHtml(cleanShell, lang, tool, false));
    if (!includePortal) precache.set(toolUrlPath, relDir + 'index.html');
    sitemapEntries.push({ id: tool.id, lang, urlPath: toolUrlPath });
  }
}

const verification = { google: googleVerification, yandex: yandexVerification };

if (includePortal) {
  const template=await readFile(new URL('portal.html',dist),'utf8');
  for(const lang of ['ru','en']){
    const path=directionPath('portal',lang),relDir=path.slice(1);
    if(relDir)await mkdir(new URL(relDir,dist),{recursive:true});
    await writeFile(new URL(relDir+'index.html',dist),renderPortal(template,lang,base,origin,verification));
    precache.set(base+relDir,relDir+'index.html');
    sitemapEntries.push({id:'portal',lang,urlPath:base.slice(0,-1)+path});
  }
  await rm(new URL('portal.html',dist));
}
if (includeDocuments) {
  const documentsTemplate = await readFile(new URL('documents.html', dist), 'utf8');
  for (const lang of ['ru', 'en']) {
    const home = directionPath('documents',lang);
    const relDir = home.slice(1);
    const urlPath = base.slice(0, -1) + home;
    await mkdir(new URL(relDir, dist), { recursive: true });
    const html = renderDocumentHtml(documentsTemplate, lang, base, origin, undefined, verification);
    if (!html.includes('Content-Security-Policy') || !html.includes('documents-tools-heading')) throw new Error('Document template markers missing');
    await writeFile(new URL(relDir + 'index.html', dist), html);
    if (!includePortal) precache.set(urlPath, relDir + 'index.html');
    sitemapEntries.push({ id: 'documents', lang, urlPath });
    for (const tool of activeDocumentTools) {
      const id=tool.id; if(!isActiveDocumentId(id)) throw new Error('Invalid public PDF route');
      const toolPath=documentToolPath(id,lang);
      const path=base.slice(0,-1)+toolPath;
      const dir=toolPath.slice(1);
      await mkdir(new URL(dir,dist),{recursive:true});
      const html=renderDocumentHtml(documentsTemplate,lang,base,origin,id,verification);
      if(!html.includes('Content-Security-Policy')||!html.includes(`data-document-tool="${id}"`))throw new Error('Document tool template markers missing');
      await writeFile(new URL(dir+'index.html',dist),html);
      if (!includePortal) precache.set(path,dir+'index.html');
      sitemapEntries.push({id,lang,urlPath:path});
    }
  }
  await rm(new URL('documents.html', dist));
}
if (includePhotos) await verifyAvifAssets(dist);
await writeReleaseNotices(dist,origin,base,includeDocuments);
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
const portalStatic = await buildPortalStatic(dist, manifest);
const eagerAssets = new Set();
const seen = new Set();
function visit(key) {
  if (seen.has(key)) return;
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error('Missing Vite manifest entry: ' + key);
  if (chunk.file) eagerAssets.add(chunk.file);
  for (const item of [...(chunk.css ?? []), ...(chunk.assets ?? [])]) eagerAssets.add(item);
  for (const imported of chunk.imports ?? []) visit(imported);
}
for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);

function renderStandaloneNotFound() {
  const brand = includePortal ? 'GOLDLEXX TOOLS' : 'DOCUMENT TOOLS';
  const dirKey = includePortal ? 'portal' : 'documents';
  const ruHref = base.slice(0, -1) + directionPath(dirKey, 'ru');
  const enHref = base.slice(0, -1) + directionPath(dirKey, 'en');
  const cssLinks = [...eagerAssets]
    .filter(asset => asset.endsWith('.css'))
    .map(asset => `<link rel="stylesheet" href="${escapeHtml(base + asset)}">`)
    .join('\n  ');
  const privacyMeta = includePortal ? '' : `\n  ${documentPrivacyHead}`;
  return `<!doctype html>
<html lang="ru" data-direction="${includePortal ? 'portal' : 'documents'}" data-theme="system">
<head>
  <meta charset="UTF-8">${privacyMeta}
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  <title>404 — Страница не найдена / Page not found · ${brand}</title>
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(base)}favicon.svg">
  ${cssLinks}
</head>
<body>
  <header class="site-header ecosystem-header">
    <div class="container site-header__inner">
      <a href="${escapeHtml(ruHref)}" class="brand">
        <span class="brand__symbol">${icon('layers', 20)}</span>
        <span class="brand__name">GOLDLEXX TOOLS</span>
      </a>
    </div>
  </header>
  <main class="main-shell" id="main-content">
    <section class="container ws-body" aria-labelledby="not-found-title">
      <h1 id="not-found-title">Страница не найдена · Page not found</h1>
      <p>Проверьте адрес или вернитесь на главную страницу.</p>
      <p lang="en">Check the URL or return to the home page.</p>
      <p>
        <a class="btn btn--primary" href="${escapeHtml(ruHref)}">${includePortal ? 'На главную (RU)' : 'К документам (RU)'}</a>
        <a class="btn btn--secondary" href="${escapeHtml(enHref)}">${includePortal ? 'Home (EN)' : 'Documents (EN)'}</a>
      </p>
    </section>
  </main>
</body>
</html>`;
}

const notFound = includePhotos ? buildPageHtml(cleanShell, 'ru', undefined, true) : renderStandaloneNotFound();
await writeFile(new URL('404.html', dist), portalStatic ? portalStatic.rewriteHtml(notFound, false) : notFound);
if (portalStatic) {
  for (const page of ['index.html', 'en/index.html']) {
    const url = new URL(page, dist);
    await writeFile(url, portalStatic.rewriteHtml(await readFile(url, 'utf8')));
  }
  await portalStatic.stageShell();
}

const production = process.env.IMAGE_TOOLS_PREVIEW !== 'true';
if (!production) {
  // Explicit preview builds also cover PHOTO/DOCS, which have no per-site release flag.
  for (const {urlPath} of sitemapEntries) {
    const file = new URL(urlPath.slice(base.length) + 'index.html', dist);
    const page = await readFile(file, 'utf8');
    const robots = '<meta name="robots" content="noindex,nofollow">';
    await writeFile(file, /<meta name="robots"[^>]*>/.test(page)
      ? page.replace(/<meta name="robots"[^>]*>/g, robots)
      : page.replace('</head>', robots + '</head>'));
  }
}
const robotsTxt = !production ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${origin}${base}sitemap.xml\n`;
await writeFile(new URL('robots.txt', dist), robotsTxt);

import { buildFormats } from './format-landings.mjs';
for(const {path,file,lang,slug} of await buildFormats(direction,dist,base,origin,production)){
  precache.set(path,file);
  sitemapEntries.push({slug,lang,urlPath:path});
}
const sitemapUrls = sitemapEntries.map(({ id, lang, urlPath, slug }) => {
  const pathFor = l => slug ? (l==='ru'?'/':'/en/')+slug+'/' : id === 'portal' ? directionPath('portal',l) : id === 'home' ? directionPath('images',l) : id === 'documents' ? directionPath('documents',l) : isActiveDocumentId(id) ? documentToolPath(id,l) : localizedToolPath(id, l);
  const ruHref = origin + base.slice(0, -1) + pathFor('ru');
  const enHref = origin + base.slice(0, -1) + pathFor('en');
  const loc = origin + urlPath;
  const priority = id === 'portal' ? (lang === 'ru' ? '1.0' : '0.9') : '0.8';
  return `  <url>
    <loc>${loc}</loc>
    <priority>${priority}</priority>
    <xhtml:link rel="alternate" hreflang="ru" href="${ruHref}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${enHref}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${ruHref}"/>
  </url>`;
}).join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemapUrls}
</urlset>\n`;
if (production) await writeFile(new URL('sitemap.xml', dist), sitemapXml);

for (const staticFile of ['favicon.svg', 'THIRD-PARTY-NOTICES.txt']) {
  if (portalStatic?.urls.has(staticFile)) continue;
  try {
    await access(new URL(staticFile, dist));
    precache.set(base + staticFile, staticFile);
  } catch { /* Optional static asset missing. */ }
}

// Keep the full existing photo cache (including existing pdf-lib for Photo to PDF).
// Eager entry chunks, their CSS and fonts belong to the shell. Dynamic chunks and
// codecs remain in the legacy photo group. Newly staged PDF engines are separate.
if (includeDocuments) {
  await writeFile(new URL('pdf-engine-manifest.json',dist),JSON.stringify(verifiedEngines));
  if (!includePortal) precache.set(base+'pdf-engine-manifest.json','pdf-engine-manifest.json');
}
const shellPrecache = new Map(precache);
if (portalStatic) {
  for (const path of Object.keys(portalStatic.aliases)) shellPrecache.delete(path);
}
const photoPrecache = new Map();
for (const folder of ['assets', 'fonts']) {
  for (const name of (await readdir(new URL(folder + '/', dist))).sort()) {
    if (!/\.(css|js|wasm|woff2)$/.test(name)) continue;
    const path = folder + '/' + name;
    if (folder === 'fonts' || eagerAssets.has(path)) {
      if (!portalStatic?.urls.has(path)) shellPrecache.set(base + path, path);
    }
    else if (!includePortal) photoPrecache.set(base + path, path);
  }
}
await rm(new URL('.vite/', dist), { recursive: true, force: true });
const pdfLazy = new Map(includePortal ? [] : verifiedEngines.map(file => [base + 'pdf-engines/' + file, 'pdf-engines/' + file]));
let worker = await readFile(new URL('./sw.template.js', import.meta.url), 'utf8');
if (portalStatic) {
  for (const [file, url] of portalStatic.urls) shellPrecache.set(url, file);
  worker += '\nconst portalAliases = ' + JSON.stringify(portalStatic.aliases) + ';\n' +
    await readFile(new URL('./sw.portal-static.js', import.meta.url), 'utf8');
}
// Keep an identical approved pack available across HTML/CSS/JS-only updates.
const packHash=createHash('sha256');
for(const name of verifiedEngines)packHash.update(name).update(approvedPdfAssets[name]);
const pdfPackVersion=packHash.digest('hex').slice(0,16);
const hash = createHash('sha256').update(worker);
const assetHashes = {};
for (const [url, file] of [...shellPrecache, ...photoPrecache, ...pdfLazy]) {
  const digest = portalStatic?.hashes.get(file) ?? sha256(await readFile(new URL(file, dist)));
  assetHashes[url] = digest;
  hash.update(url).update(digest);
}
await writeFile(new URL('sw.js', dist),
  `const version = "${hash.digest('hex').slice(0, 16)}";\nconst shellPrecache = ${JSON.stringify([...shellPrecache.keys()])};\nconst photoPrecache = ${JSON.stringify([...photoPrecache.keys()])};\nconst pdfLazy = ${JSON.stringify([...pdfLazy.keys()])};\nconst pdfPackVersion = "${pdfPackVersion}";\nconst assetHashes = ${JSON.stringify(assetHashes)};\n${worker}`);
