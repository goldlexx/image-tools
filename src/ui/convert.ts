import type { ConvertMime, ConvertOptions } from '../core/types.ts';
import { required } from './dom.ts';

export const convertNote = 'Прозрачность сохраняется для PNG, WebP и AVIF; для JPG прозрачный фон заполняется белым. Для AVIF используется локальный кодек WebAssembly.';

const formatDescriptions: Record<ConvertMime, string> = {
  'image/jpeg': 'JPG не поддерживает прозрачность: прозрачные области станут белыми.',
  'image/png': 'PNG сохраняется без потери качества и с прозрачностью.',
  'image/webp': 'WebP поддерживает прозрачность и сжатие с выбранным качеством.',
  'image/avif': 'AVIF обеспечивает компактный размер с сохранением прозрачности (кодируется локально через WebAssembly).',
};

export function convertFields() {
  return `
    <div class="u-field">
      <span class="u-label">Формат результата</span>
      <div class="u-fmt-grid u-fmt-grid--4" role="group" aria-label="Формат результата">
        <button type="button" class="u-fmt-btn" data-convert-format="image/jpeg" aria-pressed="false">JPG</button>
        <button type="button" class="u-fmt-btn" data-convert-format="image/png" aria-pressed="false">PNG</button>
        <button type="button" class="u-fmt-btn is-active" data-convert-format="image/webp" aria-pressed="true">WebP</button>
        <button type="button" class="u-fmt-btn" data-convert-format="image/avif" aria-pressed="false">AVIF</button>
      </div>
    </div>
    <div class="u-field" id="convert-quality-wrap">
      <label class="u-row-between u-label" for="convert-quality">Качество JPG, WebP и AVIF <output class="u-badge t-num" id="convert-quality-value" for="convert-quality">85%</output></label>
      <input id="convert-quality" type="range" min="15" max="100" value="85" class="range-input">
    </div>
    <p class="u-note" id="convert-format-note">${formatDescriptions['image/webp']}</p>`;
}

export function mountConvertControls(panel: HTMLFieldSetElement, onChanged: () => void) {
  const qualityInput = required<HTMLInputElement>('convert-quality');
  const qualityValue = required('convert-quality-value');
  const qualityWrap = required('convert-quality-wrap');
  const formatNote = required('convert-format-note');

  let targetFormat: ConvertMime = 'image/webp';

  function syncUi() {
    panel.querySelectorAll<HTMLButtonElement>('[data-convert-format]').forEach(button => {
      const active = button.dataset.convertFormat === targetFormat;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    qualityWrap.hidden = targetFormat === 'image/png';
    qualityValue.textContent = qualityInput.value + '%';
    formatNote.textContent = formatDescriptions[targetFormat];
  }

  panel.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-convert-format]');
    const format = button?.dataset.convertFormat as ConvertMime | undefined;
    if (!format) return;
    targetFormat = format;
    syncUi();
    onChanged();
  });

  qualityInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  syncUi();

  return {
    readOptions(): ConvertOptions {
      return { targetFormat, quality: Number(qualityInput.value) };
    },
    syncUi,
    reset() {
      targetFormat = 'image/webp';
      qualityInput.value = '85';
      syncUi();
    },
  };
}
