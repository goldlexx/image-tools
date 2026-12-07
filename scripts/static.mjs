import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { DEFAULT_SITE_ORIGIN, SUPPORT_DONATE_URL, getLocale, localizedToolPath } from '../src/i18n.ts';
import { categories, tools } from '../src/tools.ts';
import { icon } from '../src/ui/icons.ts';
import { renderCropSsr, renderToolSeoSection } from '../src/ui/workspace.ts';
import { base } from './base.mjs';
import { documentsPath, documentToolPath, activeDocumentTools, isActiveDocumentId } from '../src/documents/registry.ts';
import { renderDocumentHtml, sectionLinks } from '../src/documents/catalog.ts';
import { documentPrivacyHead } from '../src/documents/privacy.ts';
import { verifiedPdfAssets, approvedPdfAssets } from './pdf-assets.mjs';

const dist = new URL('../dist/', import.meta.url);
// Refuse any production build whose accepted engine pack is missing.
const verifiedEngines = await verifiedPdfAssets(new URL('pdf-engines/', dist));
if (verifiedEngines.length !== Object.keys(approvedPdfAssets).length) throw new Error('D2 requires both approved PDF engines. Run npm run build to stage them.');
const origin = (process.env.SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/$/, '');
const googleVerification = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
const yandexVerification = (process.env.YANDEX_VERIFICATION || '').trim();
const rawHtml = await readFile(new URL('index.html', dist), 'utf8');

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

function renderCatalogCardSsr(tool, featured, lang) {
  const t = getLocale(lang);
  const loc = t.tools[tool.id];
  const badge = `<span class="cat-icon cat-icon--${tool.category}">${icon(tool.icon, featured ? 18 : 17)}</span>`;
  const href = base.slice(0, -1) + localizedToolPath(tool.id, lang);
  const link = `href="${href}" data-nav="${tool.id}"`;
  if (featured) {
    return `
    <a class="feat-card" ${link}>
      <div>
        <div class="feat-card__top">${badge}<span class="u-badge">${escapeHtml(loc.badge)}</span></div>
        <h3>${escapeHtml(loc.title)}</h3>
        <p>${escapeHtml(loc.description)}</p>
      </div>
      <span class="feat-card__foot">${escapeHtml(t.openWorkspace)}</span>
    </a>`;
  }
  return `
    <a class="compact-tile" ${link}>
      ${badge}
      <div class="compact-tile__body">
        <div class="compact-tile__title">${escapeHtml(loc.title)}</div>
        <div class="compact-tile__meta">${escapeHtml(loc.formats)}</div>
      </div>
    </a>`;
}

