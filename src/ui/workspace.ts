import { directionPath } from '../directions.ts';
import { COLLAGE_MAX_FILES } from '../core/collage.ts';
import { describeIssue } from '../core/errors.ts';
import { formatSize, heifImages, inspectFiles, maxFiles, previewUrl, standardImages } from '../core/files.ts';
import type { LocalPhoto } from '../core/types.ts';
import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { toolRegistry, tools, type Tool, type ToolId } from '../tools.ts';
import { collageBarMarkup } from './collage.ts';
import { bindDrop, hydrateIcons, required } from './dom.ts';
import { icon } from './icons.ts';
import { faqBody, relatedLinks } from './catalog-components.ts';
import { workspaceHeading } from './shell.ts';
import { settingsPanel } from './settings.ts';
import { mountCompression, printOriginal, type CompressionDockState } from './compression.ts';
import { cropBarMarkup } from './crop.ts';
import { pdfBarMarkup } from './pdf.ts';
import { pixelLimit } from '../core/headers.ts';
import { base, route } from './routes.ts';

const relatedMap: Record<ToolId, readonly ToolId[]> = {
  compress: ['compress-target', 'resize', 'convert', 'remove-exif'],
  'compress-target': ['compress', 'resize', 'convert', 'photo-to-pdf'],
  resize: ['compress', 'crop', 'convert', 'watermark'],
  convert: ['compress', 'heic-to-jpg', 'resize', 'remove-exif'],
  'heic-to-jpg': ['convert', 'compress', 'remove-exif', 'photo-to-pdf'],
  crop: ['resize', 'rotate', 'adjust', 'watermark'],
  rotate: ['crop', 'resize', 'adjust', 'remove-exif'],
  adjust: ['crop', 'rotate', 'collage', 'watermark'],
  watermark: ['compress', 'resize', 'crop', 'convert'],
  'remove-exif': ['compress', 'heic-to-jpg', 'convert', 'watermark'],
  'photo-to-pdf': ['compress-target', 'collage', 'rotate', 'heic-to-jpg'],
  collage: ['photo-to-pdf', 'crop', 'resize', 'compress'],
};

export function acceptedFormatsForTool(id: ToolId) {
  const isHeif = id === 'heic-to-jpg';
  const allowed = isHeif ? heifImages : id === 'convert' ? standardImages : standardImages.slice(0, 3);
  return [...allowed, ...(isHeif ? ['.heic', '.heif'] : ['.jpg', '.jpeg', '.png', '.webp', ...(id === 'convert' ? ['.avif'] : [])])].join(',');
}

export function renderToolSeoSection(tool: Tool, lang: Lang, basePath: string = base) {
  const t = getLocale(lang);
  const toolLoc = t.tools[tool.id];
  const prefix = basePath.slice(0, -1);
  const related = relatedMap[tool.id]
    .map(id => toolRegistry.get(id))
    .filter((item): item is Tool => Boolean(item));
  return `<section class="tool-seo" aria-label="${t.toolFaqTitle}">
        <div class="u-howto workspace-help">
          <h2>${t.howToTitle}</h2>
          <ol class="u-howto__list">
            ${toolLoc.steps.map(step => `<li>${step}</li>`).join('')}
          </ol>
        </div>
        <div class="u-faq">${faqBody(t.toolFaqTitle,toolLoc.faq)}</div>
        ${relatedLinks(t.relatedToolsTitle,related.map(rel=>({title:t.tools[rel.id].title,href:prefix+localizedToolPath(rel.id,lang),iconName:rel.icon,nav:rel.id})))}
      </section>`;
}

