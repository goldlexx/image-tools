import { orientedSize } from '../core/headers.ts';
import { resolvePdfPageSize } from '../core/pdf.ts';
import type { LocalPhoto, PdfOptions, PdfOrientation, PdfPageFormat } from '../core/types.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { required } from './dom.ts';

export const pdfNote = getLocale('ru').tools['photo-to-pdf'].note;

const MM_TO_PT = 72 / 25.4;

export function pdfFields(lang: Lang = 'ru') {
  const p = getLocale(lang).subtools.pdf;
  return `
    <div class="u-field">
      <span class="u-label">${p.formatLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--2" role="group" aria-label="${p.formatAria}">
        <button type="button" class="u-fmt-btn is-active" data-pdf-format="a4" aria-pressed="true">${p.a4}</button>
        <button type="button" class="u-fmt-btn" data-pdf-format="fit" aria-pressed="false">${p.fit}</button>
      </div>
    </div>
    <div class="u-field" id="pdf-orientation-wrap">
      <span class="u-label">${p.orientLabel}</span>
      <div class="u-fmt-grid u-fmt-grid--3" role="group" aria-label="${p.orientAria}">
        <button type="button" class="u-fmt-btn is-active" data-pdf-orient="auto" aria-pressed="true">${p.auto}</button>
        <button type="button" class="u-fmt-btn" data-pdf-orient="portrait" aria-pressed="false">${p.portrait}</button>
        <button type="button" class="u-fmt-btn" data-pdf-orient="landscape" aria-pressed="false">${p.landscape}</button>
      </div>
    </div>
    <label class="u-field" id="pdf-margin-wrap">
      <span class="u-label">${p.marginLabel}</span>
      <input id="pdf-margin" type="number" class="input t-num" min="0" max="50" step="1" value="10">
    </label>
    <div class="u-field u-resize-preview-row">
      <span class="u-label">${p.currentPageSize}</span>
      <span class="t-num" id="pdf-page-preview">—</span>
    </div>`;
}

export function pdfBarMarkup(lang: Lang = 'ru') {
  const p = getLocale(lang).subtools.pdf;
  return `
    <div class="u-crop-bar" id="pdf-bar" hidden>
      <div class="u-crop-bar__left">
        <span class="t-num u-pdf-counter" id="pdf-page-status">${p.pageCounter(1, 1)}</span>
      </div>
      <div class="u-crop-bar__left">
        <button type="button" class="btn btn--ghost btn--sm" id="pdf-move-prev">${p.movePrev}</button>
        <button type="button" class="btn btn--ghost btn--sm" id="pdf-move-next">${p.moveNext}</button>
      </div>
    </div>`;
}

