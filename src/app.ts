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
  SUPPORT_DONATE_URL,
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
import { applyThemePreference, readInitialTheme, saveThemePreference } from './ui/theme.ts';
import { isDocumentPath, needsDocumentNavigation } from './documents/privacy.ts';
import { documentsPath } from './documents/registry.ts';
import { base, route } from './ui/routes.ts';

interface WorkspaceHandle {
  add(files: File[]): Promise<void>;
  isBusy(): boolean;
  dispose(): void;
}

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
  drawer.hidden = !open;
  menu.setAttribute('aria-expanded', String(open));
}

function setTheme(dark: boolean) {
  const t = getLocale(currentLang);
  applyThemePreference(dark);
  required('theme-icon').innerHTML = icon(dark ? 'sun' : 'moon');
  theme.setAttribute('aria-label', dark ? t.themeToLight : t.themeToDark);
  theme.title = t.themeTitle;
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
  const sections = required('section-nav');
  sections.setAttribute('aria-label', lang === 'ru' ? 'Разделы инструментов' : 'Tool sections');
  const imagesLink = required<HTMLAnchorElement>('section-images');
  const documentsLink = required<HTMLAnchorElement>('section-documents');
  imagesLink.href = route('home', lang);
  imagesLink.textContent = lang === 'ru' ? 'Фото' : 'Images';
  documentsLink.href = base.slice(0, -1) + documentsPath(lang);
  documentsLink.textContent = lang === 'ru' ? 'Документы' : 'Documents';
  imagesLink.toggleAttribute('aria-current', !privateView);
  if (!privateView) imagesLink.setAttribute('aria-current', 'page');
  documentsLink.toggleAttribute('aria-current', privateView);
  if (privateView) documentsLink.setAttribute('aria-current', 'page');
  required('privacy-settings-btn').hidden = privateView;
  required('support-link').hidden = privateView;
  required('skip-link').textContent = t.skipLink;
  required('brand-link').setAttribute('aria-label', t.brandAria);
  required('brand-link').setAttribute('href', route('home', lang));

  required('global-search-label').textContent = t.searchLabel;
  required<HTMLInputElement>('global-tool-search').placeholder = t.searchPlaceholder;
  required('mobile-search-label').textContent = t.mobileSearchLabel;
  required<HTMLInputElement>('mobile-tool-search').placeholder = t.mobileSearchPlaceholder;

  required('quick-header-nav').setAttribute('aria-label', t.navAria);
  const qHome = required<HTMLAnchorElement>('qnav-home');
  const qComp = required<HTMLAnchorElement>('qnav-compress');
  const qCrop = required<HTMLAnchorElement>('qnav-crop');
  qHome.textContent = t.navCatalog;
  qHome.href = route('home', lang);
  qComp.textContent = t.navCompress;
  qComp.href = route('compress', lang);
  qCrop.textContent = t.navCrop;
  qCrop.href = route('crop', lang);

  const mHome = required<HTMLAnchorElement>('mnav-home');
  const mComp = required<HTMLAnchorElement>('mnav-compress');
  const mCrop = required<HTMLAnchorElement>('mnav-crop');
  mHome.textContent = t.mobileAllTools;
  mHome.href = route('home', lang);
  mComp.textContent = t.mobileCompress;
  mComp.href = route('compress', lang);
  mCrop.textContent = t.mobileCrop;
  mCrop.href = route('crop', lang);

  const localPill = required('local-pill');
  localPill.title = t.localPillTitle;
  required('local-pill-text').textContent = t.localPill;
  menu.setAttribute('aria-label', t.menuLabel);

  const dark = document.documentElement.dataset.theme === 'dark';
  theme.setAttribute('aria-label', dark ? t.themeToLight : t.themeToDark);
  theme.title = t.themeTitle;

  const navId: ToolId | 'home' = tool ? tool.id : 'home';
  const langSwitch = required('lang-switch');
  langSwitch.setAttribute('aria-label', t.langSwitchAria);
  langSwitch.querySelectorAll<HTMLAnchorElement>('[data-lang-switch]').forEach(btn => {
    const btnLang = btn.dataset.langSwitch as Lang;
    btn.href = route(navId, btnLang);
    if (btnLang === lang) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });

  required('utility-title').textContent = t.homeH1;
  required('utility-sub').textContent = t.homeSub;
  required('top-4-chips').setAttribute('aria-label', t.quickActionsAria);
  const setChip = (id: string, toolId: ToolId, label: string) => {
    const el = required<HTMLAnchorElement>(id);
    el.href = route(toolId, lang);
    const span = el.querySelector('span:last-child');
    if (span) span.textContent = label;
  };
  setChip('chip-compress', 'compress', t.chipCompress);
  setChip('chip-crop', 'crop', t.chipCrop);
  setChip('chip-target', 'compress-target', t.chipTarget);
  setChip('chip-convert', 'convert', t.chipConvert);

  required('home-drop-title').textContent = t.dropTitle;
  required('home-drop-sub').textContent = t.dropSubtitle;
  required('home-drop-btn').textContent = t.dropButton;
  required('u-cat-tabs').setAttribute('aria-label', t.catTabsAria);
  required('u-featured-heading').textContent = t.featuredTitle;
  required('u-empty-text').textContent = t.emptySearch;
  required('u-reset-filter').textContent = t.resetFilters;
  required('privacy-strong').textContent = t.privacyStrong;
  required('privacy-body').textContent = t.privacyBody;

  const homeFaq = required('home-faq');
  homeFaq.innerHTML = `<h2 id="home-faq-title">${t.faqTitle}</h2>
    <div class="u-faq__list">
      ${t.homeFaq.map(([q, a]) => `<details class="u-faq__item"><summary>${q}</summary><p>${a}</p></details>`).join('')}
    </div>`;

  required('not-found-title').textContent = t.notFoundTitle;
  required('not-found-body').textContent = t.notFoundBody;
  const nfHome = required<HTMLAnchorElement>('not-found-home');
  nfHome.textContent = t.mobileAllTools;
  nfHome.href = route('home', lang);

  const fHome = required<HTMLAnchorElement>('fnav-home');
  const fComp = required<HTMLAnchorElement>('fnav-compress');
  const fCrop = required<HTMLAnchorElement>('fnav-crop');
  const fLic = required<HTMLAnchorElement>('fnav-licenses');
  fHome.textContent = t.navCatalog;
  fHome.href = route('home', lang);
  fComp.textContent = t.mobileCompress;
  fComp.href = route('compress', lang);
  fCrop.textContent = t.mobileCrop;
  fCrop.href = route('crop', lang);
  fLic.textContent = t.footerLicenses;
  fLic.href = base + 'THIRD-PARTY-NOTICES.txt';
  required('privacy-settings-btn').textContent = t.footerPrivacy;

  const supportLink = required<HTMLAnchorElement>('support-link');
  supportLink.href = SUPPORT_DONATE_URL;
  supportLink.title = t.footerSupportTitle;
  required('support-link-text').textContent = t.footerSupport;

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

menu.addEventListener('click', () => setMenu(drawer.hidden));
matchMedia('(min-width: 768px)').addEventListener('change', event => {
  if (event.matches) setMenu(false);
});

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

document.getElementById('support-link')?.addEventListener('click', () => {
  trackGoal('support_click', { lang: currentLang });
});

document.getElementById('privacy-settings-btn')?.addEventListener('click', () => {
  renderPrivacyDialog(currentLang);
  privacyDialog?.showModal();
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
  if (event.key === 'Escape' && !drawer.hidden) {
    setMenu(false);
    menu.focus();
  }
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
