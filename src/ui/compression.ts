import { COLLAGE_MIN_FILES } from '../core/collage.ts';
import { runFile } from '../core/engine.ts';
import { describeIssue } from '../core/errors.ts';
import { formatSize, maxFileBytes } from '../core/files.ts';
import { ImageError, orientedSize } from '../core/headers.ts';
import type { AdjustOptions, Artifact, CollageOptions, ConvertOptions, CropOptions, HeifOptions, LocalPhoto, PdfOptions, RemoveExifOptions, ResizeOptions, RotateOptions, WatermarkOptions, WorkRequest } from '../core/types.ts';
import { mountAdjustControls } from './adjust.ts';
import { mountCollageControls } from './collage.ts';
import { required } from './dom.ts';
import { mountConvertControls } from './convert.ts';
import { mountCropControls } from './crop.ts';
import { mountHeifControls } from './heif.ts';
import { mountPdfControls } from './pdf.ts';
import { mountRemoveExifControls } from './removeExif.ts';
import { mountResizeControls } from './resize.ts';
import { mountRotateControls } from './rotate.ts';
import { mountWatermarkControls } from './watermark.ts';

export const compressionNote = 'Перекодирование может удалить метаданные и изменить цветовой профиль. Размер результата зависит от снимка.';
export const targetNote = 'Подбирает максимальное качество под лимит размера. Разрешение не уменьшается без вашего согласия.';

export function compressionFields() {
  return `
    <div class="u-field" id="quality-presets">
      <span class="u-label">Быстрые задачи</span>
      <div class="u-preset-list" role="group" aria-label="Пресеты">
        <button type="button" class="u-chip" data-quality="80" data-width="2560">Для сайта · 80%, до 2560 px</button>
        <button type="button" class="u-chip" data-quality="45" data-width="1920">Для мессенджера · 45%, до 1920 px</button>
      </div>
    </div>
    <div class="u-field" id="quality-wrap">
      <label class="u-row-between u-label" for="quality">Качество JPEG и WebP <output class="u-badge t-num" id="quality-value" for="quality">80%</output></label>
      <input id="quality" type="range" min="15" max="100" value="80" class="range-input">
    </div>
    <div class="u-field"><span class="u-label">Формат результата</span><span id="same-format">Как у оригинала</span></div>
    <label class="u-field">
      <span class="u-label">Ширина не более</span>
      <select class="select" id="max-width"><option value="0">Оригинальный размер</option><option value="2560">2560 px</option><option value="1920">1920 px</option><option value="1200">1200 px</option></select>
    </label>`;
}

export function targetFields() {
  return `
    <div class="u-field" id="target-presets">
      <span class="u-label">Быстрые значения</span>
      <div class="u-target-presets" role="group" aria-label="Целевой размер">
        ${[500, 300, 200, 100, 50].map(kib =>
          `<button type="button" class="u-chip u-chip--compact ${kib === 200 ? 'is-active' : ''}" data-target="${kib}" data-unit="KiB">${kib} КБ</button>`).join('')}
      </div>
    </div>
    <div class="u-field">
      <label class="u-label" for="target-size">Максимальный размер файла</label>
      <div class="u-target-row">
        <input id="target-size" type="number" class="input t-num" value="200" min="1" max="51200" step="1">
        <select id="target-unit" class="select u-unit-select" aria-label="Единицы измерения">
          <option value="KiB" selected>КБ</option>
          <option value="MiB">МБ</option>
        </select>
      </div>
    </div>
    <div class="u-field"><span class="u-label">Формат результата</span><span id="same-format">Как у оригинала</span></div>
    <label class="u-field u-setting-check">
      <span class="u-label">Уменьшать разрешение при необходимости</span>
      <input type="checkbox" id="allow-resize">
    </label>`;
}

const bytes = new Intl.NumberFormat('ru');
const format = (mime: string) =>
  mime === 'image/jpeg' ? 'JPEG'
    : mime === 'image/png' ? 'PNG'
      : mime === 'image/avif' ? 'AVIF'
        : mime === 'image/heic' ? 'HEIC'
          : mime === 'image/heif' ? 'HEIF'
            : 'WebP';

