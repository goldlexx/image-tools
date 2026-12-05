import { resolveResizeSize } from '../core/compress.ts';
import { ImageError, orientedSize } from '../core/headers.ts';
import type { LocalPhoto, ResizeOptions } from '../core/types.ts';
import { required } from './dom.ts';

export const resizeNote = 'Сохраняет исходный формат и прозрачность без кадрирования. Перекодирование может удалить метаданные.';

const percentPresets = [25, 50, 75, 100, 125, 150, 200] as const;
const sizePresets = [
  ['HD', 1280, 720],
  ['Full HD', 1920, 1080],
  ['Квадрат', 1080, 1080],
  ['Вертикальный пост', 1080, 1350],
  ['История', 1080, 1920],
] as const;

export function resizeFields() {
  return `
    <div class="u-field">
      <span class="u-label">Способ изменения</span>
      <div class="u-fmt-grid u-fmt-grid--3" role="group" aria-label="Способ изменения размера">
        <button type="button" class="u-fmt-btn is-active" data-resize-mode="pixels" aria-pressed="true">Пиксели</button>
        <button type="button" class="u-fmt-btn" data-resize-mode="percent" aria-pressed="false">Проценты</button>
        <button type="button" class="u-fmt-btn" data-resize-mode="preset" aria-pressed="false">Пресеты</button>
      </div>
    </div>

    <div id="resize-panel-pixels" class="u-resize-sub">
      <div class="u-px-row">
        <label><span>Ширина, px</span><input id="resize-width" type="number" class="input t-num" min="1" max="8192" step="1" placeholder="Авто"></label>
        <label><span>Высота, px</span><input id="resize-height" type="number" class="input t-num" min="1" max="8192" step="1" placeholder="Авто"></label>
      </div>
      <label class="u-field u-setting-check">
        <span class="u-label">Сохранять пропорции</span>
        <input type="checkbox" id="resize-keep-aspect" checked>
      </label>
      <label class="u-field u-setting-check" id="resize-fit-wrap">
        <span class="u-label">Вписать в оба размера (без обрезки)</span>
        <input type="checkbox" id="resize-fit-bounds">
      </label>
      <p class="u-alert u-alert--warn" id="resize-distortion-warning" role="status" hidden>
        Сохранение пропорций отключено: если соотношение сторон не совпадёт с оригиналом, изображение будет растянуто или сжато.
      </p>
    </div>

    <div id="resize-panel-percent" class="u-resize-sub" hidden>
      <div class="u-field">
        <span class="u-label">Масштаб от оригинала</span>
        <div class="u-target-presets" role="group" aria-label="Готовые значения масштаба">
          ${percentPresets.map(pct =>
            `<button type="button" class="u-chip u-chip--compact ${pct === 50 ? 'is-active' : ''}" data-percent="${pct}">${pct}%</button>`).join('')}
        </div>
      </div>
      <div class="u-field">
        <label class="u-label" for="resize-percent">Своё значение (%)</label>
        <div class="u-target-row">
          <input id="resize-percent" type="text" inputmode="decimal" class="input t-num" value="50" autocomplete="off" spellcheck="false">
          <span class="u-unit">%</span>
        </div>
      </div>
    </div>

    <div id="resize-panel-preset" class="u-resize-sub" hidden>
      <div class="u-field">
        <span class="u-label">Готовые пресеты</span>
        <div class="u-preset-list" role="group" aria-label="Пресеты размеров">
          ${sizePresets.map(([name, w, h], index) =>
            `<button type="button" class="u-chip ${index === 1 ? 'is-active' : ''}" data-preset-w="${w}" data-preset-h="${h}">${name} · до ${w} × ${h}</button>`).join('')}
        </div>
      </div>
      <p class="u-note" id="resize-preset-note">Указаны максимальные границы результата, а не точное разрешение: пропорции сохраняются без обрезки.</p>
    </div>

    <div class="u-field u-resize-preview-row">
      <span class="u-label">Ожидаемый размер</span>
      <span class="t-num" id="resize-preview-dims">—</span>
    </div>
    <div class="u-field"><span class="u-label">Формат результата</span><span id="same-format">Как у оригинала</span></div>
    <details class="u-details" id="resize-advanced">
      <summary class="u-label">Дополнительные параметры</summary>
      <div class="u-field" id="quality-wrap">
        <label class="u-row-between u-label" for="resize-quality">Качество JPEG и WebP <output class="u-badge t-num" id="resize-quality-value" for="resize-quality">90%</output></label>
        <input id="resize-quality" type="range" min="15" max="100" value="90" class="range-input">
      </div>
    </details>`;
}

