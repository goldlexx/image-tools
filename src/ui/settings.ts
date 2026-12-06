import type { Tool } from '../tools.ts';
import { icon } from './icons.ts';
import { adjustFields, adjustNote } from './adjust.ts';
import { collageFields, collageNote } from './collage.ts';
import { compressionFields, compressionNote, targetFields, targetNote } from './compression.ts';
import { convertFields, convertNote } from './convert.ts';
import { cropFields, cropNote } from './crop.ts';
import { heifFields, heifNote } from './heif.ts';
import { pdfFields, pdfNote } from './pdf.ts';
import { removeExifFields, removeExifNote } from './removeExif.ts';
import { resizeFields, resizeNote } from './resize.ts';
import { rotateFields, rotateNote } from './rotate.ts';
import { watermarkFields, watermarkNote } from './watermark.ts';

export const unavailable = 'Обработка и скачивание пока недоступны.';

function settings(tool: Tool) {
  if (tool.id === 'compress') return compressionFields();
  if (tool.id === 'compress-target') return targetFields();
  if (tool.id === 'resize') return resizeFields();
  if (tool.id === 'convert') return convertFields();
  if (tool.id === 'crop') return cropFields();
  if (tool.id === 'rotate') return rotateFields();
  if (tool.id === 'adjust') return adjustFields();
  if (tool.id === 'photo-to-pdf') return pdfFields();
  if (tool.id === 'watermark') return watermarkFields();
  if (tool.id === 'remove-exif') return removeExifFields();
  if (tool.id === 'collage') return collageFields();
  if (tool.id === 'heic-to-jpg') return heifFields();
  if (tool.panel === 'web' || tool.panel === 'target') {
    const target = tool.panel === 'target';
    return `
      <div class="u-field">
        <span class="u-label">Быстрые задачи</span>
        <div class="u-preset-list" role="group" aria-label="Пресеты">
          <button type="button" class="u-chip ${target ? '' : 'is-active'}">Для сайта (WebP 80%)</button>
          <button type="button" class="u-chip ${target ? 'is-active' : ''}">Маркетплейс (≤ 500 КБ)</button>
          <button type="button" class="u-chip">Мессенджер (45%)</button>
        </div>
      </div>
      <label class="u-field" ${target ? 'hidden' : ''}>
        <span class="u-row-between u-label">Качество <span class="u-badge t-num">80%</span></span>
        <input type="range" min="15" max="100" value="80" class="range-input">
      </label>
      <div class="u-field">
        <label class="u-row-between u-label">Точный лимит веса <input type="checkbox" ${target ? 'checked' : ''}></label>
        <label class="u-target-row" ${target ? '' : 'hidden'}>
          <span class="sr-only">Максимальный размер файла</span>
          <input type="number" class="input t-num" value="500" min="20" max="10000">
          <span class="u-unit">КБ</span>
        </label>
      </div>
      <div class="u-field">
        <span class="u-label">Формат результата</span>
        <div class="u-fmt-grid" role="group" aria-label="Формат результата">
          ${['Авто', 'WebP', 'JPG', 'AVIF'].map(value => `<button type="button" class="u-fmt-btn ${value === 'WebP' ? 'is-active' : ''}">${value}</button>`).join('')}
        </div>
      </div>
      <label class="u-field">
        <span class="u-label">Ширина не более</span>
        <select class="select"><option>Оригинальная</option><option>2560 px</option><option>1920 px</option><option>1200 px</option></select>
      </label>`;
  }
  if (tool.panel === 'crop') return `
      <div class="u-field">
        <span class="u-label">Форматы и маркетплейсы</span>
        <div class="u-ratio-grid" role="group" aria-label="Пропорции обрезки">
          ${['Свободно', '1:1 Аватар', '3:4 Ozon/WB', '4:3 Классика', '16:9 Экран', '9:16 Сторис'].map((ratio, index) =>
            `<button type="button" class="u-ratio-btn ${index === 2 ? 'is-active' : ''}">${ratio}</button>`).join('')}
        </div>
      </div>
      <div class="u-field">
        <span class="u-label">Размер области (px)</span>
        <div class="u-px-row">
          <label><span>Ширина</span><input type="number" class="input t-num" min="1"></label>
          <label><span>Высота</span><input type="number" class="input t-num" min="1"></label>
        </div>
      </div>
      <label class="u-field"><span class="u-label">Формат результата</span>
        <select class="select"><option>JPG</option><option>PNG</option><option>WebP</option></select>
      </label>`;
  return (tool.fields ?? []).map(([label, control, value]) => {
    const field = control === 'select'
      ? `<select class="select">${value.split('|').map(option => `<option>${option}</option>`).join('')}</select>`
      : `<input type="${control}" class="${control === 'range' ? 'range-input' : control === 'checkbox' ? '' : 'input'}" value="${value}">`;
    return `<label class="u-field ${control === 'checkbox' ? 'u-setting-check' : ''}"><span class="u-label">${label}</span>${field}</label>`;
  }).join('');
}

