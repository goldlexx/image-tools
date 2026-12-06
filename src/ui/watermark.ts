import { inspectFiles, standardImages } from '../core/files.ts';
import { orientedSize } from '../core/headers.ts';
import type { LocalPhoto, WatermarkOptions, WatermarkPosition } from '../core/types.ts';
import { renderWatermarkLayer } from '../core/watermark.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const watermarkNote = getLocale('ru').tools.watermark.note;

const positionOrder: readonly WatermarkPosition[] = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];

const colorPresets = ['#ffffff', '#0f172a', '#0369a1', '#b91c1c'] as const;

export function watermarkFields(lang: Lang = 'ru') {
  const t = getLocale(lang);
  const w = t.subtools.watermark;
  return `
    <div class="u-field">
      <span class="u-label">${w.kindLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--2" role="group" aria-label="${w.kindAria}">
        <button type="button" class="u-fmt-btn is-active" data-wm-kind="text" aria-pressed="true">${w.text}</button>
        <button type="button" class="u-fmt-btn" data-wm-kind="logo" aria-pressed="false">${w.logo}</button>
      </div>
    </div>
    <div id="wm-text-panel" class="u-resize-sub">
      <label class="u-field">
        <span class="u-label">${w.textLabel}</span>
        <input id="wm-text" type="text" class="input" value="© IMAGE TOOLS" maxlength="80" placeholder="${w.textPlaceholder}">
      </label>
      <div class="u-field">
        <span class="u-label">${w.colorLabel}</span>
        <div class="u-wm-colors">
          ${colorPresets.map(hex => {
            const name = w.colorNames[hex] ?? hex;
            const active = hex === '#ffffff';
            return `<button type="button" class="u-wm-swatch ${active ? 'is-active' : ''}" data-wm-color="${hex}" aria-label="${name}" aria-pressed="${active}" title="${name}" style="background:${hex}"></button>`;
          }).join('')}
          <label class="u-wm-color-picker">
            <span class="sr-only">${w.customColorLabel}</span>
            <input id="wm-color" type="color" value="#ffffff">
          </label>
        </div>
      </div>
    </div>
    <div id="wm-logo-panel" class="u-resize-sub" hidden>
      <div class="u-field">
        <span class="u-label">${w.logoFileLabel}</span>
        <div class="u-crop-bar__left">
          <button type="button" class="btn btn--secondary btn--sm" id="wm-pick-logo">${w.pickLogo}</button>
          <span class="u-note" id="wm-logo-name">${w.logoTypesHint}</span>
        </div>
        <input id="wm-logo-input" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden>
      </div>
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="wm-size">${w.sizeLabel} <output class="u-badge t-num" id="wm-size-value" for="wm-size">35%</output></label>
      <input id="wm-size" type="range" min="5" max="100" step="1" value="35" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="wm-opacity">${w.opacityLabel} <output class="u-badge t-num" id="wm-opacity-value" for="wm-opacity">50%</output></label>
      <input id="wm-opacity" type="range" min="5" max="100" step="1" value="50" class="range-input">
    </div>
    <div class="u-field">
      <label class="u-row-between u-label" for="wm-angle">${w.angleLabel} <output class="u-badge t-num" id="wm-angle-value" for="wm-angle">0°</output></label>
      <input id="wm-angle" type="range" min="-180" max="180" step="5" value="0" class="range-input">
    </div>
    <label class="u-field u-setting-check">
      <span class="u-label">${w.tiledLabel}</span>
      <input type="checkbox" id="wm-tiled">
    </label>
    <div class="u-field" id="wm-position-wrap">
      <span class="u-label">${w.positionLabel}</span>
      <div class="u-wm-pos-grid" role="group" aria-label="${w.positionAria}">
        ${positionOrder.map(pos => {
          const label = w.positions[pos];
          return `<button type="button" class="u-wm-pos-btn ${pos === 'br' ? 'is-active' : ''}" data-wm-pos="${pos}" aria-label="${label}" aria-pressed="${pos === 'br'}" title="${label}"></button>`;
        }).join('')}
      </div>
    </div>
    <div class="u-field"><span class="u-label">${t.comp.outputFormat}</span><span id="same-format">${t.comp.sameAsOriginal}</span></div>
    <details class="u-details" id="wm-advanced">
      <summary class="u-label">${w.advanced}</summary>
      <div class="u-field">
        <label class="u-row-between u-label" for="wm-quality">${w.qualityLabel} <output class="u-badge t-num" id="wm-quality-value" for="wm-quality">90%</output></label>
        <input id="wm-quality" type="range" min="15" max="100" value="90" class="range-input">
      </div>
    </details>`;
}

