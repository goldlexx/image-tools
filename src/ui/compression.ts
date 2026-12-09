import { triggerDownload } from '../core/download.ts';
import { trackGoal } from '../core/analytics.ts';
import { COLLAGE_MIN_FILES } from '../core/collage.ts';
import { runFile } from '../core/engine.ts';
import { describeIssue } from '../core/errors.ts';
import { formatSize, maxFileBytes } from '../core/files.ts';
import { ImageError, orientedSize } from '../core/headers.ts';
import type { AdjustOptions, Artifact, CollageOptions, ConvertOptions, CropOptions, HeifOptions, LocalPhoto, PdfOptions, RemoveExifOptions, ResizeOptions, RotateOptions, WatermarkOptions, WorkRequest } from '../core/types.ts';
import { buildZipBlob } from '../core/zip.ts';
import { getLocale, type Lang } from '../i18n.ts';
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

export const compressionNote = getLocale('ru').tools.compress.note;
export const targetNote = getLocale('ru').tools['compress-target'].note;

export function compressionFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const c = t.comp;
  return `
    <div class="u-field" id="quality-presets">
      <span class="u-label">${c.presetsLabel}</span>
      <div class="u-preset-list" role="group" aria-label="${c.presetsAria}">
        <button type="button" class="u-chip" data-quality="80" data-width="2560">${c.presetWeb}</button>
        <button type="button" class="u-chip" data-quality="45" data-width="1920">${c.presetMessenger}</button>
      </div>
    </div>
    <div class="u-field" id="quality-wrap">
      <label class="u-row-between u-label" for="quality">${c.qualityJpgWebp} <output class="u-badge t-num" id="quality-value" for="quality">80%</output></label>
      <input id="quality" type="range" min="15" max="100" value="80" class="range-input">
    </div>
    <p class="u-note" id="compress-png-note" hidden>${c.pngCompressNote}</p>
    <div class="u-field"><span class="u-label">${c.outputFormat}</span><span id="same-format">${c.sameAsOriginal}</span></div>
    <label class="u-field">
      <span class="u-label">${c.maxWidth}</span>
      <select class="select" id="max-width"><option value="0">${c.originalSizeOpt}</option><option value="2560">2560 ${t.units.px}</option><option value="1920">1920 ${t.units.px}</option><option value="1200">1200 ${t.units.px}</option></select>
    </label>`;
}

export function targetFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const c = t.comp;
  return `
    <div class="u-field" id="target-presets">
      <span class="u-label">${c.targetPresets}</span>
      <div class="u-target-presets" role="group" aria-label="${c.targetAria}">
        ${[500, 300, 200, 100, 50].map(kib =>
          `<button type="button" class="u-chip u-chip--compact ${kib === 200 ? 'is-active' : ''}" data-target="${kib}" data-unit="KiB">${kib} ${t.units.KiB}</button>`).join('')}
      </div>
    </div>
    <div class="u-field">
      <label class="u-label" for="target-size">${c.targetMaxLabel}</label>
      <div class="u-target-row">
        <input id="target-size" type="number" class="input t-num" value="200" min="1" max="51200" step="1">
        <select id="target-unit" class="select u-unit-select" aria-label="${c.targetUnitAria}">
          <option value="KiB" selected>${t.units.KiB}</option>
          <option value="MiB">${t.units.MiB}</option>
        </select>
      </div>
    </div>
    <div class="u-field"><span class="u-label">${c.outputFormat}</span><span id="same-format">${c.sameAsOriginal}</span></div>
    <label class="u-field u-setting-check">
      <span class="u-label">${c.allowResizeCheck}</span>
      <input type="checkbox" id="allow-resize">
    </label>`;
}

const format = (mime: string) =>
  mime === 'image/jpeg' ? 'JPEG'
    : mime === 'image/png' ? 'PNG'
      : mime === 'image/avif' ? 'AVIF'
        : mime === 'image/heic' ? 'HEIC'
          : mime === 'image/heif' ? 'HEIF'
            : 'WebP';

export interface CompressionDockState {
  running: boolean;
  canStart: boolean;
  hasDownload: boolean;
  hasDownloadAll: boolean;
  readyCount: number;
  statusText: string;
}