export function mountCompression(
  photos: LocalPhoto[],
  selected: () => LocalPhoto | undefined,
  redraw: () => void,
  checking: () => boolean,
  mode: 'compress' | 'compress-target' | 'resize' | 'convert' | 'crop' | 'rotate' | 'adjust' | 'photo-to-pdf' | 'watermark' | 'remove-exif' | 'collage' | 'heic-to-jpg' = 'compress',
  pdfNav?: { getIndex: () => number; moveBy: (delta: -1 | 1) => void },
) {
  const targetMode = mode === 'compress-target';
  const resizeMode = mode === 'resize';
  const convertMode = mode === 'convert';
  const cropMode = mode === 'crop';
  const rotateMode = mode === 'rotate';
  const adjustMode = mode === 'adjust';
  const pdfMode = mode === 'photo-to-pdf';
  const watermarkMode = mode === 'watermark';
  const removeExifMode = mode === 'remove-exif';
  const collageMode = mode === 'collage';
  const heicMode = mode === 'heic-to-jpg';
  const aggregateMode = pdfMode || collageMode;
  const stages = {
    read: targetMode || pdfMode || collageMode ? 'Подготовка' : 'Проверка файла',
    decode: 'Декодирование',
    transform: resizeMode ? 'Изменение размера'
      : cropMode ? 'Обрезка изображения'
        : rotateMode ? 'Поворот и отражение'
          : adjustMode ? 'Коррекция цвета'
            : watermarkMode ? 'Нанесение знака'
              : removeExifMode ? 'Удаление метаданных'
                : collageMode ? 'Размещение в коллаже'
                  : pdfMode ? 'Подготовка страницы'
                    : 'Подготовка изображения',
    search: 'Подбор качества',
    resize: 'Уменьшение разрешения',
    encode: pdfMode ? 'Сборка PDF' : collageMode ? 'Сохранение коллажа' : 'Кодирование',
    export: 'Проверка результата',
  };
  const panel = required<HTMLFieldSetElement>('compress-settings');
  const start = required<HTMLButtonElement>('compress-start');
  const cancel = required<HTMLButtonElement>('compress-cancel');
  const reset = required<HTMLButtonElement>('compress-reset');
  const download = required<HTMLButtonElement>('compress-download');
  const quality = document.querySelector<HTMLInputElement>('#quality');
  const width = document.querySelector<HTMLSelectElement>('#max-width');
  const targetSize = document.querySelector<HTMLInputElement>('#target-size');
  const targetUnit = document.querySelector<HTMLSelectElement>('#target-unit');
  const allowResize = document.querySelector<HTMLInputElement>('#allow-resize');
  const resizeRetry = document.querySelector<HTMLButtonElement>('#target-resize-retry');
  const status = required('compression-state');
  const taskStatus = required('compression-feedback');
  const errorStatus = required('compression-error');
  const progress = required('compression-progress');
  const comparison = document.getElementById('comparison-controls');
  const divider = document.getElementById('comparison-divider');
  const split = document.getElementById('comparison-position') as HTMLInputElement | null;
  const preview = required('preview');
  const results = new Map<LocalPhoto, Artifact>();
  const usedTargets = new Map<LocalPhoto, number>();
  const states = new Map<LocalPhoto, string>();
  const errors = new Map<LocalPhoto, string>();
  const resizeNeeded = new Set<LocalPhoto>();
  const downloadUrls = new Map<LocalPhoto, string>();
  let running: AbortController | undefined;
  let disposed = false;
  let total = '';
  let inputError = '';
  let resultUrl: string | undefined;
  let shown: Artifact | undefined;
  let lastPhoto: LocalPhoto | undefined;
  let activePointerId: number | undefined;
  let dirty = false;
  let aggregateResult: Artifact | undefined;
  let aggregateDownloadUrl: string | undefined;
  function releaseAggregate() {
    if (aggregateDownloadUrl) URL.revokeObjectURL(aggregateDownloadUrl);
    aggregateDownloadUrl = undefined;
    aggregateResult = undefined;
    if (collageControls) {
      collageControls.setResultImage(undefined);
      if (resultUrl) {
        URL.revokeObjectURL(resultUrl);
        resultUrl = undefined;
      }
      shown = undefined;
      const previewTag = document.getElementById('preview-tag');
      if (previewTag) previewTag.textContent = 'Коллаж';
    }
  }
  const resizeControls = resizeMode ? mountResizeControls(panel, selected, () => { inputError = ''; render(); }) : undefined;
  const convertControls = convertMode ? mountConvertControls(panel, () => { inputError = ''; render(); }) : undefined;
  const heifControls = heicMode ? mountHeifControls(panel, () => { inputError = ''; render(); }) : undefined;
  const cropControls = cropMode ? mountCropControls(panel, preview, selected, () => { inputError = ''; render(); }) : undefined;
  const rotateControls = rotateMode ? mountRotateControls(panel, preview, selected, () => { inputError = ''; if (results.size) dirty = true; render(); }) : undefined;
  const adjustControls = adjustMode ? mountAdjustControls(panel, preview, selected, () => { inputError = ''; if (results.size) dirty = true; render(); }) : undefined;
  const pdfControls = pdfMode ? mountPdfControls(
    panel,
    preview,
    selected,
    () => photos.length,
    () => pdfNav?.getIndex() ?? 0,
    delta => pdfNav?.moveBy(delta),
    () => { inputError = ''; releaseAggregate(); render(); },
  ) : undefined;
  const watermarkControls = watermarkMode ? mountWatermarkControls(panel, preview, selected, () => { inputError = ''; if (results.size) dirty = true; render(); }) : undefined;
  const removeExifControls = removeExifMode ? mountRemoveExifControls(panel, selected, () => { inputError = ''; if (results.size) dirty = true; render(); }) : undefined;
  const collageControls = collageMode ? mountCollageControls(
    panel,
    preview,
    () => photos,
    () => pdfNav?.getIndex() ?? 0,
    delta => pdfNav?.moveBy(delta),
    () => { inputError = ''; releaseAggregate(); render(); },
  ) : undefined;

  function endDrag(pointerId?: number) {
    if (activePointerId === undefined) return;
    const id = pointerId ?? activePointerId;
    activePointerId = undefined;
    divider?.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    try {
      if (divider?.hasPointerCapture(id)) divider.releasePointerCapture(id);
    } catch { /* Pointer capture may already be released. */ }
  }

  function releaseDownloads() {
    downloadUrls.forEach(url => URL.revokeObjectURL(url));
    downloadUrls.clear();
  }
  window.addEventListener('pagehide', releaseDownloads);

  function releaseResult() {
    endDrag();
    if (divider) divider.hidden = true;
    preview.classList.remove('has-comparison');
    document.getElementById('comparison-image')?.replaceChildren();
    cropControls?.setResultImage(undefined);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = undefined;
    shown = undefined;
  }

  function parseTargetBytes() {
    if (!targetSize || !targetUnit) return 0;
    const raw = Number(targetSize.value);
    const minRaw = targetUnit.value === 'MiB' ? 0.01 : 1;
    if (!Number.isFinite(raw) || raw < minRaw || !targetSize.checkValidity()) return 0;
    const scale = targetUnit.value === 'MiB' ? 1024 * 1024 : 1024;
    const totalBytes = Math.round(raw * scale);
    return totalBytes >= 1024 && totalBytes <= maxFileBytes ? totalBytes : 0;
  }

  function updateOptions() {
    if (!targetMode && quality && width) {
      required('quality-value').textContent = quality.value + '%';
      panel.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach(button => {
        button.classList.toggle('is-active', button.dataset.quality === quality.value && button.dataset.width === width.value);
      });
    }
    if (targetMode && targetSize && targetUnit) {
      inputError = '';
      panel.querySelectorAll<HTMLButtonElement>('[data-target]').forEach(button => {
        button.classList.toggle('is-active',
          button.dataset.unit === targetUnit.value && Number(button.dataset.target) === Number(targetSize.value));
      });
      const goal = document.getElementById('target-goal');
      const photo = selected();
      if (goal && (!photo || !results.has(photo))) {
        const parsed = parseTargetBytes();
        goal.textContent = parsed ? formatSize(parsed) : '—';
      }
    }
  }

  function render() {
    const photo = selected();
    const result = photo && results.get(photo);
    start.disabled = !photo || Boolean(running) || checking() || (collageMode && photos.length < COLLAGE_MIN_FILES);
    cancel.hidden = !running;
    cancel.disabled = Boolean(running?.signal.aborted);
    panel.disabled = reset.disabled = !photo || Boolean(running);
    if (mode === 'compress') {
      const showQuality = Boolean(photo && photo.mime !== 'image/png');
      required('quality-wrap').hidden = required('quality-presets').hidden = !showQuality;
    }
    if (resizeControls) {
      if (photo !== lastPhoto) {
        lastPhoto = photo;
        resizeControls.syncPhoto(photo);
      } else {
        resizeControls.syncUi(photo);
      }
    }
    if (cropControls) {
      if (photo !== lastPhoto) {
        lastPhoto = photo;
        cropControls.syncPhoto(photo);
      } else {
        cropControls.syncUi(photo);
      }
    }
    rotateControls?.syncUi(photo);
    adjustControls?.syncUi(photo);
    pdfControls?.syncUi(photo, Boolean(running) || checking());
    watermarkControls?.syncUi(photo);
    removeExifControls?.syncUi(photo);
    collageControls?.syncUi(Boolean(running) || checking());
    const sameFormat = document.getElementById('same-format');
    if (sameFormat) {
      sameFormat.textContent = photo
        ? 'Как у оригинала · ' + format(photo.mime) + ((targetMode || resizeMode || rotateMode || adjustMode || watermarkMode) && photo.mime === 'image/png' ? ' (без потерь)' : '')
        : 'Как у оригинала';
    }
    progress.hidden = !running;
    const issue = inputError || (photo && errors.get(photo));
    const emptyHint = collageMode && photos.length === 1
      ? 'Добавьте ещё фото (нужно от 2 до 9).'
      : photo ? (issue ? '' : states.get(photo)) : 'Выберите фото.';
    const summary = [total, emptyHint].filter(Boolean).join(' · ');
    if (status.textContent !== summary) status.textContent = summary;
    errorStatus.hidden = !issue;
    if (errorStatus.textContent !== (issue ?? '')) errorStatus.textContent = issue ?? '';
    if (resizeRetry) {
      resizeRetry.hidden = Boolean(running || !photo || !resizeNeeded.has(photo) || allowResize?.checked);
    }
    document.querySelectorAll<HTMLElement>('#queue-tabs [data-file-state]').forEach((item, index) => {
      item.textContent = states.get(photos[index]) ?? 'Файл загружен';
    });

    const activeResult = aggregateMode ? aggregateResult : (dirty ? undefined : result);
    download.hidden = !activeResult;
    if (comparison) comparison.hidden = !activeResult;
    const warning = required('size-warning');
    const resultSize = required('result-size');
    const savings = document.getElementById('savings');
    const targetGoal = document.getElementById('target-goal');
    const resultRes = document.getElementById('result-resolution');
    const resultQual = document.getElementById('result-quality');
    const pdfPages = document.getElementById('pdf-pages');
    warning.hidden = true;
    resultSize.textContent = '—';
    if (savings) {
      savings.textContent = '—';
      savings.removeAttribute('title');
    }
    resultSize.removeAttribute('title');
    if (targetGoal) {
      const activeTarget = photo ? usedTargets.get(photo) : undefined;
      const previewTarget = activeTarget ?? parseTargetBytes();
      targetGoal.textContent = previewTarget ? formatSize(previewTarget) : '—';
      if (previewTarget) targetGoal.title = bytes.format(previewTarget) + ' Б';
      else targetGoal.removeAttribute('title');
    }
    if (resultRes) resultRes.textContent = '—';
    if (resultQual) resultQual.textContent = '—';
    if (pdfMode && pdfControls) {
      if (pdfPages) pdfPages.textContent = photos.length ? String(photos.length) : '—';
      if (resultRes) resultRes.textContent = pdfControls.describeFormat();
      if (aggregateResult) {
        resultSize.textContent = formatSize(aggregateResult.blob.size);
        resultSize.title = bytes.format(aggregateResult.blob.size) + ' Б';
      }
    } else if (collageMode && collageControls) {
      if (pdfPages) pdfPages.textContent = photos.length ? String(photos.length) : '—';
      if (resultRes) {
        resultRes.textContent = aggregateResult
          ? `${aggregateResult.width} × ${aggregateResult.height} px · ${format(aggregateResult.blob.type)}`
          : collageControls.describeOutput();
      }
      if (aggregateResult) {
        resultSize.textContent = formatSize(aggregateResult.blob.size);
        resultSize.title = bytes.format(aggregateResult.blob.size) + ' Б';
      }
    } else if (result) {
      const difference = photo.original.size - result.blob.size;
      const percent = new Intl.NumberFormat('ru', {maximumFractionDigits: 2}).format(100 * difference / photo.original.size);
      resultSize.textContent = targetMode || resizeMode || cropMode
        ? `${formatSize(result.blob.size)} · ${format(result.blob.type)}`
        : `${formatSize(result.blob.size)} · ${result.width} × ${result.height} px · ${format(result.blob.type)}`;
      resultSize.title = bytes.format(result.blob.size) + ' Б';
      if (savings && resizeMode) {
        const src = photo.header ? orientedSize(photo.header) : { width: result.width, height: result.height };
        const pctW = Math.round(result.width * 1000 / src.width) / 10;
        const pctH = Math.round(result.height * 1000 / src.height) / 10;
        const pctFmt = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
        if (result.width === src.width && result.height === src.height) {
          savings.textContent = '100% (0%)';
        } else if (Math.abs(pctW - pctH) <= 0.5) {
          const delta = Math.round((pctW - 100) * 10) / 10;
          savings.textContent = `${pctFmt.format(pctW)}% (${delta > 0 ? '+' : '−'}${pctFmt.format(Math.abs(delta))}%)`;
        } else {
          savings.textContent = `${pctFmt.format(pctW)}% × ${pctFmt.format(pctH)}%`;
        }
        savings.title = `${src.width}×${src.height} → ${result.width}×${result.height} px`;
      } else if (removeExifMode && savings) {
        const meta = result.metadata;
        if (meta?.mode === 'binary') {
          savings.textContent = meta.removedBytes > 0 ? formatSize(meta.removedBytes) : '0 Б (не найдены)';
          savings.title = bytes.format(meta.removedBytes) + ' Б';
        } else {
          savings.textContent = difference > 0 ? formatSize(difference) : 'Очищено';
        }
      } else if (savings) {
        savings.textContent = `${difference < 0 ? '−' : ''}${formatSize(Math.abs(difference))} (${percent}%)`;
        savings.title = bytes.format(difference) + ' Б';
      }
      if (resultRes) resultRes.textContent = `${result.width} × ${result.height} px`;
      if (resultQual) {
        if (removeExifMode && result.metadata) {
          resultQual.textContent = result.metadata.mode === 'binary'
            ? 'Без перекодирования' + (result.metadata.keptIcc ? ' · ICC сохранён' : '')
            : 'Поворот EXIF · перекодировано';
        } else {
          const qualLabel = result.passthrough
            ? 'Без перекодирования'
            : result.quality !== undefined
              ? result.quality + '%'
              : 'Без потерь';
          resultQual.textContent = `${qualLabel} · ${format(result.blob.type)}`;
        }
      }
      if (cropMode) {
        warning.hidden = true;
      } else if (removeExifMode) {
        if (result.metadata?.mode === 'reencoded') {
          warning.hidden = false;
          warning.textContent = 'Файл содержал EXIF-ориентацию: кадр повёрнут и перекодирован для сохранения правильного положения без метаданных.';
        } else if (result.metadata?.mode === 'binary' && result.metadata.removedBytes === 0) {
          warning.hidden = false;
          warning.textContent = 'Удаляемые метаданные не обнаружены — файл возвращён без перекодирования.';
        } else {
          warning.hidden = true;
        }
      } else if (resizeMode) {
        warning.hidden = !result.passthrough && difference >= 0;
        warning.textContent = result.passthrough
          ? 'Размеры и параметры не изменились — исходный файл возвращён без перекодирования.'
          : 'Файл сохранён в выбранном разрешении; вес больше оригинала из-за параметров кодирования или увеличения.';
      } else if (convertMode || heicMode) {
        warning.hidden = !result.passthrough && difference >= 0;
        warning.textContent = heicMode
          ? 'Размер JPG больше исходного HEIC/HEIF из-за особенностей сжатия форматов.'
          : result.passthrough
            ? 'Файл уже в формате PNG — исходный файл возвращён без перекодирования.'
            : 'Размер после конвертации больше исходного из-за особенностей выбранного формата.';
      } else if (rotateMode || adjustMode) {
        warning.hidden = !result.passthrough;
        warning.textContent = 'Параметры не изменились — исходный файл возвращён без перекодирования.';
      } else if (watermarkMode) {
        warning.hidden = true;
      } else {
        warning.hidden = difference > 0;
        if (targetMode) {
          warning.textContent = difference < 0
            ? 'Результат больше оригинала, но укладывается в целевой размер.'
            : 'Исходный файл уже не превышает целевой размер и возвращён без перекодирования.';
        } else {
          warning.textContent = difference < 0 ? 'Результат больше оригинала.' : 'Размер результата равен оригиналу.';
        }
      }
    }

    const visible = pdfMode || running || dirty ? undefined : (collageMode ? aggregateResult : result);
    if (comparison) comparison.hidden = !visible;
    if (divider) divider.hidden = !visible;
    rotateControls?.applyPreview(!visible);
    adjustControls?.applyPreview(!visible);
    watermarkControls?.applyPreview(!visible);
    pdfControls?.syncPreview();
    if (collageMode && !visible) collageControls?.syncPreview();
    if (visible === shown) return;
    releaseResult();
    if (!visible) return;
    shown = visible;
    resultUrl = URL.createObjectURL(visible.blob);
    const image = new Image();
    image.alt = collageMode ? 'Готовый коллаж' : 'Обработанное фото';
    image.draggable = false;
    image.src = resultUrl;
    if (visible.blob.type === 'image/avif') {
      image.addEventListener('error', async () => {
        if (shown !== visible) return;
        try {
          const { renderAvifPreviewBlob } = await import('../core/avif.ts');
          const pngBlob = await renderAvifPreviewBlob(visible.blob, 1);
          if (shown !== visible || disposed) return;
          if (resultUrl) URL.revokeObjectURL(resultUrl);
          resultUrl = URL.createObjectURL(pngBlob);
          image.src = resultUrl;
        } catch { /* Ignore preview error if blob cannot be decoded. */ }
      }, { once: true });
    }
    if (collageControls) {
      collageControls.setResultImage(image);
      const previewTag = document.getElementById('preview-tag');
      if (previewTag) previewTag.textContent = 'Результат';
      return;
    }
    if (cropControls) {
      image.className = 'u-split__img';
      cropControls.setResultImage(image);
      return;
    }
    if (divider) divider.hidden = false;
    preview.classList.add('has-comparison');
    image.className = 'u-split__img u-result';
    const label = document.createElement('span');
    label.className = 'u-tag u-tag-result';
    label.textContent = 'Результат';
    required('comparison-image').append(image, label);
    setComparison(Number(split?.value ?? 50));
  }

  function setComparison(value: number) {
    if (!split || !divider) return;
    const clamped = Math.round(Math.min(100, Math.max(0, Number.isFinite(value) ? value : 50)));
    const text = String(clamped);
    if (split.value !== text) split.value = text;
    preview.style.setProperty('--comparison', text + '%');
    divider.setAttribute('aria-valuenow', text);
    divider.setAttribute('aria-valuetext', text + '%');
  }

  function setComparisonFromClientX(clientX: number) {
    const rect = preview.getBoundingClientRect();
    if (!rect.width) return;
    setComparison(((clientX - rect.left) / rect.width) * 100);
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    setComparisonFromClientX(event.clientX);
  }

  function onPointerUp(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    setComparisonFromClientX(event.clientX);
    endDrag(event.pointerId);
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    endDrag(event.pointerId);
  }

  divider?.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (divider.hidden || !preview.classList.contains('has-comparison')) return;
    event.preventDefault();
    if (activePointerId !== undefined) endDrag();
    activePointerId = event.pointerId;
    divider.classList.add('is-dragging');
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    try {
      divider.setPointerCapture(event.pointerId);
    } catch { /* Synthetic pointer events may not support capture. */ }
    setComparisonFromClientX(event.clientX);
  });

  divider?.addEventListener('keydown', event => {
    if (divider.hidden || !preview.classList.contains('has-comparison') || !split) return;
    const step = event.shiftKey ? 10 : 1;
    const current = Number(split.value) || 0;
    let next: number | undefined;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = current - step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = current + step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    else if (event.key === 'PageDown') next = current - 10;
    else if (event.key === 'PageUp') next = current + 10;
    if (next === undefined) return;
    event.preventDefault();
    setComparison(next);
  });

  split?.addEventListener('input', () => setComparison(Number(split.value)));
  if (split) setComparison(Number(split.value));
  updateOptions();
  quality?.addEventListener('input', updateOptions);
  width?.addEventListener('change', updateOptions);
  targetSize?.addEventListener('input', () => { updateOptions(); render(); });
  targetUnit?.addEventListener('change', () => {
    if (!targetSize || !targetUnit) return;
    const current = Number(targetSize.value);
    if (targetUnit.value === 'MiB') {
      targetSize.min = '0.01';
      targetSize.max = '50';
      targetSize.step = '0.01';
      if (Number.isFinite(current) && current > 0) {
        targetSize.value = String(Math.min(50, Math.max(0.01, Math.round(current / 1024 * 100) / 100)));
      }
    } else {
      targetSize.min = '1';
      targetSize.max = '51200';
      targetSize.step = '1';
      if (Number.isFinite(current) && current > 0) {
        targetSize.value = String(Math.min(51200, Math.max(1, Math.round(current * 1024))));
      }
    }
    updateOptions();
    render();
  });
  panel.addEventListener('click', event => {
    const preset = (event.target as Element).closest<HTMLButtonElement>('[data-quality]');
    if (preset?.dataset.width && preset.dataset.quality && quality && width) {
      quality.value = preset.dataset.quality;
      width.value = preset.dataset.width;
      updateOptions();
      return;
    }
    const targetPreset = (event.target as Element).closest<HTMLButtonElement>('[data-target]');
    if (targetPreset?.dataset.target && targetPreset.dataset.unit && targetSize && targetUnit) {
      if (targetUnit.value !== targetPreset.dataset.unit) {
        targetUnit.value = targetPreset.dataset.unit;
        targetSize.min = '1';
        targetSize.max = '51200';
        targetSize.step = '1';
      }
      targetSize.value = targetPreset.dataset.target;
      updateOptions();
      render();
    }
  });
  reset.addEventListener('click', () => {
    if (resizeMode) {
      resizeControls?.reset();
    } else if (convertMode) {
      convertControls?.reset();
    } else if (heicMode) {
      heifControls?.reset();
    } else if (cropMode) {
      cropControls?.reset();
    } else if (rotateMode) {
      rotateControls?.reset();
      if (results.size) dirty = true;
    } else if (adjustMode) {
      adjustControls?.reset();
      if (results.size) dirty = true;
    } else if (pdfMode) {
      pdfControls?.reset();
      releaseAggregate();
    } else if (collageMode) {
      collageControls?.reset();
      releaseAggregate();
    } else if (watermarkMode) {
      watermarkControls?.reset();
      if (results.size) dirty = true;
    } else if (removeExifMode) {
      removeExifControls?.reset();
      if (results.size) dirty = true;
    } else if (targetMode && targetSize && targetUnit && allowResize) {
      targetUnit.value = 'KiB';
      targetSize.min = '1';
      targetSize.max = '51200';
      targetSize.step = '1';
      targetSize.value = '200';
      allowResize.checked = false;
    } else if (quality && width) {
      quality.value = '80';
      width.value = '0';
    }
    updateOptions();
    render();
  });
  resizeRetry?.addEventListener('click', () => {
    if (!allowResize) return;
    allowResize.checked = true;
    start.click();
  });
  start.addEventListener('click', async () => {
    if (running || checking() || !photos.length) return;
    const targetBytes = targetMode ? parseTargetBytes() : 0;
    if (targetMode && !targetBytes) {
      inputError = 'Укажите целевой размер от 1 КБ до 50 МБ.';
      render();
      targetSize?.focus();
      taskStatus.scrollIntoView({block:'nearest'});
      return;
    }
    let resizeOptions: ResizeOptions | undefined;
    if (resizeMode && resizeControls) {
      const parsed = resizeControls.readOptions();
      if ('error' in parsed) {
        inputError = parsed.error;
        render();
        resizeControls.focusInvalid();
        taskStatus.scrollIntoView({block:'nearest'});
        return;
      }
      resizeOptions = parsed;
    }
    let cropOptions: CropOptions | undefined;
    if (cropMode && cropControls) {
      const parsed = cropControls.readOptions();
      if ('error' in parsed) {
        inputError = parsed.error;
        render();
        cropControls.focusInvalid();
        taskStatus.scrollIntoView({block:'nearest'});
        return;
      }
      cropOptions = parsed;
    }
    let pdfOptions: PdfOptions | undefined;
    if (pdfMode && pdfControls) {
      const parsed = pdfControls.readOptions();
      if ('error' in parsed) {
        inputError = parsed.error;
        render();
        pdfControls.focusInvalid();
        taskStatus.scrollIntoView({block:'nearest'});
        return;
      }
      pdfOptions = parsed;
    }
    let watermarkOptions: WatermarkOptions | undefined;
    if (watermarkMode && watermarkControls) {
      const parsed = watermarkControls.readOptions();
      if ('error' in parsed) {
        inputError = parsed.error;
        render();
        watermarkControls.focusInvalid();
        taskStatus.scrollIntoView({block:'nearest'});
        return;
      }
      watermarkOptions = parsed;
    }
    inputError = '';
    dirty = false;
    const controller = new AbortController();
    running = controller;
    const compressOptions = {quality: Number(quality?.value ?? 80), maxWidth: Number(width?.value ?? 0)};
    const targetOptions = {targetBytes, allowResize: Boolean(allowResize?.checked)};
    const convertOptions: ConvertOptions | undefined = convertControls?.readOptions();
    const heifOptions: HeifOptions | undefined = heifControls?.readOptions();
    const rotateOptions: RotateOptions | undefined = rotateControls?.readOptions();
    const adjustOptions: AdjustOptions | undefined = adjustControls?.readOptions();
    const removeExifOptions: RemoveExifOptions | undefined = removeExifControls?.readOptions();
    const collageOptions: CollageOptions | undefined = collageControls?.readOptions();
    releaseDownloads();
    releaseAggregate();
    results.clear();
    usedTargets.clear();
    errors.clear();
    resizeNeeded.clear();
    photos.forEach(photo => states.set(photo, 'В очереди'));
    let done = 0, success = 0;
    total = pdfMode ? `Страниц: ${photos.length}` : collageMode ? `Фото: ${photos.length}` : `0 из ${photos.length} завершено`;
    redraw();
    cancel.focus({preventScroll:true});
    taskStatus.scrollIntoView({block:'nearest'});
    let retained = 0;
    if ((pdfMode && pdfOptions) || (collageMode && collageOptions)) {
      try {
        const id = crypto.randomUUID?.() ?? (pdfMode ? 'pdf' : 'collage');
        const job: WorkRequest = pdfMode
          ? {id, tool: 'photo-to-pdf', files: [...photos], options: pdfOptions!}
          : {id, tool: 'collage', files: [...photos], options: collageOptions!};
        const result = await runFile(job, controller.signal, event => {
          if (event.type !== 'running' || disposed) return;
          const idx = Math.min(photos.length - 1, Math.max(0, event.completed));
          if (event.stage === 'read' || event.stage === 'transform') {
            photos.forEach((p, i) => {
              if (i < idx) states.set(p, pdfMode ? 'Встроено' : 'Добавлено');
              else if (i === idx) states.set(p, stages[event.stage]);
            });
            total = `${pdfMode ? 'Страница' : 'Фото'} ${idx + 1} из ${photos.length}`;
          } else {
            photos.forEach(p => states.set(p, pdfMode ? 'Встроено' : 'Добавлено'));
            total = stages[event.stage];
          }
          render();
        });
        controller.signal.throwIfAborted();
        aggregateResult = result;
        photos.forEach(p => states.set(p, pdfMode ? 'В PDF' : 'В коллаже'));
        total = pdfMode ? `PDF готов · ${photos.length} стр.` : `Коллаж готов · ${photos.length} фото`;
      } catch (error) {
        if (!controller.signal.aborted) {
          const code = error instanceof ImageError ? error.code : (pdfMode ? 'pdf-failed' : 'collage-failed');
          inputError = describeIssue({code});
          photos.forEach(p => states.set(p, 'Ошибка'));
          total = '';
        }
      }
      if (disposed) return;
      if (controller.signal.aborted) {
        photos.forEach(p => states.set(p, 'Отменено'));
        total = 'Отменено';
      }
      running = undefined;
      const restoreFocus = document.activeElement === cancel || document.activeElement === document.body;
      redraw();
      if (restoreFocus) {
        (download.hidden ? start : download).focus({preventScroll:true});
        taskStatus.scrollIntoView({block:'nearest'});
      }
      return;
    }
    for (const [index, photo] of photos.entries()) {
      if (controller.signal.aborted) break;
      try {
        const id = crypto.randomUUID?.() ?? String(index);
        const job: WorkRequest = targetMode
          ? {id, tool: 'compress-target', files: [photo], options: targetOptions}
          : resizeMode
            ? {id, tool: 'resize', files: [photo], options: resizeOptions!}
            : convertMode
              ? {id, tool: 'convert', files: [photo], options: convertOptions!}
              : cropMode
                ? {id, tool: 'crop', files: [photo], options: cropOptions!}
                : rotateMode
                  ? {id, tool: 'rotate', files: [photo], options: rotateOptions!}
                  : adjustMode
                    ? {id, tool: 'adjust', files: [photo], options: adjustOptions!}
                    : removeExifMode
                      ? {id, tool: 'remove-exif', files: [photo], options: removeExifOptions!}
                      : heicMode
                        ? {id, tool: 'heic-to-jpg', files: [photo], options: heifOptions!}
                        : watermarkMode
                        ? {id, tool: 'watermark', files: [photo], options: watermarkOptions!}
                        : {id, tool: 'compress', files: [photo], options: compressOptions};
        const result = await runFile(job, controller.signal, event => {
          if (event.type !== 'running' || disposed) return;
          states.set(photo, stages[event.stage]);
          render();
        });
        controller.signal.throwIfAborted();
        const size = result.blob.size + (result.originalPreview?.size ?? 0);
        if (retained + size > 128 * 1024 * 1024) throw new ImageError('result-limit');
        retained += size;
        results.set(photo, result);
        if (targetMode) usedTargets.set(photo, targetBytes);
        states.set(photo, 'Готово');
        success++;
      } catch (error) {
        if (controller.signal.aborted) break;
        const code = error instanceof ImageError ? error.code : 'encode-failed';
        const message = describeIssue({code});
        states.set(photo, message);
        errors.set(photo, message);
        if (code === 'target-resize-needed' || code === 'target-png-resize-needed' || code === 'target-worker-resize') {
          resizeNeeded.add(photo);
        }
      }
      done++;
      total = `${done} из ${photos.length} завершено`;
      if (!disposed) render();
    }
    if (disposed) return;
    for (const photo of photos.slice(done)) states.set(photo, 'Отменено');
    total = controller.signal.aborted ? `Отменено · Готово ${success} из ${photos.length}`
      : `Готово ${success} из ${photos.length}`;
    running = undefined;
    const restoreFocus = document.activeElement === cancel || document.activeElement === document.body;
    redraw();
    if (restoreFocus) {
      (download.hidden ? start : download).focus({preventScroll:true});
      taskStatus.scrollIntoView({block:'nearest'});
    }
  });
  cancel.addEventListener('click', () => {
    running?.abort();
    render();
  });
  download.addEventListener('click', () => {
    if (aggregateMode) {
      if (!aggregateResult) return;
      if (!aggregateDownloadUrl) aggregateDownloadUrl = URL.createObjectURL(aggregateResult.blob);
      const anchor = document.createElement('a');
      anchor.href = aggregateDownloadUrl;
      anchor.download = aggregateResult.name;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      return;
    }
    const photo = selected();
    const result = photo && results.get(photo);
    if (!photo || !result) return;
    let url = downloadUrls.get(photo);
    if (!url) {
      url = URL.createObjectURL(result.blob);
      downloadUrls.set(photo, url);
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = result.name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  });

  return {
    render,
    syncPreview() {
      const photo = selected();
      const result = photo && results.get(photo);
      const visible = pdfMode || running || dirty ? undefined : result;
      rotateControls?.applyPreview(!visible);
      adjustControls?.applyPreview(!visible);
      watermarkControls?.applyPreview(!visible);
      pdfControls?.syncPreview();
    },
    invalidateAggregate() {
      if (!aggregateMode) return;
      releaseAggregate();
      total = '';
    },
    get running() { return Boolean(running); },
    originalPreview: (photo: LocalPhoto) => results.get(photo)?.originalPreview,
    forget(photo: LocalPhoto) {
      const url = downloadUrls.get(photo);
      if (url) URL.revokeObjectURL(url);
      downloadUrls.delete(photo);
      results.delete(photo);
      usedTargets.delete(photo);
      states.delete(photo);
      errors.delete(photo);
      resizeNeeded.delete(photo);
      collageControls?.forgetPhoto(photo);
      releaseAggregate();
      total = '';
      if (lastPhoto === photo) lastPhoto = undefined;
    },
    clearAll() {
      releaseDownloads();
      collageControls?.clearThumbs();
      releaseAggregate();
      results.clear();
      usedTargets.clear();
      states.clear();
      errors.clear();
      resizeNeeded.clear();
      total = '';
      inputError = '';
      dirty = false;
      lastPhoto = undefined;
      releaseResult();
    },
    dispose() {
      disposed = true;
      running?.abort();
      window.removeEventListener('pagehide', releaseDownloads);
      releaseDownloads();
      releaseAggregate();
      results.clear();
      usedTargets.clear();
      states.clear();
      errors.clear();
      resizeNeeded.clear();
      releaseResult();
      cropControls?.dispose();
      pdfControls?.dispose();
      watermarkControls?.dispose();
      collageControls?.dispose();
    },
  };
}

export function printOriginal(photo: LocalPhoto) {
  if (!photo.header) return '';
  const {width, height} = orientedSize(photo.header);
  return `${width} × ${height} px`;
}