export function mountWatermarkControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const w = getLocale(lang).subtools.watermark;
  const textPanel = required('wm-text-panel');
  const logoPanel = required('wm-logo-panel');
  const textInput = required<HTMLInputElement>('wm-text');
  const colorInput = required<HTMLInputElement>('wm-color');
  const pickLogoBtn = required<HTMLButtonElement>('wm-pick-logo');
  const logoInput = required<HTMLInputElement>('wm-logo-input');
  const logoName = required('wm-logo-name');
  const sizeInput = required<HTMLInputElement>('wm-size');
  const sizeOut = required('wm-size-value');
  const opacityInput = required<HTMLInputElement>('wm-opacity');
  const opacityOut = required('wm-opacity-value');
  const angleInput = required<HTMLInputElement>('wm-angle');
  const angleOut = required('wm-angle-value');
  const tiledCheck = required<HTMLInputElement>('wm-tiled');
  const posWrap = required('wm-position-wrap');
  const advanced = required('wm-advanced');
  const qualityInput = required<HTMLInputElement>('wm-quality');
  const qualityOut = required('wm-quality-value');

  const overlay = document.createElement('canvas');
  overlay.id = 'wm-preview-canvas';
  overlay.className = 'u-wm-canvas';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  preview.append(overlay);

  let kind: 'text' | 'logo' = 'text';
  let position: WatermarkPosition = 'br';
  let logoBlob: Blob | undefined;
  let logoSize: { width: number; height: number } | undefined;
  let logoImage: HTMLImageElement | undefined;
  let logoUrl: string | undefined;
  let livePreviewActive = true;

  function releaseLogo() {
    if (logoUrl) URL.revokeObjectURL(logoUrl);
    logoUrl = undefined;
    logoImage = undefined;
    logoBlob = undefined;
    logoSize = undefined;
  }

  function readOptions(): WatermarkOptions | { error: string } {
    if (kind === 'text' && !textInput.value.trim()) {
      return { error: w.errText };
    }
    if (kind === 'logo' && !logoBlob) {
      return { error: w.errLogo };
    }
    return {
      kind,
      text: textInput.value,
      logo: logoBlob,
      logoSize,
      size: Number(sizeInput.value),
      opacity: Number(opacityInput.value),
      color: colorInput.value,
      position,
      angle: Number(angleInput.value),
      tiled: tiledCheck.checked,
      quality: Number(qualityInput.value),
    };
  }

  function applyPreview(showLive: boolean) {
    livePreviewActive = showLive;
    const photo = selected();
    if (!showLive || !photo?.header || preview.hidden) {
      overlay.hidden = true;
      return;
    }
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    if (!w || !h) return;
    const src = orientedSize(photo.header);
    const scale = Math.min(w / src.width, h / src.height);
    const imgW = Math.max(1, Math.round(src.width * scale));
    const imgH = Math.max(1, Math.round(src.height * scale));
    overlay.hidden = false;
    overlay.style.left = `${(w - imgW) / 2}px`;
    overlay.style.top = `${(h - imgH) / 2}px`;
    overlay.style.width = `${imgW}px`;
    overlay.style.height = `${imgH}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    overlay.width = Math.max(1, Math.round(imgW * dpr));
    overlay.height = Math.max(1, Math.round(imgH * dpr));
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, imgW, imgH);
    renderWatermarkLayer(ctx, imgW, imgH, {
      kind,
      text: textInput.value,
      logo: logoBlob,
      logoSize,
      size: Number(sizeInput.value),
      opacity: Number(opacityInput.value),
      color: colorInput.value,
      position,
      angle: Number(angleInput.value),
      tiled: tiledCheck.checked,
    }, logoImage);
  }

  function syncUi(photo = selected()) {
    panel.querySelectorAll<HTMLButtonElement>('[data-wm-kind]').forEach(button => {
      const active = button.dataset.wmKind === kind;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    textPanel.hidden = kind !== 'text';
    logoPanel.hidden = kind !== 'logo';
    posWrap.hidden = tiledCheck.checked;
    panel.querySelectorAll<HTMLButtonElement>('[data-wm-color]').forEach(button => {
      const active = button.dataset.wmColor?.toLowerCase() === colorInput.value.toLowerCase();
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-wm-pos]').forEach(button => {
      const active = button.dataset.wmPos === position;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    sizeOut.textContent = sizeInput.value + '%';
    opacityOut.textContent = opacityInput.value + '%';
    angleOut.textContent = angleInput.value + '°';
    advanced.hidden = Boolean(photo && photo.mime === 'image/png');
    qualityOut.textContent = qualityInput.value + '%';
  }

  panel.addEventListener('click', event => {
    const kindBtn = (event.target as Element).closest<HTMLButtonElement>('[data-wm-kind]');
    if (kindBtn?.dataset.wmKind) {
      kind = kindBtn.dataset.wmKind as 'text' | 'logo';
      syncUi();
      onChanged();
      return;
    }
    const colorBtn = (event.target as Element).closest<HTMLButtonElement>('[data-wm-color]');
    if (colorBtn?.dataset.wmColor) {
      colorInput.value = colorBtn.dataset.wmColor;
      syncUi();
      onChanged();
      return;
    }
    const posBtn = (event.target as Element).closest<HTMLButtonElement>('[data-wm-pos]');
    if (posBtn?.dataset.wmPos) {
      position = posBtn.dataset.wmPos as WatermarkPosition;
      syncUi();
      onChanged();
    }
  });

  for (const el of [textInput, colorInput, sizeInput, opacityInput, angleInput, qualityInput]) {
    el.addEventListener('input', () => {
      syncUi();
      onChanged();
    });
  }
  tiledCheck.addEventListener('change', () => {
    syncUi();
    onChanged();
  });

  pickLogoBtn.addEventListener('click', () => logoInput.click());
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files?.[0];
    logoInput.value = '';
    if (!file) return;
    const { photos, issues } = await inspectFiles([file], standardImages.slice(0, 3), 1);
    if (!photos.length || issues.length) {
      logoName.textContent = w.logoUnsupported;
      return;
    }
    const accepted = photos[0];
    releaseLogo();
    logoBlob = accepted.original.slice(0, accepted.original.size, accepted.mime);
    logoSize = accepted.header ? orientedSize(accepted.header) : undefined;
    logoUrl = URL.createObjectURL(logoBlob);
    const img = new Image();
    img.src = logoUrl;
    try {
      await img.decode();
      logoImage = img;
      logoName.textContent = `${accepted.original.name}` + (logoSize ? ` (${logoSize.width} × ${logoSize.height})` : '');
    } catch {
      releaseLogo();
      logoName.textContent = w.logoOpenFailed;
    }
    syncUi();
    onChanged();
  });

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => applyPreview(livePreviewActive))
    : undefined;
  observer?.observe(preview);

  syncUi();

  return {
    readOptions,
    syncUi,
    applyPreview,
    focusInvalid() {
      if (kind === 'logo') pickLogoBtn.focus();
      else textInput.focus();
    },
    reset() {
      kind = 'text';
      textInput.value = '© IMAGE TOOLS';
      colorInput.value = '#ffffff';
      sizeInput.value = '35';
      opacityInput.value = '50';
      angleInput.value = '0';
      tiledCheck.checked = false;
      position = 'br';
      qualityInput.value = '90';
      releaseLogo();
      logoName.textContent = w.logoTypesHint;
      syncUi();
    },
    dispose() {
      observer?.disconnect();
      releaseLogo();
      overlay.remove();
    },
  };
}
