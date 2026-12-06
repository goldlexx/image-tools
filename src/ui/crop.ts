import { orientedSize, pixelLimit, sideLimit } from '../core/headers.ts';
import type { CropOptions, CropRect, LocalPhoto, RasterMime } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const cropNote = getLocale('ru').tools.crop.note;

const presets = [
  ['free', 0],
  ['1:1', 1],
  ['4:3', 4 / 3],
  ['3:2', 3 / 2],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['4:5', 4 / 5],
] as const;

type PresetId = typeof presets[number][0];
type DragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const handles: readonly DragHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function rasterDescriptions(lang: Lang): Record<RasterMime, string> {
  const conv = getLocale(lang).subtools.convert;
  return {
    'image/jpeg': conv.descJpg,
    'image/png': conv.descPng,
    'image/webp': conv.descWebp,
  };
}

export function cropFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const c = t.subtools.crop;
  const formatDescriptions = rasterDescriptions(lang);
  return `
    <div class="u-field">
      <span class="u-label">${c.ratiosLabel}</span>
      <div class="u-ratio-grid u-ratio-grid--crop" role="group" aria-label="${c.ratiosAria}">
        ${presets.map(([id]) => {
          const label = id === 'free' ? c.free : id;
          return `<button type="button" class="u-ratio-btn ${id === 'free' ? 'is-active' : ''}" data-crop-ratio="${id}" aria-pressed="${id === 'free'}">${label}</button>`;
        }).join('')}
      </div>
    </div>
    <label class="u-field u-setting-check">
      <span class="u-label">${c.keepAspect}</span>
      <input type="checkbox" id="crop-keep-aspect" aria-describedby="crop-aspect-hint">
    </label>
    <p class="u-note" id="crop-aspect-hint" hidden>${lang === 'en' ? 'The selected aspect ratio already locks the proportions.' : 'Выбранное соотношение сторон уже фиксирует пропорции.'}</p>
    <div class="u-field">
      <span class="u-label">${c.areaPx}</span>
      <div class="u-px-row">
        <label><span>${c.width}</span><input id="crop-width" type="number" class="input t-num" min="1" max="8192" step="1"></label>
        <label><span>${c.height}</span><input id="crop-height" type="number" class="input t-num" min="1" max="8192" step="1"></label>
      </div>
    </div>
    <div class="u-field u-resize-preview-row">
      <span class="u-label">${c.finalRes}</span>
      <span class="t-num" id="crop-preview-dims">—</span>
    </div>
    <div class="u-field">
      <span class="u-label">${c.saveFormat}</span>
      <div class="u-fmt-grid u-fmt-grid--3" role="group" aria-label="${c.saveFormatAria}">
        <button type="button" class="u-fmt-btn is-active" data-crop-format="image/jpeg" aria-pressed="true">JPG</button>
        <button type="button" class="u-fmt-btn" data-crop-format="image/png" aria-pressed="false">PNG</button>
        <button type="button" class="u-fmt-btn" data-crop-format="image/webp" aria-pressed="false">WebP</button>
      </div>
    </div>
    <div class="u-field" id="crop-quality-wrap">
      <label class="u-row-between u-label" for="crop-quality">${c.qualityLabel} <output class="u-badge t-num" id="crop-quality-value" for="crop-quality">90%</output></label>
      <input id="crop-quality" type="range" min="15" max="100" value="90" class="range-input">
    </div>
    <p class="u-note" id="crop-format-note">${formatDescriptions['image/jpeg']}</p>`;
}

