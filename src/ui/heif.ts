import type { HeifOptions } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const heifNote = getLocale('ru').tools['heic-to-jpg'].note;

export function heifFields(lang: Lang = 'ru') {
  const h = getLocale(lang).subtools.heif;
  return `
    <div class="u-field">
      <span class="u-label">${h.formatLabel}</span>
      <span id="heif-format">JPG</span>
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="heif-quality">${h.qualityLabel} <output class="u-badge t-num" id="heif-quality-value" for="heif-quality">90%</output></label>
      <input id="heif-quality" type="range" min="15" max="100" value="90" class="range-input">
    </div>
    <p class="u-note">${h.batchNote}</p>`;
}

export function mountHeifControls(panel: HTMLFieldSetElement, onChanged: () => void, _lang: Lang = 'ru') {
  const qualityInput = required<HTMLInputElement>('heif-quality');
  const qualityValue = required('heif-quality-value');

  function syncUi() {
    qualityValue.textContent = qualityInput.value + '%';
  }

  qualityInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  syncUi();

  return {
    readOptions(): HeifOptions {
      return { quality: Number(qualityInput.value) };
    },
    syncUi,
    reset() {
      qualityInput.value = '90';
      syncUi();
    },
  };
}
