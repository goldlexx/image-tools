import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { categories, tools, type Category } from '../tools.ts';
import { required } from './dom.ts';
import { catalogCard, catalogTabs, catalogSections, photoCatalogIds, bindCatalogFilters, type CatalogItem } from './catalog-components.ts';
import { base } from './routes.ts';

type CatalogTool = typeof tools[number];
function photoItem(tool:CatalogTool,lang:Lang,basePath:string):CatalogItem{
  const loc=getLocale(lang).tools[tool.id];
  return {id:tool.id,href:basePath.slice(0,-1)+localizedToolPath(tool.id,lang),nav:tool.id,
    iconName:tool.icon,category:tool.category,title:loc.title,description:loc.description,meta:loc.formats,badge:loc.badge,featured:tool.featured,
    searchText:[loc.title,loc.description,loc.formats,getLocale('ru').tools[tool.id].title,getLocale('en').tools[tool.id].title].join(' ')};
}
export const photoCatalogItems=(lang:Lang,basePath:string)=>tools.map(tool=>photoItem(tool,lang,basePath));
export const photoCatalogGroups=(lang:Lang)=>categories.map(([id])=>({id,label:getLocale(lang).categories[id]}));
export function photoCatalogLabels(lang:Lang){const t=getLocale(lang);return {featured:t.featuredTitle,other:t.otherToolsCount,found:t.foundCount,empty:t.emptySearch,reset:t.resetFilters,action:t.openWorkspace};}
export function renderCatalogCard(tool:CatalogTool,featured:boolean,lang:Lang,basePath:string){return catalogCard(photoItem(tool,lang,basePath),featured,getLocale(lang).openWorkspace);}
export function renderCategoryTabsHtml(lang:Lang,activeCategory:Category='all'){return catalogTabs(photoCatalogItems(lang,base),photoCatalogGroups(lang),activeCategory);}
export function renderPhotoCatalogSections(lang:Lang,basePath:string){return catalogSections(photoCatalogItems(lang,basePath),photoCatalogIds,photoCatalogLabels(lang));}
export function createCatalog(onSearch:()=>void,initialLang:Lang='ru'){
  let lang=initialLang;
  const slot=document.getElementById('catalog-sections-slot');if(slot)slot.outerHTML=renderPhotoCatalogSections(lang,base);
  const searchBoxes=[required<HTMLInputElement>('global-tool-search'),required<HTMLInputElement>('mobile-tool-search')];
  const controller=bindCatalogFilters({ids:photoCatalogIds,tabs:required('u-cat-tabs'),searchBoxes,items:()=>photoCatalogItems(lang,base),groups:()=>photoCatalogGroups(lang),lang:()=>lang,labels:()=>photoCatalogLabels(lang),onSearch,resetCategoryOnSearch:true});
  return {searchBoxes,setLang(nextLang:Lang){if(lang===nextLang)return;lang=nextLang;controller.refresh();}};
}
