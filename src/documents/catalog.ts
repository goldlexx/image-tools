import { directionHref, directionPath } from '../directions.ts';
import { allTools } from '../tools.ts';
import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { icon } from '../ui/icons.ts';
import { catalogTabs, catalogSections, documentCatalogIds, faqBody, relatedLinks, escapeCatalogText as esc, type CatalogItem } from '../ui/catalog-components.ts';
import { renderHeader, renderFooter, workspaceHeading } from '../ui/shell.ts';
import { documentToolPath, isActiveDocumentId, type ActiveDocumentId } from './registry.ts';
import { basicCopy, toolWarning } from './basic-copy.ts';
import { documentPrivacyHead } from './privacy.ts';

export const documentCopy = {
  ru: { section: 'Разделы инструментов', images: 'Фото', documents: 'Документы', title: 'Инструменты для документов в браузере',
    description: 'Бесплатно и без регистрации. Файлы остаются на вашем устройстве.',
    seoDescription: 'Бесплатные PDF-инструменты в браузере: объединение, разделение, сжатие, поворот, защита паролем, подпись и водяные знаки локально на устройстве.',
    ogImageAlt: 'DOCUMENT TOOLS — локальные инструменты для работы с PDF в браузере без загрузки на сервер',
    available: 'Доступные инструменты', open: 'Открыть инструмент', privacy: 'Документы не отправляются на сервер. Аналитика отключена.',
    more: 'Новые PDF-инструменты появятся после проверки качества и безопасности.', licenses: 'Лицензии', skip: 'Перейти к инструментам', language: 'Выбор языка', light: 'Переключить на светлую тему', dark: 'Переключить на тёмную тему' },
  en: { section: 'Tool sections', images: 'Images', documents: 'Documents', title: 'Document tools in your browser',
    description: 'Free, with no registration. Files stay on your device.',
    seoDescription: 'Free browser PDF tools: merge, split, compress, rotate, protect with a password, sign, number, and watermark documents locally on your device.',
    ogImageAlt: 'DOCUMENT TOOLS — client-side PDF tools running locally in your browser without uploads',
    available: 'Available tools', open: 'Open tool', privacy: 'Documents are not uploaded. Analytics is disabled.',
    more: 'New PDF tools will be added after quality and security checks.', licenses: 'Licenses', skip: 'Skip to tools', language: 'Choose language', light: 'Switch to light theme', dark: 'Switch to dark theme' },
} as const;
const catalogGroups = {
  all: { ru: 'Все', en: 'All' },
  pages: { ru: 'Страницы', en: 'Pages' },
  convert: { ru: 'Конвертация', en: 'Conversion' },
  optimize: { ru: 'Сжатие', en: 'Compression' },
  security: { ru: 'Защита', en: 'Security' },
  annotate: { ru: 'Оформление', en: 'Page design' },
} as const;
type DocumentCategory = Exclude<keyof typeof catalogGroups, 'all'>;
const toolCategories = {
  'pdf-merge': 'pages', 'pdf-split': 'pages', 'pdf-rotate': 'pages', 'pdf-organize': 'pages',
  'pdf-to-images': 'convert', 'pdf-text': 'convert',
  'pdf-compress': 'optimize', 'pdf-compress-target': 'optimize',
  'pdf-protect': 'security', 'pdf-unlock': 'security',
  'pdf-watermark': 'annotate', 'pdf-signature': 'annotate', 'pdf-number': 'annotate',
} satisfies Record<ActiveDocumentId, DocumentCategory>;
const documentDetails = {
  'pdf-merge': ['2–8 файлов', '2–8 files'],
  'pdf-split': ['Результат в ZIP-архиве', 'Results in a ZIP archive'],
  'pdf-rotate': ['Миниатюры', 'Page thumbnails'],
  'pdf-organize': ['Выбор нескольких страниц', 'Multi-page selection'],
  'pdf-to-images': ['Изображения в ZIP · 96 / 150 / 300 DPI', 'Images in a ZIP · 96 / 150 / 300 DPI'],
  'pdf-text': ['Заголовки с номерами страниц', 'Page-number headings'],
  'pdf-compress': ['Качество JPEG: 90 / 75 / 55', 'JPEG quality: 90 / 75 / 55'],
  'pdf-compress-target': ['JPEG по выбору', 'Optional JPEG compression'],
  'pdf-protect': ['Можно задать отдельный пароль владельца', 'Optional separate owner password'],
  'pdf-unlock': ['', ''],
  'pdf-watermark': ['Цвет · Угол · Прозрачность', 'Color · Angle · Opacity'],
  'pdf-signature': ['Рисование · Загрузка', 'Draw · Upload'],
  'pdf-number': ['Начальный номер · Цвет', 'Starting number · Color'],
} satisfies Record<ActiveDocumentId, readonly [string, string]>;

