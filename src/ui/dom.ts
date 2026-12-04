import { icon } from './icons.ts';

export function required<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing element: ' + id);
  return element as T;
}

export function hydrateIcons(scope: ParentNode) {
  scope.querySelectorAll<HTMLElement>('[data-icon]').forEach(element => {
    element.innerHTML = icon(element.dataset.icon ?? 'image');
  });
}

export function bindDrop(zone: HTMLElement, onFiles: (files: File[]) => void) {
  zone.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    zone.classList.add('is-dragover');
  });
  zone.addEventListener('dragleave', event => {
    if (!(event.relatedTarget instanceof Node) || !zone.contains(event.relatedTarget)) zone.classList.remove('is-dragover');
  });
  zone.addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    zone.classList.remove('is-dragover');
    onFiles(Array.from(event.dataTransfer.files));
  });
}
