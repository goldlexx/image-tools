import { COLLAGE_MAX_FILES } from '../core/collage.ts';
import { describeIssue } from '../core/errors.ts';
import { formatSize, heifImages, inspectFiles, maxFiles, previewUrl, standardImages } from '../core/files.ts';
import type { LocalPhoto } from '../core/types.ts';
import type { Tool } from '../tools.ts';
import { collageBarMarkup } from './collage.ts';
import { bindDrop, hydrateIcons, required } from './dom.ts';
import { icon } from './icons.ts';
import { settingsPanel, unavailable } from './settings.ts';
import { mountCompression, printOriginal } from './compression.ts';
import { cropBarMarkup } from './crop.ts';
import { pdfBarMarkup } from './pdf.ts';
import { pixelLimit } from '../core/headers.ts';
import { route } from './routes.ts';

function layout(tool: Tool, formats: string) {
  const active = tool.id === 'compress' || tool.id === 'compress-target' || tool.id === 'resize' || tool.id === 'convert' || tool.id === 'crop' || tool.id === 'rotate' || tool.id === 'adjust' || tool.id === 'photo-to-pdf' || tool.id === 'watermark' || tool.id === 'remove-exif' || tool.id === 'collage' || tool.id === 'heic-to-jpg';
  const target = tool.id === 'compress-target';
  const resize = tool.id === 'resize';
  const crop = tool.id === 'crop';
  const pdf = tool.id === 'photo-to-pdf';
  const removeExif = tool.id === 'remove-exif';
  const collage = tool.id === 'collage';
  const compare = active && !crop && !pdf && !collage;
  const cropBar = crop ? cropBarMarkup() : pdf ? pdfBarMarkup() : collage ? collageBarMarkup() : '';
  return `
    <div class="subbar">
      <div class="container subbar__inner">
        <div class="subbar__left">
          <a class="btn btn--ghost btn--sm" href="${route('home')}" data-nav="home">${icon('arrowLeft')} Все инструменты</a>
          <h1 class="subbar__title" id="tool-title" tabindex="-1">${tool.heading ?? tool.title}</h1>
        </div>
      </div>
    </div>
    <div class="container ws-body">
      <div id="tool-alert" class="u-alert u-alert--err" role="alert" hidden></div>
      <div id="standalone-drop" class="u-drop-panel"></div>
      <div id="workbench">
        <div id="queue" class="queue-ribbon" aria-label="Список выбранных файлов" hidden>
          <div class="queue-ribbon__tabs" id="queue-tabs" role="group" aria-label="Выбрать файл для просмотра"></div>
          <div class="queue-ribbon__side">
            <div class="queue-ribbon__meta t-num" id="queue-meta"></div>
            <button type="button" class="btn btn--ghost btn--xs" id="queue-clear" hidden>Очистить всё</button>
          </div>
        </div>
        <div class="u-ws-grid">
          <div class="u-canvas-panel">
            <div class="u-panel-head">
              <div class="u-file-info">
                <strong id="photo-name">Оригинал</strong>
                <span class="t-num" id="photo-dimensions"></span>
              </div>
              <div class="u-crop-head-btns">
                <button type="button" class="btn btn--ghost btn--sm" id="remove-photo" disabled>Убрать файл</button>
                ${active ? '<button type="button" class="btn btn--ghost btn--sm" id="replace-photo" hidden>Заменить фото</button>' : ''}
                <button type="button" class="btn btn--secondary btn--sm" id="pick-in-panel" hidden>Выбрать фото</button>
              </div>
            </div>
            <div class="u-stage ${crop ? 'u-stage--crop' : ''}" id="stage">
              <div class="u-split" id="preview" hidden>
                <div id="preview-image"></div>
                ${compare ? `<div id="comparison-image"></div><div id="comparison-divider" class="u-split__divider" role="slider" tabindex="0" aria-label="Граница сравнения" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="50%" hidden><span class="u-split__handle" aria-hidden="true">${icon('compareArrows', 16)}</span></div>` : ''}
                <span class="u-tag" id="preview-tag">${pdf ? 'Страница' : collage ? 'Коллаж' : 'Оригинал'}</span>
                <p id="preview-message" role="status"></p>
              </div>
            </div>
            ${compare ? '<div class="comparison-controls" id="comparison-controls" hidden><label for="comparison-position">Граница сравнения</label><input id="comparison-position" class="range-input" type="range" min="0" max="100" value="50"><span>Результат справа</span></div>' : ''}
            ${cropBar}
            <div class="u-metrics ${target || resize || removeExif ? 'u-metrics--target' : ''}" id="metrics" hidden>
              ${resize ? `<div class="u-metric"><span>Исходное разрешение</span><strong class="t-num" id="resize-source-dims">—</strong></div>
              <div class="u-metric"><span>Новое разрешение</span><strong class="t-num" id="result-resolution">—</strong></div>
              <div class="u-metric"><span>Исходный вес</span><strong class="t-num" id="source-size"></strong></div>
              <div class="u-metric"><span>Вес результата</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>Изменение размера</span><strong class="t-num" id="savings">—</strong></div>
              <div class="u-metric"><span>Формат и качество</span><strong class="t-num" id="result-quality">—</strong></div>` : crop ? `<div class="u-metric"><span>Исходный файл</span><strong class="t-num" id="source-size"></strong></div>
              <div class="u-metric"><span>Итоговое разрешение</span><strong class="t-num" id="result-resolution">—</strong></div>
              <div class="u-metric"><span>Вес результата</span><strong class="t-num" id="result-size">—</strong></div>` : pdf ? `<div class="u-metric"><span>Страниц в документе</span><strong class="t-num" id="pdf-pages">—</strong></div>
              <div class="u-metric"><span>Размер PDF</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>Формат страниц</span><strong class="t-num" id="result-resolution">—</strong></div><span id="source-size" hidden></span>` : collage ? `<div class="u-metric"><span>Фото в коллаже</span><strong class="t-num" id="pdf-pages">—</strong></div>
              <div class="u-metric"><span>Размер файла</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>Разрешение и формат</span><strong class="t-num" id="result-resolution">—</strong></div><span id="source-size" hidden></span>` : `<div class="u-metric"><span>Исходный файл</span><strong class="t-num" id="source-size"></strong></div>
              ${target ? '<div class="u-metric"><span>Целевой размер</span><strong class="t-num" id="target-goal">—</strong></div>' : ''}
              <div class="u-metric"><span>Результат</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>${removeExif ? 'Удалено данных' : 'Экономия'}</span><strong class="t-num" id="savings">—</strong></div>
              ${target ? '<div class="u-metric"><span>Разрешение</span><strong class="t-num" id="result-resolution">—</strong></div><div class="u-metric"><span>Качество и формат</span><strong class="t-num" id="result-quality">—</strong></div>' : removeExif ? '<div class="u-metric"><span>Разрешение</span><strong class="t-num" id="result-resolution">—</strong></div><div class="u-metric"><span>Обработка</span><strong class="t-num" id="result-quality">—</strong></div>' : ''}`}
            </div>
            ${active ? '<p class="size-warning" id="size-warning" hidden></p>' : ''}
          </div>
          ${settingsPanel(tool)}
        </div>
      </div>
      <input id="tool-file-input" type="file" accept="${formats}" ${tool.input === 'single' ? '' : 'multiple'} hidden>
    </div>
    <div class="u-mobile-dock" id="mobile-dock" hidden>
      <div><strong>${unavailable}</strong></div>
      <button type="button" class="btn btn--primary" disabled>${icon('download')} Обработать</button>
    </div>`;
}

