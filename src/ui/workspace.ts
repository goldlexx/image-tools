import { describeIssue } from '../core/errors.ts';
import { formatSize, heifImages, inspectFiles, maxFiles, previewUrl, standardImages } from '../core/files.ts';
import type { LocalPhoto } from '../core/types.ts';
import type { Tool } from '../tools.ts';
import { bindDrop, hydrateIcons, required } from './dom.ts';
import { icon } from './icons.ts';
import { settingsPanel, unavailable } from './settings.ts';
import { mountCompression, printOriginal } from './compression.ts';
import { pixelLimit } from '../core/headers.ts';
import { route } from './routes.ts';

function layout(tool: Tool, formats: string) {
  const active = tool.id === 'compress' || tool.id === 'compress-target' || tool.id === 'resize';
  const target = tool.id === 'compress-target';
  const resize = tool.id === 'resize';
  const cropBar = tool.panel === 'crop' ? `
    <div class="u-crop-bar">
      <div class="u-crop-bar__left">
        <button type="button" class="btn btn--ghost btn--sm" disabled aria-label="Отменить действие">↶</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled aria-label="Повторить действие">↷</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled>${icon('rotate')} Поворот 90°</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled>${icon('flipH')} Отразить</button>
      </div>
    </div>` : '';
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
          <div class="queue-ribbon__meta t-num" id="queue-meta"></div>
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
            <div class="u-stage ${tool.panel === 'crop' ? 'u-stage--crop' : ''}" id="stage">
              <div class="u-split" id="preview" hidden>
                <div id="preview-image"></div>
                ${active ? `<div id="comparison-image"></div><div id="comparison-divider" class="u-split__divider" role="slider" tabindex="0" aria-label="Граница сравнения" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="50%" hidden><span class="u-split__handle" aria-hidden="true">${icon('compareArrows', 16)}</span></div>` : ''}
                <span class="u-tag">Оригинал</span>
                <p id="preview-message" role="status"></p>
              </div>
            </div>
            ${active ? '<div class="comparison-controls" id="comparison-controls" hidden><label for="comparison-position">Граница сравнения</label><input id="comparison-position" class="range-input" type="range" min="0" max="100" value="50"><span>Результат справа</span></div>' : ''}
            ${cropBar}
            <div class="u-metrics ${target || resize ? 'u-metrics--target' : ''}" id="metrics" hidden>
              ${resize ? `<div class="u-metric"><span>Исходное разрешение</span><strong class="t-num" id="resize-source-dims">—</strong></div>
              <div class="u-metric"><span>Новое разрешение</span><strong class="t-num" id="result-resolution">—</strong></div>
              <div class="u-metric"><span>Исходный вес</span><strong class="t-num" id="source-size"></strong></div>
              <div class="u-metric"><span>Вес результата</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>Изменение размера</span><strong class="t-num" id="savings">—</strong></div>
              <div class="u-metric"><span>Формат и качество</span><strong class="t-num" id="result-quality">—</strong></div>` : `<div class="u-metric"><span>Исходный файл</span><strong class="t-num" id="source-size"></strong></div>
              ${target ? '<div class="u-metric"><span>Целевой размер</span><strong class="t-num" id="target-goal">—</strong></div>' : ''}
              <div class="u-metric"><span>Результат</span><strong class="t-num" id="result-size">—</strong></div>
              <div class="u-metric"><span>Экономия</span><strong class="t-num" id="savings">—</strong></div>
              ${target ? '<div class="u-metric"><span>Разрешение</span><strong class="t-num" id="result-resolution">—</strong></div><div class="u-metric"><span>Качество и формат</span><strong class="t-num" id="result-quality">—</strong></div>' : ''}`}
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
  const compressing = tool.id === 'compress' || tool.id === 'compress-target' || tool.id === 'resize';
  const isHeif = tool.id === 'heic-to-jpg';
  const allowed = isHeif ? heifImages : compressing ? standardImages.slice(0, 3) : standardImages;
  const showEmptyWorkbench = tool.panel !== 'web' && tool.panel !== 'target' && tool.panel !== 'resize';
  const label = isHeif ? 'HEIC, HEIF' : compressing ? 'JPG, PNG, WebP' : 'JPG, PNG, WebP, AVIF';
  const accepts = [...allowed, ...(isHeif ? ['.heic', '.heif'] : ['.jpg', '.jpeg', '.png', '.webp', ...(compressing ? [] : ['.avif'])])].join(',');
  const limit = tool.input === 'single' ? 1 : maxFiles;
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
    <p>${label} · До 50 МиБ на файл</p>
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
  const photos: LocalPhoto[] = [];
  let active = 0;
  let alive = true;
  let busy = false;
  let pending: HTMLImageElement | undefined;
  let url: string | undefined;
  let replacement: LocalPhoto | undefined;
  const compression = compressing
    ? mountCompression(photos, () => photos[active], render, () => busy, tool.id === 'compress-target' ? 'compress-target' : tool.id === 'resize' ? 'resize' : 'compress')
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
    pickInPanel.disabled = Boolean(compression?.running) || busy || (limit > 1 && photos.length >= limit);
    remove.disabled = !photo || busy || Boolean(compression?.running);
    if (replace) {
      replace.hidden = !photo;
      replace.disabled = remove.disabled;
    }
    required('metrics').hidden = !photo || tool.panel === 'crop';
    required('mobile-dock').hidden = !photo || compressing;
    photoName.textContent = photo?.original.name ?? 'Оригинал';
    photoName.title = photo?.original.name ?? '';
    dimensions.textContent = photo ? printOriginal(photo) : '';
    message.textContent = '';
    message.hidden = true;
    queue.hidden = photos.length < 2 && !(compressing && photos.length);
    queueMeta.textContent = `${photos.length} из ${limit} · ${formatSize(photos.reduce((sum, item) => sum + item.original.size, 0))}`;
    queueTabs.replaceChildren(...photos.map((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'q-tab' + (index === active ? ' is-active' : '');
      button.setAttribute('aria-pressed', String(index === active));
      button.textContent = item.original.name;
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
        (queueTabs.children[index] as HTMLElement).focus();
      });
      return button;
    }));
    compression?.render();
    if (!photo) return;

    required('source-size').textContent = formatSize(photo.original.size);
    const resizeSource = document.getElementById('resize-source-dims');
    if (resizeSource) resizeSource.textContent = printOriginal(photo) || '—';
    if (compression?.running) return;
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
    }).catch(() => {
      if (pending !== image) return;
      releasePreview();
      message.textContent = describeIssue({ code: isHeif || photo.mime === 'image/avif' ? 'preview-unavailable' : 'decode-failed' });
    });
  }

  async function add(files: File[], replacePhoto?: LocalPhoto) {
    if (!files.length || busy || !alive || compression?.running) return;
    busy = true;
    remove.disabled = pickInPanel.disabled = true;
    if (replace) replace.disabled = true;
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
      render();
      if (!hadPhoto && focusDrop) {
        (pickInPanel.disabled ? remove : pickInPanel).focus();
      }
    } else {
      remove.disabled = !hadPhoto;
      pickInPanel.disabled = photos.length >= limit && limit !== 1;
      if (replace) replace.disabled = !hadPhoto;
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
  remove.addEventListener('click', () => {
    compression?.forget(photos[active]);
    photos.splice(active, 1);
    active = Math.max(0, Math.min(active, photos.length - 1));
    alert.hidden = true;
    render();
    (photos.length ? pickInPanel : dropButton).focus();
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
      compression?.dispose();
      photos.length = 0;
      releasePreview();
    },
  };
}
