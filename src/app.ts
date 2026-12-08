import './ui/tokens.css';
import './ui/fonts.css';
import './ui/styles.css';
import {
  getAnalyticsConsent,
  isCounterConfigured,
  setAnalyticsConsent,
  trackGoal,
  trackPageView,
} from './core/analytics.ts';
import {
  DEFAULT_SITE_ORIGIN,
  detectLangFromPath,
  getLocale,
  localizedToolPath,
  stripLangPrefix,
  type Lang,
} from './i18n.ts';
import { toolRegistry, type Tool, type ToolId } from './tools.ts';
import { createCatalog } from './ui/catalog.ts';
import { bindDrop, hydrateIcons, required } from './ui/dom.ts';
import { icon } from './ui/icons.ts';
import { readInitialTheme, saveThemePreference } from './ui/theme.ts';
import { isDocumentPath, needsDocumentNavigation } from './documents/privacy.ts';
import { applyHeaderTheme, bindHeaderMenu, setHeaderMenu, renderHeader, renderFooter, renderPhotoChips, sectionLinks, syncHeaderLocale } from './ui/shell.ts';
import { faqBody } from './ui/catalog-components.ts';
import { base, route } from './ui/routes.ts';

interface WorkspaceHandle {
  add(files: File[]): Promise<void>;
  isBusy(): boolean;
  dispose(): void;
}

// Production HTML already contains the shared shell; Vite development uses the same renderer.
const initialLang=detectLangFromPath(location.pathname,base);
const initialTool=toolRegistry.get(stripLangPrefix(location.pathname,base));
const initialPrivate=isDocumentPath(location.pathname,base);
const headerSlot=document.getElementById('shared-header-slot');
if(headerSlot)headerSlot.outerHTML=renderHeader(initialLang,base,'images',initialTool?.id)+sectionLinks(initialLang,base,initialPrivate?'documents':'images');
const footerSlot=document.getElementById('shared-footer-slot');
if(footerSlot)footerSlot.outerHTML=renderFooter(initialLang,base,initialPrivate);
const chipsSlot=document.getElementById('photo-chips-slot');
if(chipsSlot)chipsSlot.outerHTML=renderPhotoChips(initialLang,base);

const home = required('view-home');
const workspace = required('view-tool');
const notFound = required('view-not-found');
const drawer = required('mobile-drawer');
const menu = required<HTMLButtonElement>('mobile-menu-toggle');
const theme = required<HTMLButtonElement>('theme-toggle');
const homeFiles = required<HTMLInputElement>('home-file-input');
const privacyDialog = document.getElementById('privacy-dialog') as HTMLDialogElement | null;

let currentView = '';
let currentLang: Lang = detectLangFromPath(location.pathname, base);
let currentTool: Tool | undefined;
let current: WorkspaceHandle | undefined;
let renderToken = 0;
let pendingSwReload = false;

function hasActiveWork() {
  return Boolean(current?.isBusy());
}

function setMenu(open: boolean) {
  setHeaderMenu(menu,drawer,open);
}

function setTheme(dark: boolean) {
  applyHeaderTheme(currentLang,dark);
}

function upsertHeadLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    if (hreflang) el.hreflang = hreflang;
    document.head.append(el);
  }
  el.href = href;
}

function upsertHeadMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.content = content;
}

