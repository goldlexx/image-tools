import type { Category, ToolId } from './tools.ts';

export type Lang = 'ru' | 'en';

export const DEFAULT_SITE_ORIGIN = 'https://goldlexx.github.io';
export const SUPPORT_DONATE_URL = 'https://yoomoney.ru/fundraise/1M015GU75OA.261205';

export function detectLangFromPath(pathname: string, base: string): Lang {
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, '');
  return rest === 'en' || rest.startsWith('en/') ? 'en' : 'ru';
}

export function stripLangPrefix(pathname: string, base: string): string {
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, '');
  if (rest === 'en' || rest === 'en/') return '';
  if (rest.startsWith('en/')) return rest.slice(3).replace(/\/$/, '');
  return rest.replace(/\/$/, '');
}

export function localizedToolPath(id: ToolId | 'home', lang: Lang): string {
  const prefix = lang === 'en' ? '/en' : '';
  return id === 'home' ? (prefix ? prefix + '/' : '/') : `${prefix}/${id}/`;
}

export interface ToolLocale {
  title: string;
  heading: string;
  badge: string;
  formats: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  actionLabel: string;
  downloadLabel: string;
  note: string;
  faq: readonly (readonly [question: string, answer: string])[];
}

export interface LocalePack {
  lang: Lang;
  brandAria: string;
  skipLink: string;
  searchLabel: string;
  searchPlaceholder: string;
  mobileSearchLabel: string;
  mobileSearchPlaceholder: string;
  navAria: string;
  navCatalog: string;
  navCompress: string;
  navCrop: string;
  localPill: string;
  localPillTitle: string;
  themeToDark: string;
  themeToLight: string;
  themeTitle: string;
  menuLabel: string;
  mobileAllTools: string;
  mobileCompress: string;
  mobileCrop: string;
  langSwitchAria: string;
  homeTitle: string;
  homeSeoTitle: string;
  homeSeoDescription: string;
  homeH1: string;
  homeSub: string;
  quickActionsAria: string;
  chipCompress: string;
  chipCrop: string;
  chipTarget: string;
  chipConvert: string;
  dropTitle: string;
  dropSubtitle: string;
  dropButton: string;
  catTabsAria: string;
  featuredTitle: string;
  allTitle: string;
  otherToolsCount: (n: number) => string;
  foundCount: (n: number) => string;
  emptySearch: string;
  resetFilters: string;
  openWorkspace: string;
  privacyStrong: string;
  privacyBody: string;
  faqTitle: string;
  homeFaq: readonly (readonly [string, string])[];
  notFoundTitle: string;
  notFoundBody: string;
  notFoundSeoTitle: string;
  footerSupport: string;
  footerSupportTitle: string;
  footerLicenses: string;
  footerPrivacy: string;
  privacyModalTitle: string;
  privacyModalBody: string;
  privacyModalNoCounter: string;
  privacyStatusAllowed: string;
  privacyStatusDenied: string;
  privacyAllowBtn: string;
  privacyDenyBtn: string;
  privacyCloseBtn: string;
  backToCatalog: string;
  relatedToolsTitle: string;
  toolFaqTitle: string;
  categories: Record<Category, string>;
  tools: Record<ToolId, ToolLocale>;
  units: { B: string; KB: string; MB: string; KiB: string; MiB: string; px: string; mm: string };
  ws: {
    queueAria: string;
    queueTabsAria: string;
    clearAll: string;
    originalTitle: string;
    collageHeader: (n: number) => string;
    removeFile: string;
    replacePhoto: string;
    choosePhoto: string;
    addMore: string;
    dropHeading: string;
    collageRangeHint: string;
    upTo50Mb: string;
    chooseOne: string;
    chooseMany: string;
    comparisonAria: string;
    comparisonLabel: string;
    comparisonRight: string;
    comparisonOriginalAlt: string;
    comparisonResultAlt: string;
    collageResultAlt: string;
    tagOriginal: string;
    tagResult: string;
    tagPage: string;
    tagCollage: string;
    metricSource: string;
    metricTarget: string;
    metricResult: string;
    metricRemoved: string;
    metricSavings: string;
    metricResolution: string;
    metricQualityFormat: string;
    metricProcessing: string;
    metricResizeSrc: string;
    metricResizeOut: string;
    metricResizeSrcSize: string;
    metricResizeOutSize: string;
    metricResizeDelta: string;
    metricCropOutDims: string;
    metricCropOutSize: string;
    metricPdfPages: string;
    metricPdfSize: string;
    metricPdfFormat: string;
    metricCollageCount: string;
    metricCollageSize: string;
    metricCollageOut: string;
    settingsAria: string;
    settingsTitle: string;
    cropSettingsTitle: string;
    resetBtn: string;
    settingsLegend: string;
    cancelBtn: string;
    progressAria: string;
    downloadPdf: string;
    downloadCollage: string;
    downloadSingle: string;
    downloadCurrent: string;
    downloadAll: (n: number) => string;
    allowResizeRetry: string;
    limitWidthRetry: (w: number) => string;
    checkingFiles: string;
    largePreviewHint: string;
    openingPreview: string;
    openingAvifPreview: string;
    openingHeifPreview: string;
    dragReorderTitle: string;
    removeItemLabel: (name: string) => string;
    dockDefault: string;
    dockProcess: string;
    dockCancel: string;
    dockDownload: string;
    dockDownloadAll: (n: number) => string;
  };
  comp: {
    presetsLabel: string;
    presetsAria: string;
    presetWeb: string;
    presetMessenger: string;
    qualityJpgWebp: string;
    outputFormat: string;
    sameAsOriginal: string;
    maxWidth: string;
    originalSizeOpt: string;
    targetPresets: string;
    targetAria: string;
    targetMaxLabel: string;
    targetUnitAria: string;
    allowResizeCheck: string;
    pngCompressNote: string;
    losslessHint: string;
    stages: Record<'read' | 'decode' | 'transform' | 'search' | 'resize' | 'encode' | 'export', string>;
    stagesMode: {
      prepare: string;
      check: string;
      resize: string;
      crop: string;
      rotate: string;
      adjust: string;
      watermark: string;
      removeExif: string;
      collageAdd: string;
      pdfPage: string;
      imagePrep: string;
      pdfEncode: string;
      collageEncode: string;
    };
    queued: string;
    loaded: string;
    done: string;
    errorWord: string;
    cancelled: string;
    cancelledCount: (ok: number, total: number) => string;
    doneCount: (ok: number, total: number) => string;
    failedCount: (total: number) => string;
    progressCount: (done: number, total: number) => string;
    pdfEmbedded: string;
    collageAdded: string;
    inPdf: string;
    inCollage: string;
    pdfPageProgress: (idx: number, total: number) => string;
    collagePhotoProgress: (idx: number, total: number) => string;
    pdfReady: (n: number) => string;
    collageReady: (n: number) => string;
    pdfCountInit: (n: number) => string;
    collageCountInit: (n: number) => string;
    addMoreCollage: string;
    choosePhotoHint: string;
    dirtyHint: string;
    noMetaRemoved: string;
    cleaned: string;
    noReencode: string;
    iccKept: string;
    exifReencoded: string;
    lossless: string;
    warnExifRotated: string;
    warnNoMetaFound: string;
    warnUnchanged: string;
    warnResizeLarger: string;
    warnHeicLarger: string;
    warnAlreadyPng: string;
    warnConvertLarger: string;
    warnTargetLargerFits: string;
    warnTargetAlreadySmaller: string;
    warnResultLarger: string;
    warnResultEqual: string;
    invalidTargetRange: string;
    zipPacking: string;
    zipFailed: string;
  };
  subtools: {
    resize: {
      method: string;
      methodAria: string;
      pixels: string;
      percent: string;
      preset: string;
      widthPx: string;
      heightPx: string;
      autoPlaceholder: string;
      keepAspect: string;
      fitBounds: string;
      distortionWarn: string;
      distortionLive: (sw: number, sh: number, ow: number, oh: number) => string;
      scaleFromOrig: string;
      scalePresetsAria: string;
      customPercent: string;
      readyPresets: string;
      readyPresetsAria: string;
      presetUpTo: (name: string, w: number, h: number) => string;
      presetNote: string;
      expectedSize: string;
      advanced: string;
      limitExceed: string;
      checkParams: string;
      noReencodeSuffix: string;
      errPercent: string;
      errInts: string;
      errNeedDim: string;
      presetNames: { hd: string; fhd: string; square: string; portrait: string; story: string };
    };
    convert: {
      formatLabel: string;
      formatAria: string;
      qualityLabel: string;
      descJpg: string;
      descPng: string;
      descWebp: string;
      descAvif: string;
    };
    heif: {
      formatLabel: string;
      qualityLabel: string;
      batchNote: string;
    };
    crop: {
      ratiosLabel: string;
      ratiosAria: string;
      free: string;
      keepAspect: string;
      areaPx: string;
      width: string;
      height: string;
      finalRes: string;
      saveFormat: string;
      saveFormatAria: string;
      qualityLabel: string;
      resetBox: string;
      viewAria: string;
      viewEdit: string;
      viewResult: string;
      boxAria: string;
      limitExceed: string;
      errInvalid: string;
      errLimit: string;
    };
    rotate: {
      angleLabel: string;
      angleAria: string;
      flipLabel: string;
      flipAria: string;
      flipH: string;
      flipV: string;
      expectedSize: string;
      advanced: string;
      qualityLabel: string;
    };
    adjust: {
      brightness: string;
      contrast: string;
      saturation: string;
      advanced: string;
      qualityLabel: string;
    };
    pdf: {
      formatLabel: string;
      formatAria: string;
      a4: string;
      fit: string;
      orientLabel: string;
      orientAria: string;
      auto: string;
      portrait: string;
      landscape: string;
      marginLabel: string;
      currentPageSize: string;
      pageCounter: (i: number, n: number) => string;
      movePrev: string;
      moveNext: string;
      errMargin: string;
      a4LandscapeDesc: string;
      a4PortraitDesc: string;
      fitDesc: string;
      describeA4: (orient: 'auto' | 'portrait' | 'landscape', margin: number) => string;
    };
    watermark: {
      kindLabel: string;
      kindAria: string;
      text: string;
      logo: string;
      textLabel: string;
      textPlaceholder: string;
      colorLabel: string;
      customColorLabel: string;
      logoFileLabel: string;
      pickLogo: string;
      logoTypesHint: string;
      sizeLabel: string;
      opacityLabel: string;
      angleLabel: string;
      tiledLabel: string;
      positionLabel: string;
      positionAria: string;
      advanced: string;
      qualityLabel: string;
      logoUnsupported: string;
      logoOpenFailed: string;
      errText: string;
      errLogo: string;
      positions: Record<'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br', string>;
      colorNames: Record<string, string>;
    };
    removeExif: {
      categoriesLabel: string;
      cat1: string;
      cat2: string;
      cat3: string;
      keepIcc: string;
      modeLabel: string;
      modeDefault: string;
      modeOriented: (fmt: string, orient: number) => string;
      modeLossless: (fmt: string) => string;
      advanced: string;
      qualityLabel: string;
      advancedNote: string;
    };
    collage: {
      layoutLabel: string;
      layoutAria: string;
      horizontal: string;
      vertical: string;
      grid: string;
      fitLabel: string;
      fitAria: string;
      contain: string;
      cover: string;
      gapLabel: string;
      bgLabel: string;
      customBgLabel: string;
      formatLabel: string;
      formatAria: string;
      qualityLabel: string;
      expectedSize: string;
      photoCounter: (i: number, n: number) => string;
      movePrev: string;
      moveNext: string;
      previewAria: string;
      limitExceeded: string;
      addMoreHint: string;
      colorNames: Record<string, string>;
    };
  };
}

