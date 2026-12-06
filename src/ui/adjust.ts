import { adjustFactors } from '../core/compress.ts';
import type { AdjustOptions, LocalPhoto } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const adjustNote = getLocale('ru').tools.adjust.note;

const formatSigned = (value: number) => (value > 0 ? '+' + value : value < 0 ? '−' + Math.abs(value) : '0');

export function adjustFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const a = t.subtools.adjust;
  return `
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-brightness">${a.brightness} <output class="u-badge t-num" id="adjust-brightness-value" for="adjust-brightness">0</output></label>
      <input id="adjust-brightness" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-contrast">${a.contrast} <output class="u-badge t-num" id="adjust-contrast-value" for="adjust-contrast">0</output></label>
      <input id="adjust-contrast" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="adjust-saturation">${a.saturation} <output class="u-badge t-num" id="adjust-saturation-value" for="adjust-saturation">0</output></label>
      <input id="adjust-saturation" type="range" min="-100" max="100" step="1" value="0" class="range-input">
    </div>
    <div class="u-field"><span class="u-label">${t.comp.outputFormat}</span><span id="same-format">${t.comp.sameAsOriginal}</span></div>
    <details class="u-details" id="adjust-advanced">
      <summary class="u-label">${a.advanced}</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="adjust-quality">${a.qualityLabel} <output class="u-badge t-num" id="adjust-quality-value" for="adjust-quality">90%</output></label>
        <input id="adjust-quality" type="range" min="15" max="100" value="90" class="range-input">
      </div>
    </details>`;
}

export function mountAdjustControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
  _lang: Lang = 'ru',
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