function updateHeadMeta(lang: Lang, tool: Tool | undefined, viewKey: string) {
  const t = getLocale(lang);
  const seoTitle = tool
    ? t.tools[tool.id].seoTitle
    : viewKey === 'not-found'
      ? t.notFoundSeoTitle
      : t.homeSeoTitle;
  const seoDesc = tool ? t.tools[tool.id].seoDescription : t.homeSeoDescription;
  document.title = seoTitle;
  upsertHeadMeta('name', 'description', seoDesc);

  const targetId: ToolId | 'home' = tool ? tool.id : 'home';
  const origin = location.protocol.startsWith('http') ? location.origin : DEFAULT_SITE_ORIGIN;
  const ruHref = origin + base.slice(0, -1) + localizedToolPath(targetId, 'ru');
  const enHref = origin + base.slice(0, -1) + localizedToolPath(targetId, 'en');
  const canonicalUrl = lang === 'en' ? enHref : ruHref;
  const ogImage = `${origin}${base}og-${lang}.png`;
  if (viewKey !== 'not-found') {
    upsertHeadLink('canonical', canonicalUrl);
    upsertHeadLink('alternate', ruHref, 'ru');
    upsertHeadLink('alternate', enHref, 'en');
    upsertHeadLink('alternate', ruHref, 'x-default');
    upsertHeadMeta('property', 'og:locale', lang === 'ru' ? 'ru_RU' : 'en_US');
    upsertHeadMeta('property', 'og:locale:alternate', lang === 'ru' ? 'en_US' : 'ru_RU');
    upsertHeadMeta('property', 'og:title', seoTitle);
    upsertHeadMeta('property', 'og:description', seoDesc);
    upsertHeadMeta('property', 'og:url', canonicalUrl);
    upsertHeadMeta('property', 'og:image', ogImage);
    upsertHeadMeta('property', 'og:image:alt', t.ogImageAlt);
    upsertHeadMeta('name', 'twitter:card', 'summary_large_image');
    upsertHeadMeta('name', 'twitter:title', seoTitle);
    upsertHeadMeta('name', 'twitter:description', seoDesc);
    upsertHeadMeta('name', 'twitter:image', ogImage);
    upsertHeadMeta('name', 'twitter:image:alt', t.ogImageAlt);
  }
}

function renderPrivacyDialog(lang: Lang) {
  if (isDocumentPath(location.pathname, base)) return;
  const t = getLocale(lang);
  const titleEl = document.getElementById('privacy-dialog-title');
  const bodyEl = document.getElementById('privacy-dialog-body');
  const statusEl = document.getElementById('privacy-dialog-status');
  const allowBtn = document.getElementById('privacy-allow-btn');
  const denyBtn = document.getElementById('privacy-deny-btn');
  const closeBtn = document.getElementById('privacy-close-btn');
  if (!titleEl || !bodyEl || !statusEl || !allowBtn || !denyBtn || !closeBtn) return;

  const statusText = getAnalyticsConsent() === 'allowed' ? t.privacyStatusAllowed : t.privacyStatusDenied;
  titleEl.textContent = t.privacyModalTitle;
  bodyEl.textContent = isCounterConfigured() ? t.privacyModalBody : `${t.privacyModalBody} ${t.privacyModalNoCounter}`;
  statusEl.textContent = statusText;
  allowBtn.textContent = t.privacyAllowBtn;
  denyBtn.textContent = t.privacyDenyBtn;
  closeBtn.textContent = t.privacyCloseBtn;
}

function applyShellLocale(lang: Lang, tool: Tool | undefined, viewKey: string) {
  const t = getLocale(lang);
  document.documentElement.lang = lang;
  const privateView = isDocumentPath(location.pathname, base);
  required('section-nav').outerHTML=sectionLinks(lang,base,privateView?'documents':'images');
  required('skip-link').textContent=t.skipLink;
  syncHeaderLocale(lang,base,'images',tool?.id);
  required('mobile-search-label').textContent=t.mobileSearchLabel;
  required<HTMLInputElement>('mobile-tool-search').placeholder=t.mobileSearchPlaceholder;

  required('utility-title').textContent = t.homeH1;
  required('utility-sub').textContent = t.homeSub;
  required('top-4-chips').outerHTML=renderPhotoChips(lang,base);

  required('home-drop-title').textContent = t.dropTitle;
  required('home-drop-sub').textContent = t.dropSubtitle;
  required('home-drop-btn').textContent = t.dropButton;
  required('u-cat-tabs').setAttribute('aria-label', t.catTabsAria);
  required('u-featured-heading').textContent = t.featuredTitle;
  required('u-empty-text').textContent = t.emptySearch;
  required('u-reset-filter').textContent = t.resetFilters;
  required('privacy-strong').textContent = t.privacyStrong;
  required('privacy-body').textContent = t.privacyBody;

  required('home-faq').innerHTML=faqBody(t.faqTitle,t.homeFaq,'home-faq-title');

  required('not-found-title').textContent = t.notFoundTitle;
  required('not-found-body').textContent = t.notFoundBody;
  const nfHome = required<HTMLAnchorElement>('not-found-home');
  nfHome.textContent = t.mobileAllTools;
  nfHome.href = route('home', lang);

  const footer=document.querySelector<HTMLElement>('.site-footer')!;
  if(footer.dataset.footerLang!==lang||footer.dataset.footerPrivate!==String(privateView))footer.outerHTML=renderFooter(lang,base,privateView);

  renderPrivacyDialog(lang);
  catalog.setLang(lang);
  updateHeadMeta(lang, tool, viewKey);
}

