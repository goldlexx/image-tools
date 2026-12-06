import type { LocalPhoto, RemoveExifOptions } from '../core/types.ts';
import { required } from './dom.ts';

export const removeExifNote = 'При стандартной ориентации метаданные удаляются напрямую из структуры JPEG, PNG и WebP без повторного сжатия и потери качества.';

export function removeExifFields() {
  return `
    <div class="u-field">
      <span class="u-label">Удаляемые категории данных</span>
      <ul class="u-exif-list">
        <li>EXIF и координаты GPS</li>
        <li>XMP, IPTC и профили редактирования</li>
        <li>Дата съёмки, камера, ПО и комментарии</li>
      </ul>
    </div>
    <label class="u-field u-setting-check">
      <span class="u-label">Сохранять цветовой профиль (ICC / sRGB)</span>
      <input type="checkbox" id="exif-keep-icc" checked>
    </label>
    <div class="u-field"><span class="u-label">Формат и обработка</span><span id="exif-mode-note">Без перекодирования</span></div>
    <details class="u-details" id="exif-advanced">
      <summary class="u-label">Дополнительные параметры</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="exif-quality">Качество при повороте EXIF <output class="u-badge t-num" id="exif-quality-value" for="exif-quality">95%</output></label>
        <input id="exif-quality" type="range" min="15" max="100" value="95" class="range-input">
      </div>
      <p class="u-note">Применяется к JPG и WebP только если у снимка задан EXIF-поворот и требуется его закрепить.</p>
    </details>`;
}

export function mountRemoveExifControls(
  panel: HTMLFieldSetElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
) {
  const keepIccInput = required<HTMLInputElement>('exif-keep-icc');
  const modeNote = required('exif-mode-note');
  const advanced = required('exif-advanced');
  const qualityInput = required<HTMLInputElement>('exif-quality');
  const qualityValue = required('exif-quality-value');

  function syncUi(photo = selected()) {
    qualityValue.textContent = qualityInput.value + '%';
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    if (!photo?.header) {
      modeNote.textContent = 'Без перекодирования';
      return;
    }
    const fmt = photo.mime === 'image/jpeg' ? 'JPEG' : photo.mime === 'image/png' ? 'PNG' : 'WebP';
    modeNote.textContent = photo.header.orientation !== 1
      ? `${fmt} · EXIF-ориентация ${photo.header.orientation} будет применена к кадру`
      : `${fmt} · удаление из структуры без перекодирования`;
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