export const documentFeaturedIds = ['pdf-merge','pdf-compress','photo-to-pdf','pdf-split'] as const;
const featuredIds:readonly string[]=documentFeaturedIds;
const priority:readonly string[]=[...featuredIds,'pdf-to-images'];

export function documentCatalogItems(lang: Lang, base: string) {
  const items = allTools.flatMap<CatalogItem>(item => {
    if (item.state !== 'available' || !item.sections.includes('documents')) return [];
    const id = item.id;
    if (item.kind === 'image') {
      const loc = getLocale(lang).tools[item.id];
      return [{
        id, direction: item.owner, href: directionHref(item.owner,base,localizedToolPath(item.id,lang)), iconName: item.tool.icon,
        category: 'convert', title: loc.title, description: loc.description, meta: loc.formats,
        searchText: `${loc.title} ${loc.description} ${loc.formats} ${getLocale('ru').tools[item.id].title} ${getLocale('en').tools[item.id].title}`,
        featured: featuredIds.includes(id),
      }];
    }
    if (!isActiveDocumentId(item.id)) return [];
    const loc = basicCopy[lang][item.id];
    const category = toolCategories[item.id];
    const formats = item.id==='pdf-to-images'?'PDF → JPG / PNG':item.id==='pdf-text'?'PDF → TXT':'PDF';
    const meta = documentDetails[item.id][lang==='ru'?0:1];
    return [{
      id, direction: item.owner, href: directionHref(item.owner,base,documentToolPath(item.id,lang)), iconName: item.id,
      category, title: loc.title, description: loc.description, meta, badge: formats,
      searchText: `${loc.title} ${loc.description} ${formats} ${basicCopy.ru[item.id].title} ${basicCopy.en[item.id].title}`,
      featured: featuredIds.includes(item.id),
    }];
  });
  const rank=(id:string)=>priority.includes(id)?priority.indexOf(id):priority.length;
  return items.sort((a,b)=>rank(a.id)-rank(b.id));
}

