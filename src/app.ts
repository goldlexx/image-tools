import './ui/tokens.css';
import './ui/fonts.css';
import './ui/styles.css';
import { createCatalog } from './ui/catalog.ts';
import { bindDrop, hydrateIcons, required } from './ui/dom.ts';
import { icon } from './ui/icons.ts';
import { mountWorkspace } from './ui/workspace.ts';
import { toolRegistry, type Tool } from './tools.ts';
import { base, route } from './ui/routes.ts';

const home = required('view-home');
const workspace = required('view-tool');
const notFound = required('view-not-found');
const drawer = required('mobile-drawer');
const menu = required<HTMLButtonElement>('mobile-menu-toggle');
const theme = required<HTMLButtonElement>('theme-toggle');
const homeFiles = required<HTMLInputElement>('home-file-input');
let view = '';
let current: ReturnType<typeof mountWorkspace> | undefined;

function setMenu(open: boolean) {
  drawer.hidden = !open;
  menu.setAttribute('aria-expanded', String(open));
}

function setTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  required('theme-icon').innerHTML = icon(dark ? 'sun' : 'moon');
  theme.setAttribute('aria-label', dark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему');
}

function render(focus = false) {
  const slug = location.pathname.startsWith(base)
    ? location.pathname.slice(base.length).replace(/\/$/, '') : 'not-found';
  const tool: Tool | undefined = toolRegistry.get(slug);
  const next = tool?.id ?? (slug ? 'not-found' : 'home');
  if (next === view) return;
  setMenu(false);
  current?.dispose();
  workspace.replaceChildren();
  view = next;
  home.hidden = view !== 'home';
  workspace.hidden = !tool;
  notFound.hidden = view !== 'not-found';
  if (tool) current = mountWorkspace(workspace, tool);
  else current = undefined;
  document.title = (tool?.heading ?? tool?.title ?? (view === 'home' ? 'Каталог' : 'Страница не найдена')) + ' · IMAGE TOOLS';
  document.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(link => {
    if (link.dataset.nav === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (focus) {
    window.scrollTo(0, 0);
    required(view === 'home' ? 'utility-title' : tool ? 'tool-title' : 'not-found-title').focus({ preventScroll: true });
  }
}

function navigate(path: string, focus = true) {
  if (location.pathname !== path) history.pushState(null, '', path);
  render(focus);
}

const searchBoxes = createCatalog(() => navigate(route('home'), false));
hydrateIcons(document);
required('menu-icon').innerHTML = icon('menu', 20);
let storedTheme: string | null = null;
try { storedTheme = localStorage.getItem('image-tools-theme'); } catch { /* Storage can be blocked. */ }
setTheme(storedTheme ? storedTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
theme.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  setTheme(dark);
  try { localStorage.setItem('image-tools-theme', dark ? 'dark' : 'light'); } catch { /* Theme still applies to the page. */ }
});

menu.addEventListener('click', () => setMenu(drawer.hidden));
document.addEventListener('click', event => {
  const target = event.target as Element;
  const link = target.closest<HTMLAnchorElement>('a[data-nav]');
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const fromDrawer = drawer.contains(link);
  const sameView = link.dataset.nav === view;
  navigate(link.pathname);
  setMenu(false);
  if (fromDrawer && sameView) menu.focus();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !drawer.hidden) {
    setMenu(false);
    menu.focus();
  }
  if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !(event.target as Element).closest('input, textarea, select, [contenteditable]')) {
    const visibleSearch = searchBoxes.find(box => box.getClientRects().length > 0);
    if (!visibleSearch) navigate(route('home'));
    const destination = visibleSearch ?? searchBoxes[1];
    if (destination.getClientRects().length) {
      event.preventDefault();
      destination.focus();
    }
  }
});

window.addEventListener('popstate', () => render(true));
window.addEventListener('dragover', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});

function openQuickStart(files: File[]) {
  if (!files.length) return;
  navigate(route('compress'));
  void current?.add(files);
}
homeFiles.addEventListener('change', () => {
  openQuickStart(Array.from(homeFiles.files ?? []));
  homeFiles.value = '';
});
required('home-dropzone').querySelector('button')?.addEventListener('click', () => homeFiles.click());
bindDrop(required('home-dropzone'), openQuickStart);

render();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(base + 'sw.js', {scope: base}).catch(() => {
    // The online interface remains usable when service workers are blocked.
  });
}
