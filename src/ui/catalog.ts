import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { directionHref } from '../directions.ts';
import { categories, tools, type Category } from '../tools.ts';
import { required } from './dom.ts';
import { catalogCard, catalogTabs, catalogSections, photoCatalogIds, bindCatalogFilters, type CatalogItem } from './catalog-components.ts';
import { base } from './routes.ts';

type CatalogTool = typeof tools[number];
const photoDetails = {
  compress: ['Несколько файлов — в ZIP', 'Multiple files in a ZIP'],
  crop: ['1:1 · 4:3 · 16:9 · 9:16', '1:1 · 4:3 · 16:9 · 9:16'],
  resize: ['Пресеты размеров', 'Size presets'],
  convert: ['', ''],
  'compress-target': ['Пресеты 50–500 КиБ', '50–500 KiB presets'],
  'heic-to-jpg': ['Качество 15–100%', 'Quality 15–100%'],
  rotate: ['90° · 180° · 270°', '90° · 180° · 270°'],
  watermark: ['Прозрачность · Угол', 'Opacity · Angle'],
  'remove-exif': ['', ''],
  adjust: ['Сравнение до/после', 'Before/after comparison'],
  collage: ['Пропорции · Заполнение', 'Aspect ratio · Fit'],
} satisfies Record<Exclude<CatalogTool['id'], 'photo-to-pdf'>, readonly [string, string]>;

function photoItem(tool:CatalogTool,lang:Lang,basePath:string):CatalogItem{
  const loc=getLocale(lang).tools[tool.id];
  const meta=tool.id==='photo-to-pdf'?loc.formats:photoDetails[tool.id][lang==='ru'?0:1];
  const href=directionHref('images',basePath,localizedToolPath(tool.id,lang));
  return {id:tool.id,direction:'images',href,nav:href.startsWith('/')?tool.id:undefined,
    iconName:tool.icon,category:tool.category,title:loc.title,description:loc.description,meta,badge:loc.badge,featured:tool.featured,
    searchText:[loc.title,loc.description,loc.formats,getLocale('ru').tools[tool.id].title,getLocale('en').tools[tool.id].title].join(' ')};
}
export const photoCatalogItems=(lang:Lang,basePath:string)=>tools.map(tool=>photoItem(tool,lang,basePath));
export const photoCatalogGroups=(lang:Lang)=>categories.map(([id])=>({id,label:getLocale(lang).categories[id]}));
export function photoCatalogLabels(lang:Lang){const t=getLocale(lang);return {featured:lang==='ru'?'Все инструменты':'All tools',other:t.otherToolsCount,found:t.foundCount,empty:t.emptySearch,reset:t.resetFilters,action:t.openWorkspace};}
export function renderCatalogCard(tool:CatalogTool,featured:boolean,lang:Lang,basePath:string){return catalogCard(photoItem(tool,lang,basePath),featured,getLocale(lang).openWorkspace);}
export function renderCategoryTabsHtml(lang:Lang,activeCategory:Category='all'){return catalogTabs(photoCatalogItems(lang,base),photoCatalogGroups(lang),activeCategory);}
export function renderPhotoCatalogSections(lang:Lang,basePath:string){return catalogSections(photoCatalogItems(lang,basePath),photoCatalogIds,photoCatalogLabels(lang));}
export function createCatalog(initialLang:Lang='ru'){
  let lang=initialLang;
  const slot=document.getElementById('catalog-sections-slot');if(slot)slot.outerHTML=renderPhotoCatalogSections(lang,base);
  const controller=bindCatalogFilters({ids:photoCatalogIds,tabs:required('u-cat-tabs'),searchBoxes:[],items:()=>photoCatalogItems(lang,base),groups:()=>photoCatalogGroups(lang),lang:()=>lang,labels:()=>photoCatalogLabels(lang)});
  return {setLang(nextLang:Lang){if(lang===nextLang)return;lang=nextLang;controller.refresh();}};
}
