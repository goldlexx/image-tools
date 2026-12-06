import { COLLAGE_MAX_FILES, COLLAGE_MIN_FILES, computeCollageLayout, drawCollageCell } from '../core/collage.ts';
import { orientedSize, pixelLimit } from '../core/headers.ts';
import type { CollageFit, CollageLayout, CollageOptions, LocalPhoto, RasterMime } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const collageNote = getLocale('ru').tools.collage.note;

const bgPresets = ['#ffffff', '#f1f5f9', '#e2e8f0', '#0f172a', '#000000'] as const;

export function collageFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const c = t.subtools.collage;
  return `
    <div class="u-field">
      <span class="u-label">${c.layoutLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--3" role="group" aria-label="${c.layoutAria}">
        <button type="button" class="u-fmt-btn" data-collage-layout="horizontal" aria-pressed="false">${c.horizontal}</button>
        <button type="button" class="u-fmt-btn" data-collage-layout="vertical" aria-pressed="false">${c.vertical}</button>
        <button type="button" class="u-fmt-btn is-active" data-collage-layout="grid" aria-pressed="true">${c.grid}</button>
      </div>
    </div>
    <div class="u-field">
      <span class="u-label">${c.fitLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--2" role="group" aria-label="${c.fitAria}">
        <button type="button" class="u-fmt-btn is-active" data-collage-fit="contain" aria-pressed="true">${c.contain}</button>
        <button type="button" class="u-fmt-btn" data-collage-fit="cover" aria-pressed="false">${c.cover}</button>
      </div>
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="collage-gap">${c.gapLabel} <output class="u-badge t-num" id="collage-gap-value" for="collage-gap">12 ${t.units.px}</output></label>
      <input id="collage-gap" type="range" min="0" max="40" step="1" value="12" class="range-input">
    </div>
    <div class="u-field">
      <span class="u-label">${c.bgLabel}</span>
      <div class="u-wm-colors">
        ${bgPresets.map(hex => {
          const name = c.colorNames[hex] ?? hex;
          const active = hex === '#ffffff';
          return `<button type="button" class="u-wm-swatch ${active ? 'is-active' : ''}" data-collage-bg="${hex}" aria-label="${name}" aria-pressed="${active}" title="${name}" style="background:${hex}"></button>`;
        }).join('')}
        <label class="u-wm-color-picker">
          <span class="sr-only">${c.customBgLabel}</span>
          <input id="collage-bg" type="color" value="#ffffff">
        </label>
      </div>
    </div>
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
      <input id="collage-quality" type="range" min="15" max="100" value="90" class="range-input">
    </div>
    <div class="u-field u-resize-preview-row">
      <span class="u-label">${c.expectedSize}</span>
      <span class="t-num" id="collage-size-preview">—</span>
    </div>`;
}