type WorkspaceModule = typeof import('./ui/workspace.ts');
let cachedWorkspaceMod: WorkspaceModule | undefined;

async function ensureWorkspace(): Promise<WorkspaceModule> {
  if (!cachedWorkspaceMod) cachedWorkspaceMod = await import('./ui/workspace.ts');
  return cachedWorkspaceMod;
}

function resolveRoute(pathname: string) {
  const nextLang = detectLangFromPath(pathname, base);
  const inBase = pathname.startsWith(base);
  const slug = inBase ? stripLangPrefix(pathname, base) : 'not-found';
  const tool: Tool | undefined = inBase ? toolRegistry.get(slug) : undefined;
  const next: ToolId | 'home' | 'not-found' = tool?.id ?? (slug ? 'not-found' : 'home');
  return { nextLang, tool, next, viewKey: `${nextLang}:${next}` };
}

function applyRenderedView(
  nextLang: Lang,
  tool: Tool | undefined,
  next: ToolId | 'home' | 'not-found',
  viewKey: string,
  focus: boolean,
  wsMod?: WorkspaceModule,
) {
  setMenu(false);
  current?.dispose();
  current = undefined;
  workspace.replaceChildren();
  currentView = viewKey;
  currentLang = nextLang;
  currentTool = tool;

  home.hidden = next !== 'home';
  workspace.hidden = !tool;
  notFound.hidden = next !== 'not-found';

  applyShellLocale(nextLang, tool, next);

  document.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(link => {
    if (link.dataset.nav === next) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  if (!isDocumentPath(location.pathname, base)) trackPageView(location.pathname);

  if (tool && wsMod) {
    current = wsMod.mountWorkspace(workspace, tool, nextLang);
    if (!isDocumentPath(location.pathname, base)) trackGoal('tool_open', { tool: tool.id, lang: nextLang });
  } else if (pendingSwReload && !hasActiveWork()) {
    location.reload();
    return;
  }

  if (focus) {
    window.scrollTo(0, 0);
    required(next === 'home' ? 'utility-title' : tool ? 'tool-title' : 'not-found-title').focus({ preventScroll: true });
  }
}

async function render(focus = false, preloadedWs?: WorkspaceModule) {
  const token = ++renderToken;
  const { nextLang, tool, next, viewKey } = resolveRoute(location.pathname);

  if (viewKey === currentView) {
    if (focus) {
      window.scrollTo(0, 0);
      required(next === 'home' ? 'utility-title' : tool ? 'tool-title' : 'not-found-title').focus({ preventScroll: true });
    }
    return;
  }

  let wsMod = preloadedWs ?? cachedWorkspaceMod;
  if (tool && !wsMod) {
    wsMod = await ensureWorkspace();
    if (token !== renderToken) return;
  }
  applyRenderedView(nextLang, tool, next, viewKey, focus, wsMod);
}

async function navigate(path: string, focus = true): Promise<void> {
  // Cross the document boundary with a new browsing document, never pushState.
  // The destination is served with its own CSP; the old analytics realm is not reused.
  if (needsDocumentNavigation(location.pathname, path, base)) {
    location.assign(path);
    return;
  }
  const token = ++renderToken;
  const { tool } = resolveRoute(path);
  let wsMod = cachedWorkspaceMod;
  if (tool && !wsMod) {
    wsMod = await ensureWorkspace();
    if (token !== renderToken) return;
  }
  if (location.pathname !== path) history.pushState(null, '', path);
  const resolved = resolveRoute(location.pathname);
  if (resolved.viewKey === currentView) {
    if (focus) {
      window.scrollTo(0, 0);
      required(resolved.next === 'home' ? 'utility-title' : resolved.tool ? 'tool-title' : 'not-found-title').focus({ preventScroll: true });
    }
    return;
  }
  applyRenderedView(resolved.nextLang, resolved.tool, resolved.next, resolved.viewKey, focus, wsMod);
}

const catalog = createCatalog(() => { void navigate(route('home', currentLang), false); }, currentLang);
const searchBoxes = catalog.searchBoxes;

hydrateIcons(document);
required('menu-icon').innerHTML = icon('menu', 20);
setTheme(readInitialTheme());

theme.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  setTheme(dark);
  saveThemePreference(dark);
});