export function mountWorkspace(container: HTMLElement, tool: Tool) {
  const compressing = tool.id === 'compress' || tool.id === 'compress-target' || tool.id === 'resize' || tool.id === 'convert' || tool.id === 'crop' || tool.id === 'rotate' || tool.id === 'adjust' || tool.id === 'photo-to-pdf' || tool.id === 'watermark' || tool.id === 'remove-exif' || tool.id === 'collage' || tool.id === 'heic-to-jpg';
  const reorderable = tool.id === 'photo-to-pdf' || tool.id === 'collage';
  const isHeif = tool.id === 'heic-to-jpg';
  const allowed = isHeif ? heifImages : tool.id === 'convert' ? standardImages : compressing ? standardImages.slice(0, 3) : standardImages;
  const showEmptyWorkbench = tool.panel === 'crop' || !compressing;
  const label = isHeif ? 'HEIC, HEIF' : tool.id === 'convert' || !compressing ? 'JPG, PNG, WebP, AVIF' : 'JPG, PNG, WebP';
  const accepts = [...allowed, ...(isHeif ? ['.heic', '.heif'] : ['.jpg', '.jpeg', '.png', '.webp', ...(tool.id === 'convert' || !compressing ? ['.avif'] : [])])].join(',');
  const limit = tool.input === 'single' ? 1 : tool.id === 'collage' ? COLLAGE_MAX_FILES : maxFiles;
  container.innerHTML = layout(tool, accepts);
  const input = required<HTMLInputElement>('tool-file-input');
  const alert = required('tool-alert');
  const stage = required('stage');
  const dropRoot = required('standalone-drop');
  const workbench = required('workbench');
  const dropzone = document.createElement('div');
  dropzone.className = 'u-dropzone';
  dropzone.innerHTML = `<div class="u-dropzone__icon">${icon('upload', 22)}</div>
    <h2>Выберите или перетащите фото</h2>
    <p>${label}${tool.id === 'collage' ? ' · От 2 до 9 фото' : ''} · До 50 МБ на файл</p>
    <div class="u-dropzone__btns"><button type="button" class="btn btn--primary">Выбрать ${limit === 1 ? 'фото' : 'файлы'}</button></div>
    ${showEmptyWorkbench || compressing ? '' : '<p class="u-note">' + unavailable + '</p>'}`;
  const dropButton = dropzone.querySelector('button')!;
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
  const photos: LocalPhoto[] = [];
  let active = 0;
  let alive = true;
  let busy = false;
  let pending: HTMLImageElement | undefined;
  let url: string | undefined;
  let replacement: LocalPhoto | undefined;
  let draggedIndex: number | undefined;
  let touchDrag: { pointerId: number; from: number; over: number } | undefined;
  const compression = compressing
    ? mountCompression(
      photos,
      () => photos[active],
      render,
      () => busy,
      tool.id as 'compress' | 'compress-target' | 'resize' | 'convert' | 'crop' | 'rotate' | 'adjust' | 'photo-to-pdf' | 'watermark' | 'remove-exif' | 'collage' | 'heic-to-jpg',
      { getIndex: () => active, moveBy: delta => movePhoto(active, active + delta) },
    )
    : undefined;
  hydrateIcons(container);

  function releasePreview() {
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
    pickInPanel.textContent = limit === 1 ? 'Заменить фото' : '+ Добавить';
    const locked = busy || Boolean(compression?.running);
    pickInPanel.disabled = locked || (limit > 1 && photos.length >= limit);
    remove.disabled = !photo || locked;
    if (replace) {
      replace.hidden = !photo;
      replace.disabled = remove.disabled;
    }
    required('metrics').hidden = !photo;
    required('mobile-dock').hidden = !photo || compressing;
    photoName.textContent = photo?.original.name ?? 'Оригинал';
    photoName.title = photo?.original.name ?? '';
    dimensions.textContent = photo ? printOriginal(photo) : '';
    message.textContent = '';
    message.hidden = true;
    queue.hidden = photos.length < 2 && !(compressing && limit > 1 && photos.length);
    queueMeta.textContent = `${photos.length} из ${limit} · ${formatSize(photos.reduce((sum, item) => sum + item.original.size, 0))}`;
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
        grip.title = 'Перетащить для изменения порядка';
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
      removeItem.setAttribute('aria-label', 'Удалить ' + item.original.name);
      removeItem.title = 'Удалить ' + item.original.name;
      removeItem.innerHTML = '<span aria-hidden="true">×</span>';
      removeItem.addEventListener('click', () => removeAt(index, 'queue'));
      group.append(button, removeItem);
      return group;
    }));
    compression?.render();
    if (!photo) return;

    required('source-size').textContent = formatSize(photo.original.size);
    const resizeSource = document.getElementById('resize-source-dims');
    if (resizeSource) resizeSource.textContent = printOriginal(photo) || '—';
    if (tool.id === 'collage' || compression?.running) return;
    const reduced = compression?.originalPreview(photo);
    if (!reduced && (!photo.header || photo.header.width * photo.header.height > pixelLimit)) {
      message.hidden = false;
      message.textContent = photo.header
        ? 'Для большого фото превью появится после обработки с ограничением ширины.'
        : describeIssue({code: 'preview-unavailable'});
      return;
    }
    const image = new Image();
    image.alt = 'Оригинал выбранного фото';
    image.className = 'u-split__img';
    image.draggable = false;
    pending = image;
    url = reduced ? URL.createObjectURL(reduced) : previewUrl(photo);
    image.src = url;
    message.hidden = false;
    message.textContent = 'Открываем превью…';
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
          message.textContent = photo.mime === 'image/avif' ? 'Открываем AVIF превью…' : 'Открываем HEIC/HEIF превью…';
          const previewBlob = photo.mime === 'image/avif'
            ? await (await import('../core/avif.ts')).renderAvifPreviewBlob(photo.original, photo.header.orientation)
            : await (await import('../core/heif.ts')).renderHeifPreviewBlob(photo.original);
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
      message.textContent = describeIssue({ code: isHeif || photo.mime === 'image/avif' ? 'preview-unavailable' : 'decode-failed' });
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
    remove.disabled = !photos[active] || locked;
    pickInPanel.disabled = locked || (limit > 1 && photos.length >= limit);
    queueClear.disabled = locked;
    queueTabs.querySelectorAll<HTMLButtonElement>('.q-remove').forEach(btn => { btn.disabled = locked; });
    if (replace) replace.disabled = remove.disabled;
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
    busy = true;
    syncLockState();
    compression?.render();
    if (compressing) required('compression-state').textContent = 'Проверка файлов…';
    alert.hidden = true;
    stage.setAttribute('aria-busy', 'true');
    const replacing = limit === 1 || Boolean(replacePhoto);
    const { photos: accepted, issues } = await inspectFiles(files, allowed, replacing ? 1 : limit - photos.length);
    if (!alive) return;
    busy = false;
    stage.removeAttribute('aria-busy');
    const list = document.createElement('ul');
    for (const issue of issues) {
      const item = document.createElement('li');
      item.textContent = describeIssue(issue);
      list.append(item);
    }
    alert.replaceChildren(list);
    alert.hidden = issues.length === 0;
    const hadPhoto = Boolean(photos[active]);
    const focusDrop = document.activeElement === dropButton;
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
      if (!hadPhoto && focusDrop) {
        (pickInPanel.disabled ? remove : pickInPanel).focus();
      }
    } else {
      syncLockState();
      compression?.render();
    }
  }

  function pickFiles() {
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
  render();
  return {
    add,
    dispose() {
      alive = false;
      endTouchReorder();
      compression?.dispose();
      photos.length = 0;
      releasePreview();
    },
  };
}