export function collageBarMarkup(lang: Lang = 'ru') {
  const c = getLocale(lang).subtools.collage;
  return `
    <div class="u-crop-bar" id="collage-bar" hidden>
      <div class="u-crop-bar__left">
        <span class="t-num u-pdf-counter" id="collage-photo-status">${c.photoCounter(1, 1)}</span>
      </div>
      <div class="u-crop-bar__left">
        <button type="button" class="btn btn--ghost btn--sm" id="collage-move-prev">${c.movePrev}</button>
        <button type="button" class="btn btn--ghost btn--sm" id="collage-move-next">${c.moveNext}</button>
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
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const t = getLocale(lang);
  const c = t.subtools.collage;
  const gapInput = required<HTMLInputElement>('collage-gap');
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
  const thumbs = new Map<LocalPhoto, ThumbEntry>();

  function releaseThumb(photo: LocalPhoto) {
    const entry = thumbs.get(photo);
    entry?.bitmap?.close();
    thumbs.delete(photo);
  }

  function clearThumbs() {
    thumbs.forEach(entry => entry.bitmap?.close());
    thumbs.clear();
  }

  function ensureThumb(photo: LocalPhoto) {
    if (thumbs.has(photo) || !photo.header || typeof createImageBitmap !== 'function') return;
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
      drawLivePreview();
    }, () => {
      entry.failed = true;
      entry.loading = false;
    });
  }

  function readOptions(): CollageOptions {
    return {
      layout,
      gap: Number(gapInput.value),
      background: bgInput.value,
      fit,
      targetFormat,
      quality: Number(qualityInput.value),
    };
  }

  function describeOutput() {
    const photos = getPhotos();
    const fmt = targetFormat === 'image/jpeg' ? 'JPG' : targetFormat === 'image/png' ? 'PNG' : 'WebP';
    const qual = targetFormat === 'image/png' ? t.comp.lossless : `${qualityInput.value}%`;
    const sources = photos.map(p => p.header ? orientedSize(p.header) : undefined).filter((s): s is { width: number; height: number } => Boolean(s));
    if (sources.length >= COLLAGE_MIN_FILES && sources.length <= COLLAGE_MAX_FILES) {
      try {
        const plan = computeCollageLayout(sources, { layout, gap: Number(gapInput.value) }, pixelLimit);
        return `${plan.canvasWidth} × ${plan.canvasHeight} ${t.units.px} · ${fmt} (${qual})`;
      } catch { /* Fallback to format description. */ }
    }
    return `${fmt} (${qual})`;
  }

  function drawLivePreview() {
    const photos = getPhotos();
    if (hasResult || !photos.length || preview.hidden) {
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
      plan = computeCollageLayout(sources as { width: number; height: number }[], { layout, gap: Number(gapInput.value) }, pixelLimit);
    } catch {
      liveCanvas.hidden = true;
      return;
    }

    const pad = w > 40 && h > 40 ? 12 : 4;
    const scale = Math.min((w - pad * 2) / plan.canvasWidth, (h - pad * 2) / plan.canvasHeight);
    const dispW = Math.max(24, Math.round(plan.canvasWidth * scale));
    const dispH = Math.max(24, Math.round(plan.canvasHeight * scale));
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

    const totalScale = (dispW / plan.canvasWidth) * dpr;
    ctx.setTransform(totalScale, 0, 0, totalScale, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = bgInput.value;
    ctx.fillRect(0, 0, plan.canvasWidth, plan.canvasHeight);

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      const cell = plan.cells[i];
      ensureThumb(photo);
      const entry = thumbs.get(photo);
      if (entry?.bitmap) {
        drawCollageCell(ctx, entry.bitmap, entry.bitmap.width, entry.bitmap.height, cell, fit);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
      }
    }
  }

  function setResultImage(image: HTMLImageElement | undefined) {
    resultWrap.replaceChildren();
    hasResult = Boolean(image);
    resultWrap.hidden = !image;
    if (image) {
      image.className = 'u-split__img';
      resultWrap.append(image);
      liveCanvas.hidden = true;
    } else {
      drawLivePreview();
    }
  }

  function syncUi(locked = false) {
    panel.querySelectorAll<HTMLButtonElement>('[data-collage-layout]').forEach(button => {
      const active = button.dataset.collageLayout === layout;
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
    if (sources.length >= COLLAGE_MIN_FILES && sources.length <= COLLAGE_MAX_FILES) {
      try {
        const plan = computeCollageLayout(sources, { layout, gap: Number(gapInput.value) }, pixelLimit);
        sizePreview.textContent = `${plan.canvasWidth} × ${plan.canvasHeight} ${t.units.px}`;
      } catch {
        sizePreview.textContent = c.limitExceeded;
      }
    } else {
      sizePreview.textContent = count === 1 ? c.addMoreHint : '—';
    }
    drawLivePreview();
  }

  panel.addEventListener('click', event => {
    const layoutBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-layout]');
    if (layoutBtn?.dataset.collageLayout) {
      layout = layoutBtn.dataset.collageLayout as CollageLayout;
      syncUi();
      onChanged();
      return;
    }
    const fitBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-fit]');
    if (fitBtn?.dataset.collageFit) {
      fit = fitBtn.dataset.collageFit as CollageFit;
      syncUi();
      onChanged();
      return;
    }
    const bgBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-bg]');
    if (bgBtn?.dataset.collageBg) {
      bgInput.value = bgBtn.dataset.collageBg;
      syncUi();
      onChanged();
      return;
    }
    const fmtBtn = (event.target as Element).closest<HTMLButtonElement>('[data-collage-format]');
    if (fmtBtn?.dataset.collageFormat) {
      targetFormat = fmtBtn.dataset.collageFormat as RasterMime;
      syncUi();
      onChanged();
    }
  });

  for (const el of [gapInput, bgInput, qualityInput]) {
    el.addEventListener('input', () => {
      syncUi();
      onChanged();
    });
  }

  movePrev.addEventListener('click', () => onMove(-1));
  moveNext.addEventListener('click', () => onMove(1));

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => drawLivePreview())
    : undefined;
  observer?.observe(preview);

  syncUi();

  return {
    readOptions,
    syncUi,
    syncPreview: drawLivePreview,
    setResultImage,
    describeOutput,
    forgetPhoto: releaseThumb,
    clearThumbs,
    reset() {
      layout = 'grid';
      fit = 'contain';
      gapInput.value = '12';
      bgInput.value = '#ffffff';
      targetFormat = 'image/jpeg';
      qualityInput.value = '90';
      syncUi();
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
