import { allTools } from '../tools.ts';
import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { icon } from '../ui/icons.ts';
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
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function sectionLinks(lang: Lang, base: string, active: 'images' | 'documents') {
  const t = documentCopy[lang];
  const prefix = base.slice(0, -1);
  return `<nav class="container section-nav" id="section-nav" aria-label="${t.section}">
    <a class="qnav-btn section-nav__link" id="section-images" href="${prefix + localizedToolPath('home', lang)}"${active === 'images' ? ' aria-current="page"' : ''}>${t.images}</a>
    <a class="qnav-btn section-nav__link" id="section-documents" href="${prefix + documentsPath(lang)}"${active === 'documents' ? ' aria-current="page"' : ''}>${t.documents}</a>
  </nav>`;
}
export function catalogContent(lang: Lang, base: string) {
  const t = documentCopy[lang], prefix = base.slice(0, -1);
  const available = allTools.filter(tool => tool.state === 'available' && tool.sections.includes('documents'));
  const cards = available.map(item => {
    if (item.state !== 'available') return '';
    if (item.kind === 'document' && !isActiveDocumentId(item.id)) return '';
    const loc = item.kind === 'image' ? getLocale(lang).tools[item.id] : basicCopy[lang][item.id as ActiveDocumentId];
    const path = item.kind === 'image' ? localizedToolPath(item.id,lang) : documentToolPath(item.id,lang);
    return `<a class="feat-card" href="${prefix + path}"><div><div class="feat-card__top"><span class="cat-icon cat-icon--protect">${icon(item.kind === 'image' ? item.tool.icon : 'pdf')}</span></div><h3>${esc(loc.title)}</h3><p>${esc(loc.description)}</p></div><span class="feat-card__foot">${t.open}</span></a>`;
  }).join('');
  return `<div class="container utility-home documents-home">
    <div class="action-ribbon documents-intro"><div class="action-ribbon__intro"><h1 class="utility-h1">${t.title}</h1><p class="utility-sub">${t.description}</p></div></div>
    <section aria-labelledby="documents-tools-heading"><h2 id="documents-tools-heading" class="u-section-title">${t.available} (${available.length})</h2><div class="featured-grid documents-grid">${cards}</div></section>
    <p class="documents-note">${t.more}</p>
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
    .replace('<!--DOCUMENT_BRAND-->', `<a class="brand" href="${prefix + documentsPath(lang)}"><span class="brand__symbol">${icon('pdf', 26)}</span><span class="brand__name">DOCUMENT TOOLS</span></a>`)
    .replace('<!--DOCUMENT_LANGUAGE-->', `<nav class="lang-switch" aria-label="${t.language}">${(['ru','en'] as const).map(l => `<a class="lang-switch__btn" href="${prefix + path(l)}"${l === lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a>`).join('')}</nav>`)
    .replace('DOCUMENT_THEME_LABEL', t.dark)
    .replace('<span data-icon="moon"></span>', icon('moon'))
    .replace('<!--DOCUMENT_SECTIONS-->', sectionLinks(lang, base, 'documents'))
    .replace('<!--DOCUMENT_CONTENT-->', tool ? toolContent(tool,lang,base) : catalogContent(lang, base))
    .replace('<!--DOCUMENT_LICENSES-->', `<a class="footer-link" href="${base}THIRD-PARTY-NOTICES.txt">${t.licenses}</a>${tool ? ` <a class="footer-link" href="${base}pdf-engines/pdfjs/LICENSE">PDF.js</a> <a class="footer-link" href="${base}pdf-engines/engine/notices/QPDF-LICENSE.txt">QPDF</a>` : ''}`);
}

function toolContent(tool: ActiveDocumentId, lang: Lang, base: string) {
  const t = basicCopy[lang][tool], ru = lang === 'ru';
  return `<div class="container doc-tool"><div class="subbar__inner doc-tool__heading"><a class="btn btn--ghost" href="${base.slice(0,-1)+documentsPath(lang)}">${ru?'← К документам':'← Documents'}</a><h1 class="subbar__title">${esc(t.title)}</h1></div><p class="utility-sub">${esc(t.description)}</p><div id="document-workspace" data-document-tool="${tool}"><p>${ru?'Загрузка рабочей области…':'Loading workspace…'}</p><noscript>${ru?'Для локальной обработки необходим JavaScript.':'JavaScript is required for local processing.'}</noscript></div><section class="doc-tool__help" aria-labelledby="doc-how"><h2 id="doc-how">${ru?'Как использовать':'How to use'}</h2><p>${esc(t.how)}</p><p>${esc(toolWarning(tool,lang))}</p></section><div class="privacy-bar"><span class="privacy-bar__icon">${icon('shield')}</span><p>${documentCopy[lang].privacy}</p></div></div>`;
}