bindHeaderMenu(menu,drawer);

document.addEventListener('click', event => {
  const target = event.target as Element;
  const langLink = target.closest<HTMLAnchorElement>('a[data-lang-switch]');
  if (langLink && !event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    void navigate(langLink.pathname, true);
    return;
  }
  const link = target.closest<HTMLAnchorElement>('a[data-nav]');
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const fromDrawer = drawer.contains(link);
  const sameView = link.dataset.nav === currentView.split(':')[1];
  void navigate(link.pathname, true);
  setMenu(false);
  if (fromDrawer && sameView) menu.focus();
});

// Delegate so locale changes can replace the footer without losing its handlers.
document.addEventListener('click',event=>{
  const target=event.target as Element;
  if(target.closest('#support-link')&&!isDocumentPath(location.pathname,base))trackGoal('support_click',{lang:currentLang});
  if(target.closest('#privacy-settings-btn')&&!isDocumentPath(location.pathname,base)){
    renderPrivacyDialog(currentLang);privacyDialog?.showModal();
  }
});
document.getElementById('privacy-allow-btn')?.addEventListener('click', () => {
  if (isDocumentPath(location.pathname, base)) return;
  setAnalyticsConsent('allowed');
  trackPageView(location.pathname);
  renderPrivacyDialog(currentLang);
});
document.getElementById('privacy-deny-btn')?.addEventListener('click', () => {
  if (isDocumentPath(location.pathname, base)) return;
  setAnalyticsConsent('denied');
  renderPrivacyDialog(currentLang);
});
document.getElementById('privacy-close-btn')?.addEventListener('click', () => {
  privacyDialog?.close();
});

document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !(event.target as Element).closest('input, textarea, select, [contenteditable]')) {
    const visibleSearch = searchBoxes.find(box => box.getClientRects().length > 0);
    if (!visibleSearch) void navigate(route('home', currentLang));
    const destination = visibleSearch ?? searchBoxes[1];
    if (destination.getClientRects().length) {
      event.preventDefault();
      destination.focus();
    }
  }
});

window.addEventListener('popstate', () => { void render(true); });
window.addEventListener('dragover', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});

async function detectQuickStartTool(files: File[]): Promise<ToolId> {
  const first = files[0];
  if (!first) return 'compress';
  const ext = first.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'heic' || ext === 'heif' || first.type === 'image/heic' || first.type === 'image/heif') {
    return 'heic-to-jpg';
  }
  if (ext === 'avif' || first.type === 'image/avif') {
    return 'convert';
  }
  try {
    const head = new Uint8Array(await first.slice(0, 32).arrayBuffer());
    const boxType = String.fromCharCode(head[4] ?? 0, head[5] ?? 0, head[6] ?? 0, head[7] ?? 0);
    if (boxType === 'ftyp') {
      const brand = String.fromCharCode(head[8] ?? 0, head[9] ?? 0, head[10] ?? 0, head[11] ?? 0);
      if (brand === 'avif' || brand === 'avis') return 'convert';
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'heic-to-jpg';
    }
  } catch { /* Ignore read error and let tool validator report it cleanly. */ }
  return 'compress';
}

async function openQuickStart(files: File[]) {
  if (!files.length) return;
  const targetTool = await detectQuickStartTool(files);
  await navigate(route(targetTool, currentLang), true);
  void current?.add(files);
}

homeFiles.addEventListener('change', () => {
  const picked = Array.from(homeFiles.files ?? []);
  homeFiles.value = '';
  void openQuickStart(picked);
});
required('home-dropzone').querySelector('button')?.addEventListener('click', () => homeFiles.click());
bindDrop(required('home-dropzone'), files => { void openQuickStart(files); });

void render();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  const hadController = Boolean(sw.controller);
  let reloadedForController = false;
  sw.addEventListener('controllerchange', () => {
    if (!hadController || reloadedForController) return;
    if (hasActiveWork()) {
      pendingSwReload = true;
      return;
    }
    reloadedForController = true;
    location.reload();
  });
  void sw.register(base + 'sw.js', { scope: base, updateViaCache: 'none' })
    .then(registration => registration.update().catch(() => undefined))
    .catch(() => {
      // The online interface remains usable when service workers are blocked.
    });
}
