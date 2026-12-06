import type { LocalPhoto, RemoveExifOptions } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const removeExifNote = getLocale('ru').tools['remove-exif'].note;

export function removeExifFields(lang: Lang = 'ru') {
  const e = getLocale(lang).subtools.removeExif;
  return `
    <div class="u-field">
      <span class="u-label">${e.categoriesLabel}</span>
      <ul class="u-exif-list">
        <li>${e.cat1}</li>
        <li>${e.cat2}</li>
        <li>${e.cat3}</li>
      </ul>
    </div>
    <label class="u-field u-setting-check">
      <span class="u-label">${e.keepIcc}</span>
      <input type="checkbox" id="exif-keep-icc" checked>
    </label>
    <div class="u-field"><span class="u-label">${e.modeLabel}</span><span id="exif-mode-note">${e.modeDefault}</span></div>
    <details class="u-details" id="exif-advanced">
      <summary class="u-label">${e.advanced}</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="exif-quality">${e.qualityLabel} <output class="u-badge t-num" id="exif-quality-value" for="exif-quality">95%</output></label>
        <input id="exif-quality" type="range" min="15" max="100" value="95" class="range-input">
      </div>
      <p class="u-note">${e.advancedNote}</p>
    </details>`;
}

export function mountRemoveExifControls(
  panel: HTMLFieldSetElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const e = getLocale(lang).subtools.removeExif;
  const keepIccInput = required<HTMLInputElement>('exif-keep-icc');
  const modeNote = required('exif-mode-note');
  const advanced = required('exif-advanced');
  const qualityInput = required<HTMLInputElement>('exif-quality');
  const qualityValue = required('exif-quality-value');

  function syncUi(photo = selected()) {
    qualityValue.textContent = qualityInput.value + '%';
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    if (!photo?.header) {
      modeNote.textContent = e.modeDefault;
      return;
    }
    const fmt = photo.mime === 'image/jpeg' ? 'JPEG' : photo.mime === 'image/png' ? 'PNG' : 'WebP';
    modeNote.textContent = photo.header.orientation !== 1
      ? e.modeOriented(fmt, photo.header.orientation)
      : e.modeLossless(fmt);
  }

  keepIccInput.addEventListener('change', () => {
    syncUi();
    onChanged();
  });

  qualityInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  syncUi();

  return {
    readOptions(): RemoveExifOptions {
      return {
        keepColorProfile: keepIccInput.checked,
        quality: Number(qualityInput.value),
      };
    },
    syncUi,
    reset() {
      keepIccInput.checked = true;
      qualityInput.value = '95';
      syncUi();
    },
  };
}