export function mountCompression(
  photos: LocalPhoto[],
  selected: () => LocalPhoto | undefined,
  redraw: () => void,
  checking: () => boolean,
  mode: 'compress' | 'compress-target' | 'resize' | 'convert' | 'crop' | 'rotate' | 'adjust' | 'photo-to-pdf' | 'watermark' | 'remove-exif' | 'collage' | 'heic-to-jpg' = 'compress',
  pdfNav?: { getIndex: () => number; moveBy: (delta: -1 | 1) => void; selectIndex?: (index: number) => void },
  lang: Lang = 'ru',
  onStateChange?: (dock: CompressionDockState) => void,
) {
  const t = getLocale(lang);
  const c = t.comp;
  const bytes = new Intl.NumberFormat(lang);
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
    read: targetMode || pdfMode || collageMode ? c.stagesMode.prepare : c.stagesMode.check,
    decode: c.stages.decode,
    transform: resizeMode ? c.stagesMode.resize
      : cropMode ? c.stagesMode.crop
        : rotateMode ? c.stagesMode.rotate
          : adjustMode ? c.stagesMode.adjust
            : watermarkMode ? c.stagesMode.watermark
              : removeExifMode ? c.stagesMode.removeExif
                : collageMode ? c.stagesMode.collageAdd
                  : pdfMode ? c.stagesMode.pdfPage
                    : c.stagesMode.imagePrep,
    search: c.stages.search,
    resize: c.stages.resize,
    encode: pdfMode ? c.stagesMode.pdfEncode : collageMode ? c.stagesMode.collageEncode : c.stages.encode,
    export: c.stages.export,
  };
  const panel = required<HTMLFieldSetElement>('compress-settings');
  const start = required<HTMLButtonElement>('compress-start');
  const cancel = required<HTMLButtonElement>('compress-cancel');
  const reset = required<HTMLButtonElement>('compress-reset');
  const download = required<HTMLButtonElement>('compress-download');
  const downloadAll = document.getElementById('compress-download-all') as HTMLButtonElement | null;
  const downloadAllLabel = document.getElementById('compress-download-all-label');
  const quality = document.querySelector<HTMLInputElement>('#quality');
  const width = document.querySelector<HTMLSelectElement>('#max-width');
  const pngNote = document.getElementById('compress-png-note');
  const targetSize = document.querySelector<HTMLInputElement>('#target-size');
  const targetUnit = document.querySelector<HTMLSelectElement>('#target-unit');
  const allowResize = document.querySelector<HTMLInputElement>('#allow-resize');
  const resizeRetry = document.querySelector<HTMLButtonElement>('#target-resize-retry');
  const widthRetry = document.querySelector<HTMLButtonElement>('#compress-width-retry');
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
  const widthRetryNeeded = new Set<LocalPhoto>();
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
  let batchZipUrl: string | undefined;
  let batchZipController: AbortController | undefined;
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
      if (previewTag) previewTag.textContent = t.ws.tagCollage;
    }
  }
  const markDirty = () => {
    inputError = '';
    if (results.size) dirty = true;
    render();
  };
  const resizeControls = resizeMode ? mountResizeControls(panel, selected, markDirty, lang) : undefined;
  const convertControls = convertMode ? mountConvertControls(panel, markDirty, lang) : undefined;
  const heifControls = heicMode ? mountHeifControls(panel, markDirty, lang) : undefined;
  const cropControls = cropMode ? mountCropControls(panel, preview, selected, markDirty, lang) : undefined;
  const rotateControls = rotateMode ? mountRotateControls(panel, preview, selected, markDirty, lang) : undefined;
  const adjustControls = adjustMode ? mountAdjustControls(panel, preview, selected, markDirty, lang) : undefined;
  const pdfControls = pdfMode ? mountPdfControls(
    panel,
    preview,
    selected,
    () => photos.length,
    () => pdfNav?.getIndex() ?? 0,
    delta => pdfNav?.moveBy(delta),
    () => { inputError = ''; releaseAggregate(); render(); },
    lang,
  ) : undefined;
  const watermarkControls = watermarkMode ? mountWatermarkControls(panel, preview, selected, markDirty, lang) : undefined;
  const removeExifControls = removeExifMode ? mountRemoveExifControls(panel, selected, markDirty, lang) : undefined;
  const collageControls = collageMode ? mountCollageControls(
    panel,
    preview,
    () => photos,
    () => pdfNav?.getIndex() ?? 0,
    delta => pdfNav?.moveBy(delta),
    index => pdfNav?.selectIndex?.(index),
    () => { inputError = ''; releaseAggregate(); render(); },
    lang,
    () => { if (!running && !disposed) render(); },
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

  function releaseZip() {
    batchZipController?.abort();
    batchZipController = undefined;
    if (downloadAll) downloadAll.disabled = false;
    if (batchZipUrl) {
      URL.revokeObjectURL(batchZipUrl);
      batchZipUrl = undefined;
    }
  }
  function releaseDownloads() {
    downloadUrls.forEach(url => URL.revokeObjectURL(url));
    downloadUrls.clear();
    releaseZip();
  }
  function onPageHide() {
    releaseDownloads();
    if(pdfMode){
      running?.abort();
      releaseAggregate();
      releaseResult();
      download.hidden=true;
      if(!running){total='';photos.forEach(photo=>states.set(photo,c.queued));}
    }
  }
  window.addEventListener('pagehide', onPageHide);

  function releaseResult() {
    endDrag();
    if (divider) divider.hidden = true;
    preview.classList.remove('has-comparison', 'has-side-comparison');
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
        goal.textContent = parsed ? formatSize(parsed, lang) : '—';
      }
    }
  }

  function render() {
    const photo = selected();
    const result = photo && results.get(photo);
    start.disabled = !photo || Boolean(running) || checking() || (collageMode && (photos.length < COLLAGE_MIN_FILES || Boolean(collageControls?.hasInvalidRatio())));
    cancel.hidden = !running;
    cancel.disabled = Boolean(running?.signal.aborted);
    panel.disabled = reset.disabled = !photo || Boolean(running);
    if (mode === 'compress') {
      const isPng = Boolean(photo && photo.mime === 'image/png');
      const showQuality = Boolean(photo && !isPng);
      required('quality-wrap').hidden = required('quality-presets').hidden = !showQuality;
      if (pngNote) pngNote.hidden = !isPng;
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
        ? `${c.sameAsOriginal} · ${format(photo.mime)}${(targetMode || resizeMode || rotateMode || adjustMode || watermarkMode) && photo.mime === 'image/png' ? c.losslessHint : ''}`
        : c.sameAsOriginal;
    }
    progress.hidden = !running;
    const issue = inputError || (photo && errors.get(photo));
    const photoState = photo ? states.get(photo) : undefined;
    const emptyHint = collageMode && photos.length === 1
      ? c.addMoreCollage
      : dirty && !running
        ? c.dirtyHint
        : photo
          ? (issue ? '' : (photos.length === 1 && photoState === c.done && total ? '' : photoState))
          : c.choosePhotoHint;
    const summary = collageControls?.hasInvalidRatio() ? collageControls.invalidRatioMessage() : [total, emptyHint].filter(Boolean).join(' · ');
    if (status.textContent !== summary) status.textContent = summary;
    errorStatus.hidden = !issue;
    if (errorStatus.textContent !== (issue ?? '')) errorStatus.textContent = issue ?? '';
    if (resizeRetry) {
      resizeRetry.hidden = Boolean(running || !photo || !resizeNeeded.has(photo) || allowResize?.checked);
    }
    if (widthRetry) {
      const showWidthRetry = Boolean(!running && mode === 'compress' && photo && widthRetryNeeded.has(photo) && Number(width?.value ?? 0) === 0);
      widthRetry.hidden = !showWidthRetry;
      if (showWidthRetry) {
        const headerW = photo?.header ? orientedSize(photo.header).width : 0;
        const suggested = headerW > 2560 ? 2560 : 1200;
        widthRetry.dataset.retryWidth = String(suggested);
        widthRetry.textContent = t.ws.limitWidthRetry(suggested);
      }
    }
    document.querySelectorAll<HTMLElement>('#queue-tabs [data-file-state]').forEach((item, index) => {
      const detail = errors.get(photos[index]) || (!running && !aggregateResult && collageControls?.isPreviewUnavailable(photos[index]) ? describeIssue({code:'preview-unavailable'}, lang) : undefined);
      item.textContent = detail ? c.errorWord : (states.get(photos[index]) ?? c.loaded);
      item.title = detail ?? '';
    });

    const activeResult = aggregateMode ? aggregateResult : (dirty ? undefined : result);
    const readyResults = aggregateMode ? [] : photos.map(p => results.get(p)).filter((r): r is Artifact => Boolean(r));
    const showDownloadAll = !aggregateMode && !dirty && !running && readyResults.length > 1;
    download.hidden = !activeResult;
    if (downloadAll) {
      downloadAll.hidden = !showDownloadAll;
      if (showDownloadAll && downloadAllLabel) downloadAllLabel.textContent = t.ws.downloadAll(readyResults.length);
    }
    start.className = activeResult ? 'btn btn--secondary' : 'btn btn--primary';
    download.className = (!showDownloadAll && activeResult) ? 'btn btn--primary' : 'btn btn--secondary';
    if (downloadAll) downloadAll.className = showDownloadAll ? 'btn btn--primary' : 'btn btn--secondary';
    if (comparison) comparison.hidden = !activeResult;
    onStateChange?.({
      running: Boolean(running),
      canStart: !start.disabled,
      hasDownload: Boolean(activeResult),
      hasDownloadAll: showDownloadAll,
      readyCount: readyResults.length,
      statusText: summary,
    });
    const warning = required('size-warning');
    const resultSize = required('result-size');
    const savings = document.getElementById('savings');
    const savingsLabel = document.getElementById('savings-label');
    if (convertMode && savingsLabel) savingsLabel.textContent = t.ws.metricSavings;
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
      targetGoal.textContent = previewTarget ? formatSize(previewTarget, lang) : '—';
      if (previewTarget) targetGoal.title = bytes.format(previewTarget) + ' ' + t.units.B;
      else targetGoal.removeAttribute('title');
    }
    if (resultRes) resultRes.textContent = '—';
    if (resultQual) resultQual.textContent = '—';
    if (pdfMode && pdfControls) {
      if (pdfPages) pdfPages.textContent = photos.length ? String(photos.length) : '—';
      if (resultRes) resultRes.textContent = pdfControls.describeFormat();
      if (aggregateResult) {
        resultSize.textContent = formatSize(aggregateResult.blob.size, lang);
        resultSize.title = bytes.format(aggregateResult.blob.size) + ' ' + t.units.B;
      }
    } else if (collageMode && collageControls) {
      if (pdfPages) pdfPages.textContent = photos.length ? String(photos.length) : '—';
      if (resultRes) {
        resultRes.textContent = aggregateResult
          ? `${aggregateResult.width} × ${aggregateResult.height} ${t.units.px} · ${format(aggregateResult.blob.type)}`
          : collageControls.describeOutput();
      }
      if (aggregateResult) {
        resultSize.textContent = formatSize(aggregateResult.blob.size, lang);
        resultSize.title = bytes.format(aggregateResult.blob.size) + ' ' + t.units.B;
      }
    } else if (result && !dirty) {
      const difference = photo.original.size - result.blob.size;
      const percent = new Intl.NumberFormat(lang, {maximumFractionDigits: 2}).format(100 * difference / photo.original.size);
      resultSize.textContent = targetMode || resizeMode || cropMode
        ? `${formatSize(result.blob.size, lang)} · ${format(result.blob.type)}`
        : `${formatSize(result.blob.size, lang)} · ${result.width} × ${result.height} ${t.units.px} · ${format(result.blob.type)}`;
      resultSize.title = bytes.format(result.blob.size) + ' ' + t.units.B;
      if (savings && resizeMode) {
        const src = photo.header ? orientedSize(photo.header) : { width: result.width, height: result.height };
        const pctW = Math.round(result.width * 1000 / src.width) / 10;
        const pctH = Math.round(result.height * 1000 / src.height) / 10;
        const pctFmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
        if (result.width === src.width && result.height === src.height) {
          savings.textContent = '100% (0%)';
        } else if (Math.abs(pctW - pctH) <= 0.5) {
          const delta = Math.round((pctW - 100) * 10) / 10;
          savings.textContent = `${pctFmt.format(pctW)}% (${delta > 0 ? '+' : '−'}${pctFmt.format(Math.abs(delta))}%)`;
        } else {
          savings.textContent = `${pctFmt.format(pctW)}% × ${pctFmt.format(pctH)}%`;
        }
        savings.title = `${src.width}×${src.height} → ${result.width}×${result.height} ${t.units.px}`;
      } else if (removeExifMode && savings) {
        const meta = result.metadata;
        if (meta?.mode === 'binary') {
          savings.textContent = meta.removedBytes > 0 ? formatSize(meta.removedBytes, lang) : c.noMetaRemoved;
          savings.title = bytes.format(meta.removedBytes) + ' ' + t.units.B;
        } else {
          savings.textContent = difference > 0 ? formatSize(difference, lang) : c.cleaned;
        }
      } else if (savings) {
        if (convertMode && difference < 0) {
          if (savingsLabel) savingsLabel.textContent = t.ws.metricSizeIncrease;
          savings.textContent = `+${formatSize(-difference, lang)} (+${new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(-100 * difference / photo.original.size)}%)`;
          savings.title = '+' + bytes.format(-difference) + ' ' + t.units.B;
        } else {
          savings.textContent = `${difference < 0 ? '−' : ''}${formatSize(Math.abs(difference), lang)} (${percent}%)`;
          savings.title = bytes.format(difference) + ' ' + t.units.B;
        }
      }
      if (resultRes) resultRes.textContent = `${result.width} × ${result.height} ${t.units.px}`;
      if (resultQual) {
        if (removeExifMode && result.metadata) {
          resultQual.textContent = result.metadata.mode === 'binary'
            ? c.noReencode + (result.metadata.keptIcc ? c.iccKept : '')
            : c.exifReencoded;
        } else {
          const qualLabel = result.passthrough
            ? c.noReencode
            : result.quality !== undefined
              ? result.quality + '%'
              : c.lossless;
          resultQual.textContent = `${qualLabel} · ${format(result.blob.type)}`;
        }
      }
      if (cropMode) {
        warning.hidden = true;
      } else if (removeExifMode) {
        if (result.metadata?.mode === 'reencoded') {
          warning.hidden = false;
          warning.textContent = c.warnExifRotated;
        } else if (result.metadata?.mode === 'binary' && result.metadata.removedBytes === 0) {
          warning.hidden = false;
          warning.textContent = c.warnNoMetaFound;
        } else {
          warning.hidden = true;
        }
      } else if (resizeMode) {
        warning.hidden = !result.passthrough && difference >= 0;
        warning.textContent = result.passthrough
          ? c.warnUnchanged
          : c.warnResizeLarger;
      } else if (convertMode || heicMode) {
        warning.hidden = !result.passthrough && difference >= 0;
        warning.textContent = heicMode
          ? c.warnHeicLarger
          : result.passthrough
            ? c.warnAlreadyPng
            : c.warnConvertLarger;
      } else if (rotateMode || adjustMode) {
        warning.hidden = !result.passthrough;
        warning.textContent = c.warnUnchanged;
      } else if (watermarkMode) {
        warning.hidden = true;
      } else {
        warning.hidden = difference > 0;
        if (targetMode) {
          warning.textContent = difference < 0
            ? c.warnTargetLargerFits
            : c.warnTargetAlreadySmaller;
        } else {
          warning.textContent = result.passthrough ? c.warnCompressionKeptOriginal : difference < 0 ? c.warnResultLarger : c.warnResultEqual;
        }
      }
    }

    const visible = pdfMode || running || dirty ? undefined : (collageMode ? aggregateResult : result);
    const angle = rotateControls?.readOptions().angle;
    const sideBySide = Boolean(visible && (angle === 90 || angle === 270));
    if (comparison) comparison.hidden = !visible || sideBySide;
    if (divider) divider.hidden = !visible || sideBySide;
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
    image.alt = collageMode ? t.ws.collageResultAlt : t.ws.comparisonResultAlt;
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
      if (previewTag) previewTag.textContent = t.ws.tagResult;
      return;
    }
    if (cropControls) {
      image.className = 'u-split__img';
      if (visible.blob.type !== 'image/jpeg') image.classList.add('is-alpha-preview');
      cropControls.setResultImage(image);
      return;
    }
    if (divider) divider.hidden = sideBySide;
    preview.classList.add(sideBySide ? 'has-side-comparison' : 'has-comparison');
    image.className = 'u-split__img u-result';
    if (visible.blob.type !== 'image/jpeg') image.classList.add('is-alpha-preview');
    const label = document.createElement('span');
    label.className = 'u-tag u-tag-result';
    label.textContent = t.ws.tagResult;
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
  quality?.addEventListener('input', () => { updateOptions(); markDirty(); });
  width?.addEventListener('change', () => { updateOptions(); markDirty(); });
  allowResize?.addEventListener('change', markDirty);
  targetSize?.addEventListener('input', () => { updateOptions(); markDirty(); });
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
    markDirty();
  });
  panel.addEventListener('click', event => {
    const preset = (event.target as Element).closest<HTMLButtonElement>('[data-quality]');
    if (preset?.dataset.width && preset.dataset.quality && quality && width) {
      quality.value = preset.dataset.quality;
      width.value = preset.dataset.width;
      updateOptions();
      markDirty();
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
      markDirty();
    }
  });
  reset.addEventListener('click', () => {
    if (resizeMode) {
      resizeControls?.reset();
      if (results.size) dirty = true;
    } else if (convertMode) {
      convertControls?.reset();
      if (results.size) dirty = true;
    } else if (heicMode) {
      heifControls?.reset();
      if (results.size) dirty = true;
    } else if (cropMode) {
      cropControls?.reset();
      if (results.size) dirty = true;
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
      if (results.size) dirty = true;
    } else if (quality && width) {
      quality.value = '80';
      width.value = '0';
      if (results.size) dirty = true;
    }
    updateOptions();
    render();
  });
  resizeRetry?.addEventListener('click', () => {
    if (!allowResize) return;
    allowResize.checked = true;
    dirty = false;
    start.click();
  });
  widthRetry?.addEventListener('click', () => {
    if (!width) return;
    const retryW = widthRetry.dataset.retryWidth || '2560';
    width.value = retryW;
    updateOptions();
    dirty = false;
    start.click();
  });
  start.addEventListener('click', async () => {
    if (running || checking() || !photos.length || collageControls?.hasInvalidRatio()) return;
    const targetBytes = targetMode ? parseTargetBytes() : 0;
    if (targetMode && !targetBytes) {
      inputError = c.invalidTargetRange;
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
    widthRetryNeeded.clear();
    photos.forEach(photo => states.set(photo, c.queued));
    let done = 0, success = 0;
    total = pdfMode ? c.pdfCountInit(photos.length) : collageMode ? c.collageCountInit(photos.length) : c.progressCount(0, photos.length);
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
              if (i < idx) states.set(p, pdfMode ? c.pdfEmbedded : c.collageAdded);
              else if (i === idx) states.set(p, stages[event.stage]);
            });
            total = pdfMode ? c.pdfPageProgress(idx + 1, photos.length) : c.collagePhotoProgress(idx + 1, photos.length);
          } else {
            photos.forEach(p => states.set(p, pdfMode ? c.pdfEmbedded : c.collageAdded));
            total = stages[event.stage];
          }
          render();
        });
        controller.signal.throwIfAborted();
        aggregateResult = result;
        photos.forEach(p => states.set(p, pdfMode ? c.inPdf : c.inCollage));
        total = pdfMode ? c.pdfReady(photos.length) : c.collageReady(photos.length);
        trackGoal('tool_process', { tool: mode, files: photos.length });
      } catch (error) {
        if (!controller.signal.aborted) {
          const code = error instanceof ImageError ? error.code : (pdfMode ? 'pdf-failed' : 'collage-failed');
          inputError = describeIssue({code}, lang);
          photos.forEach(p => states.set(p, c.errorWord));
          total = '';
        }
      }
      if (disposed) return;
      if (controller.signal.aborted) {
        photos.forEach(p => states.set(p, c.cancelled));
        total = c.cancelled;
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
        states.set(photo, c.done);
        success++;
      } catch (error) {
        if (controller.signal.aborted) break;
        const code = error instanceof ImageError ? error.code : 'encode-failed';
        const message = describeIssue({code}, lang);
        states.set(photo, message);
        errors.set(photo, message);
        if (code === 'target-resize-needed' || code === 'target-png-resize-needed' || code === 'target-worker-resize') {
          resizeNeeded.add(photo);
        }
        if (mode === 'compress' && (code === 'worker-resize-required' || code === 'width-required' || code === 'resize-limit')) {
          widthRetryNeeded.add(photo);
        }
      }
      done++;
      total = c.progressCount(done, photos.length);
      if (!disposed) render();
    }
    if (disposed) return;
    for (const photo of photos.slice(done)) states.set(photo, c.cancelled);
    total = controller.signal.aborted
      ? c.cancelledCount(success, photos.length)
      : success === 0 && photos.length > 0
        ? c.failedCount(photos.length)
        : c.doneCount(success, photos.length);
    if (success > 0) trackGoal('tool_process', { tool: mode, files: success });
    running = undefined;
    const restoreFocus = document.activeElement === cancel || document.activeElement === document.body;
    redraw();
    if (restoreFocus) {
      const targetFocus = downloadAll?.getClientRects().length ? downloadAll : (download.hidden ? start : download);
      targetFocus.focus({preventScroll:true});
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
      triggerDownload(aggregateDownloadUrl, aggregateResult.name);
      trackGoal('tool_download', { tool: mode });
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
    triggerDownload(url, result.name);
    trackGoal('tool_download', { tool: mode });
  });
  downloadAll?.addEventListener('click', async () => {
    const readyResults = photos.map(p => results.get(p)).filter((r): r is Artifact => Boolean(r));
    if (aggregateMode || dirty || running || readyResults.length < 2) return;
    if (!batchZipUrl) {
      if (batchZipController) return;
      const controller = new AbortController();
      batchZipController = controller;
      downloadAll.disabled = true;
      status.textContent = c.zipPacking;
      try {
        const zipBlob = await buildZipBlob(readyResults.map(r => ({ name: r.name, blob: r.blob })), controller.signal);
        if (disposed || controller.signal.aborted) return;
        batchZipUrl = URL.createObjectURL(zipBlob);
      } catch {
        if (controller.signal.aborted) return;
        inputError = c.zipFailed;
        render();
        return;
      } finally {
        if (batchZipController === controller) {
          batchZipController = undefined;
          downloadAll.disabled = false;
        }
      }
    }
    triggerDownload(batchZipUrl, `image-tools-${mode}.zip`);
    trackGoal('tool_download', { tool: mode, batch: 'zip', files: readyResults.length });
    render();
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
      releaseZip();
      results.delete(photo);
      usedTargets.delete(photo);
      states.delete(photo);
      errors.delete(photo);
      resizeNeeded.delete(photo);
      widthRetryNeeded.delete(photo);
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
      widthRetryNeeded.clear();
      total = '';
      inputError = '';
      dirty = false;
      lastPhoto = undefined;
      releaseResult();
    },
    dispose() {
      disposed = true;
      running?.abort();
      window.removeEventListener('pagehide', onPageHide);
      releaseDownloads();
      releaseAggregate();
      results.clear();
      usedTargets.clear();
      states.clear();
      errors.clear();
      resizeNeeded.clear();
      widthRetryNeeded.clear();
      releaseResult();
      cropControls?.dispose();
      pdfControls?.dispose();
      watermarkControls?.dispose();
      collageControls?.dispose();
    },
  };
}

export function printOriginal(photo: LocalPhoto, lang: Lang = 'ru') {
  if (!photo.header) return '';
  const {width, height} = orientedSize(photo.header);
  return `${width} × ${height} ${getLocale(lang).units.px}`;
}
