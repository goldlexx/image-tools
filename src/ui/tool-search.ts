import { documentCatalogItems } from '../documents/catalog.ts';
import { directionHref } from '../directions.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { photoCatalogItems } from './catalog.ts';
import { catalogSearchText, escapeCatalogText as esc, searchField } from './catalog-components.ts';
import { icon } from './icons.ts';
import type { Direction } from './shell.ts';

const keywords: Record<string,string> = {
  'compress':'сжать уменьшить вес оптимизировать reduce shrink compress jpeg jpg png webp',
  'compress-target':'уменьшить вес до кб килобайт target KB MB',
  'crop':'кадрировать вырезать обрезать crop trim',
  'resize':'размер разрешение пиксели масштаб увеличить image dimensions pixels scale',
  'convert':'формат преобразовать change format JPG PNG WebP AVIF',
  'collage':'соединить объединить фото фото сетка combine pictures',
  'heic-to-jpg':'айфон iphone heif heic jpeg jpg',
  'photo-to-pdf':'фото в пдф jpg jpeg png webp скан images pdf',
  'remove-exif':'удалить геолокацию метаданные гпс gps exif metadata',
  'pdf-merge':'склеить соединить объединить собрать пдф combine join concatenate pdf',
  'pdf-split':'разбить разделить извлечь страницы пдф extract split pdf',
  'pdf-compress':'сжать уменьшить вес пдф shrink reduce compress pdf',
  'pdf-compress-target':'пдф кб мегабайт размер target KB MB pdf',
  'pdf-to-images':'сохранить страницы картинками image raster jpg jpeg png pdf',
  'pdf-protect':'зашифровать пароль encrypt password pdf',
  'pdf-unlock':'убрать пароль снять защиту decrypt password pdf',
};

export function searchTools(lang:Lang,base:string,query:string,preferred:Direction='portal') {
  const photos=photoCatalogItems(lang,base).map(item=>({...item,direction:'images' as const,
    href:directionHref('images',base,item.href.slice(base.length-1))}));
  const docs=documentCatalogItems(lang,base).map(item=>({...item,direction:'documents' as const,
    href:item.id==='photo-to-pdf'||item.href.startsWith('http')?item.href:directionHref('documents',base,item.href.slice(base.length-1))}));
  const ordered=preferred==='documents'?[...docs,...photos]:[...photos,...docs];
  const words=catalogSearchText(query,lang).split(/\s+/).filter(Boolean);
  return ordered.filter((item,index)=>ordered.findIndex(candidate=>candidate.id===item.id)===index&&
    words.every(word=>catalogSearchText(item.searchText+' '+item.id+' '+(keywords[item.id]??'')+
      (item.direction==='documents'?' pdf пдф':' изображения photo image'),lang).includes(word)));
}

type Result = ReturnType<typeof searchTools>[number];
export function searchResultLink(item:Result,lang:Lang,spa=false) {
  const label=item.direction==='documents'?(lang==='ru'?'Документы':'Documents'):(lang==='ru'?'Фото':'Images');
  const nav=spa&&item.direction==='images'&&!item.href.startsWith('http')?' data-nav="'+esc(item.id)+'"':'';
  const kind=item.direction==='documents'||item.id==='photo-to-pdf'?'pdf':'image';
  return '<a class="search-result" data-tool-kind="'+kind+'" href="'+esc(item.href)+'"'+nav+'><span class="search-result__icon">'+icon(item.iconName,20)+'</span><span>'+esc(item.title)+'</span><small>'+label+'</small>'+icon('arrowRight',16)+'</a>';
}
function bindResults(input:HTMLInputElement,results:HTMLElement,lang:Lang,base:string,direction:Direction,initial:boolean,spa=false) {
  const update=()=>{
    const query=input.value.trim();
    results.hidden=!initial&&!query;
    if(results.hidden)return;
    const matches=searchTools(lang,base,query,direction).slice(0,10);
    results.innerHTML=matches.length?matches.map(item=>searchResultLink(item,lang,spa)).join(''):'<p>'+(lang==='ru'?'Ничего не найдено. Попробуйте название или формат файла.':'No tools found. Try a name or file format.')+'</p>';
  };
  input.addEventListener('input',update);
  input.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'){const first=results.querySelector('a');if(first){event.preventDefault();first.focus();}}
  });
  update();
}
export function bindPortalSearch(lang:Lang,base:string) {
  const input=document.querySelector<HTMLInputElement>('#portal-tool-search');
  const results=document.querySelector<HTMLElement>('#portal-search-results');
  if(input&&results)bindResults(input,results,lang,base,'portal',false);
}
export function bindToolSearch(lang:()=>Lang,base:string,direction:()=>Direction,spa=false) {
  function open(){
    if(document.querySelector('dialog[open]'))return;
    const language=lang(),t=getLocale(language),dialog=document.createElement('dialog');
    dialog.id='tool-search-dialog';dialog.className='u-dialog tool-search-dialog';dialog.setAttribute('aria-labelledby','tool-search-title');
    dialog.innerHTML='<div class="tool-search-dialog__title"><h2 id="tool-search-title">'+esc(t.searchLabel)+'</h2><form method="dialog"><button class="icon-btn" aria-label="'+(language==='ru'?'Закрыть':'Close')+'">'+icon('close')+'</button></form></div>'+
      searchField('global-tool-search',t.searchLabel,language==='ru'?'Название инструмента или формат':'Tool name or file format')+'<div class="search-results" aria-live="polite"></div>';
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();dialog.close();}
    });
    dialog.addEventListener('click',event=>{
      if((event.target as Element).closest('.search-result')&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)dialog.close();
    });
    const input=dialog.querySelector<HTMLInputElement>('input')!;
    bindResults(input,dialog.querySelector('.search-results')!,language,base,direction(),true,spa);
    dialog.showModal();input.focus();
  }
  document.getElementById('tool-search-toggle')?.addEventListener('click',open);
  document.addEventListener('keydown',event=>{
    if(event.key==='/'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!(event.target as Element).closest('input, textarea, select, [contenteditable], dialog')){
      event.preventDefault();open();
    }
  });
}
