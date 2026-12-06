import { COLLAGE_MAX_FILES, COLLAGE_MIN_FILES, computeCollageLayout, collagePixelBudget, drawCollageBackground, drawCollageCell, traceCollageCell, type CollagePlan } from '../core/collage.ts';
import { COLLAGE_ASPECTS, COLLAGE_LAYOUTS, COLLAGE_SHAPES, DEFAULT_FRAME, normalizedCells, gestureFramePlacement, framePlacement, cellContains, type CollageAspect } from '../core/collage-geometry.ts';
import { collageLocale } from './collage-locale.ts';
import { orientedSize } from '../core/headers.ts';
import type { CollageFit, CollageFrame, CollageLayout, CollageOptions, CollageShape, CollageTexture, LocalPhoto, RasterMime } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const collageNote = getLocale('ru').tools.collage.note;

const bgPresets = ['#ffffff', '#f1f5f9', '#e2e8f0', '#0f172a', '#000000'] as const;

const gradientPresets = [['#11c5d9', '#5435d9'], ['#ff9a9e', '#fad0c4'], ['#a1c4fd', '#c2e9fb'], ['#f6d365', '#fda085'], ['#43cea2', '#185a9d']] as const;
const sections = ['format', 'layout', 'borders', 'background'] as const;
type Section = typeof sections[number];

function layoutIcon(layout: CollageLayout, count: number, share = 0.62) {
  return '<svg viewBox="0 0 64 48" aria-hidden="true" focusable="false">' +
    normalizedCells(layout, count, share).map(cell => cell.polygon
      ? '<polygon points="' + cell.polygon.map(p => (2 + (cell.x + cell.width / 2 + (p.x - cell.x - cell.width / 2) * 0.91) * 60) + ',' + (2 + (0.5 + (p.y - 0.5) * 0.91) * 44)).join(' ') + '" fill="currentColor" opacity=".65"/>'
      : '<rect x="' + (2 + cell.x * 60) + '" y="' + (2 + cell.y * 44) + '" width="' + Math.max(1, cell.width * 60 - 2) + '" height="' + Math.max(1, cell.height * 44 - 2) + '" rx="1.5" fill="currentColor" opacity=".65"/>'
    ).join('') + '</svg>';
}

