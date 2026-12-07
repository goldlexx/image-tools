import { allTools } from '../tools.ts';
import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { icon } from '../ui/icons.ts';
import { catalogCard, catalogTab, escapeCatalogText as esc } from '../ui/catalog-components.ts';
import { documentsPath, documentToolPath, isActiveDocumentId, type ActiveDocumentId } from './registry.ts';
import { basicCopy, toolWarning } from './basic-copy.ts';
import { documentPrivacyHead } from './privacy.ts';

export const documentCopy = {
  ru: { section: 'Разделы инструментов', images: 'Фото', documents: 'Документы', title: 'Инструменты для документов в браузере',
    description: 'Создавайте PDF бесплатно и без регистрации. Файлы остаются на вашем устройстве.',
    available: 'Доступные инструменты', open: 'Открыть инструмент', privacy: 'Документы не отправляются на сервер. Аналитика отключена.',
    more: 'Новые PDF-инструменты появятся после проверки качества и безопасности.', licenses: 'Лицензии', skip: 'Перейти к инструментам', language: 'Выбор языка', light: 'Переключить на светлую тему', dark: 'Переключить на тёмную тему' },
  en: { section: 'Tool sections', images: 'Images', documents: 'Documents', title: 'Document tools in your browser',
    description: 'Create PDFs for free, without registration. Files stay on your device.',
    available: 'Available tools', open: 'Open tool', privacy: 'Documents are not uploaded. Analytics is disabled.',
    more: 'New PDF tools will be added after quality and security checks.', licenses: 'Licenses', skip: 'Skip to tools', language: 'Choose language', light: 'Switch to light theme', dark: 'Switch to dark theme' },
} as const;
export function sectionLinks(lang: Lang, base: string, active: 'images' | 'documents') {
  const t = documentCopy[lang];
  const prefix = base.slice(0, -1);
  return `<nav class="container section-nav" id="section-nav" aria-label="${t.section}">
    <a class="qnav-btn section-nav__link" id="section-images" href="${prefix + localizedToolPath('home', lang)}"${active === 'images' ? ' aria-current="page"' : ''}>${t.images}</a>
    <a class="qnav-btn section-nav__link" id="section-documents" href="${prefix + documentsPath(lang)}"${active === 'documents' ? ' aria-current="page"' : ''}>${t.documents}</a>
  </nav>`;
}
const catalogGroups = {
  all: { ru: 'Все', en: 'All' },
  pages: { ru: 'Страницы', en: 'Pages' },
  convert: { ru: 'Конвертация', en: 'Conversion' },
  optimize: { ru: 'Сжатие', en: 'Compression' },
  security: { ru: 'Защита', en: 'Security' },
  annotate: { ru: 'Разметка', en: 'Markup' },
} as const;
type DocumentCategory = Exclude<keyof typeof catalogGroups, 'all'>;
const toolCategories = {
  'pdf-merge': 'pages', 'pdf-split': 'pages', 'pdf-rotate': 'pages', 'pdf-organize': 'pages',
  'pdf-to-images': 'convert', 'pdf-text': 'convert',
  'pdf-compress': 'optimize', 'pdf-compress-target': 'optimize',
  'pdf-protect': 'security', 'pdf-unlock': 'security',
  'pdf-watermark': 'annotate', 'pdf-signature': 'annotate', 'pdf-number': 'annotate',
} satisfies Record<ActiveDocumentId, DocumentCategory>;
const featuredIds: readonly ActiveDocumentId[] = ['pdf-merge', 'pdf-split', 'pdf-compress', 'pdf-protect'];

export function documentCatalogItems(lang: Lang, base: string) {
  return allTools.flatMap(item => {
    if (item.state !== 'available' || !item.sections.includes('documents')) return [];
    const id = item.id;
    if (item.kind === 'image') {
      const loc = getLocale(lang).tools[item.id];
      return [{
        id, href: base.slice(0, -1) + localizedToolPath(item.id, lang), iconName: item.tool.icon,
        category: 'convert', title: loc.title, description: loc.description, meta: loc.formats,
        searchText: `${loc.title} ${loc.description} ${loc.formats} ${getLocale('ru').tools[item.id].title} ${getLocale('en').tools[item.id].title}`,
        featured: false,
      }];
    }
    if (!isActiveDocumentId(item.id)) return [];
    const loc = basicCopy[lang][item.id];
    const category = toolCategories[item.id];
    const meta = catalogGroups[category][lang];
    return [{
      id, href: base.slice(0, -1) + documentToolPath(item.id, lang), iconName: item.id,
      category, title: loc.title, description: loc.description, meta, badge: meta,
      searchText: `${loc.title} ${loc.description} ${meta} ${basicCopy.ru[item.id].title} ${basicCopy.en[item.id].title}`,
      featured: featuredIds.includes(item.id),
    }];
  });
}