export const documentCatalogGroups=(lang:Lang)=>Object.entries(catalogGroups).map(([id,labels])=>({id,label:labels[lang]}));
export function documentCatalogLabels(lang:Lang){const locale=getLocale(lang);return {featured:lang==='ru'?'Все инструменты':'All tools',other:locale.otherToolsCount,found:locale.foundCount,empty:lang==='ru'?'Инструмент не найден. Попробуйте другой запрос.':'No matching tools. Try another query.',reset:locale.resetFilters,action:documentCopy[lang].open};}
export const documentFaq = {
  ru: [
    ['Бесплатны ли инструменты?', 'Да. Все доступные инструменты бесплатны, без регистрации и подписки.'],
    ['Загружаются ли документы на сервер?', 'Нет. Документы и пароли обрабатываются на вашем устройстве. Документные рабочие области не используют аналитику и не сохраняют ваши файлы в браузерных хранилищах.'],
    ['Можно ли работать без интернета?', 'Пока есть интернет, откройте нужный PDF-инструмент, нажмите «Подготовить офлайн» и дождитесь подтверждения. Браузер сохранит компоненты обработки. Документы и пароли в кеш не попадают. После очистки кеша подготовку нужно повторить.'],
    ['Какие ограничения существуют?', 'Лимиты зависят от операции: до 100 страниц PDF, до 8 файлов и 32 МБ суммарно для объединения, до 25 МБ для ряда инструментов. Есть ограничения памяти и размера результата. Подписанные PDF не переписываются; повреждённые или неподдерживаемые структуры могут быть отклонены. Точные лимиты указаны в каждом инструменте.'],
    ['Можно ли снять пароль с PDF?', 'Да, если вы знаете действующий пароль. Инструмент снимает поддерживаемое шифрование с новой копии документа, не подбирает пароли и не переписывает подписанные PDF.'],
    ['Сохраняется ли качество исходного документа?', 'При операциях со страницами исходное содержимое не растрируется, а структурное сжатие не ухудшает качество изображений. При выбранном JPEG-сжатии с потерями качество может снижаться. Конвертация PDF в изображения зависит от выбранного разрешения и формата. Всегда сохраняйте оригинал.'],
  ],
  en: [
    ['Are the tools free?', 'Yes. All available tools are free, without registration or subscriptions.'],
    ['Are documents uploaded to a server?', 'No. Documents and passwords are processed on your device. Document workspaces do not use analytics or store your files in browser storage.'],
    ['Can I work offline?', 'While online, open the PDF tool you need, select “Prepare offline,” and wait for confirmation. The browser saves the processing components. Documents and passwords are never cached. If you clear the cache, prepare the tool again.'],
    ['What limits apply?', 'Limits depend on the operation: up to 100 PDF pages, up to 8 files and 32 MB total for merging, and up to 25 MB for some tools. Memory and output-size limits apply. Signed PDFs are not rewritten; damaged or unsupported structures may be rejected. Check each tool for its exact limits.'],
    ['Can I remove a PDF password?', 'Yes, if you know a valid password. The tool removes supported encryption from a new copy, does not guess passwords, and does not rewrite signed PDFs.'],
    ['Is the original document quality preserved?', 'Page operations do not rasterize original content, and structural compression does not reduce image quality. If you choose lossy JPEG compression, quality may decrease. PDF-to-image conversion depends on the chosen resolution and format. Always keep the original.'],
  ],
} as const;
export function catalogContent(lang:Lang,base:string){
  const t=documentCopy[lang],locale=getLocale(lang),items=documentCatalogItems(lang,base);
  return '<div class="container utility-home documents-home" id="documents-catalog"><div class="action-ribbon"><div class="action-ribbon__intro"><h1 class="utility-h1">'+esc(t.title)+'</h1><p class="utility-sub">'+esc(t.description)+'</p></div></div>'+
    '<div class="directory-toolbar"><div class="cat-tabs" id="document-categories" role="group" aria-label="'+esc(locale.catTabsAria)+'">'+catalogTabs(items,documentCatalogGroups(lang))+'</div></div>'+
    catalogSections(items,documentCatalogIds,documentCatalogLabels(lang))+
    '<div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(t.privacy)+'</p></div><section class="u-faq home-faq" id="home-faq" aria-labelledby="home-faq-title">'+faqBody(locale.faqTitle,documentFaq[lang],'home-faq-title')+'</section></div>';
}
export interface DocumentVerification {
  google?: string;
  yandex?: string;
}