export function settingsPanel(tool: Tool) {
  const active = tool.id === 'compress' || tool.id === 'compress-target' || tool.id === 'resize' || tool.id === 'convert' || tool.id === 'crop' || tool.id === 'rotate' || tool.id === 'adjust' || tool.id === 'photo-to-pdf' || tool.id === 'watermark' || tool.id === 'remove-exif' || tool.id === 'collage' || tool.id === 'heic-to-jpg';
  const target = tool.id === 'compress-target';
  const resize = tool.id === 'resize';
  const convert = tool.id === 'convert';
  const crop = tool.id === 'crop';
  const rotate = tool.id === 'rotate';
  const adjust = tool.id === 'adjust';
  const pdf = tool.id === 'photo-to-pdf';
  const watermark = tool.id === 'watermark';
  const removeExif = tool.id === 'remove-exif';
  const collage = tool.id === 'collage';
  const heif = tool.id === 'heic-to-jpg';
  const startLabel = resize ? 'Изменить размер'
    : target ? 'Подобрать и сжать'
      : convert || heif ? 'Конвертировать'
        : crop ? 'Обрезать фото'
          : rotate ? 'Повернуть фото'
            : adjust ? 'Применить коррекцию'
              : pdf ? 'Создать PDF'
                : watermark ? 'Нанести знак'
                  : removeExif ? 'Очистить метаданные'
                    : collage ? 'Создать коллаж'
                      : 'Сжать фото';
  const note = resize ? resizeNote
    : target ? targetNote
      : convert ? convertNote
        : heif ? heifNote
          : crop ? cropNote
          : rotate ? rotateNote
            : adjust ? adjustNote
              : pdf ? pdfNote
                : watermark ? watermarkNote
                  : removeExif ? removeExifNote
                    : collage ? collageNote
                      : active ? compressionNote : unavailable;
  const downloadLabel = pdf ? 'Скачать PDF' : collage ? 'Скачать коллаж' : 'Скачать результат';
  return `
    <aside class="u-controls-panel" aria-label="Настройки инструмента">
      <div class="u-controls-card">
        <div class="u-controls-head">
          <h2>${crop ? 'Обрезка' : 'Настройки'}</h2>
          <button type="button" class="btn btn--ghost btn--xs" ${active ? 'id="compress-reset"' : 'disabled'}>Сброс</button>
        </div>
        <fieldset class="u-settings" ${active ? 'id="compress-settings"' : ''} disabled aria-describedby="tool-unavailable">
          <legend class="sr-only">Настройки обработки</legend>
          ${settings(tool)}
        </fieldset>
        ${active ? `<div class="u-actions u-compress-actions">
          <button type="button" class="btn btn--primary" id="compress-start" disabled>${startLabel}</button>
          <button type="button" class="btn btn--secondary" id="compress-cancel" hidden>Отменить обработку</button>
          <button type="button" class="btn btn--secondary" id="compress-download" hidden>${icon('download')} ${downloadLabel}</button>
          <div id="compression-feedback" class="compression-feedback">
            <p id="compression-state" role="status" aria-live="polite"></p>
            <progress id="compression-progress" aria-label="Обработка пакета" hidden></progress>
            <p id="compression-error" class="u-alert u-alert--err" role="alert" hidden></p>
            ${target ? '<button type="button" class="btn btn--secondary btn--sm" id="target-resize-retry" hidden>Разрешить уменьшение и повторить</button>' : ''}
          </div>
        </div>` : '<div class="u-actions"><button type="button" class="btn btn--primary btn--full" disabled>Обработать</button></div>'}
        <p class="u-note" id="tool-unavailable">${note}</p>
      </div>
    </aside>`;
}