export function catalogContent(lang: Lang, base: string) {
  const t = documentCopy[lang], locale = getLocale(lang);
  const items = documentCatalogItems(lang, base);
  const featured = featuredIds.map(id => items.find(item => item.id === id)!);
  const compact = items.filter(item => !item.featured);
  const tabs = (Object.keys(catalogGroups) as (keyof typeof catalogGroups)[]).map(id => (
    catalogTab(id, catalogGroups[id][lang], id === 'all' ? items.length : items.filter(item => item.category === id).length, id === 'all')
  )).join('');
  return `<div class="container utility-home documents-home" id="documents-catalog">
    <div class="action-ribbon">
      <div class="action-ribbon__intro">
        <h1 class="utility-h1">${t.title}</h1><p class="utility-sub">${t.description}</p>
        <div class="top-4-chips" aria-label="${lang === 'ru' ? 'Быстрый старт' : 'Quick start'}">
          ${featured.map((item, index) => `<a class="fast-chip${index === 0 ? ' fast-chip--accent' : ''}" href="${item.href}">${icon(item.iconName, 18)} ${esc(item.title)}</a>`).join('')}
        </div>
      </div>
      <div class="cmd-search document-search">
        <label for="document-tool-search" class="sr-only">${locale.searchLabel}</label>
        <span class="cmd-search__icon">${icon('search')}</span>
        <input id="document-tool-search" class="cmd-search__input" type="search" placeholder="${lang === 'ru' ? 'Найти инструмент: PDF, пароль, страницы…' : 'Find a tool: PDF, password, pages…'}">
      </div>
    </div>
    <div class="directory-toolbar"><div class="cat-tabs" id="document-categories" role="group" aria-label="${lang === 'ru' ? 'Категории инструментов' : 'Tool categories'}">${tabs}</div></div>
    <section class="u-section" id="documents-featured" aria-labelledby="documents-tools-heading">
      <h2 id="documents-tools-heading" class="u-section-title">${locale.featuredTitle}</h2>
      <div class="featured-grid documents-grid">${featured.map(item => catalogCard(item, true, t.open)).join('')}</div>
    </section>
    <section class="u-section" aria-labelledby="documents-other-heading">
      <h2 id="documents-other-heading" class="u-section-title" aria-live="polite">${locale.otherToolsCount(compact.length)}</h2>
      <div class="compact-grid documents-grid" id="documents-compact">${compact.map(item => catalogCard(item, false, t.open)).join('')}</div>
      <div class="u-empty" id="documents-empty" hidden>
        <p>${lang === 'ru' ? 'Инструмент не найден. Попробуйте другой запрос.' : 'No matching tools. Try another query.'}</p>
        <button type="button" class="btn btn--secondary" id="documents-reset">${locale.resetFilters}</button>
      </div>
    </section>
    <div class="privacy-bar"><span class="privacy-bar__icon">${icon('shield')}</span><p>${t.privacy}</p></div>
  </div>`;
}
export function renderDocumentHtml(template: string, lang: Lang, base: string, origin: string, tool?: ActiveDocumentId) {
  const t = documentCopy[lang], prefix = base.slice(0, -1);
  const path = (l: Lang) => tool ? documentToolPath(tool,l) : documentsPath(l);
  const ru = origin + prefix + path('ru'), en = origin + prefix + path('en');
  const copy = tool ? basicCopy[lang][tool] : t;
  const canonical = lang === 'ru' ? ru : en;
  const head = `<title>${esc(copy.title)} — DOCUMENT TOOLS</title><meta name="description" content="${esc(copy.description)}"><meta name="robots" content="index,follow"><link rel="canonical" href="${esc(canonical)}"><link rel="alternate" hreflang="ru" href="${esc(ru)}"><link rel="alternate" hreflang="en" href="${esc(en)}"><link rel="alternate" hreflang="x-default" href="${esc(ru)}">`;
  return template.replace('<html lang="ru"', `<html lang="${lang}"`)
    .replace('<!--DOCUMENT_HEAD-->', head)
    .replace('<!--DOCUMENT_PRIVACY-->', documentPrivacyHead)
    .replace('<!--DOCUMENT_SKIP-->', t.skip)
    .replace('<!--DOCUMENT_BRAND-->', `<a class="brand" href="${prefix + documentsPath(lang)}"><span class="brand__symbol">${icon('pdf', 18)}</span><span class="brand__name">DOCUMENT TOOLS</span></a>`)
    .replace('<!--DOCUMENT_QUICK_NAV-->', `<nav class="quick-header-nav document-header-nav" aria-label="${lang === 'ru' ? 'Быстрые инструменты' : 'Quick tools'}">
      <a class="qnav-btn" href="${prefix + documentsPath(lang)}"${!tool ? ' aria-current="page"' : ''}>${lang === 'ru' ? 'Каталог' : 'Catalog'}</a>
      <a class="qnav-btn" href="${prefix + documentToolPath('pdf-compress',lang)}"${tool === 'pdf-compress' ? ' aria-current="page"' : ''}>${basicCopy[lang]['pdf-compress'].title}</a>
      <a class="qnav-btn" href="${prefix + documentToolPath('pdf-merge',lang)}"${tool === 'pdf-merge' ? ' aria-current="page"' : ''}>${basicCopy[lang]['pdf-merge'].title}</a>
    </nav>`)
    .replace('<!--DOCUMENT_LANGUAGE-->', `<nav class="lang-switch" aria-label="${t.language}">${(['ru','en'] as const).map(l => `<a class="lang-switch__btn" href="${prefix + path(l)}"${l === lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a>`).join('')}</nav>`)
    .replace('DOCUMENT_THEME_LABEL', t.dark)
    .replace('<span data-icon="moon"></span>', icon('moon'))
    .replace('<!--DOCUMENT_SECTIONS-->', sectionLinks(lang, base, 'documents'))
    .replace('<!--DOCUMENT_CONTENT-->', tool ? toolContent(tool,lang,base) : catalogContent(lang, base))
    .replace('<!--DOCUMENT_LICENSES-->', `<a class="footer-link" href="${prefix + documentsPath(lang)}">${t.documents}</a> <a class="footer-link" href="${prefix + localizedToolPath('home', lang)}">${t.images}</a> <a class="footer-link" href="${base}THIRD-PARTY-NOTICES.txt">${t.licenses}</a>${tool ? ` <a class="footer-link" href="${base}pdf-engines/pdfjs/LICENSE">PDF.js</a> <a class="footer-link" href="${base}pdf-engines/engine/notices/QPDF-LICENSE.txt">QPDF</a>` : ''}`);
}

function toolContent(tool: ActiveDocumentId, lang: Lang, base: string) {
  const t = basicCopy[lang][tool], ru = lang === 'ru';
  return `<div class="container doc-tool"><div class="subbar__inner doc-tool__heading"><div class="subbar__left"><a class="btn btn--ghost btn--sm" href="${base.slice(0,-1)+documentsPath(lang)}">${icon('arrowLeft')} ${ru?'К документам':'Documents'}</a><h1 class="subbar__title">${esc(t.title)}</h1></div></div><p class="utility-sub">${esc(t.description)}</p><div id="document-workspace" data-document-tool="${tool}"><p>${ru?'Загрузка рабочей области…':'Loading workspace…'}</p><noscript>${ru?'Для локальной обработки необходим JavaScript.':'JavaScript is required for local processing.'}</noscript></div><section class="doc-tool__help" aria-labelledby="doc-how"><h2 id="doc-how">${ru?'Как использовать':'How to use'}</h2><p>${esc(t.how)}</p><p>${esc(toolWarning(tool,lang))}</p></section><div class="privacy-bar"><span class="privacy-bar__icon">${icon('shield')}</span><p>${documentCopy[lang].privacy}</p></div></div>`;
}
