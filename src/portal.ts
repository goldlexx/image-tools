import './ui/tokens.css';
import './ui/fonts.css';
import './ui/styles.css';
import { detectLangFromPath } from './i18n.ts';
import { required } from './ui/dom.ts';
import { applyHeaderTheme, bindHeaderMenu, bindPrivatePrivacy } from './ui/shell.ts';
import { readInitialTheme, saveThemePreference } from './ui/theme.ts';
import { bindPortalSearch, bindToolSearch } from './ui/tool-search.ts';

const base=import.meta.env.BASE_URL,lang=detectLangFromPath(location.pathname,base);
applyHeaderTheme(lang,readInitialTheme());
required('theme-toggle').addEventListener('click',()=>{
  const dark=document.documentElement.dataset.theme!=='dark';
  applyHeaderTheme(lang,dark);saveThemePreference(dark);
});
bindHeaderMenu(required<HTMLButtonElement>('mobile-menu-toggle'),required('mobile-drawer'));
bindPortalSearch(lang,base);
bindToolSearch(()=>lang,base,()=>'portal');
bindPrivatePrivacy(()=>lang);
if(import.meta.env.PROD&&'serviceWorker' in navigator){
  void navigator.serviceWorker.register(base+'sw.js',{scope:base,updateViaCache:'none'})
    .then(registration=>registration.update().catch(()=>undefined))
    .catch(()=>undefined);
}
