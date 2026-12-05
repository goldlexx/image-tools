import { adjustFactors } from '../core/compress.ts';
import type { AdjustOptions, LocalPhoto } from '../core/types.ts';
import { required } from './dom.ts';

export const adjustNote = 'Сохраняет исходный формат и прозрачность PNG/WebP. При нулевых значениях возвращается исходный файл без перекодирования.';

const formatSigned = (value: number) => (value > 0 ? '+' + value : value < 0 ? '−' + Math.abs(value) : '0');

export function adjustFields() {
  return `
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-brightness">Яркость <output class="u-badge t-num" id="adjust-brightness-value" for="adjust-brightness">0</output></label>
      <input id="adjust-brightness" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-contrast">Контрастность <output class="u-badge t-num" id="adjust-contrast-value" for="adjust-contrast">0</output></label>
      <input id="adjust-contrast" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-saturation">Насыщенность <output class="u-badge t-num" id="adjust-saturation-value" for="adjust-saturation">0</output></label>
      <input id="adjust-saturation" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field"><span class="u-label">Формат результата</span><span id="same-format">Как у оригинала</span></div>
    <details class="u-details" id="adjust-advanced">
      <summary class="u-label">Дополнительные параметры</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="adjust-quality">Качество JPEG и WebP <output class="u-badge t-num" id="adjust-quality-value" for="adjust-quality">90%</output></label>
        <input id="adjust-quality" type="range" min="15" max="100" value="90" class="range-input">
      </div>
    </details>`;
}

export function mountAdjustControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
) {
  const brightnessInput = required<HTMLInputElement>('adjust-brightness');
  const contrastInput = required<HTMLInputElement>('adjust-contrast');
  const saturationInput = required<HTMLInputElement>('adjust-saturation');
  const brightnessOut = required('adjust-brightness-value');
  const contrastOut = required('adjust-contrast-value');
  const saturationOut = required('adjust-saturation-value');
  const advanced = required('adjust-advanced');
  const qualityInput = required<HTMLInputElement>('adjust-quality');
  const qualityValue = required('adjust-quality-value');

  function syncUi(photo = selected()) {
    brightnessOut.textContent = formatSigned(Number(brightnessInput.value));
    contrastOut.textContent = formatSigned(Number(contrastInput.value));
    saturationOut.textContent = formatSigned(Number(saturationInput.value));
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    qualityValue.textContent = qualityInput.value + '%';
  }

  function applyPreview(showLive: boolean) {
    const img = preview.querySelector<HTMLImageElement>('#preview-image img');
    if (!img) return;
    const brightness = Number(brightnessInput.value);
    const contrast = Number(contrastInput.value);
    const saturation = Number(saturationInput.value);
    if (!showLive || (brightness === 0 && contrast === 0 && saturation === 0)) {
      img.style.filter = '';
      return;
    }
    const { b, c, s } = adjustFactors({ brightness, contrast, saturation });
    img.style.filter = `brightness(${b}) contrast(${c}) saturate(${s})`;
  }

  for (const input of [brightnessInput, contrastInput, saturationInput, qualityInput]) {
    input.addEventListener('input', () => {
      syncUi();
      onChanged();
    });
  }

  syncUi();

  return {
    readOptions(): AdjustOptions {
      return {
        brightness: Number(brightnessInput.value),
        contrast: Number(contrastInput.value),
        saturation: Number(saturationInput.value),
        quality: Number(qualityInput.value),
      };
    },
    syncUi,
    applyPreview,
    reset() {
      brightnessInput.value = '0';
      contrastInput.value = '0';
      saturationInput.value = '0';
      qualityInput.value = '90';
      syncUi();
    },
  };
}
