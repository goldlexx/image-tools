import { icon } from './icons.ts';
import type { UnifiedTool } from '../tools.ts';

export const escapeCatalogText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

type CatalogCard = {
  href: string;
  nav?: string;
  iconName: string;
  category: string;
  title: string;
  description: string;
  meta: string;
  badge?: string;
};

export function catalogCard(item: CatalogCard, featured: boolean, _action: string) {
  const link = `href="${escapeCatalogText(item.href)}"${item.nav ? ` data-nav="${item.nav}"` : ''}`;
  return `<a class="tool-card ${featured?'feat-card':'compact-tile'}" ${link}>
    <span class="tool-card__icon">${icon(item.iconName,24)}</span>
    <div class="tool-card__body"><h3 class="compact-tile__title">${escapeCatalogText(item.title)}</h3>
    <p>${escapeCatalogText(item.description)}</p>${item.meta ? `<small>${escapeCatalogText(item.meta)}</small>` : ''}</div>
  </a>`;
}

export function catalogTab(id: string, label: string, count: number, active: boolean) {
  return `<button type="button" class="cat-tab" data-cat="${id}" aria-pressed="${active}">${escapeCatalogText(label)} (${count})</button>`;
}

export const catalogSearchText = (value: string, lang: string) => value.trim().toLocaleLowerCase(lang).replaceAll('ё', 'е');