export function mountResizeControls(
  panel: HTMLFieldSetElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
) {
  const widthInput = required<HTMLInputElement>('resize-width');
  const heightInput = required<HTMLInputElement>('resize-height');
  const keepAspect = required<HTMLInputElement>('resize-keep-aspect');
  const fitWrap = required('resize-fit-wrap');
  const fitBounds = required<HTMLInputElement>('resize-fit-bounds');
  const distortionWarning = required('resize-distortion-warning');
  const percentInput = required<HTMLInputElement>('resize-percent');
  const previewDims = required('resize-preview-dims');
  const advanced = required('resize-advanced');
  const qualityInput = required<HTMLInputElement>('resize-quality');
  const qualityOutput = required('resize-quality-value');
  const pixelsPanel = required('resize-panel-pixels');
  const percentPanel = required('resize-panel-percent');
  const presetPanel = required('resize-panel-preset');

  let mode: ResizeOptions['mode'] = 'pixels';
  let driver: 'width' | 'height' = 'width';
  let presetW = 1920;
  let presetH = 1080;
  let customQuality = false;

  const percentPattern = /^\d+(?:[.,]\d+)?$/;

  function parsePercent(raw: string): number | undefined {
    const trimmed = raw.trim();
    if (!percentPattern.test(trimmed)) return undefined;
    const value = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(value) || value < 1 || value > 1000) return undefined;
    return value;
  }

  function parsePositiveInt(input: HTMLInputElement): number | undefined {
    const raw = input.value.trim();
    if (!raw) return undefined;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || !input.checkValidity()) return NaN;
    return value;
  }

  function recalcPartner() {
    const photo = selected();
    if (!photo?.header || !keepAspect.checked || fitBounds.checked) return;
    const src = orientedSize(photo.header);
    if (driver === 'width') {
      const w = parsePositiveInt(widthInput);
      if (w !== undefined && !Number.isNaN(w)) {
        heightInput.value = String(Math.max(1, Math.round(src.height * (w / src.width))));
      } else if (!widthInput.value.trim()) {
        heightInput.value = '';
      }
    } else {
      const h = parsePositiveInt(heightInput);
      if (h !== undefined && !Number.isNaN(h)) {
        widthInput.value = String(Math.max(1, Math.round(src.width * (h / src.height))));
      } else if (!heightInput.value.trim()) {
        widthInput.value = '';
      }
    }
  }

  function readOptions(): ResizeOptions | { error: string } {
    const quality = Number(qualityInput.value);
    if (mode === 'percent') {
      const pct = parsePercent(percentInput.value);
      if (pct === undefined) {
        return { error: 'Укажите масштаб в процентах от 1 до 1000.' };
      }
      return { mode: 'percent', percent: pct, keepAspect: true, quality, customQuality };
    }
    if (mode === 'preset') {
      return { mode: 'preset', width: presetW, height: presetH, keepAspect: true, quality, customQuality };
    }
    const w = parsePositiveInt(widthInput);
    const h = parsePositiveInt(heightInput);
    if (Number.isNaN(w) || Number.isNaN(h)) {
      return { error: 'Укажите ширину и высоту целыми числами от 1 до 8192 px.' };
    }
    if (w === undefined && h === undefined) {
      return { error: 'Укажите ширину или высоту в пикселях.' };
    }
    if (keepAspect.checked && !fitBounds.checked) {
      return driver === 'width' && w !== undefined
        ? { mode: 'pixels', width: w, keepAspect: true, quality, customQuality }
        : h !== undefined
          ? { mode: 'pixels', height: h, keepAspect: true, quality, customQuality }
          : { mode: 'pixels', width: w, keepAspect: true, quality, customQuality };
    }
    return { mode: 'pixels', width: w, height: h, keepAspect: keepAspect.checked, quality, customQuality };
  }

  function syncUi(photo: LocalPhoto | undefined) {
    panel.querySelectorAll<HTMLButtonElement>('[data-resize-mode]').forEach(button => {
      const active = button.dataset.resizeMode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    pixelsPanel.hidden = mode !== 'pixels';
    percentPanel.hidden = mode !== 'percent';
    presetPanel.hidden = mode !== 'preset';
    fitWrap.hidden = !keepAspect.checked;
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    qualityOutput.textContent = qualityInput.value + '%';

    const activePercent = parsePercent(percentInput.value);
    if (mode === 'percent' && activePercent === undefined) percentInput.setAttribute('aria-invalid', 'true');
    else percentInput.removeAttribute('aria-invalid');

    panel.querySelectorAll<HTMLButtonElement>('[data-percent]').forEach(button => {
      button.classList.toggle('is-active', Number(button.dataset.percent) === activePercent);
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-preset-w]').forEach(button => {
      button.classList.toggle('is-active',
        Number(button.dataset.presetW) === presetW && Number(button.dataset.presetH) === presetH);
    });

    if (photo?.header) {
      const src = orientedSize(photo.header);
      widthInput.placeholder = String(src.width);
      heightInput.placeholder = String(src.height);
    } else {
      widthInput.placeholder = 'Авто';
      heightInput.placeholder = 'Авто';
    }

    const opts = readOptions();
    let distorts = !keepAspect.checked && mode === 'pixels';
    let previewText = '—';
    let previewIsError = false;
    if ('error' in opts) {
      previewText = '—';
    } else if (photo?.header) {
      const src = orientedSize(photo.header);
      try {
        const out = resolveResizeSize(src, opts);
        const passthrough = out.width === src.width && out.height === src.height && (photo.mime === 'image/png' || !customQuality);
        previewText = `${out.width} × ${out.height} px` + (passthrough ? ' · без перекодирования' : '');
        if (distorts) {
          const ratioDiff = Math.abs(out.width / out.height - src.width / src.height);
          if (ratioDiff > 0.01) {
            distortionWarning.textContent = `Пропорции изменятся (${src.width}×${src.height} → ${out.width}×${out.height}): изображение будет растянуто или сжато без обрезки.`;
          } else {
            distorts = false;
          }
        }
      } catch (error) {
        previewIsError = true;
        previewText = error instanceof ImageError && error.code === 'resize-limit'
          ? 'Превышен предел 12 Мп / 8192 px'
          : 'Проверьте параметры';
      }
    }
    if (mode === 'pixels' && !keepAspect.checked && !photo?.header) distorts = true;
    if (mode === 'pixels' && !keepAspect.checked && ('error' in opts || !photo?.header)) {
      distortionWarning.textContent = 'Сохранение пропорций отключено: если соотношение сторон не совпадёт с оригиналом, изображение будет растянуто или сжато.';
    }
    distortionWarning.hidden = !(mode === 'pixels' && !keepAspect.checked && (distorts || 'error' in opts || !photo?.header));
    previewDims.textContent = previewText;
    previewDims.classList.toggle('is-limit-warn', previewIsError);
  }

  panel.addEventListener('click', event => {
    const modeBtn = (event.target as Element).closest<HTMLButtonElement>('[data-resize-mode]');
    if (modeBtn?.dataset.resizeMode) {
      mode = modeBtn.dataset.resizeMode as ResizeOptions['mode'];
      onChanged();
      return;
    }
    const pctBtn = (event.target as Element).closest<HTMLButtonElement>('[data-percent]');
    if (pctBtn?.dataset.percent) {
      percentInput.value = pctBtn.dataset.percent;
      onChanged();
      return;
    }
    const presetBtn = (event.target as Element).closest<HTMLButtonElement>('[data-preset-w]');
    if (presetBtn?.dataset.presetW && presetBtn.dataset.presetH) {
      presetW = Number(presetBtn.dataset.presetW);
      presetH = Number(presetBtn.dataset.presetH);
      onChanged();
    }
  });

  widthInput.addEventListener('input', () => {
    driver = 'width';
    recalcPartner();
    onChanged();
  });
  heightInput.addEventListener('input', () => {
    driver = 'height';
    recalcPartner();
    onChanged();
  });
  keepAspect.addEventListener('change', () => {
    if (keepAspect.checked) {
      const w = parsePositiveInt(widthInput);
      const h = parsePositiveInt(heightInput);
      const photo = selected();
      if (w && h && photo?.header) {
        const src = orientedSize(photo.header);
        const matchesRatio = Math.abs(w / h - src.width / src.height) <= 0.015;
        if (!matchesRatio) fitBounds.checked = true;
      }
      if (!fitBounds.checked) recalcPartner();
    }
    onChanged();
  });
  fitBounds.addEventListener('change', () => {
    if (!fitBounds.checked) recalcPartner();
    onChanged();
  });
  percentInput.addEventListener('input', onChanged);
  qualityInput.addEventListener('input', () => {
    customQuality = Number(qualityInput.value) !== 90;
    onChanged();
  });

  return {
    readOptions,
    syncUi,
    syncPhoto(photo: LocalPhoto | undefined) {
      if (photo && mode === 'pixels' && keepAspect.checked && !fitBounds.checked) {
        recalcPartner();
      }
      syncUi(photo);
    },
    focusInvalid() {
      if (mode === 'percent') percentInput.focus();
      else widthInput.focus();
    },
    reset() {
      mode = 'pixels';
      driver = 'width';
      widthInput.value = '';
      heightInput.value = '';
      keepAspect.checked = true;
      fitBounds.checked = false;
      percentInput.value = '50';
      presetW = 1920;
      presetH = 1080;
      qualityInput.value = '90';
      customQuality = false;
      syncUi(selected());
    },
  };
}
