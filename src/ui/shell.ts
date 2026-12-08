import { getLocale, localizedToolPath, SUPPORT_DONATE_URL, type Lang } from '../i18n.ts';
import { documentToolPath, type ActiveDocumentId } from '../documents/registry.ts';
import { icon } from './icons.ts';
import { escapeCatalogText as esc } from './catalog-components.ts';
import type { ToolId } from '../tools.ts';
import { applyThemePreference } from './theme.ts';
import { catalogDirections, directionHref, directionPath } from '../directions.ts';

export type Direction = 'portal' | 'images' | 'documents';
const navAttr = (nav?:string) => nav ? ' data-nav="'+esc(nav)+'"' : '';
const current = (active:boolean) => active ? ' aria-current="page"' : '';
const homeHref=(direction:Direction,lang:Lang,base:string)=>directionHref(direction,base,directionPath(direction,lang));
const activeDirection=(dir:Direction,tool?:string)=>tool==='photo-to-pdf'?'documents':dir;
function localized(dir:Direction,lang:Lang,base:string,tool?:string){
  if(!tool)return homeHref(dir,lang,base);
  return directionHref(dir,base,dir==='documents'?documentToolPath(tool as ActiveDocumentId,lang):localizedToolPath(tool as ToolId,lang));
}
const langSwitch=(lang:Lang,base:string,dir:Direction,tool?:string,mobile=false)=>
  '<nav class="lang-switch"'+(mobile?'':' id="lang-switch"')+' aria-label="'+esc(getLocale(lang).langSwitchAria)+'">'+(['ru','en'] as const).map(l=>'<a class="lang-switch__btn" href="'+esc(localized(dir,l,base,tool))+'" data-lang-switch="'+l+'"'+(l===lang?' aria-current="true"':'')+'>'+l.toUpperCase()+'</a>').join('')+'</nav>';