function renderHomeSections(html, lang) {
  const t = getLocale(lang);
  const tabsHtml = categories.map(([id]) => {
    const count = id === 'all' ? tools.length : tools.filter(tool => tool.category === id).length;
    return `<button type="button" class="cat-tab" data-cat="${id}" aria-pressed="${id === 'all'}">${escapeHtml(t.categories[id])} (${count})</button>`;
  }).join('');
  const featured = tools.filter(tool => tool.featured);
  const compact = tools.filter(tool => !tool.featured);
  const featuredHtml = featured.map(tool => renderCatalogCardSsr(tool, true, lang)).join('');
  const compactHtml = compact.map(tool => renderCatalogCardSsr(tool, false, lang)).join('');
  const faqHtml = `<h2 id="home-faq-title">${escapeHtml(t.faqTitle)}</h2>
    <div class="u-faq__list">
      ${t.homeFaq.map(([q, a]) => `<details class="u-faq__item"><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join('')}
    </div>`;

  let out = html;
  out = replaceElementInnerById(out, 'u-cat-tabs', tabsHtml);
  out = replaceElementInnerById(out, 'u-featured-grid', featuredHtml);
  out = replaceElementInnerById(out, 'u-compact-grid', compactHtml);
  out = replaceElementInnerById(out, 'u-all-heading', escapeHtml(t.otherToolsCount(compact.length)));
  out = replaceElementInnerById(out, 'home-faq', faqHtml);
  return out;
}

function renderToolSsr(tool, lang) {
  if (tool.panel === 'crop') return renderCropSsr(tool, lang, base);
  const t = getLocale(lang);
  const loc = t.tools[tool.id];
  const homeHref = base.slice(0, -1) + localizedToolPath('home', lang);
  return `
    <div class="subbar">
      <div class="container subbar__inner">
        <div class="subbar__left">
          <a class="btn btn--ghost btn--sm" href="${homeHref}" data-nav="home">${icon('arrowLeft')} ${escapeHtml(t.backToCatalog)}</a>
          <h1 class="subbar__title" id="tool-title" tabindex="-1">${escapeHtml(loc.heading)}</h1>
        </div>
      </div>
    </div>
    <div class="container ws-body">
      <div class="u-drop-panel">
        <div class="u-dropzone">
          <div class="u-dropzone__head"><span class="u-dropzone__icon">${icon('upload', 20)}</span><h2>${escapeHtml(loc.title)}</h2></div>
          <p>${escapeHtml(loc.description)}</p>
          <p class="u-note">${escapeHtml(loc.note)}</p>
        </div>
      </div>
      ${renderToolSeoSection(tool, lang, base)}
    </div>`;
}

function applyLocaleToShell(html, lang, tool, isNotFound = false) {
  const t = getLocale(lang);
  const navId = tool ? tool.id : 'home';
  let out = html.replace(/<html lang="[^"]*"/i, `<html lang="${lang}"`);

  out = replaceElementInnerById(out, 'skip-link', escapeHtml(t.skipLink));
  out = setAttrById(out, 'brand-link', 'aria-label', t.brandAria);
  out = setAttrById(out, 'brand-link', 'href', base.slice(0, -1) + localizedToolPath('home', lang));

  out = replaceElementInnerById(out, 'global-search-label', escapeHtml(t.searchLabel));
  out = setAttrById(out, 'global-tool-search', 'placeholder', t.searchPlaceholder);
  out = replaceElementInnerById(out, 'mobile-search-label', escapeHtml(t.mobileSearchLabel));
  out = setAttrById(out, 'mobile-tool-search', 'placeholder', t.mobileSearchPlaceholder);

  out = setAttrById(out, 'quick-header-nav', 'aria-label', t.navAria);
  out = replaceElementInnerById(out, 'qnav-home', escapeHtml(t.navCatalog));
  out = setAttrById(out, 'qnav-home', 'href', base.slice(0, -1) + localizedToolPath('home', lang));
  out = replaceElementInnerById(out, 'qnav-compress', escapeHtml(t.navCompress));
  out = setAttrById(out, 'qnav-compress', 'href', base.slice(0, -1) + localizedToolPath('compress', lang));
  out = replaceElementInnerById(out, 'qnav-crop', escapeHtml(t.navCrop));
  out = setAttrById(out, 'qnav-crop', 'href', base.slice(0, -1) + localizedToolPath('crop', lang));

  out = replaceElementInnerById(out, 'mnav-home', escapeHtml(t.mobileAllTools));
  out = setAttrById(out, 'mnav-home', 'href', base.slice(0, -1) + localizedToolPath('home', lang));
  out = replaceElementInnerById(out, 'mnav-compress', escapeHtml(t.mobileCompress));
  out = setAttrById(out, 'mnav-compress', 'href', base.slice(0, -1) + localizedToolPath('compress', lang));
  out = replaceElementInnerById(out, 'mnav-crop', escapeHtml(t.mobileCrop));
  out = setAttrById(out, 'mnav-crop', 'href', base.slice(0, -1) + localizedToolPath('crop', lang));

  out = setAttrById(out, 'local-pill', 'title', t.localPillTitle);
  out = replaceElementInnerById(out, 'local-pill-text', escapeHtml(t.localPill));
  out = setAttrById(out, 'mobile-menu-toggle', 'aria-label', t.menuLabel);
  out = setAttrById(out, 'theme-toggle', 'aria-label', t.themeToDark);
  out = setAttrById(out, 'theme-toggle', 'title', t.themeTitle);

  const ruSwitchHref = base.slice(0, -1) + localizedToolPath(navId, 'ru');
  const enSwitchHref = base.slice(0, -1) + localizedToolPath(navId, 'en');
  out = setAttrById(out, 'lang-switch', 'aria-label', t.langSwitchAria);
  out = replaceElementInnerById(
    out,
    'lang-switch',
    `<a class="lang-switch__btn" href="${ruSwitchHref}" data-lang-switch="ru"${lang === 'ru' ? ' aria-current="true"' : ''}>RU</a>`
    + `<a class="lang-switch__btn" href="${enSwitchHref}" data-lang-switch="en"${lang === 'en' ? ' aria-current="true"' : ''}>EN</a>`,
  );

  out = replaceElementInnerById(out, 'utility-title', escapeHtml(t.homeH1));
  out = replaceElementInnerById(out, 'utility-sub', escapeHtml(t.homeSub));
  out = setAttrById(out, 'top-4-chips', 'aria-label', t.quickActionsAria);
  for (const [id, toolId, label] of [
    ['chip-compress', 'compress', t.chipCompress],
    ['chip-crop', 'crop', t.chipCrop],
    ['chip-target', 'compress-target', t.chipTarget],
    ['chip-convert', 'convert', t.chipConvert],
  ]) {
    out = setAttrById(out, id, 'href', base.slice(0, -1) + localizedToolPath(toolId, lang));
    out = out.replace(
      new RegExp(`(<a[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?<span>)([\\s\\S]*?)(<\\/span>\\s*<\\/a>)`, 'i'),
      `$1${escapeHtml(label)}$3`,
    );
  }

  out = replaceElementInnerById(out, 'home-drop-title', escapeHtml(t.dropTitle));
  out = replaceElementInnerById(out, 'home-drop-sub', escapeHtml(t.dropSubtitle));
  out = replaceElementInnerById(out, 'home-drop-btn', escapeHtml(t.dropButton));
  out = setAttrById(out, 'u-cat-tabs', 'aria-label', t.catTabsAria);
  out = replaceElementInnerById(out, 'u-featured-heading', escapeHtml(t.featuredTitle));
  out = replaceElementInnerById(out, 'u-empty-text', escapeHtml(t.emptySearch));
  out = replaceElementInnerById(out, 'u-reset-filter', escapeHtml(t.resetFilters));
  out = replaceElementInnerById(out, 'privacy-strong', escapeHtml(t.privacyStrong));
  out = replaceElementInnerById(out, 'privacy-body', escapeHtml(t.privacyBody));

  out = replaceElementInnerById(out, 'not-found-title', escapeHtml(t.notFoundTitle));
  out = replaceElementInnerById(out, 'not-found-body', escapeHtml(t.notFoundBody));
  out = replaceElementInnerById(out, 'not-found-home', escapeHtml(t.mobileAllTools));
  out = setAttrById(out, 'not-found-home', 'href', base.slice(0, -1) + localizedToolPath('home', lang));

  out = replaceElementInnerById(out, 'fnav-home', escapeHtml(t.navCatalog));
  out = setAttrById(out, 'fnav-home', 'href', base.slice(0, -1) + localizedToolPath('home', lang));
  out = replaceElementInnerById(out, 'fnav-compress', escapeHtml(t.mobileCompress));
  out = setAttrById(out, 'fnav-compress', 'href', base.slice(0, -1) + localizedToolPath('compress', lang));
  out = replaceElementInnerById(out, 'fnav-crop', escapeHtml(t.mobileCrop));
  out = setAttrById(out, 'fnav-crop', 'href', base.slice(0, -1) + localizedToolPath('crop', lang));
  out = replaceElementInnerById(out, 'fnav-licenses', escapeHtml(t.footerLicenses));
  out = replaceElementInnerById(out, 'privacy-settings-btn', escapeHtml(t.footerPrivacy));
  out = setAttrById(out, 'support-link', 'href', SUPPORT_DONATE_URL);
  out = setAttrById(out, 'support-link', 'title', t.footerSupportTitle);
  out = replaceElementInnerById(out, 'support-link-text', escapeHtml(t.footerSupport));

  out = out.replace(/<nav class="container section-nav"[^>]*>[\s\S]*?<\/nav>/, sectionLinks(lang, base, tool?.id === 'photo-to-pdf' ? 'documents' : 'images'));
  if (tool?.id === 'photo-to-pdf') {
    out = out.replace('id="privacy-settings-btn"', 'id="privacy-settings-btn" hidden')
      .replace('id="support-link"', 'id="support-link" hidden');
  }
  out = renderHomeSections(out, lang);

  if (tool && !isNotFound) {
    out = out
      .replace('<section id="view-home" ', '<section id="view-home" hidden ')
      .replace('<section id="view-tool" aria-labelledby="tool-title" hidden></section>',
        `<section id="view-tool" aria-labelledby="tool-title">${renderToolSsr(tool, lang)}</section>`);
  } else if (isNotFound) {
    out = out
      .replace('<section id="view-home" ', '<section id="view-home" hidden ')
      .replace('<section id="view-not-found" ', '<section id="view-not-found" ');
    out = out.replace(
      /(<section id="view-not-found"[^>]*)\shidden/i,
      '$1',
    );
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
  const ruPath = base.slice(0, -1) + localizedToolPath(navId, 'ru');
  const enPath = base.slice(0, -1) + localizedToolPath(navId, 'en');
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

function buildPageHtml(shellTemplate, lang, tool, isNotFound = false) {
  const localized = applyLocaleToShell(shellTemplate, lang, tool, isNotFound);
  const headMeta = buildSeoHead(lang, tool, isNotFound);
  const protectedHtml = tool?.id === 'photo-to-pdf' ? localized.replace(/(<head[^>]*>)/i, '$1' + documentPrivacyHead) : localized;
  if (tool?.id === 'photo-to-pdf' && !protectedHtml.includes('Content-Security-Policy')) throw new Error('Private Photo to PDF CSP missing');
  return protectedHtml.replace('</head>', `  ${headMeta}\n</head>`);
}

const cleanShell = stripBaseHeadMeta(rawHtml);
const precache = new Map();
const sitemapEntries = [];

for (const lang of ['ru', 'en']) {
  const homeUrlPath = base.slice(0, -1) + localizedToolPath('home', lang);
  const homeRelDir = lang === 'en' ? 'en/' : '';
  if (homeRelDir) await mkdir(new URL(homeRelDir, dist), { recursive: true });
  await writeFile(new URL(homeRelDir + 'index.html', dist), buildPageHtml(cleanShell, lang, undefined, false));
  precache.set(homeUrlPath, homeRelDir + 'index.html');
  sitemapEntries.push({ id: 'home', lang, urlPath: homeUrlPath });

  for (const tool of tools) {
    const toolUrlPath = base.slice(0, -1) + localizedToolPath(tool.id, lang);
    const relDir = (lang === 'en' ? 'en/' : '') + tool.id + '/';
    await mkdir(new URL(relDir, dist), { recursive: true });
    await writeFile(new URL(relDir + 'index.html', dist), buildPageHtml(cleanShell, lang, tool, false));
    precache.set(toolUrlPath, relDir + 'index.html');
    sitemapEntries.push({ id: tool.id, lang, urlPath: toolUrlPath });
  }
}

const documentsTemplate = await readFile(new URL('documents.html', dist), 'utf8');
for (const lang of ['ru', 'en']) {
  const relDir = (lang === 'en' ? 'en/' : '') + 'documents/';
  const urlPath = base.slice(0, -1) + documentsPath(lang);
  await mkdir(new URL(relDir, dist), { recursive: true });
  const html = renderDocumentHtml(documentsTemplate, lang, base, origin);
  if (!html.includes('Content-Security-Policy') || !html.includes('documents-tools-heading')) throw new Error('Document template markers missing');
  await writeFile(new URL(relDir + 'index.html', dist), html);
  precache.set(urlPath, relDir + 'index.html');
  sitemapEntries.push({ id: 'documents', lang, urlPath });
  for (const tool of activeDocumentTools) {
    const id=tool.id; if(!isActiveDocumentId(id)) throw new Error('Invalid public PDF route');
    const path=base.slice(0,-1)+documentToolPath(id,lang);
    const dir=relDir+id+'/';
    await mkdir(new URL(dir,dist),{recursive:true});
    const html=renderDocumentHtml(documentsTemplate,lang,base,origin,id);
    if(!html.includes('Content-Security-Policy')||!html.includes(`data-document-tool="${id}"`))throw new Error('Document tool template markers missing');
    await writeFile(new URL(dir+'index.html',dist),html);
    precache.set(path,dir+'index.html');sitemapEntries.push({id,lang,urlPath:path});
  }
}
await rm(new URL('documents.html', dist));
await writeFile(new URL('404.html', dist), buildPageHtml(cleanShell, 'ru', undefined, true));

const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${origin}${base}sitemap.xml\n`;
await writeFile(new URL('robots.txt', dist), robotsTxt);

const sitemapUrls = sitemapEntries.map(({ id, lang, urlPath }) => {
  const pathFor = l => id === 'documents' ? documentsPath(l) : isActiveDocumentId(id) ? documentToolPath(id,l) : localizedToolPath(id, l);
  const ruHref = origin + base.slice(0, -1) + pathFor('ru');
  const enHref = origin + base.slice(0, -1) + pathFor('en');
  const loc = origin + urlPath;
  const priority = id === 'home' ? (lang === 'ru' ? '1.0' : '0.9') : '0.8';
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
await writeFile(new URL('sitemap.xml', dist), sitemapXml);

for (const staticFile of ['favicon.svg', 'THIRD-PARTY-NOTICES.txt']) {
  try {
    await access(new URL(staticFile, dist));
    precache.set(base + staticFile, staticFile);
  } catch { /* Optional static asset missing. */ }
}

// Keep the full existing photo cache (including existing pdf-lib for Photo to PDF).
// Eager entry chunks, their CSS and fonts belong to the shell. Dynamic chunks and
// codecs remain in the legacy photo group. Newly staged PDF engines are separate.
await writeFile(new URL('pdf-engine-manifest.json',dist),JSON.stringify(verifiedEngines));
precache.set(base+'pdf-engine-manifest.json','pdf-engine-manifest.json');
const shellPrecache = new Map(precache);
const photoPrecache = new Map();
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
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
for (const folder of ['assets', 'fonts']) {
  for (const name of (await readdir(new URL(folder + '/', dist))).sort()) {
    if (!/\.(css|js|wasm|woff2)$/.test(name)) continue;
    const path = folder + '/' + name;
    (folder === 'fonts' || eagerAssets.has(path) ? shellPrecache : photoPrecache).set(base + path, path);
  }
}
await rm(new URL('.vite/', dist), { recursive: true, force: true });
const pdfLazy = new Map(verifiedEngines.map(file => [base + 'pdf-engines/' + file, 'pdf-engines/' + file]));
const worker = await readFile(new URL('./sw.template.js', import.meta.url), 'utf8');
// Keep an identical approved pack available across HTML/CSS/JS-only updates.
const packHash=createHash('sha256');
for(const name of verifiedEngines)packHash.update(name).update(approvedPdfAssets[name]);
const pdfPackVersion=packHash.digest('hex').slice(0,16);
const hash = createHash('sha256').update(worker);
for (const [url, file] of [...shellPrecache, ...photoPrecache, ...pdfLazy]) hash.update(url).update(await readFile(new URL(file, dist)));
await writeFile(new URL('sw.js', dist),
  `const version = "${hash.digest('hex').slice(0, 16)}";\nconst shellPrecache = ${JSON.stringify([...shellPrecache.keys()])};\nconst photoPrecache = ${JSON.stringify([...photoPrecache.keys()])};\nconst pdfLazy = ${JSON.stringify([...pdfLazy.keys()])};\nconst pdfPackVersion = "${pdfPackVersion}";\n${worker}`);