export function renderDocumentHtml(template: string, lang: Lang, base: string, origin: string, tool?: ActiveDocumentId, verification: DocumentVerification = {}) {
  const t = documentCopy[lang], prefix = base.slice(0, -1);
  const path = (l: Lang) => tool ? documentToolPath(tool,l) : directionPath('documents',l);
  const ru = origin + prefix + path('ru'), en = origin + prefix + path('en');
  const copy = tool ? basicCopy[lang][tool] : t;
  const seoTitle = `${copy.title} — DOCUMENT TOOLS`;
  const seoDesc = copy.seoDescription;
  const canonical = lang === 'ru' ? ru : en;
  const ogImage = `${origin}${base}og-docs-${lang}.png`;
  const google = verification.google?.trim(), yandex = verification.yandex?.trim();
  const verificationMeta = [
    google ? `<meta name="google-site-verification" content="${esc(google)}">` : '',
    yandex ? `<meta name="yandex-verification" content="${esc(yandex)}">` : '',
  ].join('');
  const faqEntries = documentFaq[lang].map(([q, a]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  }));
  const schemas: unknown[] = tool
    ? [
        {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: seoTitle,
          url: canonical,
          inLanguage: lang,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Any',
          browserRequirements: 'Requires HTML5 / WebAssembly',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: lang === 'ru' ? 'RUB' : 'USD' },
          description: seoDesc,
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: t.documents, item: origin + prefix + directionPath('documents', lang) },
            { '@type': 'ListItem', position: 2, name: copy.title, item: canonical },
          ],
        },
        { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqEntries },
      ]
    : [
        {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'DOCUMENT TOOLS',
          url: canonical,
          inLanguage: lang,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Any',
          browserRequirements: 'Requires HTML5 / WebAssembly',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: lang === 'ru' ? 'RUB' : 'USD' },
          description: seoDesc,
        },
        {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: t.available,
          itemListElement: documentCatalogItems(lang, base).map((item, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: item.title,
            url: item.href.startsWith('http') ? item.href : origin + item.href,
          })),
        },
        { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqEntries },
      ];
  const jsonLd = JSON.stringify(schemas).replaceAll('<', '\\u003c');
  const head = `<title>${esc(seoTitle)}</title><meta name="description" content="${esc(seoDesc)}"><meta name="robots" content="index,follow">${verificationMeta}<link rel="canonical" href="${esc(canonical)}"><link rel="alternate" hreflang="ru" href="${esc(ru)}"><link rel="alternate" hreflang="en" href="${esc(en)}"><link rel="alternate" hreflang="x-default" href="${esc(ru)}"><meta property="og:type" content="website"><meta property="og:site_name" content="DOCUMENT TOOLS"><meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}"><meta property="og:locale:alternate" content="${lang === 'ru' ? 'en_US' : 'ru_RU'}"><meta property="og:title" content="${esc(seoTitle)}"><meta property="og:description" content="${esc(seoDesc)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(ogImage)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="${esc(t.ogImageAlt)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(seoTitle)}"><meta name="twitter:description" content="${esc(seoDesc)}"><meta name="twitter:image" content="${esc(ogImage)}"><meta name="twitter:image:alt" content="${esc(t.ogImageAlt)}"><script type="application/ld+json">${jsonLd}</script>`;
  return template.replace('<html lang="ru"', `<html lang="${lang}"`)
    .replace('<!--DOCUMENT_HEAD-->', head)
    .replace('<!--DOCUMENT_PRIVACY-->', documentPrivacyHead)
    .replace('<!--DOCUMENT_SKIP-->', t.skip)
    .replace('<div id="shared-header-slot"></div>', renderHeader(lang,base,'documents',tool))
    .replace('<!--DOCUMENT_CONTENT-->', tool ? toolContent(tool,lang,base) : catalogContent(lang,base))
    .replace('<div id="shared-footer-slot"></div>',renderFooter(lang,base,true));
}

function toolContent(tool: ActiveDocumentId, lang: Lang, base: string) {
  const t = basicCopy[lang][tool], ru = lang === 'ru', locale=getLocale(lang);
  const related=documentCatalogItems(lang,base).filter(item=>item.id!==tool).slice(0,4);
  const home=base.slice(0,-1)+directionPath('documents',lang);
  return `${workspaceHeading(t.title,ru?'К документам':'Documents',home,{description:t.description})}<div class="container doc-tool"><div id="document-workspace" data-document-tool="${tool}"><noscript><p>${ru?'Для локальной обработки PDF необходим JavaScript.':'JavaScript is required for local PDF processing.'}</p></noscript></div><section class="doc-tool__help workspace-help" aria-labelledby="doc-how"><h2 id="doc-how">${ru?'Как использовать':'How to use'}</h2><p>${esc(t.how)}</p><p>${esc(toolWarning(tool,lang))}</p></section><section class="u-faq">${faqBody(locale.toolFaqTitle,documentFaq[lang])}</section>${relatedLinks(locale.relatedToolsTitle,related)}<div class="privacy-bar"><span class="privacy-bar__icon">${icon('shield')}</span><p>${documentCopy[lang].privacy}</p></div></div>`;
}