export function cropBarMarkup(lang: Lang = 'ru') {
  const c = getLocale(lang).subtools.crop;
  return `
    <div class="u-crop-bar" id="crop-bar" hidden>
      <div class="u-crop-bar__left">
        <button type="button" class="btn btn--ghost btn--sm" id="crop-reset-box">${c.resetBox}</button>
      </div>
      <div class="u-crop-view-tabs" id="crop-view-tabs" role="group" aria-label="${c.viewAria}" hidden>
        <button type="button" class="u-chip u-chip--compact is-active" data-crop-view="edit" aria-pressed="true">${c.viewEdit}</button>
        <button type="button" class="u-chip u-chip--compact" data-crop-view="result" aria-pressed="false">${c.viewResult}</button>
      </div>
    </div>`;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function fitCenteredRect(bounds: { width: number; height: number }, ratio: number): CropRect {
  if (!ratio) return { x: 0, y: 0, width: bounds.width, height: bounds.height };
  let width = bounds.width;
  let height = Math.round(width / ratio);
  if (height > bounds.height) {
    height = bounds.height;
    width = Math.round(height * ratio);
  }
  width = clamp(width, 1, bounds.width);
  height = clamp(height, 1, bounds.height);
  return {
    x: Math.floor((bounds.width - width) / 2),
    y: Math.floor((bounds.height - height) / 2),
    width,
    height,
  };
}

function resizeCropRect(
  start: CropRect,
  handle: DragHandle,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
  ratio: number | undefined,
): CropRect {
  const minW = Math.min(16, bounds.width);
  const minH = Math.min(16, bounds.height);
  if (handle === 'move') {
    return {
      x: clamp(Math.round(start.x + dx), 0, bounds.width - start.width),
      y: clamp(Math.round(start.y + dy), 0, bounds.height - start.height),
      width: start.width,
      height: start.height,
    };
  }
  if (!ratio) {
    let left = start.x;
    let right = start.x + start.width;
    let top = start.y;
    let bottom = start.y + start.height;
    if (handle.includes('w')) left = clamp(Math.round(start.x + dx), 0, right - minW);
    if (handle.includes('e')) right = clamp(Math.round(start.x + start.width + dx), left + minW, bounds.width);
    if (handle.includes('n')) top = clamp(Math.round(start.y + dy), 0, bottom - minH);
    if (handle.includes('s')) bottom = clamp(Math.round(start.y + start.height + dy), top + minH, bounds.height);
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  const effectiveMinW = Math.min(bounds.width, Math.max(minW, Math.round(minH * ratio)));
  const effectiveMinH = Math.min(bounds.height, Math.max(minH, Math.round(effectiveMinW / ratio)));

  if (handle === 'w' || handle === 'e') {
    const ax = handle === 'w' ? start.x + start.width : start.x;
    const cy = start.y + start.height / 2;
    const maxW = Math.min(handle === 'w' ? ax : bounds.width - ax, bounds.height * ratio);
    const rawW = handle === 'w' ? ax - (start.x + dx) : (start.x + start.width + dx) - ax;
    const width = clamp(Math.round(rawW), Math.min(effectiveMinW, maxW), Math.max(1, Math.floor(maxW)));
    const height = clamp(Math.round(width / ratio), 1, bounds.height);
    const fixedWidth = clamp(Math.round(height * ratio), 1, Math.floor(handle === 'w' ? ax : bounds.width - ax));
    return {
      x: handle === 'w' ? ax - fixedWidth : ax,
      y: clamp(Math.round(cy - height / 2), 0, bounds.height - height),
      width: fixedWidth,
      height,
    };
  }

  if (handle === 'n' || handle === 's') {
    const ay = handle === 'n' ? start.y + start.height : start.y;
    const cx = start.x + start.width / 2;
    const maxH = Math.min(handle === 'n' ? ay : bounds.height - ay, bounds.width / ratio);
    const rawH = handle === 'n' ? ay - (start.y + dy) : (start.y + start.height + dy) - ay;
    const height = clamp(Math.round(rawH), Math.min(effectiveMinH, maxH), Math.max(1, Math.floor(maxH)));
    const width = clamp(Math.round(height * ratio), 1, bounds.width);
    const fixedHeight = clamp(Math.round(width / ratio), 1, Math.floor(handle === 'n' ? ay : bounds.height - ay));
    return {
      x: clamp(Math.round(cx - width / 2), 0, bounds.width - width),
      y: handle === 'n' ? ay - fixedHeight : ay,
      width,
      height: fixedHeight,
    };
  }

  const ax = handle.includes('w') ? start.x + start.width : start.x;
  const ay = handle.includes('n') ? start.y + start.height : start.y;
  const maxW = handle.includes('w') ? ax : bounds.width - ax;
  const maxH = handle.includes('n') ? ay : bounds.height - ay;
  const limitW = Math.min(maxW, maxH * ratio);
  const rawW = handle.includes('w') ? ax - (start.x + dx) : (start.x + start.width + dx) - ax;
  const rawH = handle.includes('n') ? ay - (start.y + dy) : (start.y + start.height + dy) - ay;
  const proposedW = Math.abs(dx) >= Math.abs(dy * ratio) ? rawW : rawH * ratio;
  let width = clamp(Math.round(proposedW), Math.min(effectiveMinW, limitW), Math.max(1, Math.floor(limitW)));
  let height = Math.max(1, Math.round(width / ratio));
  if (height > maxH) {
    height = Math.max(1, Math.floor(maxH));
    width = clamp(Math.round(height * ratio), 1, Math.floor(maxW));
  }
  return {
    x: handle.includes('w') ? ax - width : ax,
    y: handle.includes('n') ? ay - height : ay,
    width,
    height,
  };
}

export function mountCropControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const t = getLocale(lang);
  const c = t.subtools.crop;
  const formatDescriptions = rasterDescriptions(lang);
  const keepAspect = required<HTMLInputElement>('crop-keep-aspect');
  const widthInput = required<HTMLInputElement>('crop-width');
  const heightInput = required<HTMLInputElement>('crop-height');
  const previewDims = required('crop-preview-dims');
  const qualityInput = required<HTMLInputElement>('crop-quality');
  const qualityValue = required('crop-quality-value');
  const qualityWrap = required('crop-quality-wrap');
  const formatNote = required('crop-format-note');
  const cropBar = required('crop-bar');
  const resetBoxBtn = required<HTMLButtonElement>('crop-reset-box');
  const viewTabs = required('crop-view-tabs');
  const previewImage = required('preview-image');

  const overlay = document.createElement('div');
  overlay.id = 'crop-overlay';
  overlay.className = 'u-crop-overlay';
  overlay.hidden = true;
  const box = document.createElement('div');
  box.className = 'u-crop-box';
  box.dataset.cropDrag = 'move';
  box.tabIndex = 0;
  box.setAttribute('role', 'application');
  box.setAttribute('aria-label', c.boxAria);
  const grid = document.createElement('span');
  grid.className = 'u-crop-grid';
  grid.setAttribute('aria-hidden', 'true');
  box.append(grid);
  for (const dir of handles) {
    const handle = document.createElement('span');
    handle.className = `u-crop-handle u-crop-handle--${dir}`;
    handle.dataset.cropDrag = dir;
    handle.setAttribute('aria-hidden', 'true');
    box.append(handle);
  }
  overlay.append(box);
  preview.append(overlay);

  const resultWrap = document.createElement('div');
  resultWrap.id = 'crop-result-image';
  resultWrap.hidden = true;
  preview.append(resultWrap);

  let preset: PresetId = 'free';
  let targetFormat: RasterMime = 'image/jpeg';
  let customAspect = 1;
  let rect: CropRect = { x: 0, y: 0, width: 1, height: 1 };
  let viewMode: 'edit' | 'result' = 'edit';
  let hasResult = false;
  let drag: {
    pointerId: number;
    handle: DragHandle;
    startX: number;
    startY: number;
    startRect: CropRect;
    scaleX: number;
    scaleY: number;
    bounds: { width: number; height: number };
    ratio?: number;
  } | undefined;

  function sourceBounds(photo = selected()): { width: number; height: number } | undefined {
    if (!photo?.header) return undefined;
    return orientedSize(photo.header);
  }

  function activeRatio(): number | undefined {
    const found = presets.find(([id]) => id === preset)?.[1] ?? 0;
    if (found > 0) return found;
    return keepAspect.checked ? customAspect : undefined;
  }

  function layoutOverlay() {
    const bounds = sourceBounds();
    if (!bounds || preview.hidden || viewMode === 'result') {
      overlay.hidden = true;
      return;
    }
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    if (!w || !h) return;
    overlay.hidden = false;
    const scale = Math.min(w / bounds.width, h / bounds.height);
    const imgW = bounds.width * scale;
    const imgH = bounds.height * scale;
    overlay.style.left = `${(w - imgW) / 2}px`;
    overlay.style.top = `${(h - imgH) / 2}px`;
    overlay.style.width = `${imgW}px`;
    overlay.style.height = `${imgH}px`;
    box.style.left = `${(rect.x / bounds.width) * 100}%`;
    box.style.top = `${(rect.y / bounds.height) * 100}%`;
    box.style.width = `${(rect.width / bounds.width) * 100}%`;
    box.style.height = `${(rect.height / bounds.height) * 100}%`;
  }

  function syncInputs(bounds = sourceBounds()) {
    if (!bounds) {
      widthInput.value = '';
      heightInput.value = '';
      previewDims.textContent = '—';
      previewDims.classList.remove('is-limit-warn');
      return;
    }
    if (document.activeElement !== widthInput) widthInput.value = String(rect.width);
    if (document.activeElement !== heightInput) heightInput.value = String(rect.height);
    widthInput.max = String(bounds.width);
    heightInput.max = String(bounds.height);
    const over = rect.width > sideLimit || rect.height > sideLimit || rect.width * rect.height > pixelLimit;
    previewDims.textContent = over ? c.limitExceed : `${rect.width} × ${rect.height} ${t.units.px}`;
    previewDims.classList.toggle('is-limit-warn', over);
  }

  function syncUi(photo = selected()) {
    const bounds = sourceBounds(photo);
    panel.querySelectorAll<HTMLButtonElement>('[data-crop-ratio]').forEach(button => {
      const active = button.dataset.cropRatio === preset;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-crop-format]').forEach(button => {
      const active = button.dataset.cropFormat === targetFormat;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    keepAspect.disabled = preset !== 'free';
    required('crop-aspect-hint').hidden = !keepAspect.disabled;
    qualityWrap.hidden = targetFormat === 'image/png';
    qualityValue.textContent = qualityInput.value + '%';
    formatNote.textContent = formatDescriptions[targetFormat];

    cropBar.hidden = !photo;
    viewTabs.hidden = !photo || !hasResult;
    viewTabs.querySelectorAll<HTMLButtonElement>('[data-crop-view]').forEach(button => {
      const active = button.dataset.cropView === viewMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    previewImage.hidden = viewMode === 'result' && hasResult;
    resultWrap.hidden = !(viewMode === 'result' && hasResult);
    const origTag = preview.querySelector<HTMLElement>('.u-tag:not(.u-tag-result)');
    if (origTag) origTag.hidden = viewMode === 'result' && hasResult;

    syncInputs(bounds);
    layoutOverlay();
  }

  function resetRect(bounds = sourceBounds()) {
    if (!bounds) {
      rect = { x: 0, y: 0, width: 1, height: 1 };
      return;
    }
    const found = presets.find(([id]) => id === preset)?.[1] ?? 0;
    rect = fitCenteredRect(bounds, found);
    customAspect = rect.width / rect.height;
  }

  function setView(next: 'edit' | 'result') {
    viewMode = next;
    syncUi();
  }

  function endDrag() {
    if (!drag) return;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    try {
      if (overlay.hasPointerCapture(drag.pointerId)) overlay.releasePointerCapture(drag.pointerId);
    } catch { /* Pointer capture may already be released. */ }
    drag = undefined;
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = (event.clientX - drag.startX) * drag.scaleX;
    const dy = (event.clientY - drag.startY) * drag.scaleY;
    rect = resizeCropRect(drag.startRect, drag.handle, dx, dy, drag.bounds, drag.ratio);
    syncInputs(drag.bounds);
    layoutOverlay();
  }

  function onPointerUp(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    onPointerMove(event);
    endDrag();
    onChanged();
  }

  function onPointerCancel(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    endDrag();
  }

  overlay.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = (event.target as Element).closest<HTMLElement>('[data-crop-drag]');
    const handle = target?.dataset.cropDrag as DragHandle | undefined;
    const bounds = sourceBounds();
    if (!handle || !bounds || overlay.hidden) return;
    const overlayRect = overlay.getBoundingClientRect();
    if (!overlayRect.width || !overlayRect.height) return;
    event.preventDefault();
    endDrag();
    drag = {
      pointerId: event.pointerId,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startRect: { ...rect },
      scaleX: bounds.width / overlayRect.width,
      scaleY: bounds.height / overlayRect.height,
      bounds,
      ratio: activeRatio(),
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    try {
      overlay.setPointerCapture(event.pointerId);
    } catch { /* Synthetic pointer events may not support capture. */ }
  });

  box.addEventListener('keydown', event => {
    const bounds = sourceBounds();
    if (!bounds || overlay.hidden || viewMode === 'result') return;
    const step = event.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    else return;
    event.preventDefault();
    rect = resizeCropRect(rect, 'move', dx, dy, bounds, undefined);
    syncInputs(bounds);
    layoutOverlay();
    onChanged();
  });

  panel.addEventListener('click', event => {
    const ratioBtn = (event.target as Element).closest<HTMLButtonElement>('[data-crop-ratio]');
    if (ratioBtn?.dataset.cropRatio) {
      preset = ratioBtn.dataset.cropRatio as PresetId;
      keepAspect.checked = preset !== 'free';
      viewMode = 'edit';
      resetRect();
      syncUi();
      onChanged();
      return;
    }
    const formatBtn = (event.target as Element).closest<HTMLButtonElement>('[data-crop-format]');
    if (formatBtn?.dataset.cropFormat) {
      targetFormat = formatBtn.dataset.cropFormat as RasterMime;
      syncUi();
      onChanged();
    }
  });

  keepAspect.addEventListener('change', () => {
    if (keepAspect.checked) customAspect = rect.width / rect.height;
    syncUi();
    onChanged();
  });

  function applyInputDimensions(changed: 'width' | 'height') {
    const bounds = sourceBounds();
    if (!bounds) return;
    const rawW = Number(widthInput.value);
    const rawH = Number(heightInput.value);
    const ratio = activeRatio();
    viewMode = 'edit';
    if (changed === 'width') {
      if (!Number.isInteger(rawW) || rawW < 1) { syncUi(); return; }
      const w = clamp(rawW, 1, bounds.width);
      let h = ratio ? Math.max(1, Math.round(w / ratio)) : rect.height;
      let fixedW = w;
      if (ratio && h > bounds.height) {
        h = bounds.height;
        fixedW = clamp(Math.round(h * ratio), 1, bounds.width);
      } else {
        h = clamp(h, 1, bounds.height);
      }
      rect = {
        x: clamp(rect.x, 0, bounds.width - fixedW),
        y: clamp(rect.y, 0, bounds.height - h),
        width: fixedW,
        height: h,
      };
    } else {
      if (!Number.isInteger(rawH) || rawH < 1) { syncUi(); return; }
      const h = clamp(rawH, 1, bounds.height);
      let w = ratio ? Math.max(1, Math.round(h * ratio)) : rect.width;
      let fixedH = h;
      if (ratio && w > bounds.width) {
        w = bounds.width;
        fixedH = clamp(Math.round(w / ratio), 1, bounds.height);
      } else {
        w = clamp(w, 1, bounds.width);
      }
      rect = {
        x: clamp(rect.x, 0, bounds.width - w),
        y: clamp(rect.y, 0, bounds.height - fixedH),
        width: w,
        height: fixedH,
      };
    }
    syncUi();
    onChanged();
  }

  widthInput.addEventListener('input', () => applyInputDimensions('width'));
  heightInput.addEventListener('input', () => applyInputDimensions('height'));
  qualityInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  resetBoxBtn.addEventListener('click', () => {
    viewMode = 'edit';
    resetRect();
    syncUi();
    onChanged();
  });

  viewTabs.addEventListener('click', event => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('[data-crop-view]');
    const next = btn?.dataset.cropView as 'edit' | 'result' | undefined;
    if (!next || !hasResult) return;
    setView(next);
  });

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => layoutOverlay())
    : undefined;
  observer?.observe(preview);

  return {
    readOptions(): CropOptions | { error: string } {
      const bounds = sourceBounds();
      const w = Number(widthInput.value);
      const h = Number(heightInput.value);
      if (!bounds || !Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 ||
          rect.x < 0 || rect.y < 0 || rect.x + rect.width > bounds.width || rect.y + rect.height > bounds.height) {
        return { error: c.errInvalid };
      }
      if (rect.width > sideLimit || rect.height > sideLimit || rect.width * rect.height > pixelLimit) {
        return { error: c.errLimit };
      }
      return {
        rect: { ...rect },
        targetFormat,
        quality: Number(qualityInput.value),
      };
    },
    setResultImage(image?: HTMLImageElement) {
      resultWrap.replaceChildren();
      hasResult = Boolean(image);
      if (image) {
        const tag = document.createElement('span');
        tag.className = 'u-tag u-tag-result';
        tag.textContent = c.viewResult;
        resultWrap.append(image, tag);
        viewMode = 'result';
      } else {
        viewMode = 'edit';
      }
      syncUi();
    },
    syncPhoto(photo: LocalPhoto | undefined) {
      hasResult = false;
      viewMode = 'edit';
      resetRect(sourceBounds(photo));
      syncUi(photo);
    },
    syncUi,
    focusInvalid() {
      widthInput.focus();
    },
    reset() {
      preset = 'free';
      keepAspect.checked = false;
      targetFormat = 'image/jpeg';
      qualityInput.value = '90';
      viewMode = 'edit';
      resetRect();
      syncUi();
    },
    dispose() {
      endDrag();
      observer?.disconnect();
      overlay.remove();
      resultWrap.remove();
    },
  };
}