export function collageFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const c = t.subtools.collage;
  const l = collageLocale(lang);
  const layoutLabels: Record<CollageLayout, string> = { grid: c.grid, horizontal: c.horizontal, vertical: c.vertical, 'hero-left': l.heroLeft, 'hero-right': l.heroRight, 'hero-top': l.heroTop, 'hero-bottom': l.heroBottom, diagonal: l.diagonal, 'diagonal-reverse': l.diagonalReverse };
  const slider = (id: string, label: string, min: number, max: number, value: number, suffix: string, step = 1) =>
    '<div class="u-field"><label class="u-row-between u-label" for="' + id + '">' + label + ' <output class="u-badge t-num" id="' + id + '-value" for="' + id + '">' + value + suffix + '</output></label><input id="' + id + '" type="range" min="' + min + '" max="' + max + '" value="' + value + '" step="' + step + '" class="range-input"></div>';
  return `
    <div class="u-collage-history"><button class="btn btn--ghost btn--sm" type="button" id="collage-undo" disabled>${l.undo}</button><button class="btn btn--ghost btn--sm" type="button" id="collage-redo" disabled>${l.redo}</button></div>
    <div class="u-field u-resize-preview-row"><span class="u-label">${c.expectedSize}</span><span class="t-num" id="collage-size-preview">—</span></div>
    <div class="u-collage-tabs" role="group" aria-label="${l.tabs}">
      ${sections.map(section => `<button type="button" class="u-chip ${section === 'layout' ? 'is-active' : ''}" data-collage-tab="${section}" aria-pressed="${section === 'layout'}" aria-controls="collage-panel-${section}">${l[section]}</button>`).join('')}
    </div>
    <div class="u-collage-fields" id="collage-panel-format" hidden>
      <span class="u-label" id="collage-aspect-label">${l.aspect}</span>
      <div class="u-collage-ratios" role="group" aria-labelledby="collage-aspect-label">
        ${COLLAGE_ASPECTS.map(ratio => `<button type="button" class="u-chip ${ratio === 'auto' ? 'is-active' : ''}" data-collage-aspect="${ratio}" aria-pressed="${ratio === 'auto'}">${ratio === 'auto' ? l.auto : ratio === 'custom' ? l.custom : ratio}</button>`).join('')}
      </div>
      <div class="u-collage-fields" id="collage-custom-ratio" hidden><div class="u-px-row">
        <label><span>${l.ratioWidth}</span><input class="input t-num" type="number" id="collage-ratio-w" min="1" max="100" step="1" value="4"></label>
        <label><span>${l.ratioHeight}</span><input class="input t-num" type="number" id="collage-ratio-h" min="1" max="100" step="1" value="5"></label>
      </div><p class="u-note">${l.ratioHint}</p><p class="u-note" id="collage-ratio-error" role="status" hidden>${l.invalidRatio}</p></div>
    </div>
    <div class="u-collage-fields" id="collage-panel-layout">
      <div class="u-collage-layouts" role="group" aria-label="${c.layoutAria}">
        ${COLLAGE_LAYOUTS.map(layout => `<button type="button" class="u-fmt-btn u-collage-layout ${layout === 'grid' ? 'is-active' : ''}" data-collage-layout="${layout}" aria-pressed="${layout === 'grid'}"><span class="u-collage-icon">${layoutIcon(layout, 3)}</span><span>${layoutLabels[layout]}</span></button>`).join('')}
      </div>
      <div id="collage-hero-wrap" hidden>${slider('collage-hero', l.heroShare, 35, 75, 62, '%')}<p class="u-note">${l.dividerHint}</p></div>
      <div class="u-field">
        <span class="u-label">${c.fitLabel}</span>
        <div class="u-fmt-grid u-fmt-grid--2" role="group" aria-label="${c.fitAria}">
          <button type="button" class="u-fmt-btn is-active" data-collage-fit="contain" aria-pressed="true">${c.contain}</button>
          <button type="button" class="u-fmt-btn" data-collage-fit="cover" aria-pressed="false">${c.cover}</button>
        </div>
      </div>
    </div>
    <div class="u-collage-fields" id="collage-panel-borders" hidden>
      ${slider('collage-gap', c.gapLabel, 0, 40, 12, ' ' + t.units.px)}
      <label class="u-field u-setting-check"><span>${l.autoPadding}</span><input type="checkbox" id="collage-auto-padding" checked></label>
      ${slider('collage-padding', l.padding, 0, 80, 12, ' ' + t.units.px)}
      <label class="u-field"><span class="u-label">${l.shape}</span><select class="input" id="collage-shape">${COLLAGE_SHAPES.map(shape => `<option value="${shape}">${l[shape]}</option>`).join('')}</select></label>
      <p class="u-note" id="collage-shape-hint" hidden>${l.shapeDiagonal}</p>
      ${slider('collage-radius', l.radius, 0, 80, 0, ' ' + t.units.px)}
    </div>
    <div class="u-collage-fields" id="collage-panel-background" hidden>
      <div class="u-fmt-grid u-fmt-grid--2" role="group" aria-label="${l.background}">
        ${(['solid', 'gradient', 'transparent', 'photo', 'texture'] as const).map(mode => `<button type="button" class="u-fmt-btn ${mode === 'solid' ? 'is-active' : ''}" data-collage-bg-mode="${mode}" aria-pressed="${mode === 'solid'}">${l[mode]}</button>`).join('')}
      </div>
      <div class="u-field" id="collage-solid-controls">
        <span class="u-label">${c.bgLabel}</span>
        <div class="u-wm-colors">
          ${bgPresets.map(hex => `<button type="button" class="u-wm-swatch ${hex === '#ffffff' ? 'is-active' : ''}" data-collage-bg="${hex}" aria-label="${c.colorNames[hex] ?? hex}" aria-pressed="${hex === '#ffffff'}" style="background:${hex}"></button>`).join('')}
        </div>
      </div>
      <label class="u-row-between u-label" id="collage-color-label"><span id="collage-color-title">${c.customBgLabel}</span><input id="collage-bg" type="color" value="#ffffff"></label>
      <div class="u-field" id="collage-gradient-controls" hidden>
        <div class="u-wm-colors" role="group" aria-label="${l.gradient}">
          ${gradientPresets.map(([a,b], i) => `<button type="button" class="u-wm-swatch" data-collage-gradient="${i}" aria-label="${l.gradient} ${i+1}" aria-pressed="false" style="background:linear-gradient(135deg,${a},${b})"></button>`).join('')}
        </div>
        <label class="u-row-between u-label">${l.gradientEnd}<input type="color" id="collage-gradient-end" value="#5435d9"></label>
        ${slider('collage-angle', l.gradientAngle, 0, 360, 45, '°')}
      </div>
      <div class="u-collage-fields" id="collage-texture-controls" hidden>
        <label class="u-field"><span class="u-label">${l.textureStyle}</span><select class="input" id="collage-texture"><option value="dots">${l.dots}</option><option value="grid">${l.gridTexture}</option><option value="stripes">${l.stripes}</option></select></label>
        <label class="u-row-between u-label">${l.textureColor}<input type="color" id="collage-texture-color" value="#cbd5e1"></label>
      </div>
      <label class="u-field" id="collage-photo-controls" hidden><span class="u-label">${l.backgroundPhoto}</span><select class="input" id="collage-bg-photo"></select></label>
      <p class="u-note" id="collage-transparent-hint" hidden>${l.pngNotice}</p>
    </div>
    <details class="u-details" id="collage-frame-settings">
      <summary class="u-label">${l.selected}</summary>
      <p class="u-note">${l.gesture}</p>
      ${slider('collage-zoom', l.zoom, 100, 400, 100, '%')}
      ${slider('collage-pan-x', l.panX, -100, 100, 0, '%')}
      ${slider('collage-pan-y', l.panY, -100, 100, 0, '%')}
      <div class="u-fmt-grid u-fmt-grid--2"><button type="button" class="btn btn--ghost btn--sm" id="collage-rotate">${l.rotate}</button><button type="button" class="btn btn--ghost btn--sm" id="collage-frame-reset">${l.resetFrame}</button></div>
    </details>
    <div class="u-field">
      <span class="u-label">${c.formatLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--3" role="group" aria-label="${c.formatAria}">
        <button type="button" class="u-fmt-btn is-active" data-collage-format="image/jpeg" aria-pressed="true">JPG</button>
        <button type="button" class="u-fmt-btn" data-collage-format="image/png" aria-pressed="false">PNG</button>
        <button type="button" class="u-fmt-btn" data-collage-format="image/webp" aria-pressed="false">WebP</button>
      </div>
    </div>
    <div class="u-field" id="collage-quality-wrap">
      <label class="u-row-between u-label" for="collage-quality">${c.qualityLabel} <output class="u-badge t-num" id="collage-quality-value" for="collage-quality">90%</output></label>
      <input id="collage-quality" type="range" min="15" max="100" step="1" value="90" class="range-input">
    </div>
    `;
}

