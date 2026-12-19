import type { Category, ToolId } from './tools.ts';

export type Lang = 'ru' | 'en';

export const DEFAULT_SITE_ORIGIN = 'https://tools.goldlexx.ru';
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
  steps: readonly string[];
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
  ogImageAlt: string;
  confirmLanguageReset: string;
  homeH1: string;
  homeSub: string;
  quickActionsAria: string;
  chipCompress: string;
  chipCrop: string;
  chipTarget: string;
  chipConvert: string;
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
  howToTitle: string;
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
    metricSizeIncrease: string;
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
    filesChecked: (count: number) => string;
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
    warnCompressionKeptOriginal: string;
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
    homeSeoTitle: 'IMAGE TOOLS — 15 бесплатных инструментов для фото в браузере',
    homeSeoDescription: 'Сжатие, обрезка, изменение размера, конвертация JPG, PNG, WebP, AVIF и HEIC, удаление EXIF и GPS, водяные знаки, PDF и коллажи — бесплатно и локально.',
    ogImageAlt: 'IMAGE TOOLS — 15 онлайн-инструментов для обработки фото в браузере без загрузки на сервер',
    confirmLanguageReset: 'При смене языка список фото, настройки и результаты будут сброшены. Исходные файлы на устройстве не изменятся. Сменить язык?',
    homeH1: 'Инструменты для фото в браузере',
    homeSub: 'Бесплатно, без регистрации. Файлы остаются на вашем устройстве.',
    quickActionsAria: 'Частые действия',
    chipCompress: 'Сжать фото',
    chipCrop: 'Обрезать кадр',
    chipTarget: 'Сжать до размера',
    chipConvert: 'Конвертация',
    catTabsAria: 'Категории инструментов',
    featuredTitle: 'Востребованные задачи',
    allTitle: 'Все инструменты каталога',
    otherToolsCount: n => `Остальные инструменты (${n})`,
    foundCount: n => `Найдено: ${n}`,
    emptySearch: 'Инструмент не найден. Попробуйте другой запрос (например: «HEIC», «PDF», «EXIF»).',
    resetFilters: 'Сбросить фильтры',
    openWorkspace: 'Открыть инструмент →',
    privacyStrong: 'Фото остаются в браузере и не отправляются на сервер.',
    privacyBody: 'Фотоинструменты работают без интернета после того, как браузер сохранит нужную страницу и компоненты.',
    faqTitle: 'Частые вопросы',
    homeFaq: [
      ['Передаются ли фотографии на сервер?', 'Нет. Все 15 фотоинструментов обрабатывают фотографии в браузере на вашем устройстве. Сайт не отправляет снимки на сервер.'],
      ['Работает ли сервис без интернета?', 'Да. Откройте нужную страницу фотоинструмента с интернетом и дождитесь её полной загрузки. Фотоинструменты доступны офлайн после того, как браузер сохранит страницы и компоненты. После очистки кеша откройте нужную страницу снова с интернетом.'],
      ['Какие ограничения действуют при обработке?', 'До 50 МиБ на один файл, до 24 Мп и 8192 px по стороне для исходного снимка и до 12 Мп для результата. Можно обрабатывать пакеты до 20 фото (для коллажа — от 2 до 9).'],
      ['Как скачать сразу несколько обработанных файлов?', 'При обработке двух и более фотографий появляется кнопка «Скачать все (N)» для сохранения единым ZIP-архивом без повторного перекодирования, а также доступно скачивание по одному файлу.'],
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
    howToTitle: 'Как использовать инструмент',
    relatedToolsTitle: 'Другие инструменты',
    toolFaqTitle: 'Вопросы об инструменте',
    categories: {
      all: 'Все',
      optimize: 'Оптимизация',
      geometry: 'Размеры и кадр',
      convert: 'Конвертация',
      protect: 'PDF и защита',
      color: 'Цвет и коллаж',
    },
    tools: {
      compress: {
        title: 'Сжатие фотографий',
        heading: 'Сжать фото',
        badge: 'JPG · PNG · WebP',
        formats: 'JPG · PNG · WebP',
        description: 'Уменьшите размер файлов JPG, PNG и WebP. Настройте качество и ширину.',
        seoTitle: 'Сжать фото JPG, PNG и WebP онлайн бесплатно · IMAGE TOOLS',
        seoDescription: 'Сжатие JPG, PNG и WebP локально в браузере. Регулируйте качество и ширину, сравнивайте до/после и скачивайте до 20 фото одним ZIP-архивом.',
        actionLabel: 'Сжать фото',
        downloadLabel: 'Скачать результат',
        note: 'Перекодирование JPEG/WebP с учётом выбранного качества может уменьшить размер файла и удалить метаданные. Если при том же разрешении файл не стал меньше, возвращается оригинал без изменений.',
        steps: [
          'Добавьте от 1 до 20 снимков JPG, PNG или WebP перетаскиванием или через кнопку выбора.',
          'Выберите быстрый пресет («Для сайта», «Для мессенджера») или задайте качество JPEG/WebP и ограничение по ширине.',
          'Нажмите «Сжать фото», оцените сравнение до/после на ползунке и скачайте результат или общий ZIP-архив.',
        ],
        faq: [
          ['Сохраняется ли формат исходного файла?', 'Да. JPEG, PNG и WebP сохраняются в исходном формате с сохранением прозрачности PNG и WebP.'],
          ['Почему для PNG скрыт ползунок качества?', 'PNG сжимает изображение без потерь. Чтобы заметно уменьшить размер PNG-файла, ограничьте максимальную ширину или переведите изображение в WebP/JPG.'],
          ['Влияет ли уменьшение ширины на качество деталей?', 'Да. При уменьшении ширины пропорционально уменьшается высота, а мелкие детали могут стать менее заметными. Сравните результат с оригиналом перед скачиванием.'],
        ],
      },
      crop: {
        title: 'Обрезка фотографий',
        heading: 'Обрезать фото',
        badge: '7 пропорций',
        formats: '1:1 · 4:3 · 3:2 · 16:9 · 9:16 · 4:5 · Свободно',
        description: 'Обрежьте фото вручную или выберите готовые пропорции.',
        seoTitle: 'Обрезать фото онлайн по пропорциям и пикселям · IMAGE TOOLS',
        seoDescription: 'Кадрируйте фото в браузере с помощью рамки или точных координат в пикселях. Пропорции 1:1, 4:3, 3:2, 16:9, 9:16, 4:5 и экспорт в JPG, PNG или WebP.',
        actionLabel: 'Обрезать фото',
        downloadLabel: 'Скачать результат',
        note: 'Обрезка выполняется в браузере без отправки фото. Для JPG прозрачный фон заполняется белым, а перекодирование зависит от выбранного формата.',
        steps: [
          'Выберите изображение JPG, PNG или WebP на рабочем столе инструмента.',
          'Выберите соотношение сторон (1:1, 4:3, 16:9, 4:5, 9:16 или свободное) и подгоните рамку мышью, стрелками клавиатуры или вводом размеров.',
          'Укажите формат сохранения (JPG, PNG или WebP), нажмите «Обрезать фото» и скачайте готовый кадр.',
        ],
        faq: [
          ['Можно ли двигать рамку с клавиатуры?', 'Да. Выделите рамку клавишей Tab и сдвигайте её стрелками (с Shift — шаг 10 px), а ширину и высоту можно задать точно в полях справа.'],
          ['В каких форматах можно сохранить кадр?', 'Доступен экспорт в JPG (прозрачные области заполняются белым), PNG (с сохранением альфа-канала) и WebP с настройкой качества.'],
          ['Учитывается ли EXIF-ориентация при обрезке?', 'Да, кадр предварительно разворачивается в правильное положение по EXIF, чтобы итоговые координаты обрезки полностью совпадали с предпросмотром.'],
        ],
      },
      resize: {
        title: 'Изменение размера фото',
        heading: 'Изменение размера фото',
        badge: 'px · % · Пресеты',
        formats: 'px · % · Пресеты',
        description: 'Задайте ширину и высоту в пикселях или выберите масштаб в процентах. В режиме «Пиксели» сохранение пропорций можно отключить.',
        seoTitle: 'Изменить размер фото в пикселях и процентах · IMAGE TOOLS',
        seoDescription: 'Уменьшение и масштабирование фотографий JPG, PNG и WebP по ширине/высоте, процентам или готовым пресетам HD, Full HD и Story. До 20 файлов локально.',
        actionLabel: 'Изменить размер',
        downloadLabel: 'Скачать результат',
        note: 'Формат и прозрачность сохраняются, края не обрезаются. Если размеры не изменились и качество не задано вручную, инструмент возвращает исходный файл.',
        steps: [
          'Загрузите от 1 до 20 изображений JPG, PNG или WebP в очередь.',
          'Выберите режим: точные пиксели (с привязкой пропорций), процент масштаба или готовый ограничитель (HD, Full HD, Квадрат, Портрет, Сторис).',
          'Проверьте расчётное итоговое разрешение и запустите обработку для скачивания по одному или в ZIP.',
        ],
        faq: [
          ['Обрезает ли инструмент края при выборе пресетов?', 'Нет. Пресеты задают максимальные границы по ширине и высоте — пропорции исходного кадра полностью сохраняются.'],
          ['Можно ли задать дробный масштаб в процентах?', 'Да, поле масштаба поддерживает значения от 1 до 1000% с точкой или запятой.'],
          ['Можно ли увеличить небольшое фото?', 'Да, инструмент допускает масштабирование вверх в пределах лимита результата 12 Мп, однако мелкие детали при увеличении не дорисовываются.'],
        ],
      },
      convert: {
        title: 'Конвертация JPG, PNG, WebP и AVIF',
        heading: 'Конвертация JPG, PNG, WebP и AVIF',
        badge: '4 формата',
        formats: 'JPG ↔ PNG ↔ WebP ↔ AVIF',
        description: 'Смените формат и настройте качество. Прозрачность сохраняется в поддерживаемых форматах.',
        seoTitle: 'Конвертер фото JPG, PNG, WebP и AVIF онлайн · IMAGE TOOLS',
        seoDescription: 'Локальная конвертация до 20 изображений между JPG, PNG, WebP и AVIF в браузере. Прозрачность для PNG/WebP/AVIF и встроенный WebAssembly-кодек AVIF.',
        actionLabel: 'Конвертировать',
        downloadLabel: 'Скачать результат',
        note: 'Прозрачность сохраняется для PNG, WebP и AVIF; для JPG прозрачный фон заполняется белым. Для AVIF используется локальный кодек WebAssembly.',
        steps: [
          'Добавьте до 20 файлов JPG, PNG, WebP или AVIF — поддерживается даже анимированный AVIF (экспортируется первый кадр).',
          'Выберите целевой формат (JPG, PNG, WebP или AVIF) и, если выбран формат с потерями сжатия, настройте качество.',
          'Запустите конвертацию — готовые файлы можно скачать по отдельности или единым ZIP-архивом.',
        ],
        faq: [
          ['Нужен ли интернет для конвертации AVIF?', 'Заранее откройте конвертер с интернетом. Для работы офлайн браузер должен сохранить страницу и кодек AVIF. После очистки кеша загрузите их снова.'],
          ['Что происходит с прозрачным фоном при переводе в JPG?', 'Формат JPG не поддерживает прозрачность, поэтому прозрачные области аккуратно заполняются белым цветом.'],
          ['Когда стоит выбирать AVIF или WebP вместо JPG?', 'AVIF и WebP обычно дают меньший размер файла при сопоставимом визуальном качестве и поддерживают альфа-прозрачность.'],
        ],
      },
      'compress-target': {
        title: 'Сжатие до заданного размера',
        heading: 'Сжатие до заданного размера',
        badge: 'Лимит в КиБ / МиБ',
        formats: 'До 100 КиБ · 500 КиБ · 2 МиБ',
        description: 'Подберите лучшее качество под заданный размер файла.',
        seoTitle: 'Сжать фото до заданного размера (КиБ и МиБ) онлайн · IMAGE TOOLS',
        seoDescription: 'Подберите качество сжатия JPG и WebP под заданный размер файла в КиБ или МиБ (50, 100, 200, 500 КиБ и другие значения). Помогает уложиться в ограничения порталов и анкет.',
        actionLabel: 'Подобрать и сжать',
        downloadLabel: 'Скачать результат',
        note: 'Подбирает максимально возможное качество в пределах лимита байтов. Разрешение не уменьшается без вашего согласия.',
        steps: [
          'Загрузите до 20 изображений, размер которых нужно уменьшить.',
          'Выберите готовый лимит (500, 300, 200, 100 или 50 КиБ) или введите свой порог в КиБ или МиБ.',
          'Нажмите «Подобрать и сжать»; если файл в полном разрешении не помещается даже на минимальном качестве, инструмент предложит разрешить уменьшение разрешения.',
        ],
        faq: [
          ['Как рассчитывается размер в КиБ и МиБ?', '1 КиБ = 1024 байта, 1 МиБ = 1024 КиБ. Если на сайте указан лимит 100 КБ (100 000 байт), выберите 97 КиБ (99 328 байт) или меньше. Лимит проверяется в байтах.'],
          ['Что если исходник не укладывается даже на минимальном качестве?', 'Инструмент не уменьшает разрешение тайно — вы сами решаете, разрешить ли пропорциональное уменьшение и повторить подбор.'],
          ['Почему PNG сложнее уменьшить до заданного размера файла?', 'PNG использует сжатие без потерь, поэтому для крупных фотографий часто требуется уменьшить разрешение или перевести изображение в JPEG/WebP.'],
        ],
      },
      'heic-to-jpg': {
        title: 'HEIC в JPG',
        heading: 'HEIC в JPG',
        badge: 'iPhone → JPG',
        formats: 'Фото с iPhone → JPG',
        description: 'Преобразуйте снимки HEIC и HEIF с iPhone и iPad в универсальный JPG.',
        seoTitle: 'Конвертер HEIC и HEIF в JPG онлайн локально · IMAGE TOOLS',
        seoDescription: 'Быстрый перевод фотографий HEIC/HEIF с iPhone в JPG через WebAssembly (libheif-js) без загрузки в облако. Пакеты до 20 снимков с сохранением ориентации.',
        actionLabel: 'Конвертировать',
        downloadLabel: 'Скачать результат',
        note: 'Декодирование HEIC и HEIF выполняется локально через WebAssembly (libheif-js, LGPL-3.0) и перекодируется в JPG с выбранным качеством.',
        steps: [
          'Выберите от 1 до 20 файлов с расширением .heic или .heif с устройства.',
          'Дождитесь декодирования предпросмотра и при необходимости скорректируйте качество итогового JPG.',
          'Нажмите «Конвертировать» — сохраните каждый JPG или скачайте всю серию одним ZIP-архивом.',
        ],
        faq: [
          ['Сохраняется ли правильная ориентация портретных фото с iPhone?', 'Да, инструмент считывает трансформации ISOBMFF (irot/imir) и корректно разворачивает снимки.'],
          ['Отправляются ли фото iPhone в облако для декодирования?', 'Нет, используется открытый декодер libheif в формате WebAssembly прямо на вашем устройстве.'],
          ['Поддерживается ли пакетная обработка фото с телефона?', 'Да, вы можете выбрать до 20 HEIC/HEIF-снимков за один раз и сохранить результаты одним ZIP-архивом.'],
        ],
      },
      rotate: {
        title: 'Поворот и зеркальное отражение',
        heading: 'Поворот и зеркальное отражение',
        badge: '90° · 180° · 270°',
        formats: '0° · 90° · 180° · 270° · Отражение',
        description: 'Разверните перевёрнутый кадр или отразите фото по горизонтали и вертикали.',
        seoTitle: 'Повернуть и отразить фото онлайн на 90, 180, 270° · IMAGE TOOLS',
        seoDescription: 'Поворот фотографий JPG, PNG и WebP на 90°, 180°, 270° и зеркальное отражение по горизонтали или вертикали. Учёт EXIF-ориентации и пакеты до 20 фото.',
        actionLabel: 'Повернуть фото',
        downloadLabel: 'Скачать результат',
        note: 'Поворот и отражение выполняются локально с сохранением формата и прозрачности. При 0° без отражения файл возвращается как есть; при повороте кадр перекодируется.',
        steps: [
          'Добавьте один или пакет до 20 снимков JPG, PNG или WebP.',
          'Укажите угол поворота (90°, 180°, 270° или 0°) и при необходимости включите отражение по горизонтали или вертикали.',
          'Оцените предпросмотр с новым углом и запустите обработку для сохранения результата.',
        ],
        faq: [
          ['Учитывается ли встроенный EXIF-поворот камеры?', 'Да, исходная EXIF-ориентация корректно нормализуется один раз, поэтому фото не перевернётся дважды.'],
          ['Сохраняется ли прозрачный фон у PNG и WebP?', 'Да, альфа-канал полностью сохраняется при любом угле поворота и зеркальном отражении.'],
          ['Можно ли развернуть сразу серию вертикальных фотографий?', 'Да, выбранные угол и отражение применяются ко всем фотографиям в очереди за один запуск.'],
        ],
      },
      'photo-to-pdf': {
        title: 'Фото в PDF',
        heading: 'Фото в PDF',
        badge: 'До 20 стр.',
        formats: 'A4 · По размеру фото · Поля',
        description: 'Объедините несколько фотографий документов или чеков в один аккуратный PDF-файл.',
        seoTitle: 'Фото в PDF онлайн бесплатно, без отправки файлов · IMAGE TOOLS',
        seoDescription: 'Соберите от 1 до 20 снимков JPG, PNG или WebP в единый PDF-файл в браузере: формат A4 или по размеру кадра, настройка полей, ориентации и порядка страниц.',
        actionLabel: 'Создать PDF',
        downloadLabel: 'Скачать PDF',
        note: 'PDF собирается локально в порядке очереди. Метаданные изображений удаляются. Обычные JPEG сохраняют сжатые данные и ориентацию; цветовые профили при необходимости преобразуются в sRGB, прозрачность сохраняется. Разрешение не уменьшается автоматически.',
        steps: [
          'Добавьте до 20 фотографий документов, сканов или чеков и расставьте страницы перетаскиванием или кнопками «Раньше / Позже».',
          'Выберите размер страниц («A4» или «По размеру фото»), ориентацию и отступы (поля) в миллиметрах.',
          'Нажмите «Создать PDF» и скачайте готовый многостраничный документ на устройство.',
        ],
        faq: [
          ['Как изменить порядок страниц в PDF?', 'Перетаскивайте вкладки файлов мышью или пальцем за ручку ⋮⋮ либо используйте кнопки «← Раньше» и «Позже →».'],
          ['Сжимаются ли фото при добавлении в PDF?', 'Обычные проверенные JPEG встраиваются без повторного JPEG-сжатия, включая зеркальные и повёрнутые снимки. Изображения с ICC/CMYK и WebP преобразуются в пиксели sRGB без повторного JPEG-сжатия. При превышении расчётного бюджета памяти разделите пакет или уменьшите изображения.'],
          ['Подходят ли мобильные фото документов для формата A4?', 'Да, при выборе A4 фотография пропорционально вписывается в лист с выбранными полями, не выходя за границы печати.'],
        ],
      },
      watermark: {
        title: 'Водяные знаки на фото',
        heading: 'Водяные знаки на фото',
        badge: 'Текст · Логотип',
        formats: 'Текст · Логотип · Сетка · Поворот',
        description: 'Добавьте текстовый знак, логотип или сетку.',
        seoTitle: 'Наложить водяной знак (текст или логотип) на фото · IMAGE TOOLS',
        seoDescription: 'Добавьте текстовый водяной знак или PNG-логотип на фотографии: выбор цвета, прозрачности, угла поворота, 9 позиций или диагональная сетка. Пакет до 20 фото.',
        actionLabel: 'Нанести знак',
        downloadLabel: 'Скачать результат',
        note: 'Водяной знак наносится локально с сохранением прозрачности PNG и WebP. Наложение знака перекодирует изображение в выбранном качестве.',
        steps: [
          'Загрузите до 20 фотографий JPG, PNG или WebP.',
          'Выберите тип знака («Текст» или «Логотип» с прозрачным фоном), цвет, непрозрачность, масштаб, угол и позицию или режим диагональной сетки.',
          'Убедитесь в точности расположения по живому предпросмотру и нажмите «Нанести знак» для экспорта.',
        ],
        faq: [
          ['Можно ли нанести собственный PNG-логотип с прозрачностью?', 'Да. Выберите тип «Логотип» и загрузите локальный JPG, PNG или WebP-файл — альфа-канал логотипа сохранится.'],
          ['Совпадает ли живой предпросмотр с готовым файлом?', 'Да, оба этапа используют один и тот же векторно-пропорциональный рендерер водяных знаков.'],
          ['Как защитить сразу весь каталог фото одинаковым знаком?', 'Загрузите до 20 фотографий за раз — позиция и относительный размер знака автоматически адаптируются под разрешение каждого снимка.'],
        ],
      },
      'remove-exif': {
        title: 'Удаление EXIF и GPS-метаданных',
        heading: 'Удаление EXIF и GPS-метаданных',
        badge: 'EXIF · GPS · XMP',
        formats: 'EXIF · GPS · XMP · IPTC',
        description: 'Удалите геолокацию, дату съёмки, модель камеры и скрытые данные. Качество фото в большинстве случаев сохраняется.',
        seoTitle: 'Удалить EXIF и GPS-метаданные из фото онлайн · IMAGE TOOLS',
        seoDescription: 'Удалите EXIF, GPS-координаты, XMP, IPTC и сведения о камере из JPG, PNG и WebP прямо в браузере. Обычно метаданные удаляются без перекодирования; повёрнутые снимки могут быть перекодированы для сохранения правильной ориентации.',
        actionLabel: 'Очистить метаданные',
        downloadLabel: 'Скачать результат',
        note: 'Обычно метаданные удаляются без перекодирования. Если фото повёрнуто с помощью EXIF-тега, инструмент сохранит его правильное положение и может перекодировать изображение.',
        steps: [
          'Выберите до 20 фотографий JPG, PNG или WebP. Панель покажет категории удаляемых метаданных и предупреждение, если ориентацию снимка нужно сохранить при перекодировании.',
          'При необходимости отметьте сохранение цветового профиля ICC.',
          'Нажмите «Очистить метаданные» и скачайте очищенный файл или пакетный ZIP.',
        ],
        faq: [
          ['Перекодируется ли фото при удалении метаданных?', 'Если снимок не повёрнут, метаданные удаляются напрямую из файла — сами пиксели не перекодируются.'],
          ['Что происходит с повёрнутыми фото?', 'Инструмент сохраняет правильное положение снимка. Для этого может потребоваться перекодирование изображения.'],
          ['Стоит ли оставлять цветовой профиль ICC?', 'Если снимок в пространстве Display P3 или Adobe RGB, сохранение ICC поможет сохранить точные оттенки в браузерах.'],
        ],
      },
      adjust: {
        title: 'Коррекция яркости, контраста и насыщенности',
        heading: 'Коррекция яркости, контраста и насыщенности',
        badge: 'Свет · Цвет',
        formats: 'Свет · Контраст · Цвет',
        description: 'Настройте яркость, контраст и насыщенность и сравните фото до и после.',
        seoTitle: 'Яркость, контраст и насыщенность фото онлайн · IMAGE TOOLS',
        seoDescription: 'Точная коррекция яркости, контраста и насыщенности изображений в браузере с живым предпросмотром, сравнением до/после и пакетной обработкой до 20 файлов.',
        actionLabel: 'Применить коррекцию',
        downloadLabel: 'Скачать результат',
        note: 'Сохраняет исходный формат и прозрачность PNG/WebP. При нулевых значениях возвращается исходный файл; при изменении настроек фото перекодируется.',
        steps: [
          'Загрузите до 20 снимков JPG, PNG или WebP на рабочий стол.',
          'Настройте ползунки яркости, контраста и насыщенности, оценивая изменение прямо на живом предпросмотре.',
          'Нажмите «Применить коррекцию», сверьтесь со сплит-сравнением до/после и скачайте результат.',
        ],
        faq: [
          ['Одинаково ли выглядит результат в разных браузерах?', 'Да, используется детерминированная попиксельная матрица Rec.709 вместо зависящих от движка фильтров Canvas.'],
          ['Как быстро вернуть снимок к исходным цветам?', 'Нажмите «Сброс» в панели настроек — все три ползунка сразу вернутся в положение 0.'],
          ['Сохраняется ли прозрачность при цветокоррекции?', 'Да, альфа-канал у PNG и WebP не изменяется цветовой матрицей и сохраняется полностью.'],
        ],
      },
      'color-picker': {
        "title": "Пипетка",
        "heading": "Пипетка",
        "description": "Определите цвет пикселя по фото и скопируйте код HEX или RGB с указанием прозрачности.",
        "badge": "HEX · RGB · α",
        "formats": "HEX · RGB · α",
        "seoTitle": "Пипетка онлайн · IMAGE TOOLS",
        "seoDescription": "Определите цвет пикселя по фото и скопируйте код HEX или RGB с указанием прозрачности.",
        "actionLabel": "Копировать",
        "downloadLabel": "Копировать",
        "note": "Ноль означает полную прозрачность. У такого пикселя исходный скрытый цвет не читается. Полупрозрачные цвета могут округляться при декодировании.",
        "steps": [
          "Добавьте JPG, PNG или WebP.",
          "Увеличьте фото и коснитесь точки или используйте стрелки.",
          "Скопируйте нужное значение."
        ],
        "faq": [
          [
            "Что означает α?",
            "Ноль означает полную прозрачность. У такого пикселя исходный скрытый цвет не читается. Полупрозрачные цвета могут округляться при декодировании."
          ],
          [
            "Куда отправляется фото?",
            "Фото обрабатывается в браузере без загрузки на сервер."
          ]
        ]
      },
      'blur': {
        "title": "Размытие и пикселизация",
        "heading": "Размытие и пикселизация",
        "description": "Размойте область фотографии или закройте её мозаикой с настройкой интенсивности.",
        "badge": "PNG",
        "formats": "PNG",
        "seoTitle": "Размытие и пикселизация онлайн · IMAGE TOOLS",
        "seoDescription": "Размойте область фотографии или закройте её мозаикой с настройкой интенсивности.",
        "actionLabel": "Скачать PNG",
        "downloadLabel": "Скачать PNG",
        "note": "Эффект не гарантирует сокрытие данных. Для секретных сведений лучше обрезать фото. Экспорт до 12 Мп.",
        "steps": [
          "Добавьте JPG, PNG или WebP.",
          "Выделите прямоугольник или введите координаты.",
          "Настройте эффект и сохраните PNG."
        ],
        "faq": [
          [
            "Безопасно ли так скрывать данные?",
            "Эффект не гарантирует сокрытие данных. Для секретных сведений лучше обрезать фото. Экспорт до 12 Мп."
          ],
          [
            "Куда отправляется фото?",
            "Фото обрабатывается в браузере без загрузки на сервер."
          ]
        ]
      },
      'favicon': {
        "title": "Генератор favicon",
        "heading": "Генератор favicon",
        "description": "Создайте иконки сайта из фотографии или логотипа: ICO и шесть размеров PNG в ZIP.",
        "badge": "ICO · PNG · ZIP",
        "formats": "ICO · PNG · ZIP",
        "seoTitle": "Генератор favicon онлайн · IMAGE TOOLS",
        "seoDescription": "Создайте иконки сайта из фотографии или логотипа: ICO и шесть размеров PNG в ZIP.",
        "actionLabel": "Скачать ZIP",
        "downloadLabel": "Скачать ZIP",
        "note": "PNG 16, 32, 48, 180, 192 и 512 px. ICO содержит первые три размера. Пропорции сохраняются, поля прозрачные.",
        "steps": [
          "Добавьте JPG, PNG или WebP.",
          "Проверьте вписывание в квадрат.",
          "Скачайте архив с иконками."
        ],
        "faq": [
          [
            "Какие размеры входят в архив?",
            "PNG 16, 32, 48, 180, 192 и 512 px. ICO содержит первые три размера. Пропорции сохраняются, поля прозрачные."
          ],
          [
            "Куда отправляется фото?",
            "Фото обрабатывается в браузере без загрузки на сервер."
          ]
        ]
      },
      collage: {
        title: 'Объединение фото в коллаж',
        heading: 'Объединение фото в коллаж',
        badge: '2–9 фото',
        formats: 'Ряд · Столбец · Сетка',
        description: 'Соедините 2–9 фотографий в горизонтальную ленту, вертикальный столбец или сетку с отступами и фоном.',
        seoTitle: 'Сделать фотоколлаж или объединить 2–9 фото онлайн · IMAGE TOOLS',
        seoDescription: 'Соедините от 2 до 9 фотографий в ряд, столбец или сетку в браузере: настройка отступов, цвета фона, режима заполнения и экспорт в JPG, PNG или WebP.',
        actionLabel: 'Создать коллаж',
        downloadLabel: 'Скачать коллаж',
        note: 'Коллаж собирается локально в порядке очереди (от 2 до 9 фото) и экспортируется в выбранном формате без искажения пропорций.',
        steps: [
          'Добавьте от 2 до 9 снимков JPG, PNG или WebP и задайте их порядок в очереди перетаскиванием.',
          'Выберите макет из девяти вариантов, пропорции, границы, форму фотографий и фон. Настройте масштаб и положение отдельных снимков.',
          'Оцените общую композицию на предпросмотре, выберите формат вывода и нажмите «Создать коллаж».',
        ],
        faq: [
          ['Сколько фотографий можно объединить в один коллаж?', 'От 2 до 9 снимков JPG, PNG или WebP. Порядок легко менять перетаскиванием или кнопками в очереди.'],
          ['Чем отличаются режимы «Без обрезки» и «Заполнить»?', '«Без обрезки» вписывает весь снимок целиком в ячейку, а «Заполнить» аккуратно заполняет ячейку по меньшей стороне.'],
          ['В каких форматах можно сохранить готовый коллаж?', 'Доступен экспорт в JPG, PNG (включая прозрачный фон при использовании PNG/WebP без заливки) и WebP.'],
        ],
      },
    },
    units: { B: 'Б', KB: 'КиБ', MB: 'МиБ', KiB: 'КиБ', MiB: 'МиБ', px: 'px', mm: 'мм' },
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
      upTo50Mb: ' · До 50 МиБ на файл',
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
      metricSizeIncrease: 'Увеличение размера файла',
      metricResolution: 'Разрешение',
      metricQualityFormat: 'Качество и формат',
      metricProcessing: 'Обработка',
      metricResizeSrc: 'Исходное разрешение',
      metricResizeOut: 'Новое разрешение',
      metricResizeSrcSize: 'Размер исходного файла',
      metricResizeOutSize: 'Размер результата',
      metricResizeDelta: 'Изменение размера',
      metricCropOutDims: 'Итоговое разрешение',
      metricCropOutSize: 'Размер результата',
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
      filesChecked: count => `Готово к обработке: ${count}.`,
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
      pngCompressNote: 'PNG сжимается без потерь. Чтобы заметно уменьшить размер файла, ограничьте ширину или перейдите в «Конвертацию» (WebP/JPG).',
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
      warnResizeLarger: 'Файл сохранён в выбранном разрешении; его размер больше оригинала из-за параметров кодирования или увеличения.',
      warnHeicLarger: 'Размер JPG больше исходного HEIC/HEIF из-за особенностей сжатия форматов.',
      warnAlreadyPng: 'Файл уже в формате PNG — исходный файл возвращён без перекодирования.',
      warnConvertLarger: 'Размер после конвертации больше исходного из-за особенностей выбранного формата.',
      warnTargetLargerFits: 'Результат больше оригинала, но укладывается в целевой размер.',
      warnTargetAlreadySmaller: 'Исходный файл уже не превышает целевой размер и возвращён без перекодирования.',
      warnResultLarger: 'Результат больше оригинала.',
      warnCompressionKeptOriginal: 'Уменьшить размер файла при выбранных настройках не удалось. Возвращён исходный файл без изменений, включая метаданные.',
      warnResultEqual: 'Размер результата равен оригиналу.',
      invalidTargetRange: 'Укажите целевой размер от 1 КиБ до 50 МиБ.',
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
        logoUnsupported: 'Поддерживаются JPG, PNG или WebP до 50 МиБ.',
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
    homeSeoTitle: 'IMAGE TOOLS — 15 Free Browser Photo Utilities',
    homeSeoDescription: 'Compress, crop, resize, convert JPG/PNG/WebP/AVIF/HEIC, strip EXIF/GPS metadata, add watermarks, build PDFs and collages — right in your browser.',
    ogImageAlt: 'IMAGE TOOLS — 15 free client-side photo tools running locally in your browser',
    confirmLanguageReset: 'Switching languages will clear the photo queue, settings and results. Original files on your device stay unchanged. Switch languages?',
    homeH1: 'Browser photo tools, zero uploads',
    homeSub: 'Free, no sign-up. Files stay on your device.',
    quickActionsAria: 'Frequent actions',
    chipCompress: 'Compress photo',
    chipCrop: 'Crop frame',
    chipTarget: 'Compress to target size',
    chipConvert: 'Convert format',
    catTabsAria: 'Tool categories',
    featuredTitle: 'Popular workflows',
    allTitle: 'All catalog tools',
    otherToolsCount: n => `More tools (${n})`,
    foundCount: n => `Found: ${n}`,
    emptySearch: 'No matching tools. Try another query (e.g., "HEIC", "PDF", "EXIF").',
    resetFilters: 'Reset filters',
    openWorkspace: 'Open tool →',
    privacyStrong: 'Photos stay in your browser and are never uploaded.',
    privacyBody: 'Photo tools work offline once your browser has saved the page and its components.',
    faqTitle: 'Frequently asked questions',
    homeFaq: [
      ['Are my photos uploaded to a server?', 'No. All 15 photo tools process images in your browser without uploading them to a server.'],
      ['Does it work offline?', 'Yes. Open the photo tool while online and let the page finish loading. Photo tools are available offline once the browser has saved the pages and components. If you clear the cache, open the tool again while online.'],
      ['What file limits apply?', 'Up to 50 MiB per file, up to 24 MP and 8192 px per side for input images, and up to 12 MP for output. Batch tools support up to 20 files (2–9 for Collage).'],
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
    howToTitle: 'How to use',
    relatedToolsTitle: 'Other tools',
    toolFaqTitle: 'Tool FAQ',
    categories: {
      all: 'All',
      optimize: 'Optimize',
      geometry: 'Size & Frame',
      convert: 'Convert',
      protect: 'PDF & Security',
      color: 'Color & Collage',
    },
    tools: {
      compress: {
        title: 'Compress Photos',
        heading: 'Compress photos',
        badge: 'JPG · PNG · WebP',
        formats: 'JPG · PNG · WebP',
        description: 'Shrink JPG, PNG, and WebP files with quality and width controls.',
        seoTitle: 'Compress JPG, PNG & WebP Photos Online Free · IMAGE TOOLS',
        seoDescription: 'Client-side compression for JPG, PNG, and WebP images. Tune quality or max width, compare before/after, and download up to 20 photos in one ZIP archive.',
        actionLabel: 'Compress photos',
        downloadLabel: 'Download result',
        note: 'Re-encoding JPEG and WebP at your chosen quality can reduce file size and remove metadata. If the file does not get smaller at the same dimensions, the original is returned unchanged.',
        steps: [
          'Drop or select between 1 and 20 JPG, PNG, or WebP files.',
          'Pick a quick preset ("For web", "For messenger") or tune JPEG/WebP quality and maximum width.',
          'Click "Compress photos", inspect the split comparison slider, and download individual files or one ZIP.',
        ],
        faq: [
          ['Does compression keep the original file format?', 'Yes. JPEG, PNG, and WebP remain in their original format with full alpha transparency preserved for PNG and WebP.'],
          ['Why is the quality slider hidden for PNG files?', 'PNG uses lossless compression. To reduce PNG file size substantially, cap max width or switch to WebP/JPG via Convert.'],
          ['Does capping max width change image detail?', 'Downscaling resamples pixels proportionally, which reduces file size far more sharply than lowering quality alone.'],
        ],
      },
      crop: {
        title: 'Crop Photos',
        heading: 'Crop photo',
        badge: '7 ratios',
        formats: '1:1 · 4:3 · 3:2 · 16:9 · 9:16 · 4:5 · Free',
        description: 'Crop manually or pick a preset aspect ratio.',
        seoTitle: 'Crop Photo Online by Aspect Ratio or Pixels · IMAGE TOOLS',
        seoDescription: 'Crop photos in your browser with draggable handles, keyboard nudging, 1:1 / 4:3 / 16:9 / 9:16 / 4:5 presets, exact pixel inputs, and JPG/PNG/WebP export.',
        actionLabel: 'Crop photo',
        downloadLabel: 'Download result',
        note: 'Cropping runs locally in your browser. Transparent areas fill with white when saving as JPG; export format follows your chosen setting.',
        steps: [
          'Open a JPG, PNG, or WebP image directly on the crop stage.',
          'Pick an aspect preset (1:1, 4:3, 16:9, 4:5, 9:16, or Free) and adjust the frame by pointer, arrow keys, or exact pixel inputs.',
          'Choose your output format (JPG, PNG, or WebP), click "Crop photo", and download the framed result.',
        ],
        faq: [
          ['Can I move the crop frame with the keyboard?', 'Yes. Focus the crop frame with Tab and nudge it with Arrow keys (hold Shift for 10 px steps), or type exact dimensions on the right.'],
          ['Which output formats are supported?', 'You can export as JPG (white fill for transparency), lossless PNG with alpha, or WebP with adjustable quality.'],
          ['Does cropping respect camera EXIF orientation?', 'Yes. Camera orientation is normalized before cropping so frame coordinates always match what you see.'],
        ],
      },
      resize: {
        title: 'Resize Photos',
        heading: 'Resize photos',
        badge: 'px · % · Presets',
        formats: 'px · % · Presets',
        description: 'Set the width and height in pixels or choose a percentage scale. In Pixels mode, you can turn off the aspect ratio lock.',
        seoTitle: 'Resize Images by Pixels, Percent or Presets · IMAGE TOOLS',
        seoDescription: 'Batch resize up to 20 JPG, PNG, or WebP images locally by exact pixels, percentage scale, or HD / Full HD / Square / Story presets.',
        actionLabel: 'Resize images',
        downloadLabel: 'Download result',
        note: 'The original format and transparency are preserved without cropping. If the dimensions stay the same and you leave the quality setting at its default, the tool returns the original file.',
        steps: [
          'Add 1 to 20 JPG, PNG, or WebP images to the queue.',
          'Choose exact pixel dimensions (with optional aspect lock), percentage scale, or a target bounding preset (HD, Full HD, Square, Portrait, Story).',
          'Check the computed output dimensions and run batch processing to download individually or as ZIP.',
        ],
        faq: [
          ['Do size presets crop my photo?', 'No. Presets act as maximum bounding dimensions so your original aspect ratio stays completely intact.'],
          ['Can I enter decimal percentages?', 'Yes. Any value from 1% to 1000% works cleanly, including decimals.'],
          ['Can I upscale a small image?', 'Yes, within the 12 MP output ceiling, though upscaling cannot invent new fine detail beyond original pixels.'],
        ],
      },
      convert: {
        title: 'Convert JPG, PNG, WebP & AVIF',
        heading: 'Convert JPG, PNG, WebP & AVIF',
        badge: '4 formats',
        formats: 'JPG ↔ PNG ↔ WebP ↔ AVIF',
        description: 'Change format and adjust quality. Transparency is preserved in supported formats.',
        seoTitle: 'Convert JPG, PNG, WebP and AVIF Online Free · IMAGE TOOLS',
        seoDescription: 'Batch convert up to 20 images between JPG, PNG, WebP, and AVIF locally in your browser with alpha transparency support and WebAssembly AVIF encoding.',
        actionLabel: 'Convert',
        downloadLabel: 'Download result',
        note: 'Transparency is preserved for PNG, WebP, and AVIF; JPG fills transparent pixels with white. AVIF uses a local WebAssembly codec.',
        steps: [
          'Drop or pick up to 20 JPG, PNG, WebP, or AVIF files (animated AVIF exports its first frame).',
          'Select the destination format and set encoding quality for lossy targets.',
          'Click "Convert" and save converted images one by one or together in a ZIP archive.',
        ],
        faq: [
          ['Does AVIF conversion work offline?', 'Open the converter while online so your browser can cache the page and the AVIF codec. If you clear the cache, load them again before going offline.'],
          ['What happens to transparency when converting to JPG?', 'JPG does not support an alpha channel, so transparent regions are cleanly filled with solid white.'],
          ['When should I prefer AVIF or WebP over JPG?', 'AVIF and WebP typically produce smaller files at similar visual fidelity and keep transparent backgrounds intact.'],
        ],
      },
      'compress-target': {
        title: 'Compress to Target Size',
        heading: 'Compress to target size',
        badge: 'KiB / MiB limit',
        formats: '100 KiB · 500 KiB · 2 MiB',
        description: 'Find the highest quality that fits your file-size limit.',
        seoTitle: 'Compress Images to a KiB or MiB Limit Online · IMAGE TOOLS',
        seoDescription: 'Optimize JPEG, WebP, and PNG files to fit a 50 KiB, 100 KiB, 200 KiB, 500 KiB or custom size limit without silent resolution changes.',
        actionLabel: 'Fit & compress',
        downloadLabel: 'Download result',
        note: 'Finds the highest quality under your byte limit. Resolution is never reduced without your permission.',
        steps: [
          'Upload up to 20 photos that need to meet a file size limit.',
          'Select a preset limit (500, 300, 200, 100 or 50 KiB) or enter your own limit in KiB or MiB.',
          'Click "Fit & compress". If the file is still too large at minimum quality, choose whether to allow proportional downscaling.',
        ],
        faq: [
          ['How are KiB and MiB calculated?', '1 KiB is 1,024 bytes and 1 MiB is 1,024 KiB. For a 100 KB limit (100,000 bytes), choose 97 KiB (99,328 bytes) or less.'],
          ['What if the target is unreachable at full resolution?', 'The tool never downscales silently — it asks for your explicit permission to resize and retry.'],
          ['Why is it harder to shrink large PNG photos to a small KiB target?', 'PNG compression is lossless, so high-megapixel PNG files typically require width downscaling or conversion to JPEG/WebP.'],
        ],
      },
      'heic-to-jpg': {
        title: 'HEIC to JPG',
        heading: 'HEIC to JPG',
        badge: 'iPhone → JPG',
        formats: 'iPhone photos → JPG',
        description: 'Convert iPhone and iPad HEIC/HEIF photos into universal JPG images.',
        seoTitle: 'Convert HEIC & HEIF to JPG Online Locally · IMAGE TOOLS',
        seoDescription: 'Decode and convert up to 20 iPhone HEIC/HEIF photos to JPG locally with WebAssembly (libheif-js). Preserves upright orientation with zero uploads.',
        actionLabel: 'Convert to JPG',
        downloadLabel: 'Download result',
        note: 'HEIC/HEIF decoding runs locally via WebAssembly (libheif-js, LGPL-3.0) and encodes to JPG at your chosen quality. Transparent regions fill with white.',
        steps: [
          'Select 1 to 20 .heic or .heif photos directly from your computer or phone.',
          'Wait for preview decoding and adjust the target JPG quality if desired.',
          'Click "Convert to JPG" to export individual files or download all converted shots in one ZIP.',
        ],
        faq: [
          ['Are portrait iPhone photos oriented correctly?', 'Yes. ISOBMFF irot/imir transforms are parsed and applied cleanly so portrait shots stay upright.'],
          ['Are my personal iPhone photos sent to any server?', 'Never. Decoding uses the open-source libheif WebAssembly decoder directly on your device.'],
          ['Can I convert an entire album batch at once?', 'Yes, batch conversion handles up to 20 HEIC/HEIF images per run with single-click ZIP download.'],
        ],
      },
      rotate: {
        title: 'Rotate & Flip Photos',
        heading: 'Rotate & flip photos',
        badge: '90° · 180° · 270°',
        formats: '0° · 90° · 180° · 270° · Flip',
        description: 'Fix upside-down shots or mirror images horizontally and vertically.',
        seoTitle: 'Rotate and Flip Photos Online 90°, 180°, 270° · IMAGE TOOLS',
        seoDescription: 'Rotate up to 20 JPG, PNG, or WebP photos by 90°, 180°, or 270° and flip horizontally or vertically locally with EXIF orientation normalization.',
        actionLabel: 'Rotate photos',
        downloadLabel: 'Download result',
        note: 'Rotation and flipping run locally while preserving format and transparency. At 0° with no flip, the original file is returned untouched; rotated outputs re-encode.',
        steps: [
          'Load up to 20 JPG, PNG, or WebP images into the workspace.',
          'Select a clockwise angle (90°, 180°, 270°, or 0°) and optional horizontal/vertical mirror flips.',
          'Verify the live preview orientation and click "Rotate photos" to save the transformed files.',
        ],
        faq: [
          ['Does it handle camera EXIF orientation properly?', 'Yes. EXIF orientation is normalized once before applying your rotation so images never get rotated twice.'],
          ['Is PNG/WebP transparency preserved?', 'Yes. Alpha channels stay intact across all right-angle rotations and mirror flips.'],
          ['Can I apply the same rotation to multiple photos?', 'Yes. Queue up to 20 files and export all rotated images together in one ZIP archive.'],
        ],
      },
      'photo-to-pdf': {
        title: 'Photo to PDF',
        heading: 'Photo to PDF',
        badge: 'Up to 20 pages',
        formats: 'A4 · Fit to photo · Margins',
        description: 'Combine multiple document photos or receipts into a single clean PDF file.',
        seoTitle: 'Convert photos to PDF online for free, no file uploads · IMAGE TOOLS',
        seoDescription: 'Merge 1 to 20 JPG, PNG, or WebP document photos into one multi-page PDF locally: A4 or photo-fit sizing, custom margins, orientation, and page ordering.',
        actionLabel: 'Create PDF',
        downloadLabel: 'Download PDF',
        note: 'PDF assembly runs locally in queue order. Image metadata is removed. Standard JPEGs keep their compressed data and orientation; color profiles are converted to sRGB when necessary, and transparency is preserved. Resolution is not reduced automatically.',
        steps: [
          'Upload up to 20 photos of documents or receipts and reorder pages by dragging tabs or using "Earlier / Later".',
          'Pick "A4" or "Fit to photo" page sizing, page orientation, and millimeter margins.',
          'Click "Create PDF" and download your combined document immediately.',
        ],
        faq: [
          ['How do I reorder PDF pages?', 'Drag queue items by the ⋮⋮ handle or use the "← Earlier" and "Later →" buttons below the preview.'],
          ['Are JPEG photos re-compressed when embedded?', 'Standard verified JPEGs are embedded without JPEG re-encoding, including mirrored and rotated photos. ICC/CMYK images and WebP are converted to sRGB pixels without another JPEG compression. If the estimated memory budget is exceeded, split the batch or resize the images.'],
          ['Does A4 mode crop edges of tall phone scans?', 'No. Images scale proportionally inside your chosen margin bounds so no document text is clipped.'],
        ],
      },
      watermark: {
        title: 'Photo Watermarks',
        heading: 'Add watermark to photos',
        badge: 'Text · Logo',
        formats: 'Text · Logo · Tiled · Angle',
        description: 'Add text, a logo, or a repeating grid to an image.',
        seoTitle: 'Add Text or PNG Logo Watermark to Photos Online · IMAGE TOOLS',
        seoDescription: 'Watermark up to 20 photos locally with custom text or transparent PNG logos: opacity, color, rotation angle, 9-point anchor, or tiled diagonal grid.',
        actionLabel: 'Apply watermark',
        downloadLabel: 'Download result',
        note: 'Watermarks are rendered locally with PNG/WebP transparency preserved; exporting composites pixels and re-encodes at your chosen quality.',
        steps: [
          'Load up to 20 product photos or portfolio shots in JPG, PNG, or WebP.',
          'Choose "Text" or "Logo" watermark, customize color, opacity, scale, angle, placement grid, or tiled pattern.',
          'Inspect the 1:1 live preview and click "Apply watermark" to export.',
        ],
        faq: [
          ['Can I use my own transparent PNG logo?', 'Yes. Switch the watermark type to "Logo" and select any local JPG, PNG, or WebP image.'],
          ['Does the live preview match the exported file?', 'Yes. Both live preview and final export share the exact same proportional renderer.'],
          ['Will one setting scale cleanly across photos of different resolutions?', 'Yes. Watermark dimensions scale proportionally against each photo size in the batch.'],
        ],
      },
      'remove-exif': {
        title: 'Remove EXIF & GPS Metadata',
        heading: 'Remove EXIF & GPS metadata',
        badge: 'EXIF · GPS · XMP',
        formats: 'EXIF · GPS · XMP · IPTC',
        description: 'Remove location, capture date, camera model, and hidden data. Photo quality is usually preserved.',
        seoTitle: 'Remove EXIF and GPS Metadata from Photos Online · IMAGE TOOLS',
        seoDescription: 'Remove EXIF tags, GPS coordinates, XMP, IPTC, and camera details from JPEG, PNG, and WebP in your browser. Metadata is usually removed without re-encoding; rotated photos may be re-encoded to preserve their orientation.',
        actionLabel: 'Strip metadata',
        downloadLabel: 'Download result',
        note: 'Metadata is usually removed without re-encoding. If a photo is rotated by an EXIF tag, the tool preserves its correct orientation and may re-encode the image.',
        steps: [
          'Select up to 20 JPG, PNG, or WebP images. The panel lists the metadata categories to remove and warns when preserving orientation requires re-encoding.',
          'Choose whether to keep or strip the embedded ICC color profile.',
          'Click "Strip metadata" and download cleaned images individually or in a ZIP archive.',
        ],
        faq: [
          ['Does removing metadata re-encode a photo?', 'If a photo is not rotated, metadata is removed directly from the file without re-encoding the image pixels.'],
          ['What happens to rotated photos?', 'The tool keeps the photo in the correct orientation. Re-encoding may be needed to do this.'],
          ['Should I keep the ICC color profile?', 'Keeping ICC preserves accurate colors for wide-gamut Display P3 or Adobe RGB images across browsers.'],
        ],
      },
      adjust: {
        title: 'Adjust Brightness, Contrast & Saturation',
        heading: 'Adjust brightness, contrast & saturation',
        badge: 'Light · Color',
        formats: 'Light · Contrast · Color',
        description: 'Adjust brightness, contrast, and saturation, then compare the photo before and after.',
        seoTitle: 'Photo Brightness, Contrast & Saturation Online · IMAGE TOOLS',
        seoDescription: 'Fine-tune brightness, contrast, and saturation on up to 20 images in your browser with live preview, split comparison, and Rec.709 pixel math.',
        actionLabel: 'Apply adjustments',
        downloadLabel: 'Download result',
        note: 'Preserves original format and PNG/WebP alpha. Zero adjustments return the untouched file; modified pixels re-encode cleanly.',
        steps: [
          'Open up to 20 JPG, PNG, or WebP photos.',
          'Fine-tune Brightness, Contrast, and Saturation sliders while watching the live canvas preview update.',
          'Run processing and verify tones with the interactive before/after split divider before downloading.',
        ],
        faq: [
          ['Are color adjustments consistent across browsers?', 'Yes. Deterministic Rec.709 pixel math runs inside a Web Worker instead of relying on browser-dependent Canvas CSS filters.'],
          ['How can I reset sliders back to neutral?', 'Click "Reset" in the Settings panel header to return all adjustments to 0 immediately.'],
          ['Is PNG or WebP transparency kept during color edits?', 'Yes. Alpha values remain completely untouched by the luminance/saturation matrix.'],
        ],
      },
      'color-picker': {
        "title": "Color picker",
        "heading": "Color picker",
        "description": "Pick a pixel from a photo and copy its HEX or RGB value with opacity information.",
        "badge": "HEX · RGB · α",
        "formats": "HEX · RGB · α",
        "seoTitle": "Color picker online · IMAGE TOOLS",
        "seoDescription": "Pick a pixel from a photo and copy its HEX or RGB value with opacity information.",
        "actionLabel": "Copy",
        "downloadLabel": "Copy",
        "note": "Zero means fully transparent. Hidden RGB is unavailable there. Semitransparent colours may round during decoding.",
        "steps": [
          "Choose a JPG, PNG or WebP.",
          "Zoom in and tap a point or use the arrow keys.",
          "Copy the desired value."
        ],
        "faq": [
          [
            "What does α mean?",
            "Zero means fully transparent. Hidden RGB is unavailable there. Semitransparent colours may round during decoding."
          ],
          [
            "Where is my file sent?",
            "Processing stays in your browser without uploading the photo."
          ]
        ]
      },
      'blur': {
        "title": "Blur and pixelate",
        "heading": "Blur and pixelate",
        "description": "Blur a selected area or add a mosaic with adjustable strength to your photo.",
        "badge": "PNG",
        "formats": "PNG",
        "seoTitle": "Blur and pixelate online · IMAGE TOOLS",
        "seoDescription": "Blur a selected area or add a mosaic with adjustable strength to your photo.",
        "actionLabel": "Download PNG",
        "downloadLabel": "Download PNG",
        "note": "Effects do not guarantee concealment. Crop out sensitive details instead. Export up to 12 MP.",
        "steps": [
          "Choose a JPG, PNG or WebP.",
          "Drag a rectangle or enter coordinates.",
          "Adjust the effect and save a PNG."
        ],
        "faq": [
          [
            "Can I hide sensitive information?",
            "Effects do not guarantee concealment. Crop out sensitive details instead. Export up to 12 MP."
          ],
          [
            "Where is my file sent?",
            "Processing stays in your browser without uploading the photo."
          ]
        ]
      },
      'favicon': {
        "title": "Favicon generator",
        "heading": "Favicon generator",
        "description": "Create website icons from a photo or logo: a multi-size ICO and six PNGs in one ZIP archive.",
        "badge": "ICO · PNG · ZIP",
        "formats": "ICO · PNG · ZIP",
        "seoTitle": "Favicon generator online · IMAGE TOOLS",
        "seoDescription": "Create website icons from a photo or logo: a multi-size ICO and six PNGs in one ZIP archive.",
        "actionLabel": "Download ZIP",
        "downloadLabel": "Download ZIP",
        "note": "PNG at 16, 32, 48, 180, 192 and 512 px. ICO contains the first three sizes. Aspect ratio is preserved with transparent padding.",
        "steps": [
          "Choose a JPG, PNG or WebP.",
          "Check the square preview.",
          "Download the icon archive."
        ],
        "faq": [
          [
            "Which sizes are included?",
            "PNG at 16, 32, 48, 180, 192 and 512 px. ICO contains the first three sizes. Aspect ratio is preserved with transparent padding."
          ],
          [
            "Where is my file sent?",
            "Processing stays in your browser without uploading the photo."
          ]
        ]
      },
      collage: {
        title: 'Photo Collage Maker',
        heading: 'Photo collage maker',
        badge: '2–9 photos',
        formats: 'Row · Column · Grid',
        description: 'Combine 2–9 photos into a horizontal row, vertical column, or grid with custom spacing and background.',
        seoTitle: 'Free Online Photo Collage Maker (2–9 Photos) · IMAGE TOOLS',
        seoDescription: 'Combine 2 to 9 JPG, PNG, or WebP photos locally into row, column, or grid collages with custom gaps, background color, and JPG/PNG/WebP export.',
        actionLabel: 'Create collage',
        downloadLabel: 'Download collage',
        note: 'Collages render locally in queue order (2 to 9 photos) without stretching proportions.',
        steps: [
          'Select 2 to 9 JPG, PNG, or WebP images and drag queue tabs into your desired sequence.',
          'Choose one of nine layouts, canvas proportions, borders, photo shapes and background. Adjust the zoom and position of individual photos.',
          'Review the live collage canvas, pick output format and quality, and click "Create collage".',
        ],
        faq: [
          ['How many photos can I combine into one collage?', 'From 2 to 9 JPG, PNG, or WebP images. Reorder them anytime by dragging or using the bar buttons.'],
          ['What is the difference between Contain and Cover?', 'Contain fits each full photo inside its cell without cropping, while Cover fills each cell edge-to-edge.'],
          ['Which export formats are supported for collages?', 'Export to JPG, PNG, or WebP at customizable encoding quality.'],
        ],
      },
    },
    units: { B: 'B', KB: 'KiB', MB: 'MiB', KiB: 'KiB', MiB: 'MiB', px: 'px', mm: 'mm' },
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
      upTo50Mb: ' · Up to 50 MiB per file',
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
      metricSizeIncrease: 'Size increase',
      metricResolution: 'Resolution',
      metricQualityFormat: 'Quality & format',
      metricProcessing: 'Processing',
      metricResizeSrc: 'Original size',
      metricResizeOut: 'New size',
      metricResizeSrcSize: 'Original file size',
      metricResizeOutSize: 'Output file size',
      metricResizeDelta: 'Scale change',
      metricCropOutDims: 'Final resolution',
      metricCropOutSize: 'Output file size',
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
      filesChecked: count => `Ready to process: ${count}.`,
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
      pngCompressNote: 'PNG uses lossless compression. To reduce file size further, cap max width or use Convert (WebP/JPG).',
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
      pdfReady: n => `PDF ready · ${n} ${n === 1 ? 'page' : 'pages'}`,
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
      warnResizeLarger: 'Saved at the requested resolution; file size is larger than the original due to encoding settings or upscaling.',
      warnHeicLarger: 'JPG output is larger than source HEIC/HEIF due to format compression differences.',
      warnAlreadyPng: 'Already a PNG file — original file returned untouched.',
      warnConvertLarger: 'Converted file is larger than original due to target format encoding.',
      warnTargetLargerFits: 'Output is larger than original, but within the requested target size.',
      warnTargetAlreadySmaller: 'Original file already fits under the target size and was returned untouched.',
      warnResultLarger: 'Output is larger than original.',
      warnCompressionKeptOriginal: 'The file could not be made smaller at the current settings. The original, including its metadata, is returned unchanged.',
      warnResultEqual: 'Output size equals original.',
      invalidTargetRange: 'Enter a target size between 1 KiB and 50 MiB.',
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
        logoUnsupported: 'Only JPG, PNG, or WebP up to 50 MiB are supported.',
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