export function layout(tool: Tool, formats: string, lang: Lang = 'ru', basePath: string = base) {
  const t = getLocale(lang);
  const ws = t.ws;
  const toolLoc = t.tools[tool.id];
  const prefix = basePath.slice(0, -1);
  const homeHref = prefix + directionPath('images',lang);
  const target = tool.id === 'compress-target';
  const resize = tool.id === 'resize';
  const crop = tool.id === 'crop';
  const pdf = tool.id === 'photo-to-pdf';
  const removeExif = tool.id === 'remove-exif';
  const collage = tool.id === 'collage';
  const compare = !crop && !pdf && !collage;
  const cropBar = crop ? cropBarMarkup(lang) : pdf ? pdfBarMarkup(lang) : collage ? collageBarMarkup(lang) : '';
  const dock = `            <div class="u-mobile-dock" id="mobile-dock" hidden>
              <div><strong id="mobile-dock-status">${ws.dockDefault}</strong></div>
              <button type="button" class="btn btn--primary" id="mobile-dock-btn" disabled>${toolLoc.actionLabel}</button>
            </div>`;
  return `
    ${workspaceHeading(toolLoc.heading,t.backToCatalog,homeHref,{nav:'home',description:toolLoc.description})}
    <div class="container ws-body">
      <div id="tool-alert" class="u-alert u-alert--err" role="alert" hidden></div>
      <p id="photo-intake-status" class="file-intake-status" role="status" aria-atomic="true"></p>
      <div id="standalone-drop" class="u-drop-panel"></div>
      <div id="workbench">
        <div id="queue" class="queue-ribbon${collage ? ' queue-ribbon--collage' : ''}" aria-label="${ws.queueAria}" hidden>
          <div class="queue-ribbon__tabs" id="queue-tabs" role="group" aria-label="${ws.queueTabsAria}"></div>
          <div class="queue-ribbon__side">
            <div class="queue-ribbon__meta t-num" id="queue-meta"></div>
            <button type="button" class="btn btn--ghost btn--xs" id="queue-clear" hidden>${ws.clearAll}</button>
          </div>
        </div>
        <div class="u-ws-grid${collage ? ' u-ws-grid--collage' : tool.id === 'compress' ? ' u-ws-grid--compress' : ''}">
          <div class="u-canvas-panel">
            <div class="u-panel-head">
              <div class="u-file-info">
                <strong id="photo-name">${ws.originalTitle}</strong>
                <span class="t-num" id="photo-dimensions"></span>
              </div>
              <div class="u-crop-head-btns">
                <button type="button" class="btn btn--ghost btn--sm" id="remove-photo" disabled>${ws.removeFile}</button>
                <button type="button" class="btn btn--ghost btn--sm" id="replace-photo" hidden>${ws.replacePhoto}</button>
                <button type="button" class="btn btn--secondary btn--sm" id="pick-in-panel" hidden>${ws.choosePhoto}</button>
              </div>
            </div>
            ${collage ? '<div class="u-collage-sticky" id="collage-sticky">' : ''}
            <div class="u-stage ${crop ? 'u-stage--crop' : ''}" id="stage">
              <div class="u-split" id="preview" hidden>
                <div id="preview-image"></div>
                ${compare ? `<div id="comparison-image"></div><div id="comparison-divider" class="u-split__divider" role="slider" tabindex="0" aria-label="${ws.comparisonAria}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="50%" hidden><span class="u-split__handle" aria-hidden="true">${icon('compareArrows', 16)}</span></div>` : ''}
                <span class="u-tag" id="preview-tag">${pdf ? ws.tagPage : collage ? ws.tagCollage : ws.tagOriginal}</span>
                <p id="preview-message" role="status"></p>
              </div>
            </div>
            ${collage ? dock + '</div>' : ''}
            ${compare ? `<div class="comparison-controls" id="comparison-controls" hidden><label for="comparison-position">${ws.comparisonLabel}</label><input id="comparison-position" class="range-input" type="range" min="0" max="100" value="50"><span>${ws.comparisonRight}</span></div>` : ''}
            ${cropBar}
            <div class="u-metrics ${target || resize || removeExif ? 'u-metrics--target' : ''}" id="metrics" hidden>
              ${resize ? `<div class="u-metric"><span>${ws.metricResizeSrc}</span><strong class="t-num" id="resize-source-dims">—</strong></div>
              <div class="u-metric"><span>${ws.metricResizeOut}</span><strong class="t-num" id="result-resolution">—</strong></div>
              <div class="u-metric"><span>${ws.metricResizeSrcSize}</span><strong class="t-num" id="source-size"></strong></div>
              <div class="u-metric"><span>${ws.metricResizeOutSize}</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>${ws.metricResizeDelta}</span><strong class="t-num" id="savings">—</strong></div>
              <div class="u-metric"><span>${ws.metricQualityFormat}</span><strong class="t-num" id="result-quality">—</strong></div>` : crop ? `<div class="u-metric"><span>${ws.metricSource}</span><strong class="t-num" id="source-size"></strong></div>
              <div class="u-metric"><span>${ws.metricCropOutDims}</span><strong class="t-num" id="result-resolution">—</strong></div>
              <div class="u-metric"><span>${ws.metricCropOutSize}</span><strong class="t-num" id="result-size">—</strong></div>` : pdf ? `<div class="u-metric"><span>${ws.metricPdfPages}</span><strong class="t-num" id="pdf-pages">—</strong></div>
              <div class="u-metric"><span>${ws.metricPdfSize}</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>${ws.metricPdfFormat}</span><strong class="t-num" id="result-resolution">—</strong></div><span id="source-size" hidden></span>` : collage ? `<div class="u-metric"><span>${ws.metricCollageCount}</span><strong class="t-num" id="pdf-pages">—</strong></div>
              <div class="u-metric"><span>${ws.metricCollageSize}</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>${ws.metricCollageOut}</span><strong class="t-num" id="result-resolution">—</strong></div><span id="source-size" hidden></span>` : `<div class="u-metric"><span>${ws.metricSource}</span><strong class="t-num" id="source-size"></strong></div>
              ${target ? `<div class="u-metric"><span>${ws.metricTarget}</span><strong class="t-num" id="target-goal">—</strong></div>` : ''}
              <div class="u-metric"><span>${ws.metricResult}</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span id="savings-label">${removeExif ? ws.metricRemoved : ws.metricSavings}</span><strong class="t-num" id="savings">—</strong></div>
              ${target ? `<div class="u-metric"><span>${ws.metricResolution}</span><strong class="t-num" id="result-resolution">—</strong></div><div class="u-metric"><span>${ws.metricQualityFormat}</span><strong class="t-num" id="result-quality">—</strong></div>` : removeExif ? `<div class="u-metric"><span>${ws.metricResolution}</span><strong class="t-num" id="result-resolution">—</strong></div><div class="u-metric"><span>${ws.metricProcessing}</span><strong class="t-num" id="result-quality">—</strong></div>` : ''}`}
            </div>
            <p class="size-warning" id="size-warning" hidden></p>
            ${collage ? '' : dock}
          </div>
          ${settingsPanel(tool, lang)}
        </div>
      </div>
      ${renderToolSeoSection(tool, lang, basePath)}
      <input id="tool-file-input" type="file" accept="${formats}" ${tool.input === 'single' ? '' : 'multiple'} hidden>
    </div>`;
}

function dropzoneInnerHtml(tool: Tool, lang: Lang) {
  const ws = getLocale(lang).ws;
  const isHeif = tool.id === 'heic-to-jpg';
  const label = isHeif ? 'HEIC, HEIF' : tool.id === 'convert' ? 'JPG, PNG, WebP, AVIF' : 'JPG, PNG, WebP';
  const limit = tool.input === 'single' ? 1 : tool.id === 'collage' ? COLLAGE_MAX_FILES : maxFiles;
  return `<div class="u-dropzone__head"><span class="u-dropzone__icon">${icon('upload', 20)}</span><h2>${ws.dropHeading}</h2></div>
    <p>${label}${tool.id === 'collage' ? ws.collageRangeHint : ''}${ws.upTo50Mb}</p>
    <div class="u-dropzone__btns"><button type="button" class="btn btn--primary" disabled>${limit === 1 ? ws.chooseOne : ws.chooseMany}</button></div>`;
}

export function renderCropSsr(tool: Tool, lang: Lang, basePath: string) {
  const accepts = acceptedFormatsForTool(tool.id);
  const markup = layout(tool, accepts, lang, basePath);
  const dropHtml = `<div class="u-dropzone">${dropzoneInnerHtml(tool, lang)}</div>`;
  return markup
    .replace('<div id="standalone-drop" class="u-drop-panel"></div>', '<div id="standalone-drop" class="u-drop-panel" hidden></div>')
    .replace('<div class="u-stage u-stage--crop" id="stage">', `<div class="u-stage u-stage--crop" id="stage">${dropHtml}`);
}

export function mountWorkspace(container: HTMLElement, tool: Tool, lang: Lang = 'ru') {
  const t = getLocale(lang);
  const ws = t.ws;
  const toolLoc = t.tools[tool.id];
  const compressing = true;
  const reorderable = tool.id === 'photo-to-pdf' || tool.id === 'collage';
  const isHeif = tool.id === 'heic-to-jpg';
  const allowed = isHeif ? heifImages : tool.id === 'convert' ? standardImages : standardImages.slice(0, 3);
  const showEmptyWorkbench = tool.panel === 'crop';
  const accepts = acceptedFormatsForTool(tool.id);
  const limit = tool.input === 'single' ? 1 : tool.id === 'collage' ? COLLAGE_MAX_FILES : maxFiles;
  container.innerHTML = layout(tool, accepts, lang, base);
  const input = required<HTMLInputElement>('tool-file-input');
  const alert = required('tool-alert');
  const intakeStatus = required('photo-intake-status');
  const stage = required('stage');
  const dropRoot = required('standalone-drop');
  const workbench = required('workbench');
  const dropzone = document.createElement('div');
  dropzone.className = 'u-dropzone';
  dropzone.innerHTML = dropzoneInnerHtml(tool, lang);
  const dropButton = dropzone.querySelector('button')!;
  dropButton.disabled = false;
  const pickInPanel = required<HTMLButtonElement>('pick-in-panel');
  const remove = required<HTMLButtonElement>('remove-photo');
  const replace = document.querySelector<HTMLButtonElement>('#replace-photo');
  const preview = required('preview');
  const previewImage = required('preview-image');
  const message = required('preview-message');
  const dimensions = required('photo-dimensions');
  const photoName = required('photo-name');
  const queue = required('queue');
  const queueTabs = required('queue-tabs');
  const queueMeta = required('queue-meta');
  const queueClear = required<HTMLButtonElement>('queue-clear');
  const mobileDock = required('mobile-dock');
  const dockStatus = required('mobile-dock-status');
  const dockBtn = required<HTMLButtonElement>('mobile-dock-btn');
  const photos: LocalPhoto[] = [];
  let active = 0;
  let alive = true;
  let busy = false;
  let pending: HTMLImageElement | undefined;
  let heifPreview: AbortController | undefined;
  let url: string | undefined;
  let replacement: LocalPhoto | undefined;
  let draggedIndex: number | undefined;
  let touchDrag: { pointerId: number; from: number; over: number } | undefined;
  let dockAction: 'start' | 'cancel' | 'download' | 'downloadAll' = 'start';

  function updateDock(dock: CompressionDockState) {
    dockStatus.textContent = dock.statusText || ws.dockDefault;
    if (dock.running) {
      dockAction = 'cancel';
      dockBtn.textContent = ws.dockCancel;
      dockBtn.disabled = false;
      dockBtn.className = 'btn btn--secondary';
    } else if (dock.hasDownloadAll) {
      dockAction = 'downloadAll';
      dockBtn.textContent = ws.dockDownloadAll(dock.readyCount);
      dockBtn.disabled = false;
      dockBtn.className = 'btn btn--primary';
    } else if (dock.hasDownload) {
      dockAction = 'download';
      dockBtn.textContent = ws.dockDownload;
      dockBtn.disabled = false;
      dockBtn.className = 'btn btn--primary';
    } else {
      dockAction = 'start';
      dockBtn.textContent = toolLoc.actionLabel;
      dockBtn.disabled = !dock.canStart;
      dockBtn.className = 'btn btn--primary';
    }
  }

  dockBtn.addEventListener('click', () => {
    const id = dockAction === 'cancel'
      ? 'compress-cancel'
      : dockAction === 'downloadAll'
        ? 'compress-download-all'
        : dockAction === 'download'
          ? 'compress-download'
          : 'compress-start';
    document.getElementById(id)?.click();
  });

  const compression = mountCompression(
    photos,
    () => photos[active],
    render,
    () => busy,
    tool.id,
    { getIndex: () => active, moveBy: delta => movePhoto(active, active + delta), selectIndex: index => {
      if (index === active || busy || index < 0 || index >= photos.length) return;
      active = index;
      render();
    } },
    lang,
    updateDock,
  );
  hydrateIcons(container);

  // The mobile preview is deliberately small. Keep keyboard focus clear of
  // its actual measured boundary, including translated or wrapped dock text.
  if (tool.id === 'collage') {
    const sticky = required('collage-sticky');
    container.addEventListener('focusin', event => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || sticky.contains(target)) return;
      requestAnimationFrame(() => {
        if (document.activeElement !== target || !target.matches(':focus-visible') || getComputedStyle(sticky).position !== 'sticky') return;
        const bounds = sticky.getBoundingClientRect();
        const rect = target.getBoundingClientRect();
        const top = Number.parseFloat(getComputedStyle(sticky).top);
        if (bounds.top <= top + 1 && rect.top < bounds.bottom + 8 && rect.bottom > top) {
          window.scrollBy({top: rect.top - bounds.bottom - 8, behavior: 'instant'});
        }
      });
    });
  }

  function releasePreview() {
    heifPreview?.abort();
    heifPreview = undefined;
    pending?.removeAttribute('src');
    pending = undefined;
    previewImage.replaceChildren();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }

  function render() {
    releasePreview();
    const photo = photos[active];
    dropzone.hidden = Boolean(photo);
    dropRoot.hidden = showEmptyWorkbench || Boolean(photo);
    workbench.hidden = !showEmptyWorkbench && !photo;
    (showEmptyWorkbench ? stage : dropRoot).append(dropzone);
    preview.hidden = !photo;
    pickInPanel.hidden = !photo;
    pickInPanel.textContent = limit === 1 ? ws.replacePhoto : ws.addMore;
    const locked = busy || Boolean(compression?.running);
    pickInPanel.disabled = locked || (limit > 1 && photos.length >= limit);
    remove.disabled = !photo || locked;
    if (replace) {
      replace.hidden = !photo || limit === 1;
      replace.disabled = remove.disabled;
    }
    required('metrics').hidden = !photo;
    mobileDock.hidden = !photo;
    const isCollage = tool.id === 'collage';
    photoName.textContent = isCollage && photos.length ? ws.collageHeader(photos.length) : (photo?.original.name ?? ws.originalTitle);
    photoName.title = isCollage ? '' : (photo?.original.name ?? '');
    dimensions.textContent = photo && !isCollage ? printOriginal(photo, lang) : '';
    message.textContent = '';
    message.hidden = true;
    queue.hidden = photos.length < 2 && !(compressing && limit > 1 && photos.length);
    queueMeta.textContent = `${photos.length} / ${limit} · ${formatSize(photos.reduce((sum, item) => sum + item.original.size, 0), lang)}`;
    queueClear.hidden = photos.length < 2;
    queueClear.disabled = locked;
    queueTabs.replaceChildren(...photos.map((item, index) => {
      const group = document.createElement('div');
      group.className = 'q-item' + (index === active ? ' is-active' : '');
      if (reorderable && !locked && photos.length > 1) {
        group.draggable = true;
        group.addEventListener('dragstart', event => {
          draggedIndex = index;
          group.classList.add('is-dragging');
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(index));
          }
        });
        group.addEventListener('dragend', () => {
          draggedIndex = undefined;
          group.classList.remove('is-dragging');
          queueTabs.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
        });
        group.addEventListener('dragover', event => {
          if (draggedIndex === undefined || draggedIndex === index) return;
          event.preventDefault();
          queueTabs.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
          group.classList.add('is-drop-target');
        });
        group.addEventListener('drop', event => {
          event.preventDefault();
          group.classList.remove('is-drop-target');
          if (draggedIndex !== undefined && draggedIndex !== index) movePhoto(draggedIndex, index);
          draggedIndex = undefined;
        });
        const grip = document.createElement('span');
        grip.className = 'q-grip';
        grip.setAttribute('aria-hidden', 'true');
        grip.title = ws.dragReorderTitle;
        grip.textContent = '⋮⋮';
        grip.addEventListener('pointerdown', event => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          event.preventDefault();
          touchDrag = { pointerId: event.pointerId, from: index, over: index };
          group.classList.add('is-dragging');
          window.addEventListener('pointermove', onTouchReorderMove);
          window.addEventListener('pointerup', onTouchReorderEnd);
          window.addEventListener('pointercancel', onTouchReorderCancel);
          try { grip.setPointerCapture(event.pointerId); } catch { /* Ignore synthetic capture error. */ }
        });
        group.append(grip);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'q-tab' + (index === active ? ' is-active' : '');
      button.setAttribute('aria-pressed', String(index === active));
      button.textContent = reorderable ? `${index + 1}. ${item.original.name}` : item.original.name;
      if (compressing) {
        const state = document.createElement('span');
        state.dataset.fileState = '';
        button.append(state);
      }
      button.title = item.original.name;
      button.addEventListener('click', () => {
        if (index === active) return;
        active = index;
        render();
        queueTabs.querySelectorAll<HTMLElement>('.q-tab')[index]?.focus();
      });
      const removeItem = document.createElement('button');
      removeItem.type = 'button';
      removeItem.className = 'q-remove';
      removeItem.disabled = locked;
      removeItem.setAttribute('aria-label', ws.removeItemLabel(item.original.name));
      removeItem.title = ws.removeItemLabel(item.original.name);
      removeItem.innerHTML = '<span aria-hidden="true">×</span>';
      removeItem.addEventListener('click', () => removeAt(index, 'queue'));
      group.append(button, removeItem);
      return group;
    }));
    compression?.render();
    if (!photo) return;

    required('source-size').textContent = formatSize(photo.original.size, lang);
    const resizeSource = document.getElementById('resize-source-dims');
    if (resizeSource) resizeSource.textContent = printOriginal(photo, lang) || '—';
    if (tool.id === 'collage' || compression?.running) return;
    const reduced = compression?.originalPreview(photo);
    if (!reduced && (!photo.header || photo.header.width * photo.header.height > pixelLimit)) {
      message.hidden = false;
      message.textContent = photo.header
        ? ws.largePreviewHint
        : describeIssue({code: 'preview-unavailable'}, lang);
      return;
    }
    const image = new Image();
    image.alt = ws.comparisonOriginalAlt;
    image.className = 'u-split__img';
    if (photo.mime !== 'image/jpeg') image.classList.add('is-alpha-preview');
    image.draggable = false;
    pending = image;
    url = reduced ? URL.createObjectURL(reduced) : previewUrl(photo);
    image.src = url;
    message.hidden = false;
    message.textContent = ws.openingPreview;
    void image.decode().then(() => {
      if (pending !== image) return;
      previewImage.replaceChildren(image);
      message.hidden = true;
      compression?.syncPreview();
    }).catch(async () => {
      if (pending !== image) return;
      if ((photo.mime === 'image/avif' || photo.mime === 'image/heic' || photo.mime === 'image/heif')
          && photo.header && photo.header.width * photo.header.height <= pixelLimit) {
        try {
          message.textContent = photo.mime === 'image/avif' ? ws.openingAvifPreview : ws.openingHeifPreview;
          const signal = photo.mime === 'image/avif' ? undefined : (heifPreview = new AbortController()).signal;
          const previewBlob = photo.mime === 'image/avif'
            ? await (await import('../core/avif.ts')).renderAvifPreviewBlob(photo.original, photo.header.orientation)
            : await (await import('../core/heif-preview.ts')).renderHeifPreviewBlob(photo.original, signal!);
          if (pending !== image || !alive) return;
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(previewBlob);
          const fallbackImage = new Image();
          fallbackImage.alt = image.alt;
          fallbackImage.className = image.className;
          fallbackImage.draggable = false;
          fallbackImage.src = url;
          await fallbackImage.decode();
          if (pending !== image || !alive) return;
          pending = fallbackImage;
          previewImage.replaceChildren(fallbackImage);
          message.hidden = true;
          compression?.syncPreview();
          return;
        } catch { /* Fallback to preview-unavailable below. */ }
      }
      if (pending !== image) return;
      releasePreview();
      message.textContent = describeIssue({ code: isHeif || photo.mime === 'image/avif' ? 'preview-unavailable' : 'decode-failed' }, lang);
    });
  }

  function endTouchReorder() {
    if (!touchDrag) return;
    window.removeEventListener('pointermove', onTouchReorderMove);
    window.removeEventListener('pointerup', onTouchReorderEnd);
    window.removeEventListener('pointercancel', onTouchReorderCancel);
    queueTabs.querySelectorAll('.is-dragging, .is-drop-target').forEach(el => {
      el.classList.remove('is-dragging', 'is-drop-target');
    });
    touchDrag = undefined;
  }

  function onTouchReorderMove(event: PointerEvent) {
    if (!touchDrag || event.pointerId !== touchDrag.pointerId) return;
    const items = Array.from(queueTabs.children) as HTMLElement[];
    let target = touchDrag.over;
    for (let i = 0; i < items.length; i++) {
      const r = items[i].getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right) {
        target = i;
        break;
      }
    }
    if (target !== touchDrag.over) {
      items.forEach(el => el.classList.remove('is-drop-target'));
      if (target !== touchDrag.from) items[target]?.classList.add('is-drop-target');
      touchDrag.over = target;
    }
  }

  function onTouchReorderEnd(event: PointerEvent) {
    if (!touchDrag || event.pointerId !== touchDrag.pointerId) return;
    const { from, over } = touchDrag;
    endTouchReorder();
    if (from !== over) movePhoto(from, over);
  }

  function onTouchReorderCancel(event: PointerEvent) {
    if (!touchDrag || event.pointerId !== touchDrag.pointerId) return;
    endTouchReorder();
  }

  function movePhoto(from: number, to: number) {
    if (!reorderable || busy || compression?.running) return;
    if (from < 0 || from >= photos.length || to < 0 || to >= photos.length || from === to) return;
    const [moved] = photos.splice(from, 1);
    photos.splice(to, 0, moved);
    active = to;
    compression?.invalidateAggregate();
    render();
    queueTabs.querySelectorAll<HTMLElement>('.q-tab')[active]?.focus();
  }

  function syncLockState() {
    const locked = busy || Boolean(compression?.running);
    dropButton.disabled = locked;
    remove.disabled = !photos[active] || locked;
    pickInPanel.disabled = locked || (limit > 1 && photos.length >= limit);
    queueClear.disabled = locked;
    queueTabs.querySelectorAll<HTMLButtonElement>('.q-remove').forEach(btn => { btn.disabled = locked; });
    if (replace) replace.disabled = remove.disabled;
  }

  function syncIntakeStatus() {
    intakeStatus.textContent = photos.length ? ws.filesChecked(photos.length) : '';
  }

  function removeAt(index: number, focusTarget: 'queue' | 'panel' = 'queue') {
    if (busy || compression?.running || index < 0 || index >= photos.length) return;
    const wasActive = index === active;
    compression?.forget(photos[index]);
    photos.splice(index, 1);
    if (!photos.length) {
      active = 0;
    } else if (wasActive) {
      active = Math.min(index, photos.length - 1);
    } else if (index < active) {
      active--;
    }
    alert.hidden = true;
    syncIntakeStatus();
    render();
    if (!photos.length) {
      dropButton.focus();
    } else if (focusTarget === 'panel') {
      pickInPanel.focus();
    } else {
      (queueTabs.querySelectorAll<HTMLElement>('.q-tab')[active] ?? pickInPanel).focus();
    }
  }

  async function add(files: File[], replacePhoto?: LocalPhoto) {
    if (!files.length || busy || !alive || compression?.running) return;
    const focusDrop = document.activeElement === dropButton;
    busy = true;
    syncLockState();
    compression?.render();
    if (compressing) required('compression-state').textContent = ws.checkingFiles;
    alert.hidden = true;
    stage.setAttribute('aria-busy', 'true');
    const replacing = limit === 1 || Boolean(replacePhoto);
    intakeStatus.classList.add('is-checking');
    let inspected: Awaited<ReturnType<typeof inspectFiles>>;
    try {
      inspected = await inspectFiles(files, allowed, replacing ? 1 : limit - photos.length, (done, total) => {
        if (alive) intakeStatus.textContent = total > 1 ? `${ws.checkingFiles} ${done} / ${total}` : ws.checkingFiles;
      });
    } catch {
      inspected = { photos: [], issues: [{ code: 'file-read' }] };
    } finally {
      busy = false;
      stage.removeAttribute('aria-busy');
      intakeStatus.classList.remove('is-checking');
    }
    if (!alive) return;
    const { photos: accepted, issues } = inspected;
    const list = document.createElement('ul');
    for (const issue of issues) {
      const item = document.createElement('li');
      item.textContent = describeIssue(issue, lang);
      list.append(item);
    }
    alert.replaceChildren(list);
    alert.hidden = issues.length === 0;
    const hadPhoto = Boolean(photos[active]);
    if (accepted.length) {
      if (replacePhoto) {
        active = photos.indexOf(replacePhoto);
        compression?.forget(replacePhoto);
        photos.splice(active, 1, ...accepted);
      } else {
        if (replacing) photos.length = 0;
        active = photos.length;
        photos.push(...accepted);
      }
      compression?.invalidateAggregate();
      render();
      if (!hadPhoto && focusDrop && (document.activeElement === document.body || document.activeElement === dropButton)) {
        (pickInPanel.disabled ? remove : pickInPanel).focus();
      }
    } else {
      syncLockState();
      compression?.render();
    }
    syncIntakeStatus();
  }

  function pickFiles() {
    if (busy) return;
    replacement = undefined;
    input.multiple = limit !== 1;
    input.click();
  }
  dropButton.addEventListener('click', pickFiles);
  pickInPanel.addEventListener('click', pickFiles);
  replace?.addEventListener('click', () => { replacement = photos[active]; input.multiple = false; input.click(); });
  input.addEventListener('cancel', () => { replacement = undefined; input.multiple = limit !== 1; });
  remove.addEventListener('click', () => removeAt(active, 'panel'));
  queueClear.addEventListener('click', () => {
    if (busy || compression?.running || !photos.length) return;
    compression?.clearAll();
    photos.length = 0;
    active = 0;
    alert.hidden = true;
    alert.replaceChildren();
    syncIntakeStatus();
    render();
    dropButton.focus();
  });
  input.addEventListener('change', () => {
    void add(Array.from(input.files ?? []), replacement);
    replacement = undefined;
    input.multiple = limit !== 1;
    input.value = '';
  });
  bindDrop(dropzone, files => void add(files));
  bindDrop(preview, files => void add(files));
  preview.addEventListener('dragstart', event => event.preventDefault());
  const pdfPageHide=()=>releasePreview();
  const pdfPageShow=(event:PageTransitionEvent)=>{if(event.persisted&&alive)render();};
  if(tool.id==='photo-to-pdf'){
    window.addEventListener('pagehide',pdfPageHide);
    window.addEventListener('pageshow',pdfPageShow);
  }
  render();
  return {
    add,
    dispose() {
      alive = false;
      if(tool.id==='photo-to-pdf'){
        window.removeEventListener('pagehide',pdfPageHide);
        window.removeEventListener('pageshow',pdfPageShow);
      }
      endTouchReorder();
      compression?.dispose();
      photos.length = 0;
      releasePreview();
    },
  };
}
