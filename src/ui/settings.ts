import { getLocale, type Lang } from '../i18n.ts';
import type { Tool } from '../tools.ts';
import { icon } from './icons.ts';
import { adjustFields } from './adjust.ts';
import { collageFields } from './collage.ts';
import { compressionFields, targetFields } from './compression.ts';
import { convertFields } from './convert.ts';
import { cropFields } from './crop.ts';
import { heifFields } from './heif.ts';
import { pdfFields } from './pdf.ts';
import { removeExifFields } from './removeExif.ts';
import { resizeFields } from './resize.ts';
import { rotateFields } from './rotate.ts';
import { watermarkFields } from './watermark.ts';

function settings(tool: Tool, lang: Lang) {
  if (tool.id === 'compress') return compressionFields(lang);
  if (tool.id === 'compress-target') return targetFields(lang);
  if (tool.id === 'resize') return resizeFields(lang);
  if (tool.id === 'convert') return convertFields(lang);
  if (tool.id === 'crop') return cropFields(lang);
  if (tool.id === 'rotate') return rotateFields(lang);
  if (tool.id === 'adjust') return adjustFields(lang);
  if (tool.id === 'photo-to-pdf') return pdfFields(lang);
  if (tool.id === 'watermark') return watermarkFields(lang);
  if (tool.id === 'remove-exif') return removeExifFields(lang);
  if (tool.id === 'collage') return collageFields(lang);
  if (tool.id === 'heic-to-jpg') return heifFields(lang);
  return '';
}

export function settingsPanel(tool: Tool, lang: Lang = 'ru') {
  const t = getLocale(lang);
  const ws = t.ws;
  const toolLoc = t.tools[tool.id];
  const target = tool.id === 'compress-target';
  const compress = tool.id === 'compress';
  const crop = tool.id === 'crop';
  const startLabel = toolLoc.actionLabel;
  const note = toolLoc.note;
  const downloadLabel = toolLoc.downloadLabel;
  const fields = `
        <fieldset class="u-settings" id="compress-settings" disabled aria-describedby="tool-unavailable">
          <legend class="sr-only">${ws.settingsLegend}</legend>
          ${settings(tool, lang)}
        </fieldset>
`;
  const actions = `
        <div class="u-actions u-compress-actions">
          <button type="button" class="btn btn--primary" id="compress-start" disabled>${startLabel}</button>
          <button type="button" class="btn btn--secondary" id="compress-cancel" hidden>${ws.cancelBtn}</button>
          <button type="button" class="btn btn--secondary" id="compress-download" hidden>${icon('download')} ${downloadLabel}</button>
          <button type="button" class="btn btn--secondary" id="compress-download-all" hidden>${icon('download')} <span id="compress-download-all-label">${ws.downloadAll(2)}</span></button>
          <div id="compression-feedback" class="compression-feedback">
            <p id="compression-state" role="status" aria-live="polite"></p>
            <progress id="compression-progress" aria-label="${ws.progressAria}" hidden></progress>
            <p id="compression-error" class="u-alert u-alert--err" role="alert" hidden></p>
            ${target ? `<button type="button" class="btn btn--secondary btn--sm" id="target-resize-retry" hidden>${ws.allowResizeRetry}</button>` : ''}
            ${compress ? `<button type="button" class="btn btn--secondary btn--sm" id="compress-width-retry" hidden>${ws.limitWidthRetry(2560)}</button>` : ''}
          </div>
        </div>
`;
  return `
    <aside class="u-controls-panel" aria-label="${ws.settingsAria}">
      <div class="u-controls-card">
        <div class="u-controls-head">
          <h2>${crop ? ws.cropSettingsTitle : ws.settingsTitle}</h2>
          <button type="button" class="btn btn--ghost btn--xs" id="compress-reset">${ws.resetBtn}</button>
        </div>
        ${tool.id === 'collage' ? actions + fields : fields + actions}
        <p class="u-note" id="tool-unavailable">${note}</p>
      </div>
    </aside>`;
}