export function collageBarMarkup(lang: Lang = 'ru') {
  const c = getLocale(lang).subtools.collage;
  const l = collageLocale(lang);
  return `
    <div class="u-crop-bar" id="collage-bar" hidden>
      <div class="u-crop-bar__left">
        <span class="t-num u-pdf-counter" id="collage-photo-status">${c.photoCounter(1, 1)}</span>
      </div>
      <div class="u-crop-bar__left">
        <button type="button" class="btn btn--ghost btn--sm" id="collage-move-prev">${c.movePrev}</button>
        <button type="button" class="btn btn--ghost btn--sm" id="collage-move-next">${c.moveNext}</button>
        <button type="button" class="btn btn--ghost btn--sm" id="collage-edit" hidden>${l.edit}</button>
      </div>
    </div>`;
}

interface ThumbEntry {
  bitmap?: ImageBitmap;
  failed?: boolean;
  loading?: boolean;
}

export function mountCollageControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  getPhotos: () => readonly LocalPhoto[],
  getIndex: () => number,
  onMove: (delta: -1 | 1) => void,
  onSelect: (index: number) => void,
  onChanged: () => void,
  lang: Lang = 'ru',
  onPreviewStatusChanged?: () => void,
) {
  const t = getLocale(lang);
  const c = t.subtools.collage;
  const l = collageLocale(lang);
  const input = (id: string) => required<HTMLInputElement>(id);
  const gapInput = input('collage-gap');
  const paddingInput = input('collage-padding');
  const radiusInput = input('collage-radius');
  const shapeSelect = required<HTMLSelectElement>('collage-shape');
  const autoPadding = input('collage-auto-padding');
  const ratioW = input('collage-ratio-w');
  const ratioH = input('collage-ratio-h');
  const backgroundSelect = required<HTMLSelectElement>('collage-bg-photo');
  const textureSelect = required<HTMLSelectElement>('collage-texture');
  const textureColor = input('collage-texture-color');
  const gradientEnd = input('collage-gradient-end');
  const gradientAngle = input('collage-angle');
  const heroInput = input('collage-hero');
  const zoomInput = input('collage-zoom');
  const panX = input('collage-pan-x');
  const panY = input('collage-pan-y');
  const edit = required<HTMLButtonElement>('collage-edit');
  const undo = required<HTMLButtonElement>('collage-undo');
  const redo = required<HTMLButtonElement>('collage-redo');
  const gapOut = required('collage-gap-value');
  const bgInput = required<HTMLInputElement>('collage-bg');
  const qualityWrap = required('collage-quality-wrap');
  const qualityInput = required<HTMLInputElement>('collage-quality');
  const qualityOut = required('collage-quality-value');
  const sizePreview = required('collage-size-preview');
  const collageBar = required('collage-bar');
  const photoStatus = required('collage-photo-status');
  const movePrev = required<HTMLButtonElement>('collage-move-prev');
  const moveNext = required<HTMLButtonElement>('collage-move-next');

  const liveCanvas = document.createElement('canvas');
  liveCanvas.id = 'collage-preview-canvas';
  liveCanvas.className = 'u-collage-canvas';
  liveCanvas.setAttribute('role', 'img');
  liveCanvas.setAttribute('aria-label', c.previewAria);
  liveCanvas.hidden = true;

  const resultWrap = document.createElement('div');
  resultWrap.id = 'collage-result-wrap';
  resultWrap.className = 'u-collage-result';
  resultWrap.hidden = true;

  preview.append(liveCanvas, resultWrap);
  preview.classList.add('u-collage-stage');

  let layout: CollageLayout = 'grid';
  let fit: CollageFit = 'contain';
  let targetFormat: RasterMime = 'image/jpeg';
  let disposed = false;
  let hasResult = false;
  let lockedUi = false;
  let aspect: CollageAspect = 'auto';
  let section: Section = 'layout';
  let backgroundMode: NonNullable<CollageOptions['backgroundMode']> = 'solid';
  let backgroundPhoto: LocalPhoto | undefined;
  let backgroundChoices: readonly LocalPhoto[] = [];
  let livePlan: CollagePlan | undefined;
  const frames = new Map<LocalPhoto, CollageFrame>();
  const selectedPhoto = () => getPhotos()[getIndex()];
  const frameFor = (photo?: LocalPhoto): CollageFrame => photo ? frames.get(photo) ?? { ...DEFAULT_FRAME } : { ...DEFAULT_FRAME };
  const thumbs = new Map<LocalPhoto, ThumbEntry>();
  let thumbDecoding = false;
  const historyInputs = [shapeSelect, textureSelect, textureColor, gapInput, paddingInput, radiusInput, ratioW, ratioH, gradientEnd, gradientAngle, heroInput, bgInput, qualityInput];
  type Settings = { layout: CollageLayout; fit: CollageFit; targetFormat: RasterMime; aspect: CollageAspect; backgroundMode: NonNullable<CollageOptions['backgroundMode']>; autoPadding: boolean; backgroundPhotoIndex: number; values: string[]; frames: CollageFrame[] };
  const past: string[] = [];
  const future: string[] = [];
  let historyPhotos: readonly LocalPhoto[] = [];
  let historyCurrent = '';

  function snapshot() {
    const settings: Settings = { layout, fit, targetFormat, aspect, backgroundMode, autoPadding: autoPadding.checked,
      backgroundPhotoIndex: backgroundPhoto ? getPhotos().indexOf(backgroundPhoto) : -1,
      values: historyInputs.map(el => el.value), frames: getPhotos().map(photo => ({ ...frameFor(photo) })) };
    return JSON.stringify(settings);
  }
  function syncHistory() {
    const photos = getPhotos();
    if (!historyCurrent || !photos.length || !historyPhotos.length) {
      past.length = future.length = 0;
      historyPhotos = [...photos];
      historyCurrent = snapshot();
    } else if (photos.length !== historyPhotos.length || photos.some((photo, i) => photo !== historyPhotos[i])) {
      // Preserve settings history for surviving photos without retaining removed Files.
      // File-list edits themselves are deliberately not undoable.
      const previous = historyPhotos;
      const remap = (value: string) => {
        const state = JSON.parse(value) as Settings;
        const oldBackground = previous[state.backgroundPhotoIndex];
        state.backgroundPhotoIndex = Math.max(0, photos.indexOf(oldBackground));
        state.frames = photos.map(photo => state.frames[previous.indexOf(photo)] ?? { ...DEFAULT_FRAME });
        return JSON.stringify(state);
      };
      for (const stack of [past, future]) {
        for (let i = 0; i < stack.length; i++) stack[i] = remap(stack[i]);
      }
      historyPhotos = [...photos];
      historyCurrent = snapshot();
    }
    undo.disabled = lockedUi || !past.length;
    redo.disabled = lockedUi || !future.length;
  }
  function recordHistory() {
    syncHistory();
    const next = snapshot();
    if (next !== historyCurrent) {
      past.push(historyCurrent);
      if (past.length > 30) past.shift();
      historyCurrent = next;
      future.length = 0;
    }
    syncHistory();
  }
  function commitSettings() { recordHistory(); onChanged(); }
  function restoreSettings(value: string) {
    const settings = JSON.parse(value) as Settings;
    ({ layout, fit, targetFormat, aspect, backgroundMode } = settings);
    autoPadding.checked = settings.autoPadding;
    backgroundPhoto = getPhotos()[settings.backgroundPhotoIndex];
    historyInputs.forEach((el, i) => { el.value = settings.values[i]; });
    frames.clear();
    getPhotos().forEach((photo, i) => frames.set(photo, settings.frames[i] ?? { ...DEFAULT_FRAME }));
    historyCurrent = value;
    syncUi();
    onChanged();
  }
  undo.addEventListener('click', () => {
    if (lockedUi) return;
    recordHistory();
    const value = past.pop();
    if (value) { future.push(historyCurrent); restoreSettings(value); }
  });
  redo.addEventListener('click', () => {
    if (lockedUi) return;
    const value = future.pop();
    if (value) { past.push(historyCurrent); restoreSettings(value); }
  });

  function releaseThumb(photo: LocalPhoto) {
    const entry = thumbs.get(photo);
    entry?.bitmap?.close();
    thumbs.delete(photo);
    frames.delete(photo);
  }

  function clearThumbs() {
    thumbs.forEach(entry => entry.bitmap?.close());
    thumbs.clear();
    frames.clear();
    backgroundPhoto = undefined;
  }

  function ensureThumb(photo: LocalPhoto) {
    if (thumbs.has(photo) || !photo.header || typeof createImageBitmap !== 'function') return;
    // Only one source decode at a time: resize hints do not guarantee low peak
    // memory on every browser. Draw completion advances the queue.
    if (thumbDecoding) return;
    thumbDecoding = true;
    const entry: ThumbEntry = { loading: true };
    thumbs.set(photo, entry);
    const src = orientedSize(photo.header);
    const maxThumb = 480;
    const scale = Math.min(1, maxThumb / Math.max(src.width, src.height));
    const rw = Math.max(1, Math.round(src.width * scale));
    const rh = Math.max(1, Math.round(src.height * scale));
    void createImageBitmap(photo.original.slice(0, photo.original.size, photo.mime), {
      imageOrientation: 'from-image',
      ...(scale < 1 ? { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'medium' as const } : {}),
    }).then(bitmap => {
      if (disposed || thumbs.get(photo) !== entry) {
        bitmap.close();
        return;
      }
      entry.bitmap = bitmap;
      entry.loading = false;
    }, () => {
      entry.failed = true;
      entry.loading = false;
    }).finally(() => {
      thumbDecoding = false;
      if (!disposed) {
        drawLivePreview();
        if (entry.failed && thumbs.get(photo) === entry) onPreviewStatusChanged?.();
      }
    });
  }

  function customRatio() {
    const ratio = Number(ratioW.value) / Number(ratioH.value);
    return ratioW.value && ratioH.value && ratioW.checkValidity() && ratioH.checkValidity() && ratio >= 0.2 && ratio <= 5 ? ratio : NaN;
  }
  function hasInvalidRatio() { return aspect === 'custom' && !Number.isFinite(customRatio()); }
  function readOptions(): CollageOptions {
    const ratio = aspect === 'auto' ? undefined : aspect === 'custom'
      ? customRatio()
      : Number(aspect.split(':')[0]) / Number(aspect.split(':')[1]);
    return {
      layout,
      gap: Number(gapInput.value),
      padding: autoPadding.checked ? undefined : Number(paddingInput.value),
      radius: Number(radiusInput.value),
      shape: layout.startsWith('diagonal') ? 'rectangle' : shapeSelect.value as CollageShape,
      aspectRatio: ratio,
      heroShare: Number(heroInput.value) / 100,
      background: bgInput.value,
      backgroundMode,
      texture: textureSelect.value as CollageTexture,
      textureColor: textureColor.value,
      backgroundPhotoIndex: backgroundMode === 'photo' ? Math.max(0, backgroundPhoto ? getPhotos().indexOf(backgroundPhoto) : 0) : undefined,
      gradientEnd: gradientEnd.value,
      gradientAngle: Number(gradientAngle.value),
      frames: getPhotos().map(photo => ({ ...frameFor(photo) })),
      fit,
      targetFormat,
      quality: Number(qualityInput.value),
    };
  }

  function previewPlan(sources: readonly { width: number; height: number }[]) {
    // Worker runtime failures can still trigger the existing DOM fallback;
    // otherwise the editor and export use the same source-aware budget.
    const fallback = typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function';
    return computeCollageLayout(sources, readOptions(), collagePixelBudget(sources, fallback));
  }

  function describeOutput() {
    const photos = getPhotos();
    const fmt = targetFormat === 'image/jpeg' ? 'JPG' : targetFormat === 'image/png' ? 'PNG' : 'WebP';
    const qual = targetFormat === 'image/png' ? t.comp.lossless : `${qualityInput.value}%`;
    const sources = photos.map(p => p.header ? orientedSize(p.header) : undefined).filter((s): s is { width: number; height: number } => Boolean(s));
    if (sources.length >= COLLAGE_MIN_FILES && sources.length <= COLLAGE_MAX_FILES) {
      try {
        const plan = previewPlan(sources);
        return `${plan.canvasWidth} × ${plan.canvasHeight} ${t.units.px} · ${fmt} (${qual})`;
      } catch { /* Fallback to format description. */ }
    }
    return `${fmt} (${qual})`;
  }

  function drawLivePreview() {
    const photos = getPhotos();
    if (hasResult || !photos.length || preview.hidden) {
      livePlan = undefined;
      liveCanvas.hidden = true;
      return;
    }
    const sources = photos.map(p => p.header ? orientedSize(p.header) : undefined);
    if (sources.some(s => !s)) {
      liveCanvas.hidden = true;
      return;
    }
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    if (!w || !h) return;

    let plan;
    try {
      plan = previewPlan(sources as { width: number; height: number }[]);
    } catch {
      livePlan = undefined;
      liveCanvas.hidden = true;
      return;
    }

    livePlan = plan;
    const options = readOptions();
    if (w <= 8 || h <= 8) { liveCanvas.hidden = true; return; }
    const pad = w > 40 && h > 40 ? 12 : 4;
    const scale = Math.min((w - pad * 2) / plan.canvasWidth, (h - pad * 2) / plan.canvasHeight);
    const dispW = Math.max(1, Math.round(plan.canvasWidth * scale));
    const dispH = Math.max(1, Math.round(plan.canvasHeight * scale));
    liveCanvas.hidden = false;
    liveCanvas.style.left = `${Math.round((w - dispW) / 2)}px`;
    liveCanvas.style.top = `${Math.round((h - dispH) / 2)}px`;
    liveCanvas.style.width = `${dispW}px`;
    liveCanvas.style.height = `${dispH}px`;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    liveCanvas.width = Math.max(1, Math.round(dispW * dpr));
    liveCanvas.height = Math.max(1, Math.round(dispH * dpr));
    const ctx = liveCanvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(liveCanvas.width / plan.canvasWidth, 0, 0, liveCanvas.height / plan.canvasHeight, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    const bgPhoto = options.backgroundMode === 'photo' ? photos[options.backgroundPhotoIndex ?? 0] : undefined;
    if (bgPhoto) ensureThumb(bgPhoto);
    drawCollageBackground(ctx, plan.canvasWidth, plan.canvasHeight, options, bgPhoto ? thumbs.get(bgPhoto)?.bitmap : undefined);

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      const cell = plan.cells[i];
      ensureThumb(photo);
      const entry = thumbs.get(photo);
      if (entry?.bitmap) {
        drawCollageCell(ctx, entry.bitmap, entry.bitmap.width, entry.bitmap.height, cell, fit, frameFor(photo), (options.radius ?? 0) * (plan.styleScale ?? 1));
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        traceCollageCell(ctx, cell, (options.radius ?? 0) * (plan.styleScale ?? 1));
        ctx.fill();
      }
    }
    if (!lockedUi) {
      // Preview-only selection and divider handles. Neither is included in exports.
      const selectedCell = plan.cells[getIndex()];
      const unit = plan.canvasWidth / dispW;
      const accent = getComputedStyle(preview).getPropertyValue('--accent').trim() || '#2563eb';
      if (selectedCell) {
        ctx.save();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 * unit;
        if (selectedCell.polygon || selectedCell.shape === 'ellipse') {
          traceCollageCell(ctx, selectedCell, (options.radius ?? 0) * (plan.styleScale ?? 1)); ctx.stroke();
          ctx.strokeStyle = accent; ctx.lineWidth = 1.5 * unit; ctx.stroke();
        } else {
          ctx.strokeRect(selectedCell.x + unit, selectedCell.y + unit, Math.max(0, selectedCell.width - 2 * unit), Math.max(0, selectedCell.height - 2 * unit));
          ctx.strokeStyle = accent; ctx.lineWidth = 1.5 * unit;
          ctx.strokeRect(selectedCell.x + unit, selectedCell.y + unit, Math.max(0, selectedCell.width - 2 * unit), Math.max(0, selectedCell.height - 2 * unit));
        }
        ctx.restore();
      }
      const divider = featuredDivider(plan);
      if (divider) {
        const x = divider.vertical ? divider.position : plan.canvasWidth / 2;
        const y = divider.vertical ? plan.canvasHeight / 2 : divider.position;
        ctx.save(); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = accent; ctx.lineWidth = 2 * unit;
        ctx.beginPath(); ctx.arc(x, y, 7 * unit, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
  }

  function setResultImage(image: HTMLImageElement | undefined) {
    resultWrap.replaceChildren();
    hasResult = Boolean(image);
    resultWrap.hidden = !image;
    edit.hidden = !image;
    if (image) {
      image.className = 'u-split__img';
      resultWrap.append(image);
      liveCanvas.hidden = true;
    } else {
      drawLivePreview();
    }
  }

  function syncFrameControls() {
    const frame = frameFor(selectedPhoto());
    zoomInput.value = String(Math.round(frame.zoom * 100));
    panX.value = String(Math.round(frame.x * 100));
    panY.value = String(Math.round(frame.y * 100));
    for (const control of [zoomInput, panX, panY]) {
      required(control.id + '-value').textContent = control.value + '%';
      control.disabled = lockedUi || !selectedPhoto();
    }
    const photo = selectedPhoto();
    const sources = getPhotos().map(p => p.header ? orientedSize(p.header) : undefined);
    if (!lockedUi && photo?.header && sources.every(s => s !== undefined)) {
      try {
        const cell = previewPlan(sources as {width:number;height:number}[]).cells[getIndex()];
        if (cell) {
          const source = orientedSize(photo.header);
          const placement = framePlacement(cell, source.width, source.height, fit, frame);
          panX.disabled = placement.overflowX < 0.01;
          panY.disabled = placement.overflowY < 0.01;
        }
      } catch { panX.disabled = panY.disabled = true; }
    }
    required<HTMLButtonElement>('collage-rotate').disabled = lockedUi || !selectedPhoto();
    required<HTMLButtonElement>('collage-frame-reset').disabled = lockedUi || !selectedPhoto();
  }

  function syncSections() {
    for (const tab of panel.querySelectorAll<HTMLButtonElement>('[data-collage-tab]')) {
      const active = tab.dataset.collageTab === section;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    sections.forEach(key => { required('collage-panel-' + key).hidden = key !== section; });
  }

  function syncUi(locked = lockedUi) {
    lockedUi = locked;
    syncSections();
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-collage-aspect]')) {
      const active = button.dataset.collageAspect === aspect;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    required('collage-custom-ratio').hidden = aspect !== 'custom';
    const invalidRatio = hasInvalidRatio();
    required('collage-ratio-error').hidden = !invalidRatio;
    for (const el of [ratioW, ratioH]) { if (invalidRatio) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }
    required('collage-hero-wrap').hidden = !layout.startsWith('hero-');
    if (autoPadding.checked) paddingInput.value = gapInput.value;
    paddingInput.disabled = locked || autoPadding.checked;
    shapeSelect.disabled = locked || layout.startsWith('diagonal');
    required('collage-shape-hint').hidden = !layout.startsWith('diagonal');
    radiusInput.disabled = locked || !layout.startsWith('diagonal') && shapeSelect.value === 'ellipse';
    for (const el of [paddingInput, radiusInput]) required(el.id + '-value').textContent = el.value + ' ' + t.units.px;
    required('collage-hero-value').textContent = heroInput.value + '%';
    required('collage-angle-value').textContent = gradientAngle.value + '°';
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-collage-bg-mode]')) {
      const active = button.dataset.collageBgMode === backgroundMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    required('collage-solid-controls').hidden = backgroundMode !== 'solid';
    required('collage-gradient-controls').hidden = backgroundMode !== 'gradient';
    required('collage-color-label').hidden = backgroundMode === 'transparent' || backgroundMode === 'photo';
    required('collage-photo-controls').hidden = backgroundMode !== 'photo';
    required('collage-texture-controls').hidden = backgroundMode !== 'texture';
    textureSelect.disabled = textureColor.disabled = locked;
    const choices = getPhotos();
    if (choices.length !== backgroundChoices.length || choices.some((photo, i) => photo !== backgroundChoices[i])) {
      backgroundChoices = [...choices];
      backgroundSelect.replaceChildren(...choices.map((photo, i) => new Option(`${i + 1}. ${photo.original.name}`, String(i))));
    }
    if (!backgroundPhoto || !choices.includes(backgroundPhoto)) backgroundPhoto = choices[0];
    backgroundSelect.value = backgroundPhoto ? String(choices.indexOf(backgroundPhoto)) : '';
    backgroundSelect.disabled = locked || !choices.length;
    required('collage-color-title').textContent = backgroundMode === 'gradient' ? l.gradientStart : c.customBgLabel;
    required('collage-transparent-hint').hidden = backgroundMode !== 'transparent';
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-gradient]').forEach(button => {
      const preset = gradientPresets[Number(button.dataset.collageGradient)];
      const active = preset?.[0] === bgInput.value && preset?.[1] === gradientEnd.value;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('is-active', active);
    });
    syncFrameControls();
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-layout]').forEach(button => {
      const active = button.dataset.collageLayout === layout;
      const thumb = button.querySelector('.u-collage-icon');
      const count = Math.max(2, getPhotos().length || 3);
      const key = count + ':' + heroInput.value;
      if (thumb && button.dataset.thumbKey !== key) {
        thumb.innerHTML = layoutIcon(button.dataset.collageLayout as CollageLayout, count, Number(heroInput.value) / 100);
        button.dataset.thumbKey = key;
      }
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-fit]').forEach(button => {
      const active = button.dataset.collageFit === fit;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-format]').forEach(button => {
      const active = button.dataset.collageFormat === targetFormat;
      button.disabled = locked || (backgroundMode === 'transparent' && button.dataset.collageFormat === 'image/jpeg');
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-bg]').forEach(button => {
      const active = button.dataset.collageBg?.toLowerCase() === bgInput.value.toLowerCase();
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    gapOut.textContent = `${gapInput.value} ${t.units.px}`;
    qualityWrap.hidden = targetFormat === 'image/png';
    qualityOut.textContent = qualityInput.value + '%';

    const photos = getPhotos();
    const count = photos.length;
    const index = getIndex();
    collageBar.hidden = count === 0;
    photoStatus.textContent = count ? c.photoCounter(index + 1, count) : '';
    movePrev.disabled = locked || index <= 0;
    moveNext.disabled = locked || index >= count - 1;

    const sources = photos.map(p => p.header ? orientedSize(p.header) : undefined).filter((s): s is { width: number; height: number } => Boolean(s));
    if (invalidRatio) {
      sizePreview.textContent = l.invalidRatio;
    } else if (sources.length >= COLLAGE_MIN_FILES && sources.length <= COLLAGE_MAX_FILES) {
      try {
        const plan = previewPlan(sources);
        sizePreview.textContent = `${plan.canvasWidth} × ${plan.canvasHeight} ${t.units.px}`;
      } catch {
        sizePreview.textContent = c.limitExceeded;
      }
    } else {
      sizePreview.textContent = count === 1 ? c.addMoreHint : '—';
    }
    syncHistory();
    drawLivePreview();
  }

  panel.addEventListener('click', event => {
    const element = event.target as Element;
    const tab = element.closest<HTMLButtonElement>('[data-collage-tab]');
    if (tab?.dataset.collageTab) { section = tab.dataset.collageTab as Section; syncSections(); return; }
    const ratio = element.closest<HTMLButtonElement>('[data-collage-aspect]');
    if (ratio?.dataset.collageAspect) { aspect = ratio.dataset.collageAspect as CollageAspect; syncUi(); commitSettings(); return; }
    const bgMode = element.closest<HTMLButtonElement>('[data-collage-bg-mode]');
    if (bgMode?.dataset.collageBgMode) {
      backgroundMode = bgMode.dataset.collageBgMode as typeof backgroundMode;
      if (backgroundMode === 'transparent' && targetFormat === 'image/jpeg') targetFormat = 'image/png';
      syncUi(); commitSettings(); return;
    }
    const gradient = element.closest<HTMLButtonElement>('[data-collage-gradient]');
    if (gradient) {
      const preset = gradientPresets[Number(gradient.dataset.collageGradient)];
      if (preset) { bgInput.value = preset[0]; gradientEnd.value = preset[1]; syncUi(); commitSettings(); }
      return;
    }
    const layoutBtn = element.closest<HTMLButtonElement>('[data-collage-layout]');
    if (layoutBtn?.dataset.collageLayout) {
      layout = layoutBtn.dataset.collageLayout as CollageLayout;
      syncUi();
      commitSettings();
      return;
    }
    const fitBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-fit]');
    if (fitBtn?.dataset.collageFit) {
      fit = fitBtn.dataset.collageFit as CollageFit;
      syncUi();
      commitSettings();
      return;
    }
    const bgBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-bg]');
    if (bgBtn?.dataset.collageBg) {
      bgInput.value = bgBtn.dataset.collageBg;
      syncUi();
      commitSettings();
      return;
    }
    const fmtBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-format]');
    if (fmtBtn?.dataset.collageFormat) {
      targetFormat = fmtBtn.dataset.collageFormat as RasterMime;
      syncUi();
      commitSettings();
    }
  });

  backgroundSelect.addEventListener('change', () => {
    backgroundPhoto = getPhotos()[Number(backgroundSelect.value)];
    syncUi(); commitSettings();
  });

  shapeSelect.addEventListener('change', () => { syncUi(); commitSettings(); });
  textureSelect.addEventListener('change', () => { syncUi(); commitSettings(); });
  for (const el of [textureColor, gapInput, bgInput, qualityInput, paddingInput, radiusInput, autoPadding, ratioW, ratioH, gradientEnd, gradientAngle, heroInput]) {
    el.addEventListener('input', () => {
      syncUi();
      onChanged();
    });
    el.addEventListener('change', recordHistory);
  }

  function changeFrame(update: Partial<CollageFrame>, commit = true) {
    const photo = selectedPhoto();
    if (lockedUi || !photo) return;
    frames.set(photo, { ...frameFor(photo), ...update });
    syncFrameControls();
    if (commit) onChanged();
    else drawLivePreview();
  }
  zoomInput.addEventListener('input', () => changeFrame({ zoom: Number(zoomInput.value) / 100 }));
  panX.addEventListener('input', () => changeFrame({ x: Number(panX.value) / 100 }));
  panY.addEventListener('input', () => changeFrame({ y: Number(panY.value) / 100 }));
  for (const el of [zoomInput, panX, panY]) el.addEventListener('change', recordHistory);
  required('collage-rotate').addEventListener('click', () => { changeFrame({ rotation: ((frameFor(selectedPhoto()).rotation + 90) % 360) as CollageFrame['rotation'], x: 0, y: 0 }); recordHistory(); });
  required('collage-frame-reset').addEventListener('click', () => { changeFrame({ ...DEFAULT_FRAME }); recordHistory(); });
  edit.addEventListener('click', onChanged);

  // The canvas is a visual shortcut; the queue and sliders remain fully keyboard usable.
  const pointers = new Map<number, { x: number; y: number }>();
  let gesturePhoto: LocalPhoto | undefined;
  let gestureFrame: CollageFrame | undefined;
  let origin: { x: number; y: number; distance: number } | undefined;
  let gestureChanged = false;
  let dividerPointer: number | undefined;
  function featuredDivider(plan: CollagePlan) {
    if (!layout.startsWith('hero-') || plan.cells.length < 2) return;
    const [main, other] = plan.cells;
    const vertical = layout === 'hero-left' || layout === 'hero-right';
    const reverse = layout === 'hero-right' || layout === 'hero-bottom';
    const position = vertical ? (reverse ? (main.x + other.x + other.width) / 2 : (main.x + main.width + other.x) / 2)
      : (reverse ? (main.y + other.y + other.height) / 2 : (main.y + main.height + other.y) / 2);
    return { vertical, reverse, position };
  }
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  function pointerPosition(event: PointerEvent) {
    const rect = liveCanvas.getBoundingClientRect();
    if (!livePlan || !rect.width || !rect.height) return;
    return { x: (event.clientX - rect.left) * livePlan.canvasWidth / rect.width, y: (event.clientY - rect.top) * livePlan.canvasHeight / rect.height };
  }
  function pointerCenter() {
    const [a, b] = [...pointers.values()];
    return !a ? undefined : b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) } : { ...a, distance: 0 };
  }
  liveCanvas.addEventListener('pointerdown', event => {
    if (lockedUi || hasResult || event.button !== 0 || pointers.size >= 2 || dividerPointer !== undefined || !livePlan) return;
    const pos = pointerPosition(event);
    if (!pos) return;
    if (!pointers.size) {
      const divider = featuredDivider(livePlan);
      const rect = liveCanvas.getBoundingClientRect();
      if (divider) {
        const axis = divider.vertical ? pos.x : pos.y;
        const size = divider.vertical ? livePlan.canvasWidth : livePlan.canvasHeight;
        const screenSize = divider.vertical ? rect.width : rect.height;
        if (Math.abs(axis - divider.position) * screenSize / size <= 10) {
          dividerPointer = event.pointerId;
          gestureChanged = false;
          event.preventDefault();
          try { liveCanvas.setPointerCapture(event.pointerId); } catch { /* Synthetic event. */ }
          return;
        }
      }
      const index = livePlan.cells.findIndex(cell => cellContains(cell, pos));
      if (index < 0) return;
      onSelect(index);
      gesturePhoto = getPhotos()[index];
      gestureChanged = false;
    }
    if (!gesturePhoto) return;
    pointers.set(event.pointerId, pos);
    gestureFrame = frameFor(gesturePhoto);
    origin = pointerCenter();
    event.preventDefault();
    try { liveCanvas.setPointerCapture(event.pointerId); } catch { /* Synthetic events may not capture. */ }
  });
  liveCanvas.addEventListener('pointermove', event => {
    if (dividerPointer === event.pointerId && livePlan && !lockedUi) {
      const divider = featuredDivider(livePlan);
      const pos = pointerPosition(event);
      if (!divider || !pos) return;
      const padding = Number(autoPadding.checked ? gapInput.value : paddingInput.value) * (livePlan.styleScale ?? 1);
      const dimension = divider.vertical ? livePlan.canvasWidth : livePlan.canvasHeight;
      const offset = (divider.vertical ? pos.x : pos.y) - padding;
      const fraction = offset / Math.max(1, dimension - 2 * padding);
      heroInput.value = String(Math.round(clamp((divider.reverse ? 1 - fraction : fraction) * 100, 35, 75)));
      gestureChanged = true;
      syncUi();
      return;
    }
    if (!pointers.has(event.pointerId) || !gesturePhoto || !gestureFrame || !origin || lockedUi || !livePlan) return;
    const pos = pointerPosition(event);
    if (!pos) return;
    pointers.set(event.pointerId, pos);
    const center = pointerCenter();
    const cell = livePlan.cells[getPhotos().indexOf(gesturePhoto)];
    if (!center || !cell || !gesturePhoto.header) return;
    const source = orientedSize(gesturePhoto.header);
    frames.set(gesturePhoto, gestureFramePlacement(cell, source.width, source.height, fit, gestureFrame, origin, center, origin.distance > 0 ? center.distance / origin.distance : 1));
    gestureChanged = true;
    syncFrameControls();
    drawLivePreview();
  });
  function endPointer(event: PointerEvent) {
    if (dividerPointer === event.pointerId) {
      dividerPointer = undefined;
      if (gestureChanged) commitSettings();
      gestureChanged = false;
      return;
    }
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size && gesturePhoto) {
      origin = pointerCenter();
      gestureFrame = frameFor(gesturePhoto);
      return;
    }
    gesturePhoto = undefined;
    gestureFrame = undefined;
    origin = undefined;
    if (gestureChanged) commitSettings();
    gestureChanged = false;
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) liveCanvas.addEventListener(event, endPointer);

  movePrev.addEventListener('click', () => onMove(-1));
  moveNext.addEventListener('click', () => onMove(1));

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => drawLivePreview())
    : undefined;
  observer?.observe(preview);

  syncUi();

  return {
    readOptions,
    hasInvalidRatio,
    invalidRatioMessage: () => l.invalidRatio,
    isPreviewUnavailable: (photo: LocalPhoto) => Boolean(thumbs.get(photo)?.failed),
    syncUi,
    syncPreview: drawLivePreview,
    setResultImage,
    describeOutput,
    forgetPhoto: releaseThumb,
    clearThumbs,
    reset() {
      layout = 'grid';
      fit = 'contain';
      aspect = 'auto';
      backgroundMode = 'solid';
      backgroundPhoto = getPhotos()[0];
      textureSelect.value = 'dots'; textureColor.value = '#cbd5e1';
      section = 'layout';
      autoPadding.checked = true;
      paddingInput.value = '12';
      radiusInput.value = '0';
      shapeSelect.value = 'rectangle';
      ratioW.value = '4'; ratioH.value = '5';
      gradientEnd.value = '#5435d9'; gradientAngle.value = '45'; heroInput.value = '62';
      frames.clear();
      gapInput.value = '12';
      bgInput.value = '#ffffff';
      targetFormat = 'image/jpeg';
      qualityInput.value = '90';
      syncUi();
      recordHistory();
    },
    dispose() {
      disposed = true;
      observer?.disconnect();
      clearThumbs();
      liveCanvas.remove();
      resultWrap.remove();
      preview.classList.remove('u-collage-stage');
    },
  };
}
