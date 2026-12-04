import { runFile } from '../core/engine.ts';
import { describeIssue } from '../core/errors.ts';
import { formatSize } from '../core/files.ts';
import { ImageError, orientedSize } from '../core/headers.ts';
import type { Artifact, LocalPhoto } from '../core/types.ts';
import { required } from './dom.ts';

export const compressionNote = 'Перекодирование может удалить метаданные и изменить цветовой профиль. Размер результата зависит от снимка.';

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

const stages = {read:'Проверка файла', decode:'Декодирование', transform:'Подготовка изображения', encode:'Кодирование', export:'Проверка результата'};
const bytes = new Intl.NumberFormat('ru');
const format = (mime: string) => mime === 'image/jpeg' ? 'JPEG' : mime === 'image/png' ? 'PNG' : 'WebP';

export function mountCompression(photos: LocalPhoto[], selected: () => LocalPhoto | undefined, redraw: () => void, checking: () => boolean) {
  const panel = required<HTMLFieldSetElement>('compress-settings');
  const start = required<HTMLButtonElement>('compress-start');
  const cancel = required<HTMLButtonElement>('compress-cancel');
  const reset = required<HTMLButtonElement>('compress-reset');
  const download = required<HTMLButtonElement>('compress-download');
  const quality = required<HTMLInputElement>('quality');
  const width = required<HTMLSelectElement>('max-width');
  const status = required('compression-state');
  const taskStatus = required('compression-feedback');
  const errorStatus = required('compression-error');
  const progress = required('compression-progress');
  const comparison = required('comparison-controls');
  const split = required<HTMLInputElement>('comparison-position');
  const preview = required('preview');
  const results = new Map<LocalPhoto, Artifact>();
  const states = new Map<LocalPhoto, string>();
  const errors = new Map<LocalPhoto, string>();
  const downloadUrls = new Map<LocalPhoto, string>();
  let running: AbortController | undefined;
  let disposed = false;
  let total = '';
  let resultUrl: string | undefined;
  let shown: Artifact | undefined;

  function releaseDownloads() {
    downloadUrls.forEach(url => URL.revokeObjectURL(url));
    downloadUrls.clear();
  }
  window.addEventListener('pagehide', releaseDownloads);

  function releaseResult() {
    preview.classList.remove('has-comparison');
    required('comparison-image').replaceChildren();
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = undefined;
    shown = undefined;
  }

  function updateOptions() {
    required('quality-value').textContent = quality.value + '%';
    panel.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.quality === quality.value && button.dataset.width === width.value);
    });
  }

  function render() {
    const photo = selected();
    const result = photo && results.get(photo);
    start.disabled = !photo || Boolean(running) || checking();
    cancel.hidden = !running;
    cancel.disabled = Boolean(running?.signal.aborted);
    panel.disabled = reset.disabled = !photo || Boolean(running);
    const showQuality = Boolean(photo && photo.mime !== 'image/png');
    required('quality-wrap').hidden = required('quality-presets').hidden = !showQuality;
    required('same-format').textContent = photo
      ? 'Как у оригинала · ' + format(photo.mime) : 'Как у оригинала';
    progress.hidden = !running;
    const issue = photo && errors.get(photo);
    const summary = [total, photo ? issue ? '' : states.get(photo) : 'Выберите фото.'].filter(Boolean).join(' · ');
    if (status.textContent !== summary) status.textContent = summary;
    errorStatus.hidden = !issue;
    if (errorStatus.textContent !== (issue ?? '')) errorStatus.textContent = issue ?? '';
    document.querySelectorAll<HTMLElement>('#queue-tabs [data-file-state]').forEach((item, index) => {
      item.textContent = states.get(photos[index]) ?? 'Файл загружен';
    });

    download.hidden = comparison.hidden = !result;
    const warning = required('size-warning');
    const resultSize = required('result-size');
    const savings = required('savings');
    warning.hidden = true;
    resultSize.textContent = savings.textContent = '—';
    resultSize.removeAttribute('title');
    savings.removeAttribute('title');
    if (result) {
      const difference = photo.original.size - result.blob.size;
      const percent = new Intl.NumberFormat('ru', {maximumFractionDigits: 2}).format(100 * difference / photo.original.size);
      resultSize.textContent = `${formatSize(result.blob.size)} · ${result.width} × ${result.height} px · ${format(result.blob.type)}`;
      resultSize.title = bytes.format(result.blob.size) + ' Б';
      savings.textContent = `${difference < 0 ? '−' : ''}${formatSize(Math.abs(difference))} (${percent}%)`;
      savings.title = bytes.format(difference) + ' Б';
      warning.hidden = difference > 0;
      warning.textContent = difference < 0 ? 'Результат больше оригинала.' : 'Размер результата равен оригиналу.';
    }

    const visible = running ? undefined : result;
    comparison.hidden = !visible;
    if (visible === shown) return;
    releaseResult();
    if (!visible) return;
    shown = visible;
    preview.classList.add('has-comparison');
    const image = new Image();
    image.className = 'u-split__img u-result';
    image.alt = 'Обработанное фото';
    resultUrl = URL.createObjectURL(visible.blob);
    image.src = resultUrl;
    const label = document.createElement('span');
    label.className = 'u-tag u-tag-result';
    label.textContent = 'Результат';
    required('comparison-image').append(image, label);
  }

  function updateSplit() {
    preview.style.setProperty('--comparison', split.value + '%');
  }
  split.addEventListener('input', updateSplit);
  updateSplit();
  updateOptions();
  quality.addEventListener('input', updateOptions);
  width.addEventListener('change', updateOptions);
  panel.addEventListener('click', event => {
    const preset = (event.target as Element).closest<HTMLButtonElement>('[data-quality]');
    if (!preset?.dataset.width || !preset.dataset.quality) return;
    quality.value = preset.dataset.quality;
    width.value = preset.dataset.width;
    updateOptions();
  });
  reset.addEventListener('click', () => {
    quality.value = '80';
    width.value = '0';
    updateOptions();
  });
  start.addEventListener('click', async () => {
    if (running || checking() || !photos.length) return;
    const controller = new AbortController();
    running = controller;
    const options = {quality: Number(quality.value), maxWidth: Number(width.value)};
    releaseDownloads();
    results.clear();
    errors.clear();
    photos.forEach(photo => states.set(photo, 'В очереди'));
    let done = 0, success = 0;
    total = `0 из ${photos.length} завершено`;
    redraw();
    cancel.focus({preventScroll:true});
    taskStatus.scrollIntoView({block:'nearest'});
    let retained = 0;
    for (const [index, photo] of photos.entries()) {
      if (controller.signal.aborted) break;
      try {
        const result = await runFile({id: crypto.randomUUID?.() ?? String(index), tool:'compress', files:[photo], options},
          controller.signal, event => {
            if (event.type !== 'running' || disposed) return;
            states.set(photo, stages[event.stage]);
            render();
          });
        controller.signal.throwIfAborted();
        const size = result.blob.size + (result.originalPreview?.size ?? 0);
        if (retained + size > 128 * 1024 * 1024) throw new ImageError('result-limit');
        retained += size;
        results.set(photo, result);
        states.set(photo, 'Готово');
        success++;
      } catch (error) {
        if (controller.signal.aborted) break;
        const message = describeIssue({code: error instanceof ImageError ? error.code : 'encode-failed'});
        states.set(photo, message);
        errors.set(photo, message);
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
    get running() { return Boolean(running); },
    originalPreview: (photo: LocalPhoto) => results.get(photo)?.originalPreview,
    forget(photo: LocalPhoto) {
      const url = downloadUrls.get(photo);
      if (url) URL.revokeObjectURL(url);
      downloadUrls.delete(photo);
      results.delete(photo);
      states.delete(photo);
      errors.delete(photo);
      total = '';
    },
    dispose() {
      disposed = true;
      running?.abort();
      window.removeEventListener('pagehide', releaseDownloads);
      releaseDownloads();
      results.clear();
      states.clear();
      errors.clear();
      releaseResult();
    },
  };
}

export function printOriginal(photo: LocalPhoto) {
  if (!photo.header) return '';
  const {width, height} = orientedSize(photo.header);
  return `${width} × ${height} px`;
}