export function mountPdfControls(
  panel: HTMLFieldSetElement,
  preview: HTMLElement,
  selected: () => LocalPhoto | undefined,
  getCount: () => number,
  getIndex: () => number,
  onMove: (delta: -1 | 1) => void,
  onChanged: () => void,
  lang: Lang = 'ru',
) {
  const t = getLocale(lang);
  const p = t.subtools.pdf;
  const orientationWrap = required('pdf-orientation-wrap');
  const marginWrap = required('pdf-margin-wrap');
  const marginInput = required<HTMLInputElement>('pdf-margin');
  const pagePreview = required('pdf-page-preview');
  const pdfBar = required('pdf-bar');
  const pageStatus = required('pdf-page-status');
  const movePrev = required<HTMLButtonElement>('pdf-move-prev');
  const moveNext = required<HTMLButtonElement>('pdf-move-next');
  const previewImage = required('preview-image');

  let pageFormat: PdfPageFormat = 'a4';
  let orientation: PdfOrientation = 'auto';

  preview.classList.add('u-pdf-stage');

  function readMargin(): number | undefined {
    const raw = marginInput.value.trim();
    if (!raw) return undefined;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 50 || !marginInput.checkValidity()) return undefined;
    return value;
  }

  function readOptions(): PdfOptions | { error: string } {
    const marginMm = pageFormat === 'fit' ? 0 : readMargin();
    if (marginMm === undefined) {
      return { error: p.errMargin };
    }
    return { pageFormat, orientation, marginMm };
  }

  function layoutSheet(photo = selected()) {
    if (!photo?.header || preview.hidden) {
      previewImage.removeAttribute('style');
      return;
    }
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    if (!w || !h) return;
    const source = orientedSize(photo.header);
    const marginMm = pageFormat === 'fit' ? 0 : (readMargin() ?? 10);
    const opts: PdfOptions = { pageFormat, orientation, marginMm };
    const page = resolvePdfPageSize(source, opts);
    const padX = w > 40 ? 14 : 4;
    const padY = h > 40 ? 14 : 4;
    const scale = Math.min((w - padX * 2) / page.width, (h - padY * 2) / page.height);
    const sheetW = Math.max(24, page.width * scale);
    const sheetH = Math.max(24, page.height * scale);
    const marginPt = pageFormat === 'fit' ? 0 : marginMm * MM_TO_PT;
    const padPx = marginPt * scale;
    previewImage.style.left = `${(w - sheetW) / 2}px`;
    previewImage.style.top = `${(h - sheetH) / 2}px`;
    previewImage.style.width = `${sheetW}px`;
    previewImage.style.height = `${sheetH}px`;
    previewImage.style.padding = `${padPx}px`;
  }

  function syncUi(photo = selected(), locked = false) {
    panel.querySelectorAll<HTMLButtonElement>('[data-pdf-format]').forEach(button => {
      const active = button.dataset.pdfFormat === pageFormat;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-pdf-orient]').forEach(button => {
      const active = button.dataset.pdfOrient === orientation;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    orientationWrap.hidden = pageFormat === 'fit';
    marginWrap.hidden = pageFormat === 'fit';

    const validMargin = pageFormat === 'fit' || readMargin() !== undefined;
    if (!validMargin) marginInput.setAttribute('aria-invalid', 'true');
    else marginInput.removeAttribute('aria-invalid');

    const count = getCount();
    const index = getIndex();
    pdfBar.hidden = count === 0;
    pageStatus.textContent = count ? p.pageCounter(index + 1, count) : '';
    movePrev.disabled = locked || index <= 0;
    moveNext.disabled = locked || index >= count - 1;

    if (photo?.header) {
      const src = orientedSize(photo.header);
      if (pageFormat === 'fit') {
        pagePreview.textContent = `${src.width} × ${src.height} ${t.units.px}`;
      } else {
        const page = resolvePdfPageSize(src, { pageFormat, orientation, marginMm: 0 });
        const label = page.width > page.height ? p.a4LandscapeDesc : p.a4PortraitDesc;
        pagePreview.textContent = label;
      }
    } else {
      pagePreview.textContent = pageFormat === 'a4'
        ? (orientation === 'landscape' ? `A4 · 297 × 210 ${t.units.mm}` : orientation === 'portrait' ? `A4 · 210 × 297 ${t.units.mm}` : p.a4)
        : p.fitDesc;
    }
    layoutSheet(photo);
  }

  panel.addEventListener('click', event => {
    const fmtBtn = (event.target as Element).closest<HTMLButtonElement>('[data-pdf-format]');
    if (fmtBtn?.dataset.pdfFormat) {
      pageFormat = fmtBtn.dataset.pdfFormat as PdfPageFormat;
      syncUi();
      onChanged();
      return;
    }
    const orientBtn = (event.target as Element).closest<HTMLButtonElement>('[data-pdf-orient]');
    if (orientBtn?.dataset.pdfOrient) {
      orientation = orientBtn.dataset.pdfOrient as PdfOrientation;
      syncUi();
      onChanged();
    }
  });

  marginInput.addEventListener('input', () => {
    syncUi();
    onChanged();
  });

  movePrev.addEventListener('click', () => onMove(-1));
  moveNext.addEventListener('click', () => onMove(1));

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => layoutSheet())
    : undefined;
  observer?.observe(preview);

  syncUi();

  return {
    readOptions,
    syncUi,
    syncPreview() { layoutSheet(); },
    focusInvalid() { marginInput.focus(); },
    describeFormat() {
      if (pageFormat === 'fit') return p.fitDesc;
      return p.describeA4(orientation, readMargin() ?? 10);
    },
    reset() {
      pageFormat = 'a4';
      orientation = 'auto';
      marginInput.value = '10';
      syncUi();
    },
    dispose() {
      observer?.disconnect();
      preview.classList.remove('u-pdf-stage');
      previewImage.removeAttribute('style');
    },
  };
}