export const locales: Record<Lang, LocalePack> = {
  ru: {
    lang: 'ru',
    brandAria: 'IMAGE TOOLS — главная',
    skipLink: 'Перейти к инструментам',
    searchLabel: 'Быстрый поиск инструмента',
    searchPlaceholder: 'Найти инструмент: сжатие, HEIC, обрезка, PDF...',
    mobileSearchLabel: 'Поиск инструмента',
    mobileSearchPlaceholder: 'Поиск инструмента...',
    navAria: 'Быстрые инструменты',
    navCatalog: 'Каталог',
    navCompress: 'Сжать',
    navCrop: 'Обрезать',
    localPill: 'Без сервера',
    localPillTitle: 'Файлы открываются только в вашем браузере',
    themeToDark: 'Переключить на тёмную тему',
    themeToLight: 'Переключить на светлую тему',
    themeTitle: 'Сменить тему',
    menuLabel: 'Меню',
    mobileAllTools: 'Все инструменты',
    mobileCompress: 'Сжать фото',
    mobileCrop: 'Обрезать фото',
    langSwitchAria: 'Выбор языка',
    homeTitle: 'Каталог · IMAGE TOOLS',
    homeSeoTitle: 'IMAGE TOOLS — 12 бесплатных онлайн-инструментов для фото в браузере',
    homeSeoDescription: 'Сжатие, обрезка, изменение размера, конвертация JPG/PNG/WebP/AVIF/HEIC, удаление EXIF/GPS, водяные знаки, PDF и коллажи — бесплатно и локально без отправки на сервер.',
    homeH1: 'Инструменты для фото в браузере',
    homeSub: 'Бесплатно, без регистрации. Фото остаются на вашем устройстве.',
    quickActionsAria: 'Частые действия',
    chipCompress: 'Сжать фото',
    chipCrop: 'Обрезать кадр',
    chipTarget: 'Сжать до КБ',
    chipConvert: 'Конвертация',
    dropTitle: 'Быстрый старт с файлом',
    dropSubtitle: 'Перетащите фото сюда или выберите с устройства (JPG, PNG, WebP, AVIF, HEIC).',
    dropButton: 'Выбрать фото',
    catTabsAria: 'Категории инструментов',
    featuredTitle: 'Востребованные задачи',
    allTitle: 'Все инструменты каталога',
    otherToolsCount: n => `Остальные инструменты (${n})`,
    foundCount: n => `Найдено: ${n}`,
    emptySearch: 'Инструмент не найден. Попробуйте другой запрос (например: «HEIC», «PDF», «EXIF»).',
    resetFilters: 'Сбросить фильтры',
    openWorkspace: 'Открыть рабочий стол →',
    privacyStrong: 'Фото остаются в браузере.',
    privacyBody: 'Файлы не отправляются на сервер, работают даже без интернета после первой загрузки.',
    faqTitle: 'Частые вопросы',
    homeFaq: [
      ['Передаются ли фотографии на сервер?', 'Нет. Все 12 инструментов работают полностью локально в вашем браузере через File API, Canvas 2D, Web Workers и WebAssembly. Фотографии никогда не покидают ваше устройство.'],
      ['Работает ли сервис без интернета?', 'Да. После первого открытия сайта Service Worker сохраняет интерфейс и все кодеки (включая PDF, AVIF и HEIC) локально для работы офлайн.'],
      ['Какие ограничения действуют при обработке?', 'До 50 МБ на один файл, до 24 Мп и 8192 px по стороне для исходного снимка и до 12 Мп для результата. Можно обрабатывать пакеты до 20 фото (для коллажа — от 2 до 9).'],
      ['Как скачать сразу несколько обработанных файлов?', 'При обработке двух и более фотографий появляется кнопка «Скачать все (N)» для сохранения единым ZIP-архивом без потери качества, а также доступно скачивание по одному файлу.'],
    ],
    notFoundTitle: 'Страница не найдена',
    notFoundBody: 'Проверьте адрес или вернитесь в каталог инструментов.',
    notFoundSeoTitle: 'Страница не найдена · IMAGE TOOLS',
    footerSupport: 'Поддержать разработчика',
    footerSupportTitle: 'Поддержать развитие IMAGE TOOLS через ЮMoney / ЮKassa',
    footerLicenses: 'Лицензии',
    footerPrivacy: 'Конфиденциальность и аналитика',
    privacyModalTitle: 'Конфиденциальность и аналитика',
    privacyModalBody: 'Ваши фотографии обрабатываются исключительно локально на устройстве и никогда не передаются на серверы. Запись экрана (Вебвизор), карты кликов и слежение за вводом отключены.',
    privacyModalNoCounter: 'Внешний счётчик аналитики в текущей сборке не подключён — сайт не выполняет ни одного внешнего запроса.',
    privacyStatusAllowed: 'Статус: анонимный счётчик посещений и целей использования инструментов разрешён.',
    privacyStatusDenied: 'Статус: аналитика отключена.',
    privacyAllowBtn: 'Разрешить базовую статистику',
    privacyDenyBtn: 'Отключить аналитику',
    privacyCloseBtn: 'Закрыть',
    backToCatalog: 'Все инструменты',
    relatedToolsTitle: 'Другие инструменты',
    toolFaqTitle: 'Вопросы об инструменте',
    categories: {
      all: 'Все инструменты',
      optimize: 'Оптимизация',
      geometry: 'Размеры и кадр',
      convert: 'Конвертация',
      protect: 'Документы и защита',
      color: 'Коррекция и коллаж',
    },
    tools: {
      compress: {
        title: 'Сжатие фотографий',
        heading: 'Сжать фото',
        badge: 'JPG · PNG · WebP',
        formats: 'JPG · PNG · WebP',
        description: 'Уменьшите вес снимков для сайта, мессенджеров и маркетплейсов без заметной потери деталей.',
        seoTitle: 'Сжать фото онлайн бесплатно без потери качества · IMAGE TOOLS',
        seoDescription: 'Быстрое сжатие фотографий JPG, PNG и WebP прямо в браузере. Пакет до 20 фото, сравнение до/после и скачивание ZIP-архивом без отправки на сервер.',
        actionLabel: 'Сжать фото',
        downloadLabel: 'Скачать результат',
        note: 'Перекодирование может удалить метаданные и изменить цветовой профиль. Размер результата зависит от снимка.',
        faq: [
          ['Сохраняется ли формат исходного файла?', 'Да. JPEG, PNG и WebP сохраняются в исходном формате с сохранением прозрачности PNG и WebP.'],
          ['Почему для PNG скрыт ползунок качества?', 'PNG — формат сжатия без потерь. Чтобы заметно уменьшить вес PNG, ограничьте ширину или перейдите в Конвертацию (WebP/JPG).'],
        ],
      },
      crop: {
        title: 'Обрезка фотографий',
        heading: 'Обрезать фото',
        badge: '7 пропорций',
        formats: '1:1 · 4:3 · 3:2 · 16:9 · 9:16 · 4:5 · Свободно',
        description: 'Кадрируйте изображение вручную или выберите готовые пропорции для карточек товаров и соцсетей.',
        seoTitle: 'Обрезать фото онлайн по пропорциям и в пикселях · IMAGE TOOLS',
        seoDescription: 'Удобная обрезка фотографий с перетаскиваемой рамкой, пресетами 1:1, 4:3, 16:9, 9:16, 4:5, точным вводом пикселей и экспортом в JPG, PNG или WebP.',
        actionLabel: 'Обрезать фото',
        downloadLabel: 'Скачать результат',
        note: 'Обрезка выполняется в браузере без отправки фото. Для JPG прозрачный фон заполняется белым.',
        faq: [
          ['Можно ли двигать рамку с клавиатуры?', 'Да. Выделите рамку клавишей Tab и сдвигайте её стрелками (с Shift — шаг 10 px), а ширину и высоту можно задать в полях справа.'],
          ['В каких форматах можно сохранить кадр?', 'Доступен экспорт в JPG (белая подложка вместо прозрачности), PNG (без потерь с альфой) и WebP.'],
        ],
      },
      resize: {
        title: 'Изменение размера',
        heading: 'Изменение размера',
        badge: 'px · % · Пресеты',
        formats: 'px · % · Пресеты',
        description: 'Задайте точную ширину, высоту или масштаб в процентах с сохранением пропорций.',
        seoTitle: 'Изменить размер фото в пикселях и процентах онлайн · IMAGE TOOLS',
        seoDescription: 'Изменение разрешения фотографий в пикселях, процентах и по пресетам HD, Full HD, Квадрат и История. Пакетная обработка до 20 снимков локально.',
        actionLabel: 'Изменить размер',
        downloadLabel: 'Скачать результат',
        note: 'Сохраняет исходный формат и прозрачность без кадрирования. Перекодирование может удалить метаданные.',
        faq: [
          ['Обрезает ли инструмент края при выборе пресетов?', 'Нет. Пресеты задают максимальные границы по ширине и высоте — пропорции исходного кадра полностью сохраняются.'],
          ['Можно ли задать дробный масштаб в процентах?', 'Да, поле масштаба поддерживает значения от 1 до 1000% с точкой или запятой.'],
        ],
      },
      convert: {
        title: 'Конвертация JPG, PNG, WebP и AVIF',
        heading: 'Конвертация JPG, PNG, WebP и AVIF',
        badge: '4 формата',
        formats: 'JPG ↔ PNG ↔ WebP ↔ AVIF',
        description: 'Переводите изображения между JPG, PNG, WebP и AVIF с сохранением прозрачности и контролем качества.',
        seoTitle: 'Конвертер изображений JPG, PNG, WebP и AVIF онлайн · IMAGE TOOLS',
        seoDescription: 'Конвертируйте фото между JPG, PNG, WebP и AVIF в браузере без ограничений и серверов. Сохранение прозрачности и поддержка пакетов до 20 файлов.',
        actionLabel: 'Конвертировать',
        downloadLabel: 'Скачать результат',
        note: 'Прозрачность сохраняется для PNG, WebP и AVIF; для JPG прозрачный фон заполняется белым. Для AVIF используется локальный кодек WebAssembly.',
        faq: [
          ['Нужен ли интернет для конвертации AVIF?', 'После первой загрузки страницы и кодека WebAssembly конвертация AVIF работает полностью офлайн.'],
          ['Что происходит с прозрачным фоном при переводе в JPG?', 'Формат JPG не поддерживает прозрачность, поэтому прозрачные области аккуратно заполняются белым цветом.'],
        ],
      },
      'compress-target': {
        title: 'Сжатие до заданного веса',
        heading: 'Сжатие до заданного веса',
        badge: 'До КБ / МБ',
        formats: 'До 100 КБ · 500 КБ · 2 МБ',
        description: 'Автоматический подбор качества под строгий лимит размера файла для анкет, порталов и объявлений.',
        seoTitle: 'Сжать фото до нужного размера (КБ и МБ) онлайн · IMAGE TOOLS',
        seoDescription: 'Точное сжатие изображения до заданного веса в КБ или МБ (50, 100, 200, 500 КБ и произвольно). Идеально для анкет, резюме и госуслуг.',
        actionLabel: 'Подобрать и сжать',
        downloadLabel: 'Скачать результат',
        note: 'Подбирает максимальное качество под лимит размера. Разрешение не уменьшается без вашего согласия.',
        faq: [
          ['Как считается килобайт и мегабайт?', 'Используются двоичные значения: 1 КБ = 1024 байта, 1 МБ = 1024 × 1024 байта, поэтому файл гарантированно проходит строгую проверку лимита.'],
          ['Что если исходник не укладывается даже на минимальном качестве?', 'Инструмент не уменьшает разрешение тайно — вы сами решаете, разрешить ли пропорциональное уменьшение и повторить подбор.'],
        ],
      },
      'heic-to-jpg': {
        title: 'HEIC в JPG',
        heading: 'HEIC в JPG',
        badge: 'iPhone → JPG',
        formats: 'Фото с iPhone → JPG',
        description: 'Преобразуйте снимки HEIC и HEIF с iPhone и iPad в универсальный JPG.',
        seoTitle: 'Конвертер HEIC в JPG онлайн без сервера · IMAGE TOOLS',
        seoDescription: 'Переведите фото HEIC и HEIF с iPhone в JPG локально через WebAssembly (libheif-js). Пакет до 20 снимков, сохранение ориентации iPhone.',
        actionLabel: 'Конвертировать',
        downloadLabel: 'Скачать результат',
        note: 'Декодирование HEIC и HEIF выполняется локально через WebAssembly (libheif-js, LGPL-3.0) без отправки на сервер. При наличии прозрачности фон заполняется белым.',
        faq: [
          ['Сохраняется ли правильная ориентация портретных фото с iPhone?', 'Да, инструмент считывает трансформации ISOBMFF (irot/imir) и корректно разворачивает снимки.'],
          ['Отправляются ли фото iPhone в облако для декодирования?', 'Нет, используется открытый декодер libheif в формате WebAssembly прямо на вашем устройстве.'],
        ],
      },
      rotate: {
        title: 'Поворот и зеркальное отражение',
        heading: 'Поворот и зеркальное отражение',
        badge: '90° · 180° · 270°',
        formats: '0° · 90° · 180° · 270° · Отражение',
        description: 'Разверните перевёрнутый кадр, выровняйте ориентир или отразите фото по горизонтали и вертикали.',
        seoTitle: 'Повернуть и отразить фото онлайн на 90, 180, 270 градусов · IMAGE TOOLS',
        seoDescription: 'Поворот и зеркальное отражение фотографий JPG, PNG и WebP с учётом EXIF-ориентации и сохранением прозрачности. Пакетная обработка локально.',
        actionLabel: 'Повернуть фото',
        downloadLabel: 'Скачать результат',
        note: 'Поворот и отражение выполняются локально с сохранением формата и прозрачности. При 0° без отражения файл возвращается без перекодирования.',
        faq: [
          ['Учитывается ли встроенный EXIF-поворот камеры?', 'Да, исходная EXIF-ориентация корректно нормализуется один раз, поэтому фото не перевернётся дважды.'],
        ],
      },
      'photo-to-pdf': {
        title: 'Фото в PDF',
        heading: 'Фото в PDF',
        badge: 'До 20 стр.',
        formats: 'A4 · По размеру фото · Поля',
        description: 'Объедините несколько фотографий документов или чеков в один аккуратный PDF-файл.',
        seoTitle: 'Объединить фото в PDF онлайн бесплатно · IMAGE TOOLS',
        seoDescription: 'Соберите до 20 фотографий документов или сканов в один PDF-документ: формат A4, по размеру фото, настройка полей, ориентация и порядок страниц.',
        actionLabel: 'Создать PDF',
        downloadLabel: 'Скачать PDF',
        note: 'PDF собирается локально на вашем устройстве в порядке очереди. Прозрачность PNG сохраняется.',
        faq: [
          ['Как изменить порядок страниц в PDF?', 'Перетаскивайте вкладки файлов мышью или пальцем за ручку ⋮⋮ либо используйте кнопки «← Раньше» и «Позже →».'],
          ['Сжимаются ли фото при добавлении в PDF?', 'Стандартные JPEG с прямой ориентацией встраиваются в PDF напрямую без повторного перекодирования.'],
        ],
      },
      watermark: {
        title: 'Добавление водяных знаков',
        heading: 'Добавление водяных знаков',
        badge: 'Текст · Логотип',
        formats: 'Текст · Логотип · Сетка · Поворот',
        description: 'Нанесите текст, логотип или повторяющуюся сетку защиты на карточки товаров и портфолио.',
        seoTitle: 'Наложить водяной знак (текст или логотип) на фото онлайн · IMAGE TOOLS',
        seoDescription: 'Защитите фото текстом или логотипом: выбор цвета, прозрачности, угла поворота, 9 позиций или диагональная сетка. Живой предпросмотр и пакет до 20 файлов.',
        actionLabel: 'Нанести знак',
        downloadLabel: 'Скачать результат',
        note: 'Водяной знак наносится локально с сохранением прозрачности PNG и WebP. Предпросмотр соответствует итоговому файлу.',
        faq: [
          ['Можно ли нанести собственный PNG-логотип с прозрачностью?', 'Да. Выберите тип «Логотип» и загрузите локальный JPG, PNG или WebP-файл — альфа-канал логотипа сохранится.'],
          ['Совпадает ли живой предпросмотр с готовым файлом?', 'Да, оба этапа используют один и тот же векторно-пропорциональный рендерер водяных знаков.'],
        ],
      },
      'remove-exif': {
        title: 'Удаление EXIF и GPS-метаданных',
        heading: 'Удаление EXIF и GPS-метаданных',
        badge: 'Без пересжатия',
        formats: 'EXIF · GPS · XMP · IPTC',
        description: 'Удалите геолокацию, XMP, IPTC, дату съёмки, камеру и комментарии без потери качества.',
        seoTitle: 'Удалить EXIF и GPS-метаданные из фото без потери качества · IMAGE TOOLS',
        seoDescription: 'Безопасная очистка EXIF, GPS-координат, XMP, IPTC и модели камеры из JPG, PNG и WebP без перекодирования при стандартной ориентации.',
        actionLabel: 'Очистить метаданные',
        downloadLabel: 'Скачать результат',
        note: 'При стандартной ориентации метаданные удаляются напрямую из структуры JPEG, PNG и WebP без повторного сжатия и потери качества.',
        faq: [
          ['Портится ли качество фотографии при удалении EXIF?', 'Нет при стандартной ориентации: метаданные вырезаются напрямую из бинарной структуры файла без декодирования пикселей.'],
          ['Что делать, если у фото нестандартная EXIF-ориентация?', 'Чтобы снимок не перевернулся после удаления тега Orientation, инструмент автоматически закрепит правильное положение кадра.'],
        ],
      },
      adjust: {
        title: 'Коррекция яркости, контраста и насыщенности',
        heading: 'Коррекция яркости, контраста и насыщенности',
        badge: 'Свет · Цвет',
        formats: 'Свет · Контраст · Цвет',
        description: 'Быстро осветлите тёмный снимок, поднимите контраст и освежите цвета без сложного редактора.',
        seoTitle: 'Яркость, контраст и насыщенность фото онлайн · IMAGE TOOLS',
        seoDescription: 'Точная коррекция яркости, контрастности и насыщенности изображений в браузере с живым предпросмотром, сравнением до/после и пакетной обработкой.',
        actionLabel: 'Применить коррекцию',
        downloadLabel: 'Скачать результат',
        note: 'Сохраняет исходный формат и прозрачность PNG/WebP. При нулевых значениях возвращается исходный файл без перекодирования.',
        faq: [
          ['Одинаково ли выглядит результат в разных браузерах?', 'Да, используется детерминированная попиксельная матрица Rec.709 вместо зависящих от движка фильтров Canvas.'],
        ],
      },
      collage: {
        title: 'Объединение фотографий и коллажи',
        heading: 'Объединение фотографий и коллажи',
        badge: '2–9 фото',
        formats: 'Ряд · Столбец · Сетка',
        description: 'Соедините 2–9 фотографий в горизонтальную ленту, вертикальный столбец или сетку с отступами и фоном.',
        seoTitle: 'Сделать фотоколлаж или объединить фото онлайн бесплатно · IMAGE TOOLS',
        seoDescription: 'Объединяйте от 2 до 9 фотографий в ряд, столбец или сетку: настройка отступов, цвета фона, режима обрезки и живой предпросмотр локально в браузере.',
        actionLabel: 'Создать коллаж',
        downloadLabel: 'Скачать коллаж',
        note: 'Коллаж собирается локально в порядке очереди (от 2 до 9 фото) без искажения пропорций.',
        faq: [
          ['Сколько фотографий можно объединить в один коллаж?', 'От 2 до 9 снимков JPG, PNG или WebP. Порядок легко менять перетаскиванием или кнопками в очереди.'],
          ['Чем отличаются режимы «Без обрезки» и «Заполнить»?', '«Без обрезки» вписывает весь снимок целиком в ячейку, а «Заполнить» аккуратно заполняет ячейку по меньшей стороне.'],
        ],
      },
    },
    units: { B: 'Б', KB: 'КБ', MB: 'МБ', KiB: 'КБ', MiB: 'МБ', px: 'px', mm: 'мм' },
    ws: {
      queueAria: 'Список выбранных файлов',
      queueTabsAria: 'Выбрать файл для просмотра',
      clearAll: 'Очистить всё',
      originalTitle: 'Оригинал',
      collageHeader: n => `Коллаж · ${n} фото`,
      removeFile: 'Убрать файл',
      replacePhoto: 'Заменить фото',
      choosePhoto: 'Выбрать фото',
      addMore: '+ Добавить',
      dropHeading: 'Выберите или перетащите фото',
      collageRangeHint: ' · От 2 до 9 фото',
      upTo50Mb: ' · До 50 МБ на файл',
      chooseOne: 'Выбрать фото',
      chooseMany: 'Выбрать файлы',
      comparisonAria: 'Граница сравнения',
      comparisonLabel: 'Граница сравнения',
      comparisonRight: 'Результат справа',
      comparisonOriginalAlt: 'Оригинал выбранного фото',
      comparisonResultAlt: 'Обработанное фото',
      collageResultAlt: 'Готовый коллаж',
      tagOriginal: 'Оригинал',
      tagResult: 'Результат',
      tagPage: 'Страница',
      tagCollage: 'Коллаж',
      metricSource: 'Исходный файл',
      metricTarget: 'Целевой размер',
      metricResult: 'Результат',
      metricRemoved: 'Удалено данных',
      metricSavings: 'Экономия',
      metricResolution: 'Разрешение',
      metricQualityFormat: 'Качество и формат',
      metricProcessing: 'Обработка',
      metricResizeSrc: 'Исходное разрешение',
      metricResizeOut: 'Новое разрешение',
      metricResizeSrcSize: 'Исходный вес',
      metricResizeOutSize: 'Вес результата',
      metricResizeDelta: 'Изменение размера',
      metricCropOutDims: 'Итоговое разрешение',
      metricCropOutSize: 'Вес результата',
      metricPdfPages: 'Страниц в документе',
      metricPdfSize: 'Размер PDF',
      metricPdfFormat: 'Формат страниц',
      metricCollageCount: 'Фото в коллаже',
      metricCollageSize: 'Размер файла',
      metricCollageOut: 'Разрешение и формат',
      settingsAria: 'Настройки инструмента',
      settingsTitle: 'Настройки',
      cropSettingsTitle: 'Обрезка',
      resetBtn: 'Сброс',
      settingsLegend: 'Настройки обработки',
      cancelBtn: 'Отменить обработку',
      progressAria: 'Обработка пакета',
      downloadPdf: 'Скачать PDF',
      downloadCollage: 'Скачать коллаж',
      downloadSingle: 'Скачать результат',
      downloadCurrent: 'Скачать текущий файл',
      downloadAll: n => `Скачать все (${n} ZIP)`,
      allowResizeRetry: 'Разрешить уменьшение и повторить',
      limitWidthRetry: w => `Ограничить до ${w} px и повторить`,
      checkingFiles: 'Проверка файлов…',
      largePreviewHint: 'Для большого фото превью появится после обработки с ограничением ширины.',
      openingPreview: 'Открываем превью…',
      openingAvifPreview: 'Открываем AVIF превью…',
      openingHeifPreview: 'Открываем HEIC/HEIF превью…',
      dragReorderTitle: 'Перетащить для изменения порядка',
      removeItemLabel: name => 'Удалить ' + name,
      dockDefault: 'Готово к обработке',
      dockProcess: 'Обработать',
      dockCancel: 'Отмена',
      dockDownload: 'Скачать',
      dockDownloadAll: n => `Скачать (${n})`,
    },
    comp: {
      presetsLabel: 'Быстрые задачи',
      presetsAria: 'Пресеты',
      presetWeb: 'Для сайта · 80%, до 2560 px',
      presetMessenger: 'Для мессенджера · 45%, до 1920 px',
      qualityJpgWebp: 'Качество JPEG и WebP',
      outputFormat: 'Формат результата',
      sameAsOriginal: 'Как у оригинала',
      maxWidth: 'Ширина не более',
      originalSizeOpt: 'Оригинальный размер',
      targetPresets: 'Быстрые значения',
      targetAria: 'Целевой размер',
      targetMaxLabel: 'Максимальный размер файла',
      targetUnitAria: 'Единицы измерения',
      allowResizeCheck: 'Уменьшать разрешение при необходимости',
      pngCompressNote: 'PNG сжимается без потерь. Чтобы сильно уменьшить вес, ограничьте ширину или перейдите в «Конвертацию» (WebP/JPG).',
      losslessHint: ' (без потерь)',
      stages: {
        read: 'Проверка файла',
        decode: 'Декодирование',
        transform: 'Подготовка изображения',
        search: 'Подбор качества',
        resize: 'Уменьшение разрешения',
        encode: 'Кодирование',
        export: 'Проверка результата',
      },
      stagesMode: {
        prepare: 'Подготовка',
        check: 'Проверка файла',
        resize: 'Изменение размера',
        crop: 'Обрезка изображения',
        rotate: 'Поворот и отражение',
        adjust: 'Коррекция цвета',
        watermark: 'Нанесение знака',
        removeExif: 'Удаление метаданных',
        collageAdd: 'Размещение в коллаже',
        pdfPage: 'Подготовка страницы',
        imagePrep: 'Подготовка изображения',
        pdfEncode: 'Сборка PDF',
        collageEncode: 'Сохранение коллажа',
      },
      queued: 'В очереди',
      loaded: 'Файл загружен',
      done: 'Готово',
      errorWord: 'Ошибка',
      cancelled: 'Отменено',
      cancelledCount: (ok, total) => `Отменено · Готово ${ok} из ${total}`,
      doneCount: (ok, total) => `Готово ${ok} из ${total}`,
      failedCount: total => total === 1 ? 'Ошибка обработки' : `Готово 0 из ${total}`,
      progressCount: (done, total) => `${done} из ${total} завершено`,
      pdfEmbedded: 'Встроено',
      collageAdded: 'Добавлено',
      inPdf: 'В PDF',
      inCollage: 'В коллаже',
      pdfPageProgress: (idx, total) => `Страница ${idx} из ${total}`,
      collagePhotoProgress: (idx, total) => `Фото ${idx} из ${total}`,
      pdfReady: n => `PDF готов · ${n} стр.`,
      collageReady: n => `Коллаж готов · ${n} фото`,
      pdfCountInit: n => `Страниц: ${n}`,
      collageCountInit: n => `Фото: ${n}`,
      addMoreCollage: 'Добавьте ещё фото (нужно от 2 до 9).',
      choosePhotoHint: 'Выберите фото.',
      dirtyHint: 'Настройки изменены — запустите обработку заново.',
      noMetaRemoved: '0 Б (не найдены)',
      cleaned: 'Очищено',
      noReencode: 'Без перекодирования',
      iccKept: ' · ICC сохранён',
      exifReencoded: 'Поворот EXIF · перекодировано',
      lossless: 'Без потерь',
      warnExifRotated: 'Файл содержал EXIF-ориентацию: кадр повёрнут и перекодирован для сохранения правильного положения без метаданных.',
      warnNoMetaFound: 'Удаляемые метаданные не обнаружены — файл возвращён без перекодирования.',
      warnUnchanged: 'Параметры не изменились — исходный файл возвращён без перекодирования.',
      warnResizeLarger: 'Файл сохранён в выбранном разрешении; вес больше оригинала из-за параметров кодирования или увеличения.',
      warnHeicLarger: 'Размер JPG больше исходного HEIC/HEIF из-за особенностей сжатия форматов.',
      warnAlreadyPng: 'Файл уже в формате PNG — исходный файл возвращён без перекодирования.',
      warnConvertLarger: 'Размер после конвертации больше исходного из-за особенностей выбранного формата.',
      warnTargetLargerFits: 'Результат больше оригинала, но укладывается в целевой размер.',
      warnTargetAlreadySmaller: 'Исходный файл уже не превышает целевой размер и возвращён без перекодирования.',
      warnResultLarger: 'Результат больше оригинала.',
      warnResultEqual: 'Размер результата равен оригиналу.',
      invalidTargetRange: 'Укажите целевой размер от 1 КБ до 50 МБ.',
      zipPacking: 'Упаковка ZIP…',
      zipFailed: 'Не удалось собрать ZIP-архив: превышен лимит памяти или ошибка чтения.',
    },
    subtools: {
      resize: {
        method: 'Способ изменения',
        methodAria: 'Способ изменения размера',
        pixels: 'Пиксели',
        percent: 'Проценты',
        preset: 'Пресеты',
        widthPx: 'Ширина, px',
        heightPx: 'Высота, px',
        autoPlaceholder: 'Авто',
        keepAspect: 'Сохранять пропорции',
        fitBounds: 'Вписать в оба размера (без обрезки)',
        distortionWarn: 'Сохранение пропорций отключено: если соотношение сторон не совпадёт с оригиналом, изображение будет растянуто или сжато.',
        distortionLive: (sw, sh, ow, oh) => `Пропорции изменятся (${sw}×${sh} → ${ow}×${oh}): изображение будет растянуто или сжато без обрезки.`,
        scaleFromOrig: 'Масштаб от оригинала',
        scalePresetsAria: 'Готовые значения масштаба',
        customPercent: 'Своё значение (%)',
        readyPresets: 'Готовые пресеты',
        readyPresetsAria: 'Пресеты размеров',
        presetUpTo: (name, w, h) => `${name} · до ${w} × ${h}`,
        presetNote: 'Указаны максимальные границы результата, а не точное разрешение: пропорции сохраняются без обрезки.',
        expectedSize: 'Ожидаемый размер',
        advanced: 'Дополнительные параметры',
        limitExceed: 'Превышен предел 12 Мп / 8192 px',
        checkParams: 'Проверьте параметры',
        noReencodeSuffix: ' · без перекодирования',
        errPercent: 'Укажите масштаб в процентах от 1 до 1000.',
        errInts: 'Укажите ширину и высоту целыми числами от 1 до 8192 px.',
        errNeedDim: 'Укажите ширину или высоту в пикселях.',
        presetNames: { hd: 'HD', fhd: 'Full HD', square: 'Квадрат', portrait: 'Вертикальный пост', story: 'История' },
      },
      convert: {
        formatLabel: 'Формат результата',
        formatAria: 'Формат результата',
        qualityLabel: 'Качество JPG, WebP и AVIF',
        descJpg: 'JPG не поддерживает прозрачность: прозрачные области станут белыми.',
        descPng: 'PNG сохраняется без потери качества и с прозрачностью.',
        descWebp: 'WebP поддерживает прозрачность и сжатие с выбранным качеством.',
        descAvif: 'AVIF обеспечивает компактный размер с сохранением прозрачности (кодируется локально через WebAssembly).',
      },
      heif: {
        formatLabel: 'Формат результата',
        qualityLabel: 'Качество JPG',
        batchNote: 'Поддерживаются пакеты до 20 снимков HEIC и HEIF с корректной ориентацией iPhone.',
      },
      crop: {
        ratiosLabel: 'Пропорции',
        ratiosAria: 'Пропорции обрезки',
        free: 'Свободно',
        keepAspect: 'Сохранять пропорции',
        areaPx: 'Размер области (px)',
        width: 'Ширина',
        height: 'Высота',
        finalRes: 'Итоговое разрешение',
        saveFormat: 'Формат сохранения',
        saveFormatAria: 'Формат сохранения',
        qualityLabel: 'Качество JPG и WebP',
        resetBox: 'Сбросить рамку',
        viewAria: 'Режим просмотра',
        viewEdit: 'Область обрезки',
        viewResult: 'Результат',
        boxAria: 'Рамка обрезки — перемещайте стрелками клавиатуры (Shift — шаг 10 px)',
        limitExceed: 'Превышен предел 12 Мп / 8192 px',
        errInvalid: 'Укажите корректную область обрезки в пределах изображения.',
        errLimit: 'Область обрезки превышает предел 12 Мп или 8192 px по стороне.',
      },
      rotate: {
        angleLabel: 'Угол поворота',
        angleAria: 'Угол поворота',
        flipLabel: 'Зеркальное отражение',
        flipAria: 'Зеркальное отражение',
        flipH: 'Горизонтально',
        flipV: 'Вертикально',
        expectedSize: 'Ожидаемый размер',
        advanced: 'Дополнительные параметры',
        qualityLabel: 'Качество JPEG и WebP',
      },
      adjust: {
        brightness: 'Яркость',
        contrast: 'Контрастность',
        saturation: 'Насыщенность',
        advanced: 'Дополнительные параметры',
        qualityLabel: 'Качество JPEG и WebP',
      },
      pdf: {
        formatLabel: 'Формат страницы',
        formatAria: 'Формат страницы',
        a4: 'A4',
        fit: 'По размеру фото',
        orientLabel: 'Ориентация страницы',
        orientAria: 'Ориентация страницы',
        auto: 'Авто',
        portrait: 'Книжная',
        landscape: 'Альбомная',
        marginLabel: 'Поля страницы, мм',
        currentPageSize: 'Размер текущей страницы',
        pageCounter: (i, n) => `Страница ${i} из ${n}`,
        movePrev: '← Раньше',
        moveNext: 'Позже →',
        errMargin: 'Укажите поля страницы целым числом от 0 до 50 мм.',
        a4LandscapeDesc: 'A4 альбомная (297 × 210 мм)',
        a4PortraitDesc: 'A4 книжная (210 × 297 мм)',
        fitDesc: 'По размеру фото',
        describeA4: (orient, margin) => {
          const o = orient === 'auto' ? 'авто' : orient === 'portrait' ? 'книжная' : 'альбомная';
          return `A4 (${o}) · поля ${margin} мм`;
        },
      },
      watermark: {
        kindLabel: 'Тип знака',
        kindAria: 'Тип водяного знака',
        text: 'Текст',
        logo: 'Логотип',
        textLabel: 'Текст водяного знака',
        textPlaceholder: 'Введите текст',
        colorLabel: 'Цвет текста',
        customColorLabel: 'Выбрать произвольный цвет',
        logoFileLabel: 'Файл логотипа',
        pickLogo: 'Выбрать логотип',
        logoTypesHint: 'JPG, PNG или WebP',
        sizeLabel: 'Размер',
        opacityLabel: 'Прозрачность',
        angleLabel: 'Поворот',
        tiledLabel: 'Повторять сеткой по фото',
        positionLabel: 'Положение',
        positionAria: 'Положение водяного знака',
        advanced: 'Дополнительные параметры',
        qualityLabel: 'Качество JPEG и WebP',
        logoUnsupported: 'Поддерживаются JPG, PNG или WebP до 50 МБ.',
        logoOpenFailed: 'Не удалось открыть изображение логотипа.',
        errText: 'Введите текст водяного знака.',
        errLogo: 'Выберите изображение логотипа.',
        positions: {
          tl: 'Сверху слева', t: 'Сверху по центру', tr: 'Сверху справа',
          l: 'Слева по центру', c: 'По центру', r: 'Справа по центру',
          bl: 'Снизу слева', b: 'Снизу по центру', br: 'Снизу справа',
        },
        colorNames: { '#ffffff': 'Белый', '#0f172a': 'Тёмно-синий', '#0369a1': 'Синий', '#b91c1c': 'Красный' },
      },
      removeExif: {
        categoriesLabel: 'Удаляемые категории данных',
        cat1: 'EXIF и координаты GPS',
        cat2: 'XMP, IPTC и профили редактирования',
        cat3: 'Дата съёмки, камера, ПО и комментарии',
        keepIcc: 'Сохранять цветовой профиль (ICC / sRGB)',
        modeLabel: 'Формат и обработка',
        modeDefault: 'Без перекодирования',
        modeOriented: (fmt, orient) => `${fmt} · EXIF-ориентация ${orient} будет применена к кадру`,
        modeLossless: fmt => `${fmt} · удаление из структуры без перекодирования`,
        advanced: 'Дополнительные параметры',
        qualityLabel: 'Качество при повороте EXIF',
        advancedNote: 'Применяется к JPG и WebP только если у снимка задан EXIF-поворот и требуется его закрепить.',
      },
      collage: {
        layoutLabel: 'Макет',
        layoutAria: 'Макет коллажа',
        horizontal: 'Ряд',
        vertical: 'Столбец',
        grid: 'Сетка',
        fitLabel: 'Размещение фото',
        fitAria: 'Режим размещения в ячейке',
        contain: 'Без обрезки',
        cover: 'Заполнить',
        gapLabel: 'Расстояние между фото',
        bgLabel: 'Цвет фона',
        customBgLabel: 'Выбрать произвольный цвет фона',
        formatLabel: 'Формат результата',
        formatAria: 'Формат результата',
        qualityLabel: 'Качество JPG и WebP',
        expectedSize: 'Ожидаемый размер',
        photoCounter: (i, n) => `Фото ${i} из ${n}`,
        movePrev: '← Раньше',
        moveNext: 'Позже →',
        previewAria: 'Предпросмотр коллажа',
        limitExceeded: 'Превышен лимит',
        addMoreHint: 'Добавьте ещё фото',
        colorNames: {
          '#ffffff': 'Белый', '#f1f5f9': 'Светло-серый', '#e2e8f0': 'Серый',
          '#0f172a': 'Тёмно-синий', '#000000': 'Чёрный',
        },
      },
    },
  },
  en: {
    lang: 'en',
    brandAria: 'IMAGE TOOLS — home',
    skipLink: 'Skip to tools',
    searchLabel: 'Quick tool search',
    searchPlaceholder: 'Find a tool: compress, HEIC, crop, PDF...',
    mobileSearchLabel: 'Search tools',
    mobileSearchPlaceholder: 'Search tools...',
    navAria: 'Quick tools',
    navCatalog: 'Catalog',
    navCompress: 'Compress',
    navCrop: 'Crop',
    localPill: 'Client-side',
    localPillTitle: 'Files are processed strictly inside your browser',
    themeToDark: 'Switch to dark theme',
    themeToLight: 'Switch to light theme',
    themeTitle: 'Toggle theme',
    menuLabel: 'Menu',
    mobileAllTools: 'All tools',
    mobileCompress: 'Compress photos',
    mobileCrop: 'Crop photo',
    langSwitchAria: 'Language switcher',
    homeTitle: 'Catalog · IMAGE TOOLS',
    homeSeoTitle: 'IMAGE TOOLS — 12 Free Browser-Based Photo Utilities',
    homeSeoDescription: 'Compress, crop, resize, convert JPG/PNG/WebP/AVIF/HEIC, strip EXIF/GPS metadata, add watermarks, build PDFs and collages — 100% private and offline-ready.',
    homeH1: 'Browser photo tools, zero uploads',
    homeSub: 'Free, no sign-up. Your photos never leave your device.',
    quickActionsAria: 'Frequent actions',
    chipCompress: 'Compress photo',
    chipCrop: 'Crop frame',
    chipTarget: 'Compress to KB',
    chipConvert: 'Convert format',
    dropTitle: 'Quick start with a file',
    dropSubtitle: 'Drop a photo here or pick from your device (JPG, PNG, WebP, AVIF, HEIC).',
    dropButton: 'Choose photo',
    catTabsAria: 'Tool categories',
    featuredTitle: 'Popular workflows',
    allTitle: 'All catalog tools',
    otherToolsCount: n => `More tools (${n})`,
    foundCount: n => `Found: ${n}`,
    emptySearch: 'No matching tools. Try another query (e.g., "HEIC", "PDF", "EXIF").',
    resetFilters: 'Reset filters',
    openWorkspace: 'Open workspace →',
    privacyStrong: 'Photos stay in your browser.',
    privacyBody: 'Zero server uploads. Works offline once loaded.',
    faqTitle: 'Frequently asked questions',
    homeFaq: [
      ['Are my photos uploaded to a server?', 'No. All 12 tools run entirely inside your browser using File API, Canvas 2D, Web Workers, and WebAssembly. Your images never leave your device.'],
      ['Does it work offline?', 'Yes. After the first page load, the Service Worker caches the interface and codecs (including PDF, AVIF, and HEIC) for offline use.'],
      ['What file limits apply?', 'Up to 50 MB per file, up to 24 MP and 8192 px per side for input images, and up to 12 MP for output. Batch tools support up to 20 files (2–9 for Collage).'],
      ['How can I download multiple processed images at once?', 'When 2 or more images finish processing, a "Download all (N ZIP)" button appears to save everything in a single ZIP archive, alongside individual downloads.'],
    ],
    notFoundTitle: 'Page not found',
    notFoundBody: 'Check the URL or return to the tools catalog.',
    notFoundSeoTitle: 'Page not found · IMAGE TOOLS',
    footerSupport: 'Support developer',
    footerSupportTitle: 'Support IMAGE TOOLS development',
    footerLicenses: 'Licenses',
    footerPrivacy: 'Privacy & analytics',
    privacyModalTitle: 'Privacy & analytics',
    privacyModalBody: 'Your images are processed strictly locally on your device and are never uploaded. Session recording (Webvisor), heatmaps, and input tracking are disabled.',
    privacyModalNoCounter: 'No external analytics counter is configured in this build — zero external network requests are sent.',
    privacyStatusAllowed: 'Status: anonymous page-view and tool-usage metrics are enabled.',
    privacyStatusDenied: 'Status: analytics are disabled.',
    privacyAllowBtn: 'Allow basic statistics',
    privacyDenyBtn: 'Disable analytics',
    privacyCloseBtn: 'Close',
    backToCatalog: 'All tools',
    relatedToolsTitle: 'Other tools',
    toolFaqTitle: 'Tool FAQ',
    categories: {
      all: 'All tools',
      optimize: 'Optimize',
      geometry: 'Size & Frame',
      convert: 'Convert',
      protect: 'Docs & Privacy',
      color: 'Color & Collage',
    },
    tools: {
      compress: {
        title: 'Compress Photos',
        heading: 'Compress photos',
        badge: 'JPG · PNG · WebP',
        formats: 'JPG · PNG · WebP',
        description: 'Reduce image file size for websites, messaging apps, and marketplaces without noticeable quality loss.',
        seoTitle: 'Compress Photos Online Free — JPG, PNG, WebP · IMAGE TOOLS',
        seoDescription: 'Fast client-side compression for JPG, PNG, and WebP photos. Process up to 20 files at once, compare before/after, and download as ZIP without uploading.',
        actionLabel: 'Compress photos',
        downloadLabel: 'Download result',
        note: 'Re-encoding may strip metadata and alter color profiles. Output size depends on image content.',
        faq: [
          ['Does compression keep the original file format?', 'Yes. JPEG, PNG, and WebP remain in their original format with full alpha transparency preserved for PNG and WebP.'],
          ['Why is the quality slider hidden for PNG files?', 'PNG is a lossless format. To dramatically reduce PNG size, cap max width or use Convert to switch to WebP/JPG.'],
        ],
      },
      crop: {
        title: 'Crop Photos',
        heading: 'Crop photo',
        badge: '7 ratios',
        formats: '1:1 · 4:3 · 3:2 · 16:9 · 9:16 · 4:5 · Free',
        description: 'Frame images manually or pick preset aspect ratios for product cards and social media.',
        seoTitle: 'Crop Photo Online by Aspect Ratio or Pixels · IMAGE TOOLS',
        seoDescription: 'Interactive photo cropping with draggable handles, 1:1, 4:3, 16:9, 9:16, 4:5 presets, exact pixel inputs, and JPG/PNG/WebP export in your browser.',
        actionLabel: 'Crop photo',
        downloadLabel: 'Download result',
        note: 'Cropping runs locally in your browser. Transparent areas become white when saving as JPG.',
        faq: [
          ['Can I move the crop frame with the keyboard?', 'Yes. Focus the crop frame with Tab and nudge it with Arrow keys (hold Shift for 10 px steps), or type exact dimensions on the right.'],
          ['Which output formats are supported?', 'You can export as JPG (white fill for transparency), lossless PNG, or WebP with adjustable quality.'],
        ],
      },
      resize: {
        title: 'Resize Images',
        heading: 'Resize images',
        badge: 'px · % · Presets',
        formats: 'px · % · Presets',
        description: 'Set exact width, height, or percentage scale while keeping aspect ratio intact.',
        seoTitle: 'Resize Images Online by Pixels, Percent or Presets · IMAGE TOOLS',
        seoDescription: 'Resize up to 20 JPG, PNG, or WebP images by exact pixels, percentage scale, or HD / Full HD / Square / Story presets directly in your browser.',
        actionLabel: 'Resize images',
        downloadLabel: 'Download result',
        note: 'Preserves original format and transparency without cropping. Re-encoding may strip metadata.',
        faq: [
          ['Do size presets crop my photo?', 'No. Presets act as maximum bounding dimensions so your original aspect ratio stays completely intact.'],
          ['Can I enter decimal percentages?', 'Yes. Any value from 1% to 1000% works cleanly, including decimals.'],
        ],
      },
      convert: {
        title: 'Convert JPG, PNG, WebP & AVIF',
        heading: 'Convert JPG, PNG, WebP & AVIF',
        badge: '4 formats',
        formats: 'JPG ↔ PNG ↔ WebP ↔ AVIF',
        description: 'Convert images between JPG, PNG, WebP, and AVIF with alpha preservation and quality control.',
        seoTitle: 'Convert JPG, PNG, WebP and AVIF Online Free · IMAGE TOOLS',
        seoDescription: 'Batch convert up to 20 images between JPG, PNG, WebP, and AVIF locally in your browser with transparency support and lazy WebAssembly AVIF encoding.',
        actionLabel: 'Convert',
        downloadLabel: 'Download result',
        note: 'Transparency is preserved for PNG, WebP, and AVIF; JPG fills transparent pixels with white. AVIF uses a local WebAssembly codec.',
        faq: [
          ['Does AVIF conversion work offline?', 'Yes. Once the page and AVIF WebAssembly codecs have loaded once, conversion works completely offline.'],
          ['What happens to transparency when converting to JPG?', 'JPG does not support an alpha channel, so transparent regions are cleanly filled with solid white.'],
        ],
      },
      'compress-target': {
        title: 'Compress to Target Size',
        heading: 'Compress to target size',
        badge: 'KB / MB limit',
        formats: '100 KB · 500 KB · 2 MB',
        description: 'Automatically find the highest quality that fits a strict file-size limit for forms and portals.',
        seoTitle: 'Compress Image to Exact KB or MB Size Online · IMAGE TOOLS',
        seoDescription: 'Automatically optimize JPEG, WebP, and PNG images to fit under 50 KB, 100 KB, 200 KB, 500 KB, or any custom limit without shrinking resolution without consent.',
        actionLabel: 'Fit & compress',
        downloadLabel: 'Download result',
        note: 'Finds the highest quality under your byte limit. Resolution is never reduced without your permission.',
        faq: [
          ['How are KB and MB calculated?', 'Binary units are used (1 KB = 1024 bytes, 1 MB = 1024 × 1024 bytes) so your file stays strictly below portal limits.'],
          ['What if the target is unreachable at full resolution?', 'The tool never downscales silently — it asks for your explicit permission to resize and retry.'],
        ],
      },
      'heic-to-jpg': {
        title: 'HEIC to JPG',
        heading: 'HEIC to JPG',
        badge: 'iPhone → JPG',
        formats: 'iPhone photos → JPG',
        description: 'Convert iPhone and iPad HEIC/HEIF photos into universal JPG images.',
        seoTitle: 'Convert HEIC to JPG Online Free & Private · IMAGE TOOLS',
        seoDescription: 'Convert up to 20 iPhone HEIC and HEIF images to JPG locally using WebAssembly (libheif-js). Accurate orientation and zero uploads.',
        actionLabel: 'Convert to JPG',
        downloadLabel: 'Download result',
        note: 'HEIC/HEIF decoding runs locally via WebAssembly (libheif-js, LGPL-3.0) with no server upload. Transparent regions fill with white.',
        faq: [
          ['Are portrait iPhone photos oriented correctly?', 'Yes. ISOBMFF irot/imir transforms are parsed and applied cleanly so portrait shots stay upright.'],
          ['Are my personal iPhone photos sent to any server?', 'Never. Decoding uses the open-source libheif WebAssembly decoder directly on your device.'],
        ],
      },
      rotate: {
        title: 'Rotate & Flip Photos',
        heading: 'Rotate & flip photos',
        badge: '90° · 180° · 270°',
        formats: '0° · 90° · 180° · 270° · Flip',
        description: 'Fix upside-down shots or mirror images horizontally and vertically.',
        seoTitle: 'Rotate and Flip Photos Online 90°, 180°, 270° · IMAGE TOOLS',
        seoDescription: 'Rotate and mirror up to 20 JPG, PNG, or WebP images locally with proper EXIF orientation handling and alpha preservation.',
        actionLabel: 'Rotate photos',
        downloadLabel: 'Download result',
        note: 'Rotation and flipping run locally while preserving format and transparency. At 0° with no flip, the original file is returned untouched.',
        faq: [
          ['Does it handle camera EXIF orientation properly?', 'Yes. EXIF orientation is normalized once before applying your rotation so images never get rotated twice.'],
        ],
      },
      'photo-to-pdf': {
        title: 'Photo to PDF',
        heading: 'Photo to PDF',
        badge: 'Up to 20 pages',
        formats: 'A4 · Fit to photo · Margins',
        description: 'Combine multiple document photos or receipts into a single clean PDF file.',
        seoTitle: 'Convert Photos to PDF Online Free — Multi-Page · IMAGE TOOLS',
        seoDescription: 'Merge up to 20 JPG, PNG, or WebP images into one PDF with A4 or photo-fit pages, custom margins, orientation, and drag-and-drop page ordering.',
        actionLabel: 'Create PDF',
        downloadLabel: 'Download PDF',
        note: 'PDF assembly runs locally on your device in queue order. PNG transparency is preserved.',
        faq: [
          ['How do I reorder PDF pages?', 'Drag queue items by the ⋮⋮ handle or use the "← Earlier" and "Later →" buttons below the preview.'],
          ['Are JPEG photos re-compressed when embedded?', 'Standard upright JPEGs are embedded directly into the PDF without re-encoding.'],
        ],
      },
      watermark: {
        title: 'Add Watermark',
        heading: 'Add watermark',
        badge: 'Text · Logo',
        formats: 'Text · Logo · Tiled · Angle',
        description: 'Stamp custom text, a logo, or a repeating diagonal grid onto product photos and portfolios.',
        seoTitle: 'Add Text or Logo Watermark to Photos Online · IMAGE TOOLS',
        seoDescription: 'Protect up to 20 images with text or PNG logo watermarks: color, opacity, angle, 9-point placement or diagonal grid, with live 1:1 preview.',
        actionLabel: 'Apply watermark',
        downloadLabel: 'Download result',
        note: 'Watermarks are rendered locally with PNG/WebP transparency preserved. Live preview matches exported pixels.',
        faq: [
          ['Can I use my own transparent PNG logo?', 'Yes. Switch the watermark type to "Logo" and select any local JPG, PNG, or WebP image.'],
          ['Does the live preview match the exported file?', 'Yes. Both live preview and final export share the exact same proportional renderer.'],
        ],
      },
      'remove-exif': {
        title: 'Remove EXIF & GPS Metadata',
        heading: 'Remove EXIF & GPS metadata',
        badge: 'Lossless strip',
        formats: 'EXIF · GPS · XMP · IPTC',
        description: 'Strip GPS location, XMP, IPTC, capture date, camera model, and comments without quality loss.',
        seoTitle: 'Remove EXIF and GPS Metadata from Photos Losslessly · IMAGE TOOLS',
        seoDescription: 'Strip EXIF, GPS coordinates, XMP, IPTC, and camera tags from JPEG, PNG, and WebP files directly from binary structure without re-compression.',
        actionLabel: 'Strip metadata',
        downloadLabel: 'Download result',
        note: 'For standard orientation, metadata is stripped directly from JPEG, PNG, and WebP structure with zero re-compression.',
        faq: [
          ['Does stripping EXIF reduce image quality?', 'No for upright images: metadata segments are removed directly from the binary container without decoding pixels.'],
          ['What happens if an image has a non-standard EXIF orientation?', 'To prevent the photo from appearing sideways after stripping Orientation tags, the tool bakes the visual rotation cleanly.'],
        ],
      },
      adjust: {
        title: 'Adjust Brightness, Contrast & Saturation',
        heading: 'Adjust brightness, contrast & saturation',
        badge: 'Light · Color',
        formats: 'Light · Contrast · Color',
        description: 'Quickly brighten dark shots, boost contrast, and refresh colors without a heavy editor.',
        seoTitle: 'Adjust Photo Brightness, Contrast & Saturation Online · IMAGE TOOLS',
        seoDescription: 'Fine-tune brightness, contrast, and saturation on up to 20 images with live preview, split comparison, and consistent Rec.709 pixel math.',
        actionLabel: 'Apply adjustments',
        downloadLabel: 'Download result',
        note: 'Preserves original format and PNG/WebP alpha. Zero adjustments return the untouched original file.',
        faq: [
          ['Are color adjustments consistent across browsers?', 'Yes. Deterministic Rec.709 pixel math runs inside a Web Worker instead of relying on browser-dependent Canvas CSS filters.'],
        ],
      },
      collage: {
        title: 'Photo Collage Maker',
        heading: 'Photo collage maker',
        badge: '2–9 photos',
        formats: 'Row · Column · Grid',
        description: 'Combine 2–9 photos into a horizontal row, vertical column, or grid with custom spacing and background.',
        seoTitle: 'Free Online Photo Collage Maker (2–9 Photos) · IMAGE TOOLS',
        seoDescription: 'Combine 2 to 9 JPG, PNG, or WebP photos into row, column, or grid collages with custom gaps, background color, contain/cover fit, and live preview.',
        actionLabel: 'Create collage',
        downloadLabel: 'Download collage',
        note: 'Collage is assembled locally in queue order (2 to 9 photos) without distorting aspect ratios.',
        faq: [
          ['How many photos can I combine into one collage?', 'From 2 to 9 JPG, PNG, or WebP images. Reorder them anytime by dragging or using the bar buttons.'],
          ['What is the difference between Contain and Cover?', 'Contain fits each full photo inside its cell without cropping, while Cover fills each cell edge-to-edge.'],
        ],
      },
    },
    units: { B: 'B', KB: 'KB', MB: 'MB', KiB: 'KB', MiB: 'MB', px: 'px', mm: 'mm' },
    ws: {
      queueAria: 'Selected files queue',
      queueTabsAria: 'Select a file to preview',
      clearAll: 'Clear all',
      originalTitle: 'Original',
      collageHeader: n => `Collage · ${n} photos`,
      removeFile: 'Remove file',
      replacePhoto: 'Replace photo',
      choosePhoto: 'Choose photo',
      addMore: '+ Add',
      dropHeading: 'Select or drop photos',
      collageRangeHint: ' · 2 to 9 photos',
      upTo50Mb: ' · Up to 50 MB per file',
      chooseOne: 'Choose photo',
      chooseMany: 'Choose files',
      comparisonAria: 'Comparison divider',
      comparisonLabel: 'Comparison split',
      comparisonRight: 'Result on right',
      comparisonOriginalAlt: 'Original selected photo',
      comparisonResultAlt: 'Processed photo',
      collageResultAlt: 'Generated collage',
      tagOriginal: 'Original',
      tagResult: 'Result',
      tagPage: 'Page',
      tagCollage: 'Collage',
      metricSource: 'Original file',
      metricTarget: 'Target size',
      metricResult: 'Result',
      metricRemoved: 'Data removed',
      metricSavings: 'Saved',
      metricResolution: 'Resolution',
      metricQualityFormat: 'Quality & format',
      metricProcessing: 'Processing',
      metricResizeSrc: 'Original size',
      metricResizeOut: 'New size',
      metricResizeSrcSize: 'Original weight',
      metricResizeOutSize: 'Result weight',
      metricResizeDelta: 'Scale change',
      metricCropOutDims: 'Final resolution',
      metricCropOutSize: 'Result weight',
      metricPdfPages: 'PDF pages',
      metricPdfSize: 'PDF size',
      metricPdfFormat: 'Page format',
      metricCollageCount: 'Photos in collage',
      metricCollageSize: 'File size',
      metricCollageOut: 'Dimensions & format',
      settingsAria: 'Tool settings',
      settingsTitle: 'Settings',
      cropSettingsTitle: 'Crop',
      resetBtn: 'Reset',
      settingsLegend: 'Processing settings',
      cancelBtn: 'Cancel processing',
      progressAria: 'Batch progress',
      downloadPdf: 'Download PDF',
      downloadCollage: 'Download collage',
      downloadSingle: 'Download result',
      downloadCurrent: 'Download current file',
      downloadAll: n => `Download all (${n} ZIP)`,
      allowResizeRetry: 'Allow downscaling and retry',
      limitWidthRetry: w => `Cap width to ${w} px and retry`,
      checkingFiles: 'Checking files…',
      largePreviewHint: 'Preview for large photos appears after processing with a width limit.',
      openingPreview: 'Opening preview…',
      openingAvifPreview: 'Decoding AVIF preview…',
      openingHeifPreview: 'Decoding HEIC/HEIF preview…',
      dragReorderTitle: 'Drag to reorder',
      removeItemLabel: name => 'Remove ' + name,
      dockDefault: 'Ready to process',
      dockProcess: 'Process',
      dockCancel: 'Cancel',
      dockDownload: 'Download',
      dockDownloadAll: n => `Download (${n})`,
    },
    comp: {
      presetsLabel: 'Quick presets',
      presetsAria: 'Presets',
      presetWeb: 'For web · 80%, max 2560 px',
      presetMessenger: 'For messenger · 45%, max 1920 px',
      qualityJpgWebp: 'JPEG & WebP quality',
      outputFormat: 'Output format',
      sameAsOriginal: 'Same as original',
      maxWidth: 'Max width',
      originalSizeOpt: 'Original width',
      targetPresets: 'Quick targets',
      targetAria: 'Target size',
      targetMaxLabel: 'Maximum file size',
      targetUnitAria: 'Size unit',
      allowResizeCheck: 'Allow downscaling if needed',
      pngCompressNote: 'PNG uses lossless compression. To shrink file weight further, cap max width or use Convert (WebP/JPG).',
      losslessHint: ' (lossless)',
      stages: {
        read: 'Checking file',
        decode: 'Decoding',
        transform: 'Preparing image',
        search: 'Searching quality',
        resize: 'Downscaling',
        encode: 'Encoding',
        export: 'Verifying output',
      },
      stagesMode: {
        prepare: 'Preparing',
        check: 'Checking file',
        resize: 'Resizing',
        crop: 'Cropping image',
        rotate: 'Rotating & flipping',
        adjust: 'Adjusting colors',
        watermark: 'Applying watermark',
        removeExif: 'Stripping metadata',
        collageAdd: 'Placing in collage',
        pdfPage: 'Preparing page',
        imagePrep: 'Preparing image',
        pdfEncode: 'Building PDF',
        collageEncode: 'Saving collage',
      },
      queued: 'Queued',
      loaded: 'Ready',
      done: 'Done',
      errorWord: 'Error',
      cancelled: 'Cancelled',
      cancelledCount: (ok, total) => `Cancelled · ${ok} of ${total} done`,
      doneCount: (ok, total) => `Done ${ok} of ${total}`,
      failedCount: total => total === 1 ? 'Processing failed' : `Done 0 of ${total}`,
      progressCount: (done, total) => `${done} of ${total} completed`,
      pdfEmbedded: 'Embedded',
      collageAdded: 'Added',
      inPdf: 'In PDF',
      inCollage: 'In collage',
      pdfPageProgress: (idx, total) => `Page ${idx} of ${total}`,
      collagePhotoProgress: (idx, total) => `Photo ${idx} of ${total}`,
      pdfReady: n => `PDF ready · ${n} pages`,
      collageReady: n => `Collage ready · ${n} photos`,
      pdfCountInit: n => `Pages: ${n}`,
      collageCountInit: n => `Photos: ${n}`,
      addMoreCollage: 'Add more photos (2 to 9 required).',
      choosePhotoHint: 'Select a photo.',
      dirtyHint: 'Settings changed — run again to update output.',
      noMetaRemoved: '0 B (none found)',
      cleaned: 'Cleaned',
      noReencode: 'No re-encoding',
      iccKept: ' · ICC kept',
      exifReencoded: 'EXIF rotated · re-encoded',
      lossless: 'Lossless',
      warnExifRotated: 'Image had EXIF orientation: rotated and re-encoded to keep upright framing without metadata.',
      warnNoMetaFound: 'No removable metadata found — original file returned untouched.',
      warnUnchanged: 'No changes selected — original file returned untouched.',
      warnResizeLarger: 'Saved at requested size; file weight is larger than original due to encoding or upscaling.',
      warnHeicLarger: 'JPG output is larger than source HEIC/HEIF due to format compression differences.',
      warnAlreadyPng: 'Already a PNG file — original file returned untouched.',
      warnConvertLarger: 'Converted file is larger than original due to target format encoding.',
      warnTargetLargerFits: 'Output is larger than original, but within the requested target size.',
      warnTargetAlreadySmaller: 'Original file already fits under the target size and was returned untouched.',
      warnResultLarger: 'Output is larger than original.',
      warnResultEqual: 'Output size equals original.',
      invalidTargetRange: 'Enter a target size between 1 KB and 50 MB.',
      zipPacking: 'Packing ZIP…',
      zipFailed: 'Could not build ZIP archive: memory limit exceeded or read failure.',
    },
    subtools: {
      resize: {
        method: 'Resize method',
        methodAria: 'Resize method',
        pixels: 'Pixels',
        percent: 'Percent',
        preset: 'Presets',
        widthPx: 'Width, px',
        heightPx: 'Height, px',
        autoPlaceholder: 'Auto',
        keepAspect: 'Keep aspect ratio',
        fitBounds: 'Fit inside both bounds (no crop)',
        distortionWarn: 'Aspect ratio lock is off: mismatched dimensions will stretch or squash the image.',
        distortionLive: (sw, sh, ow, oh) => `Aspect ratio will change (${sw}×${sh} → ${ow}×${oh}): image will stretch or squash without cropping.`,
        scaleFromOrig: 'Scale from original',
        scalePresetsAria: 'Scale presets',
        customPercent: 'Custom scale (%)',
        readyPresets: 'Size presets',
        readyPresetsAria: 'Size presets',
        presetUpTo: (name, w, h) => `${name} · up to ${w} × ${h}`,
        presetNote: 'Maximum bounding box without cropping: original aspect ratio is preserved.',
        expectedSize: 'Expected size',
        advanced: 'Advanced options',
        limitExceed: 'Exceeds 12 MP / 8192 px limit',
        checkParams: 'Check parameters',
        noReencodeSuffix: ' · no re-encoding',
        errPercent: 'Enter a scale percentage between 1 and 1000.',
        errInts: 'Enter integer width and height between 1 and 8192 px.',
        errNeedDim: 'Enter width or height in pixels.',
        presetNames: { hd: 'HD', fhd: 'Full HD', square: 'Square', portrait: 'Portrait Post', story: 'Story' },
      },
      convert: {
        formatLabel: 'Output format',
        formatAria: 'Output format',
        qualityLabel: 'JPG, WebP & AVIF quality',
        descJpg: 'JPG does not support transparency: transparent regions will be filled with white.',
        descPng: 'PNG saves losslessly with full alpha transparency.',
        descWebp: 'WebP supports transparency and configurable lossy quality.',
        descAvif: 'AVIF offers high compression with transparency (encoded locally via WebAssembly).',
      },
      heif: {
        formatLabel: 'Output format',
        qualityLabel: 'JPG quality',
        batchNote: 'Supports batches up to 20 HEIC/HEIF photos with automatic iPhone orientation.',
      },
      crop: {
        ratiosLabel: 'Aspect ratio',
        ratiosAria: 'Crop aspect ratios',
        free: 'Free',
        keepAspect: 'Lock aspect ratio',
        areaPx: 'Selection size (px)',
        width: 'Width',
        height: 'Height',
        finalRes: 'Output resolution',
        saveFormat: 'Save format',
        saveFormatAria: 'Save format',
        qualityLabel: 'JPG & WebP quality',
        resetBox: 'Reset frame',
        viewAria: 'View mode',
        viewEdit: 'Crop frame',
        viewResult: 'Result',
        boxAria: 'Crop frame — use arrow keys to move (Shift for 10 px steps)',
        limitExceed: 'Exceeds 12 MP / 8192 px limit',
        errInvalid: 'Specify a valid crop region within image bounds.',
        errLimit: 'Crop area exceeds the 12 MP or 8192 px per side limit.',
      },
      rotate: {
        angleLabel: 'Rotation angle',
        angleAria: 'Rotation angle',
        flipLabel: 'Flip',
        flipAria: 'Mirror flip',
        flipH: 'Horizontal',
        flipV: 'Vertical',
        expectedSize: 'Expected size',
        advanced: 'Advanced options',
        qualityLabel: 'JPEG & WebP quality',
      },
      adjust: {
        brightness: 'Brightness',
        contrast: 'Contrast',
        saturation: 'Saturation',
        advanced: 'Advanced options',
        qualityLabel: 'JPEG & WebP quality',
      },
      pdf: {
        formatLabel: 'Page format',
        formatAria: 'Page format',
        a4: 'A4',
        fit: 'Fit to photo',
        orientLabel: 'Page orientation',
        orientAria: 'Page orientation',
        auto: 'Auto',
        portrait: 'Portrait',
        landscape: 'Landscape',
        marginLabel: 'Page margins, mm',
        currentPageSize: 'Current page size',
        pageCounter: (i, n) => `Page ${i} of ${n}`,
        movePrev: '← Earlier',
        moveNext: 'Later →',
        errMargin: 'Enter page margins as an integer between 0 and 50 mm.',
        a4LandscapeDesc: 'A4 landscape (297 × 210 mm)',
        a4PortraitDesc: 'A4 portrait (210 × 297 mm)',
        fitDesc: 'Fit to photo',
        describeA4: (orient, margin) => {
          const o = orient === 'auto' ? 'auto' : orient === 'portrait' ? 'portrait' : 'landscape';
          return `A4 (${o}) · ${margin} mm margins`;
        },
      },
      watermark: {
        kindLabel: 'Watermark type',
        kindAria: 'Watermark type',
        text: 'Text',
        logo: 'Logo',
        textLabel: 'Watermark text',
        textPlaceholder: 'Enter text',
        colorLabel: 'Text color',
        customColorLabel: 'Pick custom color',
        logoFileLabel: 'Logo image',
        pickLogo: 'Choose logo',
        logoTypesHint: 'JPG, PNG, or WebP',
        sizeLabel: 'Size',
        opacityLabel: 'Opacity',
        angleLabel: 'Angle',
        tiledLabel: 'Tile across photo',
        positionLabel: 'Position',
        positionAria: 'Watermark position',
        advanced: 'Advanced options',
        qualityLabel: 'JPEG & WebP quality',
        logoUnsupported: 'Only JPG, PNG, or WebP up to 50 MB are supported.',
        logoOpenFailed: 'Could not decode logo image.',
        errText: 'Enter watermark text.',
        errLogo: 'Select a logo image.',
        positions: {
          tl: 'Top left', t: 'Top center', tr: 'Top right',
          l: 'Middle left', c: 'Center', r: 'Middle right',
          bl: 'Bottom left', b: 'Bottom center', br: 'Bottom right',
        },
        colorNames: { '#ffffff': 'White', '#0f172a': 'Slate', '#0369a1': 'Blue', '#b91c1c': 'Red' },
      },
      removeExif: {
        categoriesLabel: 'Metadata removed',
        cat1: 'EXIF and GPS coordinates',
        cat2: 'XMP, IPTC, and editing profiles',
        cat3: 'Capture date, camera, software, and comments',
        keepIcc: 'Preserve color profile (ICC / sRGB)',
        modeLabel: 'Format & mode',
        modeDefault: 'Lossless structure strip',
        modeOriented: (fmt, orient) => `${fmt} · EXIF orientation ${orient} will be baked into pixels`,
        modeLossless: fmt => `${fmt} · lossless binary strip`,
        advanced: 'Advanced options',
        qualityLabel: 'Quality when baking EXIF rotation',
        advancedNote: 'Used only for JPG and WebP images that carry a non-upright EXIF orientation tag.',
      },
      collage: {
        layoutLabel: 'Layout',
        layoutAria: 'Collage layout',
        horizontal: 'Row',
        vertical: 'Column',
        grid: 'Grid',
        fitLabel: 'Cell fit',
        fitAria: 'Cell placement mode',
        contain: 'Contain',
        cover: 'Cover',
        gapLabel: 'Spacing',
        bgLabel: 'Background color',
        customBgLabel: 'Pick custom background color',
        formatLabel: 'Output format',
        formatAria: 'Output format',
        qualityLabel: 'JPG & WebP quality',
        expectedSize: 'Expected size',
        photoCounter: (i, n) => `Photo ${i} of ${n}`,
        movePrev: '← Earlier',
        moveNext: 'Later →',
        previewAria: 'Collage preview',
        limitExceeded: 'Limit exceeded',
        addMoreHint: 'Add more photos',
        colorNames: {
          '#ffffff': 'White', '#f1f5f9': 'Light gray', '#e2e8f0': 'Gray',
          '#0f172a': 'Slate', '#000000': 'Black',
        },
      },
    },
  },
};

export function getLocale(lang: Lang): LocalePack {
  return locales[lang];
}