const themeButton=(lang:Lang,compact=false)=>'<button type="button" class="icon-btn'+(compact?' mobile-theme':' desktop-theme')+'" '+(compact?'data-mobile-theme':'id="theme-toggle"')+' aria-label="'+esc(getLocale(lang).themeToDark)+'" title="'+esc(getLocale(lang).themeTitle)+'">'+(compact?icon('moon'):'<span id="theme-icon">'+icon('moon')+'</span>')+'</button>';
export function renderHeader(lang:Lang,base:string,dir:Direction,tool?:string) {
  const t=getLocale(lang),active=activeDirection(dir,tool);
  const links=(mobile:boolean)=>catalogDirections.map(d=>'<a class="'+(mobile?'mobile-nav-item':'qnav-btn')+'" id="'+(mobile?'mobile-section-':'section-')+d.id+'" href="'+esc(homeHref(d.id,lang,base))+'"'+current(active===d.id)+'>'+d[lang]+'</a>').join('');
  return '<header class="site-header ecosystem-header"><div class="container site-header__inner"><a href="'+esc(homeHref('portal',lang,base))+'" class="brand" id="brand-link"><span class="brand__symbol">'+icon('layers',20)+'</span><span class="brand__name">GOLDLEXX TOOLS</span></a>'+
    '<nav class="quick-header-nav" id="quick-header-nav" aria-label="'+esc(t.navAria)+'">'+links(false)+'</nav><div class="header-right">'+
    '<button type="button" class="icon-btn" id="tool-search-toggle" aria-haspopup="dialog" aria-label="'+esc(t.searchLabel)+'" title="'+esc(t.searchLabel)+'">'+icon('search')+'</button>'+
    '<div class="desktop-settings">'+langSwitch(lang,base,dir,tool)+themeButton(lang)+'</div>'+
    '<button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-toggle" aria-expanded="false" aria-controls="mobile-drawer" aria-label="'+esc(t.menuLabel)+'"><span id="menu-icon">'+icon('menu',20)+'</span></button></div></div>'+
    '<div class="mobile-drawer" id="mobile-drawer" hidden><div class="container mobile-drawer__inner">'+links(true)+langSwitch(lang,base,dir,tool,true)+themeButton(lang,true)+'</div></div></header>';
}
export function syncHeaderLocale(lang:Lang,base:string,dir:Direction,tool?:string) {
  const t=getLocale(lang),active=activeDirection(dir,tool);
  const attr=(id:string,key:string,value:string)=>document.getElementById(id)?.setAttribute(key,value);
  attr('brand-link','href',homeHref('portal',lang,base));
  attr('tool-search-toggle','aria-label',t.searchLabel);attr('tool-search-toggle','title',t.searchLabel);
  attr('quick-header-nav','aria-label',t.navAria);
  attr('mobile-menu-toggle','aria-label',t.menuLabel);
  for(const d of catalogDirections)for(const prefix of ['section-','mobile-section-']){
    const node=document.getElementById(prefix+d.id)!;
    node.textContent=d[lang];node.setAttribute('href',homeHref(d.id,lang,base));
    if(active===d.id)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');
  }
  for(const node of document.querySelectorAll<HTMLAnchorElement>('[data-lang-switch]')){
    const l=node.dataset.langSwitch as Lang;node.href=localized(dir,l,base,tool);
    node.closest('nav')?.setAttribute('aria-label',t.langSwitchAria);
    if(l===lang)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current');
  }
  const dark=document.documentElement.dataset.theme==='dark';
  document.querySelectorAll<HTMLElement>('#theme-toggle,[data-mobile-theme]').forEach(node=>{
    node.setAttribute('aria-label',dark?t.themeToLight:t.themeToDark);node.title=t.themeTitle;
  });
}
export function applyHeaderTheme(lang:Lang,dark:boolean) {
  const t=getLocale(lang);applyThemePreference(dark);
  const symbol=document.getElementById('theme-icon'),toggle=document.getElementById('theme-toggle');
  if(symbol)symbol.innerHTML=icon(dark?'sun':'moon');
  toggle?.setAttribute('aria-label',dark?t.themeToLight:t.themeToDark);
  toggle?.setAttribute('title',t.themeTitle);
  const mobile=document.querySelector<HTMLElement>('[data-mobile-theme]');
  if(mobile){mobile.innerHTML=icon(dark?'sun':'moon');mobile.setAttribute('aria-label',dark?t.themeToLight:t.themeToDark);mobile.title=t.themeTitle;}
}
export function setHeaderMenu(menu:HTMLButtonElement,drawer:HTMLElement,open:boolean) {
  drawer.hidden=!open;menu.setAttribute('aria-expanded',String(open));
}
export function bindHeaderMenu(menu:HTMLButtonElement,drawer:HTMLElement) {
  drawer.querySelector('[data-mobile-theme]')?.addEventListener('click',()=>document.getElementById('theme-toggle')?.click());
  menu.addEventListener('click',()=>setHeaderMenu(menu,drawer,drawer.hidden));
  matchMedia('(min-width: 768px)').addEventListener('change',e=>{if(e.matches)setHeaderMenu(menu,drawer,false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!drawer.hidden){setHeaderMenu(menu,drawer,false);menu.focus();e.preventDefault();}});
}
export function renderFooter(lang:Lang,base:string,privateView:boolean) {
  const t=getLocale(lang),ru=lang==='ru',privacy=ru?'Конфиденциальность':'Privacy';
  return '<footer class="site-footer" data-footer-lang="'+lang+'" data-footer-private="'+privateView+'"><div class="container site-footer__inner"><a class="footer-brand" href="'+esc(homeHref('portal',lang,base))+'">GOLDLEXX TOOLS</a><div class="site-footer__nav"><nav class="footer-directions" aria-label="'+(ru?'Направления':'Directions')+'">'+catalogDirections.map(d=>'<a class="footer-link" href="'+esc(homeHref(d.id,lang,base))+'">'+d[lang]+'</a>').join('')+'</nav>'+
    '<button type="button" class="footer-link" id="'+(privateView?'site-privacy-trigger':'privacy-settings-btn')+'">'+privacy+'</button>'+
    '<a class="footer-link" href="'+esc(base+'THIRD-PARTY-NOTICES.txt')+'" id="fnav-licenses" target="_blank" rel="noopener">'+(ru?'Лицензии':'Licenses')+'</a>'+
    '<a class="support-btn" id="support-link" href="'+esc(SUPPORT_DONATE_URL)+'" target="_blank" rel="noopener noreferrer">'+icon('heart')+'<span id="support-link-text">'+esc(t.footerSupport)+'</span></a></div></div></footer>';
}
export function bindPrivatePrivacy(lang:()=>Lang) {
  document.addEventListener('click',event=>{
    if(!(event.target as Element).closest('#site-privacy-trigger'))return;
    const ru=lang()==='ru';
    const dialog=document.createElement('dialog');
    dialog.className='u-dialog';dialog.setAttribute('aria-labelledby','site-privacy-title');
    dialog.innerHTML='<h2 id="site-privacy-title">'+(ru?'Конфиденциальность':'Privacy')+'</h2><p>'+
      (ru?'Файлы и пароли обрабатываются на вашем устройстве. Документные инструменты не используют аналитику. В фото она включается только с вашего согласия.':'Files and passwords stay on your device. Document tools do not use analytics. Photo tools only enable it with your consent.')+'</p><form method="dialog"><button class="btn btn--secondary">'+(ru?'Закрыть':'Close')+'</button></form>';
    document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  });
}
export function workspaceHeading(title:string,back:string,href:string,options:{inline?:boolean;nav?:string;description?:string}={}) {
  const inner='<div class="subbar__left"><a class="btn btn--ghost btn--sm" href="'+esc(href)+'"'+navAttr(options.nav)+'>'+icon('arrowLeft')+' '+esc(back)+'</a><h1 class="subbar__title" id="tool-title" tabindex="-1">'+esc(title)+'</h1></div>';
  const intro=options.description?'<p class="workspace-intro">'+esc(options.description)+'</p>':'';
  return options.inline?'<div class="subbar__inner doc-tool__heading">'+inner+'</div>'+intro:'<div class="subbar"><div class="container"><div class="subbar__inner">'+inner+'</div>'+intro+'</div></div>';
}