export type CatalogItem = CatalogCard & { id:string; direction:UnifiedTool['owner']; featured:boolean; searchText:string };
export type CatalogGroup = {id:string;label:string};
export type CatalogIds = {featuredSection:string;featuredHeading:string;featuredGrid?:string;compactGrid:string;otherHeading:string;empty:string;emptyText?:string;reset:string;gridClass?:string};
export const photoCatalogIds:CatalogIds={featuredSection:'u-featured-section',featuredHeading:'u-featured-heading',featuredGrid:'u-featured-grid',compactGrid:'u-compact-grid',otherHeading:'u-all-heading',empty:'u-empty-state',emptyText:'u-empty-text',reset:'u-reset-filter'};
export const documentCatalogIds:CatalogIds={featuredSection:'documents-featured',featuredHeading:'documents-tools-heading',compactGrid:'documents-compact',otherHeading:'documents-other-heading',empty:'documents-empty',reset:'documents-reset',gridClass:' documents-grid'};
export function catalogTabs(items:readonly CatalogItem[],groups:readonly CatalogGroup[],active='all') {
  return groups.map(g=>catalogTab(g.id,g.label,g.id==='all'?items.length:items.filter(i=>i.category===g.id).length,g.id===active)).join('');
}
export function catalogMatches(items:readonly CatalogItem[],category:string,search:string,lang:string) {
  const query=catalogSearchText(search,lang),showFeatured=category==='all'&&!query;
  const matches=items.filter(i=>(category==='all'||i.category===category)&&catalogSearchText(i.searchText,lang).includes(query));
  return {showFeatured,matches,visible:showFeatured?matches.filter(i=>!i.featured):matches};
}
type CatalogLabels={featured:string;other:(n:number)=>string;found:(n:number)=>string;empty:string;reset:string;action:string};
export function catalogSections(items:readonly CatalogItem[],ids:CatalogIds,labels:CatalogLabels){
  const featured=items.filter(i=>i.featured),compact=items.filter(i=>!i.featured),grid=ids.gridClass??'';
  return '<section class="u-section catalog-directory" aria-labelledby="'+ids.featuredHeading+'"><h2 class="u-section-title" id="'+ids.featuredHeading+'">'+escapeCatalogText(labels.featured)+'</h2>'+
    '<div class="tool-card-grid"><div id="'+ids.featuredSection+'" class="tool-card-group"><div class="featured-grid'+grid+'"'+(ids.featuredGrid?' id="'+ids.featuredGrid+'"':'')+'>'+featured.map(i=>catalogCard(i,true,labels.action)).join('')+'</div></div>'+
    '<div class="compact-grid'+grid+'" id="'+ids.compactGrid+'">'+compact.map(i=>catalogCard(i,false,labels.action)).join('')+'</div></div>'+
    '<p class="sr-only" id="'+ids.otherHeading+'" aria-live="polite">'+escapeCatalogText(labels.other(compact.length))+'</p>'+
    '<div id="'+ids.empty+'" class="u-empty" hidden><p'+(ids.emptyText?' id="'+ids.emptyText+'"':'')+'>'+escapeCatalogText(labels.empty)+'</p><button type="button" class="btn btn--secondary btn--sm" id="'+ids.reset+'">'+escapeCatalogText(labels.reset)+'</button></div></section>';
}
export function searchField(id:string,label:string,placeholder:string,options:{labelId?:string;shortcut?:boolean;className?:string}={}){
  return '<div class="cmd-search'+(options.className?' '+options.className:'')+'"><span class="cmd-search__icon">'+icon('search')+'</span><label for="'+id+'"'+(options.labelId?' id="'+options.labelId+'"':'')+' class="sr-only">'+escapeCatalogText(label)+'</label><input id="'+id+'" type="search" class="cmd-search__input" placeholder="'+escapeCatalogText(placeholder)+'">'+(options.shortcut?'<kbd class="cmd-search__kbd" aria-hidden="true">/</kbd>':'')+'</div>';
}
export function faqBody(title:string,entries:readonly (readonly [string,string])[],headingId?:string) {
  return '<details class="u-faq__group"><summary'+(headingId?' id="'+headingId+'"':'')+'>'+escapeCatalogText(title)+'</summary><div class="u-faq__list">'+entries.map(([q,a])=>'<details class="u-faq__item"><summary>'+escapeCatalogText(q)+'</summary><p>'+escapeCatalogText(a)+'</p></details>').join('')+'</div></details>';
}
export function relatedLinks(title:string,items:readonly {href:string;title:string;iconName:string;nav?:string}[]) {
  return '<nav class="u-related" aria-label="'+escapeCatalogText(title)+'"><h2>'+escapeCatalogText(title)+'</h2><div class="u-related__grid">'+
    items.map(item=>'<a class="u-related__link" href="'+escapeCatalogText(item.href)+'"'+(item.nav?' data-nav="'+escapeCatalogText(item.nav)+'"':'')+'>'+icon(item.iconName,20)+'<strong>'+escapeCatalogText(item.title)+'</strong></a>').join('')+'</div></nav>';
}
type FilterConfig = {ids:CatalogIds;tabs:HTMLElement;searchBoxes:HTMLInputElement[];items:()=>readonly CatalogItem[];groups:()=>readonly CatalogGroup[];lang:()=>string;labels:()=>CatalogLabels;onSearch?:()=>void;resetCategoryOnSearch?:boolean;focusReset?:'search'|'tab'};
export function bindCatalogFilters(c:FilterConfig) {
  const get=(id:string)=>document.getElementById(id)!;
  let category='all',search=c.searchBoxes[0]?.value??'';
  function render(){
    const labels=c.labels(),{showFeatured,matches,visible}=catalogMatches(c.items(),category,search,c.lang());
    get(c.ids.featuredSection).hidden=!showFeatured;
    get(c.ids.compactGrid).innerHTML=visible.map(i=>catalogCard(i,false,labels.action)).join('');
    get(c.ids.otherHeading).textContent=showFeatured?labels.other(visible.length):labels.found(matches.length);
    get(c.ids.empty).hidden=matches.length>0;
    for(const button of c.tabs.querySelectorAll<HTMLButtonElement>('[data-cat]'))button.setAttribute('aria-pressed',String(button.dataset.cat===category));
  }
  function refresh(){
    const items=c.items(),labels=c.labels();
    c.tabs.innerHTML=catalogTabs(items,c.groups(),category);
    const grid=c.ids.featuredGrid?get(c.ids.featuredGrid):get(c.ids.featuredSection).querySelector<HTMLElement>('.featured-grid');
    if(grid)grid.innerHTML=items.filter(i=>i.featured).map(i=>catalogCard(i,true,labels.action)).join('');
    render();
  }
  c.searchBoxes.forEach(input=>input.addEventListener('input',()=>{
    search=input.value;if(c.resetCategoryOnSearch)category='all';
    c.searchBoxes.forEach(b=>{if(b!==input)b.value=search;});c.onSearch?.();render();
  }));
  c.tabs.addEventListener('click',e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cat]');if(!b?.dataset.cat)return;category=b.dataset.cat;render();});
  get(c.ids.reset).addEventListener('click',()=>{category='all';search='';c.searchBoxes.forEach(b=>b.value='');render();if(c.focusReset==='search')c.searchBoxes[0]?.focus();else c.tabs.querySelector<HTMLButtonElement>('button')?.focus();});
  refresh();return {refresh};
}
