import '../ui/tokens.css';
import '../ui/fonts.css';
import '../ui/styles.css';
import './basic.css';
import { isBasicDocumentId, isExtendedDocumentId, isSecurityDocumentId, isOverlayDocumentId } from './registry.ts';
import { icon } from '../ui/icons.ts';
import { required } from '../ui/dom.ts';
import { applyThemePreference, readInitialTheme, saveThemePreference } from '../ui/theme.ts';

// No import of the image SPA or analytics. Tool modules only on their own route.
const toggle = required<HTMLButtonElement>('theme-toggle');
const en = document.documentElement.lang === 'en';
function setTheme(dark: boolean) {
  applyThemePreference(dark);
  toggle.innerHTML = icon(dark ? 'sun' : 'moon');
  toggle.setAttribute('aria-label', dark ? (en ? 'Switch to light theme' : 'Переключить на светлую тему') : (en ? 'Switch to dark theme' : 'Переключить на тёмную тему'));
}
setTheme(readInitialTheme());
toggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  setTheme(dark);
  saveThemePreference(dark);
});
// Controlled navigations already let the browser check for updates, including after offline use.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.serviceWorker.controller) {
  const base = import.meta.env.BASE_URL;
  void navigator.serviceWorker.register(base + 'sw.js', { scope: base, updateViaCache: 'none' }).then(r => r.update().catch(() => undefined)).catch(() => undefined);
}

const workspace=document.querySelector<HTMLElement>('#document-workspace');
const tool=workspace?.dataset.documentTool;
if(workspace&&tool&&isBasicDocumentId(tool)) {
  void import('./basic-workspace.ts').then(({mountBasicDocumentWorkspace})=>mountBasicDocumentWorkspace(workspace,en?'en':'ru',tool)).catch(()=>{workspace.textContent=en?'Unable to load the PDF workspace. Reload or prepare components online.':'Не удалось загрузить рабочую область PDF. Перезагрузите страницу или загрузите компоненты онлайн.';});
}
if(workspace&&tool&&isExtendedDocumentId(tool)) {
  void import('./extended-workspace.ts').then(({mountExtendedWorkspace})=>mountExtendedWorkspace(workspace,en?'en':'ru',tool)).catch(()=>{workspace.textContent=en?'Unable to load the PDF workspace. Reload or prepare components online.':'Не удалось загрузить рабочую область PDF. Перезагрузите страницу или загрузите компоненты онлайн.';});
}
// Do not reload on controllerchange: a running worker, previews and download URLs must survive an update.

if(workspace&&tool&&isSecurityDocumentId(tool)) {
  void import('./security-workspace.ts').then(({mountSecurityWorkspace})=>mountSecurityWorkspace(workspace,en?'en':'ru',tool)).catch(()=>{workspace.textContent=en?'Unable to load the PDF workspace. Reload or prepare components online.':'Не удалось загрузить рабочую область PDF. Перезагрузите страницу или загрузите компоненты онлайн.';});
}

if(workspace&&tool&&isOverlayDocumentId(tool)) {
  void import('./overlay-workspace.ts').then(({mountOverlayWorkspace})=>mountOverlayWorkspace(workspace,en?'en':'ru',tool)).catch(()=>{workspace.textContent=en?'Unable to load the PDF workspace. Reload or prepare components online.':'Не удалось загрузить рабочую область PDF. Перезагрузите страницу или загрузите компоненты онлайн.';});
}

if (document.getElementById('documents-catalog')) {
  void import('./catalog-ui.ts').then(({ mountDocumentCatalog }) => {
    mountDocumentCatalog(en ? 'en' : 'ru', import.meta.env.BASE_URL);
  });
}
