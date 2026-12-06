import type { HeifOptions } from '../core/types.ts';
import { required } from './dom.ts';

export const heifNote = 'Декодирование HEIC и HEIF выполняется локально через WebAssembly без отправки на сервер. При наличии прозрачности фон заполняется белым.';

export function heifFields() {
  return `
    <div class="u-field">
      <span class="u-label">Формат результата</span>
      <span id="heif-format">JPG</span>
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="heif-quality">Качество JPG <output class="u-badge t-num" id="heif-quality-value" for="heif-quality">90%</output></label>
      <input id="heif-quality" type="range" min="15" max="100" value="90" class="range-input">
    </div>
    <p class="u-note">Поддерживаются пакеты до 20 снимков HEIC и HEIF с корректной ориентацией iPhone.</p>`;
}

export function mountHeifControls(panel: HTMLFieldSetElement, onChanged: () => void) {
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
