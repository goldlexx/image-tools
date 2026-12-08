import { getLocale, localizedToolPath, SUPPORT_DONATE_URL, type Lang } from '../i18n.ts';
import { documentsPath, documentToolPath, type ActiveDocumentId } from '../documents/registry.ts';
import { icon } from './icons.ts';
import { escapeCatalogText as esc, searchField, quickChips } from './catalog-components.ts';
import type { ToolId } from '../tools.ts';
import { applyThemePreference } from './theme.ts';

// Only released directions appear in navigation. Future directions provide a label,
// localized home path and palette; no footer/header markup needs to be copied.
export const directions = [
  { id: 'images', ru: 'Фото', en: 'Images', home: (lang: Lang) => localizedToolPath('home',lang) },
  { id: 'documents', ru: 'Документы', en: 'Documents', home: documentsPath },
] as const;
export type Direction = typeof directions[number]['id'];
const path = (base:string, href:string) => base.slice(0,-1)+href;
const navAttr = (nav?:string) => nav ? ' data-nav="'+esc(nav)+'"' : '';
const current = (active:boolean) => active ? ' aria-current="page"' : '';
export function sectionLinks(lang:Lang,base:string,active:Direction) {
  return '<nav class="container section-nav" id="section-nav" aria-label="'+(lang==='ru'?'Разделы инструментов':'Tool sections')+'">'+directions.map(d=>'<a class="qnav-btn section-nav__link" id="section-'+d.id+'" href="'+esc(path(base,d.home(lang)))+'"'+current(active===d.id)+'>'+d[lang]+'</a>').join('')+'</nav>';
}
type HeaderLink = { key:string; href:string; label:string; mobile:string; nav?:string; active:boolean };
type HeaderConfig = { brand:string; brandAria:string; home:string; symbol:string; spa:boolean; search:boolean; links:HeaderLink[]; localized:(l:Lang)=>string };
const headerConfigs:Record<Direction,(lang:Lang,base:string,tool?:string)=>HeaderConfig>={
  images:(lang,base,tool)=>{
    const t=getLocale(lang);
    const id=(tool??'home') as ToolId|'home';
    const href=(key:ToolId|'home',l=lang)=>path(base,localizedToolPath(key,l));
    return {brand:'IMAGE TOOLS',brandAria:t.brandAria,home:href('home'),spa:true,search:true,
      symbol:'<svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true"><rect width="28" height="28" rx="6" fill="var(--accent)"/><path d="M8 10h12M8 14h8M8 18h10" stroke="var(--accent-ink)" stroke-width="2.2" stroke-linecap="round"/></svg>',
      links:[{key:'home',href:href('home'),label:t.navCatalog,mobile:t.mobileAllTools,nav:'home',active:id==='home'},
        {key:'compress',href:href('compress'),label:t.navCompress,mobile:t.mobileCompress,nav:'compress',active:id==='compress'},
        {key:'crop',href:href('crop'),label:t.navCrop,mobile:t.mobileCrop,nav:'crop',active:id==='crop'}],
      localized:l=>href(id,l)};
  },
  documents:(lang,base,tool)=>{
  const t=getLocale(lang);
  const docHref=(id:ActiveDocumentId)=>path(base,documentToolPath(id,lang));
  return {brand:'DOCUMENT TOOLS',brandAria:lang==='ru'?'DOCUMENT TOOLS — каталог':'DOCUMENT TOOLS — catalog',home:path(base,documentsPath(lang)),spa:false,search:false,
    symbol:'<span class="brand__symbol">'+icon('pdf',18)+'</span>',
    links:[{key:'home',href:path(base,documentsPath(lang)),label:t.navCatalog,mobile:t.mobileAllTools,active:!tool},
      {key:'merge',href:docHref('pdf-merge'),label:lang==='ru'?'Объединить PDF':'Merge PDF',mobile:lang==='ru'?'Объединить PDF':'Merge PDF',active:tool==='pdf-merge'},
      {key:'compress',href:docHref('pdf-compress'),label:lang==='ru'?'Сжать PDF':'Compress PDF',mobile:lang==='ru'?'Сжать PDF':'Compress PDF',active:tool==='pdf-compress'}],
    localized:l=>path(base,tool?documentToolPath(tool as ActiveDocumentId,l):documentsPath(l))};
  },
};
const headerConfig=(lang:Lang,base:string,dir:Direction,tool?:string)=>headerConfigs[dir](lang,base,tool);
export function renderHeader(lang:Lang,base:string,dir:Direction,tool?:string) {
  const t=getLocale(lang),c=headerConfig(lang,base,dir,tool);
  const links=(mobile:boolean)=>c.links.map(link=>'<a class="'+(mobile?'mobile-nav-item':'qnav-btn')+'" href="'+esc(link.href)+'" id="'+(mobile?'mnav-':'qnav-')+link.key+'"'+navAttr(link.nav)+current(link.active)+'>'+esc(mobile?link.mobile:link.label)+'</a>').join('');
  return '<header class="site-header"><div class="container site-header__inner'+(c.search?'':' documents-header')+'"><a href="'+esc(c.home)+'" class="brand" id="brand-link"'+navAttr(c.spa?'home':undefined)+' aria-label="'+esc(c.brandAria)+'">'+c.symbol+'<span class="brand__name">'+c.brand+'</span></a>'+
    (c.search?searchField('global-tool-search',t.searchLabel,t.searchPlaceholder,{labelId:'global-search-label',shortcut:true}):'')+
    '<nav class="quick-header-nav'+(c.search?'':' document-header-nav')+'" id="quick-header-nav" aria-label="'+esc(t.navAria)+'">'+links(false)+'</nav><div class="header-right">'+
    (c.search?'<span class="local-pill" id="local-pill" title="'+esc(t.localPillTitle)+'">'+icon('shield')+'<span id="local-pill-text">'+esc(t.localPill)+'</span></span>':'')+
    '<nav class="lang-switch" id="lang-switch" aria-label="'+esc(t.langSwitchAria)+'">'+(['ru','en'] as const).map(l=>'<a class="lang-switch__btn" href="'+esc(c.localized(l))+'" data-lang-switch="'+l+'"'+(l===lang?' aria-current="true"':'')+'>'+l.toUpperCase()+'</a>').join('')+'</nav>'+
    '<button type="button" class="icon-btn" id="theme-toggle" aria-label="'+esc(t.themeToDark)+'" title="'+esc(t.themeTitle)+'"><span id="theme-icon">'+icon('moon')+'</span></button>'+
    '<button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-toggle" aria-expanded="false" aria-controls="mobile-drawer" aria-label="'+esc(t.menuLabel)+'"><span id="menu-icon">'+icon('menu',20)+'</span></button></div></div>'+
    '<div class="mobile-drawer" id="mobile-drawer" hidden><div class="container mobile-drawer__inner">'+links(true)+'</div></div></header>';
}
// Retain the same DOM nodes when changing the photo SPA locale (search focus,
// entered query and existing listeners must survive language changes).
export function syncHeaderLocale(lang:Lang,base:string,dir:Direction,tool?:string) {
  const t=getLocale(lang),c=headerConfig(lang,base,dir,tool);
  const el=(id:string)=>document.getElementById(id);
  const attr=(id:string,key:string,value:string)=>el(id)?.setAttribute(key,value);
  const label=(id:string,value:string)=>{const node=el(id);if(node)node.textContent=value;};
  attr('brand-link','aria-label',c.brandAria);attr('brand-link','href',c.home);
  label('global-search-label',t.searchLabel);attr('global-tool-search','placeholder',t.searchPlaceholder);
  attr('quick-header-nav','aria-label',t.navAria);
  for(const link of c.links)for(const mobile of [false,true]){const id=(mobile?'mnav-':'qnav-')+link.key;attr(id,'href',link.href);label(id,mobile?link.mobile:link.label);const node=el(id);if(link.active)node?.setAttribute('aria-current','page');else node?.removeAttribute('aria-current');}
  attr('local-pill','title',t.localPillTitle);label('local-pill-text',t.localPill);
  attr('mobile-menu-toggle','aria-label',t.menuLabel);
  attr('theme-toggle','aria-label',document.documentElement.dataset.theme==='dark'?t.themeToLight:t.themeToDark);attr('theme-toggle','title',t.themeTitle);
  attr('lang-switch','aria-label',t.langSwitchAria);
  for(const node of document.querySelectorAll<HTMLAnchorElement>('#lang-switch [data-lang-switch]')){
    const l=node.dataset.langSwitch as Lang;node.href=c.localized(l);if(l===lang)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current');
  }
}
export function applyHeaderTheme(lang:Lang,dark:boolean) {
  const t=getLocale(lang);applyThemePreference(dark);
  const symbol=document.getElementById('theme-icon'),toggle=document.getElementById('theme-toggle');
  if(symbol)symbol.innerHTML=icon(dark?'sun':'moon');
  toggle?.setAttribute('aria-label',dark?t.themeToLight:t.themeToDark);
  toggle?.setAttribute('title',t.themeTitle);
}
export function setHeaderMenu(menu:HTMLButtonElement,drawer:HTMLElement,open:boolean) {
  drawer.hidden=!open;menu.setAttribute('aria-expanded',String(open));
}
export function bindHeaderMenu(menu:HTMLButtonElement,drawer:HTMLElement) {
  menu.addEventListener('click',()=>setHeaderMenu(menu,drawer,drawer.hidden));
  matchMedia('(min-width: 768px)').addEventListener('change',e=>{if(e.matches)setHeaderMenu(menu,drawer,false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!drawer.hidden){setHeaderMenu(menu,drawer,false);menu.focus();e.preventDefault();}});
}
export function renderPhotoChips(lang:Lang,base:string) {
  const t=getLocale(lang);
  return quickChips([
    {id:'chip-compress',nav:'compress',iconName:'compress',title:t.chipCompress,href:path(base,localizedToolPath('compress',lang))},
    {id:'chip-crop',nav:'crop',iconName:'crop',title:t.chipCrop,href:path(base,localizedToolPath('crop',lang))},
    {id:'chip-target',nav:'compress-target',iconName:'target',title:t.chipTarget,href:path(base,localizedToolPath('compress-target',lang))},
    {id:'chip-convert',nav:'convert',iconName:'convert',title:t.chipConvert,href:path(base,localizedToolPath('convert',lang))},
  ],t.quickActionsAria,'top-4-chips');
}
export function renderFooter(lang:Lang,base:string,privateView:boolean,engineLicenses=false) {
  const t=getLocale(lang),ru=lang==='ru',privacy=ru?'Конфиденциальность':'Privacy';
  const privateText=ru?'Файлы обрабатываются локально на вашем устройстве. Документы и пароли не отправляются на сервер. Аналитика отключена.':'Files are processed locally on your device. Documents and passwords are not uploaded. Analytics is disabled.';
  return '<footer class="site-footer" data-footer-lang="'+lang+'" data-footer-private="'+privateView+'"><div class="container site-footer__inner"><div><strong>GOLDLEXX TOOLS</strong></div><div class="site-footer__nav"><nav class="footer-directions" aria-label="'+(ru?'Инструменты':'Tools')+'"><span>'+(ru?'Инструменты:':'Tools:')+'</span>'+directions.map(d=>'<a class="footer-link" href="'+esc(path(base,d.home(lang)))+'">'+d[lang]+'</a>').join('')+'</nav>'+
    (privateView?'<details class="footer-privacy"><summary class="footer-link">'+privacy+'</summary><p>'+privateText+'</p></details>':'<button type="button" class="footer-link" id="privacy-settings-btn">'+privacy+'</button>')+
    '<a class="footer-link" href="'+esc(base+'THIRD-PARTY-NOTICES.txt')+'" id="fnav-licenses" target="_blank" rel="noopener">'+(ru?'Лицензии':'Licenses')+'</a>'+
    (engineLicenses?'<a class="footer-link" href="'+esc(base+'pdf-engines/pdfjs/LICENSE')+'">PDF.js</a><a class="footer-link" href="'+esc(base+'pdf-engines/engine/notices/QPDF-LICENSE.txt')+'">QPDF</a>':'')+
    '<a class="support-btn" id="support-link" href="'+esc(SUPPORT_DONATE_URL)+'" target="_blank" rel="noopener noreferrer" title="'+esc(ru?'Поддержать развитие бесплатного проекта GOLDLEXX TOOLS':'Support the free GOLDLEXX TOOLS project')+'">'+icon('heart')+'<span id="support-link-text">'+esc(t.footerSupport)+'</span></a></div></div></footer>';
}
export function workspaceHeading(title:string,back:string,href:string,options:{inline?:boolean;nav?:string}={}) {
  const inner='<div class="subbar__left"><a class="btn btn--ghost btn--sm" href="'+esc(href)+'"'+navAttr(options.nav)+'>'+icon('arrowLeft')+' '+esc(back)+'</a><h1 class="subbar__title" id="tool-title" tabindex="-1">'+esc(title)+'</h1></div>';
  return options.inline?'<div class="subbar__inner doc-tool__heading">'+inner+'</div>':'<div class="subbar"><div class="container subbar__inner">'+inner+'</div></div>';
}
