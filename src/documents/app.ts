import '../ui/tokens.css';
import '../ui/fonts.css';
import '../ui/styles.css';
import './basic.css';
import { isBasicDocumentId, isExtendedDocumentId, isSecurityDocumentId, isOverlayDocumentId } from './registry.ts';
import { required } from '../ui/dom.ts';
import { readInitialTheme, saveThemePreference } from '../ui/theme.ts';
import { applyHeaderTheme, bindHeaderMenu, renderHeader, renderFooter, bindPrivatePrivacy } from '../ui/shell.ts';
import { bindToolSearch } from '../ui/tool-search.ts';
import { mountDocumentCatalog } from './catalog-ui.ts';

// No import of the image SPA or analytics. Tool modules only on their own route.
const en = document.documentElement.lang === 'en';
const lang=en?'en':'ru',basePath=import.meta.env.BASE_URL;
// Also keep the raw Vite development template usable.
const headerSlot=document.getElementById('shared-header-slot');
if(headerSlot)headerSlot.outerHTML=renderHeader(lang,basePath,'documents');
const footerSlot=document.getElementById('shared-footer-slot');
if(footerSlot)footerSlot.outerHTML=renderFooter(lang,basePath,true);
const toggle=required<HTMLButtonElement>('theme-toggle');
function setTheme(dark:boolean){applyHeaderTheme(lang,dark);}
setTheme(readInitialTheme());
bindHeaderMenu(required<HTMLButtonElement>('mobile-menu-toggle'),required('mobile-drawer'));
bindToolSearch(()=>lang,basePath,()=>'documents');
bindPrivatePrivacy(()=>lang);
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
if(workspace&&tool&&(isBasicDocumentId(tool)||isExtendedDocumentId(tool)||isSecurityDocumentId(tool)||isOverlayDocumentId(tool))){
  const loading=document.createElement('p');
  loading.textContent=en?'Loading workspace…':'Загрузка рабочей области…';
  workspace.replaceChildren(loading);
}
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

// The small shared filter controller does not load a PDF engine. Mount it
// synchronously so rapid navigation cannot abandon a pending catalog import.
if (document.getElementById('documents-catalog')) {
  mountDocumentCatalog(lang,basePath);
}
