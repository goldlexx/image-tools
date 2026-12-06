import { orientedSize } from '../core/headers.ts';
import type { LocalPhoto, RotateAngle, RotateOptions } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';
import { icon } from './icons.ts';

export const rotateNote = getLocale('ru').tools.rotate.note;

const angles: readonly RotateAngle[] = [0, 90, 180, 270];

export function rotateFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const r = t.subtools.rotate;
  return `
    <div class="u-field">
      <span class="u-label">${r.angleLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--4" role="group" aria-label="${r.angleAria}">
        ${angles.map(deg =>
          `<button type="button" class="u-fmt-btn ${deg === 90 ? 'is-active' : ''}" data-rotate-angle="${deg}" aria-pressed="${deg === 90}">${deg}°</button>`).join('')}
      </div>
    </div>
    <div class="u-field">
      <span class="u-label">${r.flipLabel}</span>
      <div class="u-flip-grid" role="group" aria-label="${r.flipAria}">
        <button type="button" class="u-fmt-btn u-flip-btn" id="rotate-flip-h" aria-pressed="false">${icon('flipH', 16)} ${r.flipH}</button>
        <button type="button" class="u-fmt-btn u-flip-btn" id="rotate-flip-v" aria-pressed="false">${icon('flipV', 16)} ${r.flipV}</button>
      </div>
    </div>
    <div class="u-field u-resize-preview-row">
      <span class="u-label">${r.expectedSize}</span>
      <span class="t-num" id="rotate-preview-dims">—</span>
    </div>
    <div class="u-field"><span class="u-label">${t.comp.outputFormat}</span><span id="same-format">${t.comp.sameAsOriginal}</span></div>
    <details class="u-details" id="rotate-advanced">
      <summary class="u-label">${r.advanced}</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="rotate-quality">${r.qualityLabel} <output class="u-badge t-num" id="rotate-quality-value" for="rotate-quality">90%</output></label>
        <input id="rotate-quality" type="range" min="15" max="100" value="90" class="range-input">
      </div>
    </details>`;
}

export function mountRotateControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const t = getLocale(lang);
  const flipHBtn = required<HTMLButtonElement>('rotate-flip-h');
  const flipVBtn = required<HTMLButtonElement>('rotate-flip-v');
  const previewDims = required('rotate-preview-dims');
  const advanced = required('rotate-advanced');
  const qualityInput = required<HTMLInputElement>('rotate-quality');
  const qualityValue = required('rotate-quality-value');

  let angle: RotateAngle = 90;
  let flipH = false;
  let flipV = false;

  function syncUi(photo = selected()) {
    panel.querySelectorAll<HTMLButtonElement>('[data-rotate-angle]').forEach(button => {
      const active = Number(button.dataset.rotateAngle) === angle;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    flipHBtn.classList.toggle('is-active', flipH);
    flipHBtn.setAttribute('aria-pressed', String(flipH));
    flipVBtn.classList.toggle('is-active', flipV);
    flipVBtn.setAttribute('aria-pressed', String(flipV));
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    qualityValue.textContent = qualityInput.value + '%';

    if (photo?.header) {
      const src = orientedSize(photo.header);
      const out = angle === 90 || angle === 270
        ? { width: src.height, height: src.width }
        : src;
      const passthrough = angle === 0 && !flipH && !flipV;
      previewDims.textContent = `${out.width} × ${out.height} ${t.units.px}` + (passthrough ? t.subtools.resize.noReencodeSuffix : '');
    } else {
      previewDims.textContent = '—';
    }
  }

  function applyPreview(showLive: boolean) {
    const img = preview.querySelector<HTMLImageElement>('#preview-image img');
    if (!img) return;
    if (!showLive || (angle === 0 && !flipH && !flipV)) {
      img.style.transform = '';
      return;
    }
    const photo = selected();
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    let scale = 1;
    if (w && h && photo?.header && (angle === 90 || angle === 270)) {
      const src = orientedSize(photo.header);
      const s0 = Math.min(w / src.width, h / src.height);
      const dispW = src.width * s0;
      const dispH = src.height * s0;
      if (dispW && dispH) scale = Math.min(w / dispH, h / dispW);
    }
    const sx = (flipH ? -1 : 1) * scale;
    const sy = (flipV ? -1 : 1) * scale;
    img.style.transform = `scale(${sx}, ${sy}) rotate(${angle}deg)`;
  }

  panel.addEventListener('click', event => {
    const angleBtn = (event.target as Element).closest<HTMLButtonElement>('[data-rotate-angle]');
    if (angleBtn?.dataset.rotateAngle !== undefined) {
      angle = Number(angleBtn.dataset.rotateAngle) as RotateAngle;
      syncUi();
      onChanged();
    }
  });

  flipHBtn.addEventListener('click', () => {
    flipH = !flipH;
    syncUi();
    onChanged();
  });

  flipVBtn.addEventListener('click', () => {
    flipV = !flipV;
    syncUi();
    onChanged();
  });

  qualityInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  syncUi();

  return {
    readOptions(): RotateOptions {
      return { angle, flipH, flipV, quality: Number(qualityInput.value) };
    },
    syncUi,
    applyPreview,
    reset() {
      angle = 90;
      flipH = false;
      flipV = false;
      qualityInput.value = '90';
      syncUi();
    },
  };
}
