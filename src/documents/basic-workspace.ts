import { bindDrop } from '../ui/dom.ts';
import type { Lang } from '../i18n.ts';
import type { BasicDocumentId } from './registry.ts';
import { basicCopy, toolWarning } from './basic-copy.ts';
import { DocumentArtifacts } from './artifacts.ts';
import { DocumentDispatcher } from './dispatcher.ts';
import { DocumentError, documentError, documentLimits, validatePdfInputs, type DocumentProgress, type DocumentRequest, type DocumentResult, type PdfInputInfo } from './contracts.ts';
import { splitGroups } from './page-selection.ts';
import { beginDocumentCheck, documentErrors, renderDocumentResults, updateDocumentProgress } from './workspace.ts';
import { renderPageThumbnails } from './preview.ts';
import { prepareDocumentOffline } from './offline.ts';

interface Entry { file: File; info: PdfInputInfo }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] => {
  const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=text;return node;
};
// One stateful workspace per direct, private route. User file references are held only in RAM.
export function mountBasicDocumentWorkspace(root: HTMLElement, lang: Lang, operation: BasicDocumentId, dispatcher = new DocumentDispatcher()) {
  const ru=lang==='ru', t=(r:string,e:string)=>ru?r:e, merge=operation==='pdf-merge', split=operation==='pdf-split', rotate=operation==='pdf-rotate';
  const lifetime=new AbortController(), artifacts=new DocumentArtifacts(), thumbnails=new DocumentArtifacts();
  let entries:Entry[]=[], thumbUrls:string[]=[], selection=new Set<number>(), degrees:90|180|270=90, busy=false, disposed=false, sequence=0;
  let current:AbortController|undefined, value:DocumentResult|undefined, previewReady=false;
  const copy=basicCopy[lang][operation];
  root.innerHTML=`<div class="doc-workflow"><div class="u-drop-panel"><div class="u-dropzone doc-drop" data-doc-drop><div class="u-dropzone__head"><h2>${t('Добавить PDF','Add PDF')}</h2></div><p>${merge?t('Выберите или перетащите от 2 до 8 PDF.','Choose or drop 2–8 PDFs.'):t('Выберите или перетащите один PDF.','Choose or drop one PDF.')}</p><label class="btn btn--primary doc-file-picker" for="doc-file-input">${merge?t('Выбрать файлы','Choose files'):t('Выбрать файл','Choose file')}</label><input id="doc-file-input" class="doc-native-input" type="file" accept="application/pdf,.pdf" ${merge?'multiple':''} aria-label="${t('Добавить PDF','Add PDF')}" data-doc-input><p class="u-note">${rotate?t('До 25 МиБ, до 100 страниц.','Up to 25 MiB, up to 100 pages.'):t('До 32 МиБ и 100 страниц суммарно.','Up to 32 MiB and 100 pages in total.')}</p></div></div><section class="doc-panel" data-doc-queue hidden aria-labelledby="doc-queue-title"><h2 id="doc-queue-title">${t('Выбранные файлы','Selected files')}</h2><p data-doc-count></p>${merge?`<p class="u-note">${t('Перетащите за ручку или используйте кнопки ↑ и ↓ для изменения порядка.','Drag by the handle or use the ↑ and ↓ buttons to reorder.')}</p>`:''}<ol class="doc-file-list" data-doc-files></ol></section><section class="doc-panel" data-doc-settings hidden aria-labelledby="doc-settings-title"><h2 id="doc-settings-title">${t('Настройки','Settings')}</h2>${split?`<fieldset class="doc-options"><legend>${t('Режим разделения','Split mode')}</legend><label><input type="radio" name="doc-split-mode" value="extract" checked> ${t('Извлечь в один PDF','Extract into one PDF')}</label><label><input type="radio" name="doc-split-mode" value="pages"> ${t('Каждая страница отдельным PDF','Each page as a separate PDF')}</label><label><input type="radio" name="doc-split-mode" value="ranges"> ${t('Отдельный PDF для каждого диапазона','One PDF per range')}</label></fieldset><label class="doc-range-label" for="doc-ranges">${t('Номера страниц и диапазоны','Page numbers and ranges')}</label><input id="doc-ranges" data-doc-ranges type="text" autocomplete="off" spellcheck="false" maxlength="800" placeholder="1–3, 5, 8–10" aria-describedby="doc-range-help doc-range-feedback"><p id="doc-range-help" class="u-note">${t('Например: 1–3, 5, 8–10. В режиме отдельных страниц пустое поле означает все страницы. Повторы не допускаются.','For example: 1–3, 5, 8–10. In separate-page mode, an empty field means all pages. No duplicates.')}</p><p id="doc-range-feedback" data-doc-range-feedback aria-live="polite"></p>`:''}${rotate?`<fieldset class="doc-options"><legend>${t('Поворот по часовой стрелке','Clockwise rotation')}</legend><div class="documents-actions">${[90,180,270].map(n=>`<label class="doc-angle"><input type="radio" name="doc-angle" value="${n}" ${n===90?'checked':''}> ${n}°</label>`).join('')}</div></fieldset><div class="documents-actions"><button type="button" class="btn btn--secondary" data-doc-all>${t('Выбрать все','Select all')}</button><button type="button" class="btn btn--secondary" data-doc-none>${t('Снять выбор','Deselect all')}</button></div><p data-doc-selection aria-live="polite"></p><div class="doc-page-grid" data-doc-pages></div>`:''}<fieldset class="doc-options doc-warning"><legend>${t('Важно перед обработкой','Before processing')}</legend><p>${toolWarning(operation,lang)}</p><label><input type="checkbox" data-doc-ack> ${t('Понимаю ограничения, оригиналы сохранены.','I understand the limitations and have kept the originals.')}</label></fieldset></section><div class="documents-actions doc-action-row"><button type="button" class="btn btn--primary" data-doc-run disabled>${copy.action}</button><button type="button" class="btn btn--secondary" data-doc-cancel disabled>${t('Отменить','Cancel')}</button><button type="button" class="btn btn--secondary" data-doc-clear disabled>${t('Очистить','Clear')}</button></div><progress data-doc-progress aria-label="${t('Ход обработки','Processing progress')}" hidden></progress><p role="status" aria-live="polite" data-doc-status></p><p role="alert" data-doc-error></p><section class="doc-panel" data-doc-output hidden aria-labelledby="doc-output-title"><h2 id="doc-output-title">${t('Результат','Result')}</h2><div class="documents-actions" data-doc-results></div></section><div class="doc-offline"><button type="button" class="btn btn--secondary" data-doc-offline>${t('Подготовить офлайн','Prepare offline')}</button><p class="u-note">${t('Загрузит необходимые компоненты для работы без сети. Содержимое PDF не кешируется.','Downloads the required components for offline use. PDF contents are not cached.')}</p><p data-doc-offline-status role="status"></p></div></div>`;
  const select=<T extends HTMLElement=HTMLElement>(name:string)=>root.querySelector<T>(`[data-doc-${name}]`)!;
  const input=select<HTMLInputElement>('input'), start=select<HTMLButtonElement>('run'), cancel=select<HTMLButtonElement>('cancel'), clear=select<HTMLButtonElement>('clear'), offline=select<HTMLButtonElement>('offline');
  const status=select('status'), issue=select('error'), progress=select<HTMLProgressElement>('progress'), results=select('results'), list=select('files'), ack=select<HTMLInputElement>('ack');
  const ranges=split?select<HTMLInputElement>('ranges'):undefined;
  const listener={signal:lifetime.signal};
  const pageCount=()=>entries.reduce((n,e)=>n+e.info.pages.length,0);
  function mode(): 'extract'|'pages'|'ranges' { return (root.querySelector<HTMLInputElement>('input[name="doc-split-mode"]:checked')?.value??'extract') as 'extract'|'pages'|'ranges'; }
  function rangeValid(show=true) {
    if(!split||!entries.length)return !split;
    try {
      const groups=splitGroups(mode(),ranges!.value,pageCount());ranges!.removeAttribute('aria-invalid');
      if(show)select('range-feedback').textContent=t(`${groups.flat().length} стр. → ${groups.length} PDF`,`${groups.flat().length} pages → ${groups.length} PDFs`);return true;
    } catch { ranges!.setAttribute('aria-invalid','true');if(show)select('range-feedback').textContent=documentErrors[lang]['invalid-range'];return false; }
  }
  function sync() {
    if(split)start.className=value?'btn btn--secondary':'btn btn--primary';
    const ready=merge?entries.length>=2:entries.length===1;
    start.disabled=busy||!ready||!ack.checked||(split&&!rangeValid())||(rotate&&(!previewReady||!selection.size));
    input.disabled=busy; clear.disabled=busy||!entries.length;cancel.disabled=!busy;offline.disabled=busy||!('serviceWorker' in navigator);
    select('queue').hidden=!entries.length;select('settings').hidden=!entries.length;
    // Do not disable output download buttons during unrelated preflight; results are invalidated on committed edits.
    root.querySelectorAll<HTMLInputElement|HTMLButtonElement>('[data-doc-settings] input,[data-doc-settings] button,[data-doc-files] button').forEach(node=>{node.disabled=busy||node.dataset.boundary==='true';});
    const picker=root.querySelector<HTMLElement>('.doc-file-picker')!;picker.classList.toggle('is-disabled',busy);
    if(rotate&&entries.length)select('selection').textContent=t(`Выбрано страниц: ${selection.size} из ${pageCount()}`,`Selected pages: ${selection.size} of ${pageCount()}`);
  }
  function resetResults() { artifacts.clear();value=undefined;results.replaceChildren();select('output').hidden=true; }
  function resetEdits() { resetResults();ack.checked=false; }
  function update(p:DocumentProgress) { if(!disposed)updateDocumentProgress(p,lang,status,progress); }
  function notifyError(e:unknown, signal?:AbortSignal) { if(disposed)return;issue.textContent=documentErrors[lang][signal?.aborted?(signal.reason instanceof DocumentError?signal.reason.code:'cancelled'):documentError(e)];status.textContent=''; }
  function begin() {
    if(busy||disposed)return;busy=true;issue.textContent='';status.textContent='';current=new AbortController();sync();return current;
  }
  function finish() { busy=false;current=undefined;progress.hidden=true;if(!disposed)sync(); }
  function renderFiles(focusIndex?:number, focusControl?:string) {
    list.replaceChildren();select('count').textContent=t(`${entries.length} файл(ов) · ${pageCount()} стр.`,`${entries.length} file(s) · ${pageCount()} pages`);
    entries.forEach((entry,index)=>{
      const row=el('li','doc-file-row');row.dataset.index=String(index);
      const detail=el('div','doc-file-info');const name=el('strong','doc-file-name',entry.file.name);name.title=entry.file.name;
      detail.append(name,el('span','u-note',`${entry.file.size<1024?`${entry.file.size} ${t('Б','B')}`:entry.file.size<1024*1024?`${(entry.file.size/1024).toLocaleString(lang,{maximumFractionDigits:1})} ${t('КиБ','KiB')}`:`${(entry.file.size/1024/1024).toLocaleString(lang,{maximumFractionDigits:2})} ${t('МиБ','MiB')}`} · ${entry.info.pages.length} ${t('стр.','pages')}`));
      const controls=el('div','doc-file-controls');
      const button=(label:string,aria:string,control:string,fn:()=>void,boundary=false)=>{
        const b=el('button','btn btn--secondary doc-mini-btn',label);b.type='button';b.dataset.control=control;b.setAttribute('aria-label',`${aria}: ${entry.file.name}`);b.dataset.boundary=String(boundary);b.disabled=busy||boundary;b.addEventListener('click',fn);controls.append(b);return b;
      };
      if(merge){
        const handle=button('⠿',t('Перетащить; стрелки вверх и вниз меняют порядок','Drag; Up and Down arrows reorder'),'drag',()=>{});handle.classList.add('doc-drag-handle');
        handle.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(index,index+(e.key==='ArrowUp'?-1:1),'drag');}});
        let pointer:number|undefined,target=index;
        const removeMarker=()=>list.querySelectorAll('.doc-drop-target').forEach(n=>n.classList.remove('doc-drop-target'));
        handle.addEventListener('pointerdown',e=>{if(busy||e.button!==0)return;pointer=e.pointerId;target=index;handle.setPointerCapture(e.pointerId);e.preventDefault();handle.focus();});
        handle.addEventListener('pointermove',e=>{if(pointer!==e.pointerId)return;const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('.doc-file-row');removeMarker();if(hit&&list.contains(hit)){target=Number(hit.dataset.index);hit.classList.add('doc-drop-target');}});
        const end=(e:PointerEvent,commit:boolean)=>{if(pointer!==e.pointerId)return;pointer=undefined;removeMarker();if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);if(commit)move(index,target,'drag');};
        handle.addEventListener('pointerup',e=>end(e,true));handle.addEventListener('pointercancel',e=>end(e,false));handle.addEventListener('lostpointercapture',()=>{pointer=undefined;removeMarker();});
        button('↑',t('Переместить выше','Move up'),'up',()=>move(index,index-1,'up'),index===0);
        button('↓',t('Переместить ниже','Move down'),'down',()=>move(index,index+1,'down'),index===entries.length-1);
      }
      button('×',t('Удалить','Remove'),'remove',()=>{if(busy)return;entries.splice(index,1);resetEdits();if(!entries.length||!merge){clearPreview();}renderFiles(Math.min(index,entries.length-1),'remove');if(!entries.length)input.focus();sync();});
      row.append(detail,controls);list.append(row);
    });
    if(focusIndex!==undefined&&focusIndex>=0){const row=list.children[focusIndex];const desired=row?.querySelector<HTMLButtonElement>(`[data-control="${focusControl}"]:not(:disabled)`);(desired??row?.querySelector<HTMLButtonElement>('[data-control="drag"]')??row?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();}
  }
  function move(from:number,to:number,control:string) {
    if(busy||from===to||to<0||to>=entries.length)return;
    const [item]=entries.splice(from,1);entries.splice(to,0,item);resetEdits();renderFiles(to,control);status.textContent=t(`Позиция ${to+1} из ${entries.length}`,`Position ${to+1} of ${entries.length}`);sync();
  }
  function clearPreview(){thumbnails.clear();thumbUrls=[];selection.clear();previewReady=false;if(rotate)select('pages').replaceChildren();}
  function renderPages(){
    if(!rotate)return;const grid=select('pages');grid.replaceChildren();
    entries[0]?.info.pages.forEach((p,index)=>{
      const n=index+1, card=el('label','doc-page');const box=el('span','doc-page-thumb');
      if(thumbUrls[index]){const img=el('img');img.src=thumbUrls[index];img.alt='';img.draggable=false;box.append(img);}
      else box.append(el('span','u-note',t('Загрузка…','Loading…')));
      const check=el('input');check.type='checkbox';check.checked=selection.has(n);check.dataset.page=String(n);check.disabled=busy;check.setAttribute('aria-label',t(`Страница ${n}`,`Page ${n}`));
      const title=el('span','doc-page-title');title.append(check,el('strong','',t(`Страница ${n}`,`Page ${n}`)));
      const angle=el('span','u-note doc-page-angle');card.append(box,title,angle);grid.append(card);
      check.addEventListener('change',()=>{if(check.checked)selection.add(n);else selection.delete(n);resetResults();updatePreview();sync();});
    });updatePreview();
  }
  function updatePreview(){
    if(!rotate)return;
    select('pages').querySelectorAll<HTMLElement>('.doc-page').forEach((card,i)=>{const selected=selection.has(i+1),p=entries[0]?.info.pages[i];if(!p)return;const check=card.querySelector<HTMLInputElement>('input')!;check.checked=selected;card.classList.toggle('is-selected',selected);const img=card.querySelector('img');if(img)img.style.transform=`rotate(${selected?degrees:0}deg)`;card.querySelector('.doc-page-angle')!.textContent=`${p.rotation}° → ${(p.rotation+(selected?degrees:0))%360}°`;});
  }
  async function add(picked:File[]){
    if(!picked.length||busy||disposed)return;
    const c=begin();if(!c)return;const signal=c.signal;
    beginDocumentCheck(lang,status,progress);
    const timeout=setTimeout(()=>c.abort(new DocumentError('timeout')),documentLimits.timeoutMs);
    try{
      if(!merge&&picked.length!==1)throw new DocumentError('input-limit');
      if(rotate&&picked[0].size>25*1024*1024)throw new DocumentError('input-limit');
      await validatePdfInputs(merge?[...entries.map(e=>e.file),...picked]:picked);
      const meta=await dispatcher.run({id:String(++sequence),operation:'pdf-info',files:picked,options:{}},signal,p=>updateDocumentProgress(p,lang,status,progress,true));
      if(!meta.documents||meta.documents.length!==picked.length||meta.documents.some(x=>!x.pages.length))throw new DocumentError('verification-failed');
      const next=picked.map((file,i)=>({file,info:meta.documents![i]}));
      if(merge&&pageCount()+next.reduce((n,e)=>n+e.info.pages.length,0)>documentLimits.pages)throw new DocumentError('page-limit');
      signal.throwIfAborted();if(disposed)return;
      entries=merge?[...entries,...next]:next;resetEdits();clearPreview();renderFiles();
      if(split){ranges!.value='';root.querySelector<HTMLInputElement>('input[name="doc-split-mode"][value="extract"]')!.checked=true;}
      if(rotate){
        selection=new Set(entries[0].info.pages.map((_,i)=>i+1));renderPages();
        await renderPageThumbnails(entries[0].file,entries[0].info.pages,signal,(index,blob)=>{
          if(disposed||signal.aborted)return;thumbUrls[index]=thumbnails.url(blob);
          const box=select('pages').children[index]?.querySelector('.doc-page-thumb');if(box){const img=el('img');img.src=thumbUrls[index];img.alt='';img.draggable=false;box.replaceChildren(img);}
          status.textContent=t(`Миниатюры: ${index+1}/${pageCount()}`,`Thumbnails: ${index+1}/${pageCount()}`);progress.hidden=false;progress.max=pageCount();progress.value=index+1;
        });
        signal.throwIfAborted();previewReady=true;updatePreview();
      }
      status.textContent=t(`Готово к настройке · ${pageCount()} стр.`,`Ready to configure · ${pageCount()} pages`);
    }catch(e){if(rotate&&!previewReady){clearPreview();entries=[];renderFiles();}notifyError(e,signal);}
    finally{clearTimeout(timeout);finish();}
  }
  input.addEventListener('change',()=>{const files=Array.from(input.files??[]);input.value='';void add(files);},listener);
  bindDrop(select('drop'),files=>{void add(files);});
  ack.addEventListener('change',sync,listener);
  if(split){ranges!.addEventListener('input',()=>{resetResults();rangeValid();sync();},listener);root.querySelectorAll<HTMLInputElement>('input[name="doc-split-mode"]').forEach(r=>r.addEventListener('change',()=>{resetResults();rangeValid();sync();},listener));}
  if(rotate){
    root.querySelectorAll<HTMLInputElement>('input[name="doc-angle"]').forEach(r=>r.addEventListener('change',()=>{degrees=Number(r.value) as typeof degrees;resetResults();updatePreview();sync();},listener));
    select('all').addEventListener('click',()=>{selection=new Set(entries[0]?.info.pages.map((_,i)=>i+1)??[]);resetResults();updatePreview();sync();},listener);
    select('none').addEventListener('click',()=>{selection.clear();resetResults();updatePreview();sync();},listener);
  }
  start.addEventListener('click',async()=>{
    if(start.disabled)return;const c=begin();if(!c)return;resetResults();
    try{
      const common={id:String(++sequence),files:entries.map(e=>e.file)};
      let job:DocumentRequest;
      if(operation==='pdf-merge')job={...common,operation,options:{acknowledge:ack.checked}};
      else if(operation==='pdf-split')job={...common,operation,options:{acknowledge:ack.checked,mode:mode(),ranges:ranges!.value}};
      else job={...common,operation,options:{acknowledge:ack.checked,pages:[...selection].sort((a,b)=>a-b),degrees}};
      const result=await dispatcher.run(job,c.signal,update);
      if(disposed)return;
      if(!result.artifacts.length||result.artifacts.some(a=>a.blob.type!=='application/pdf'))throw new DocumentError('verification-failed');
      value=result;select('output').hidden=false;renderDocumentResults(result,lang,results,artifacts,()=>{if(!disposed&&value===result)issue.textContent=documentErrors[lang].failed;},split);
      status.textContent=t(`Готово · ${result.pageCount} стр. · ${result.artifacts.length} PDF`,`Done · ${result.pageCount} pages · ${result.artifacts.length} PDF`);
    }catch(e){notifyError(e,c.signal);}finally{finish();}
  },listener);
  cancel.addEventListener('click',()=>{current?.abort(new DocumentError('cancelled'));dispatcher.cancel();},listener);
  clear.addEventListener('click',()=>{if(busy)return;entries=[];clearPreview();resetEdits();renderFiles();issue.textContent='';status.textContent='';input.focus();sync();},listener);
  offline.addEventListener('click',async()=>{const c=begin();if(!c)return;const message=select('offline-status');message.textContent='';const timer=setTimeout(()=>c.abort(new DocumentError('timeout')),documentLimits.timeoutMs);try{await prepareDocumentOffline(rotate,c.signal,(done,total)=>update({stage:'engine',completed:done,total}));message.textContent=t('Компоненты сохранены для офлайн-работы.','Components cached for offline use.');}catch(e){notifyError(e,c.signal);message.textContent=t('Если сайт открыт впервые, дождитесь установки офлайн-компонентов или перезагрузите страницу и повторите.','On a first visit, wait for offline setup or reload and retry.');}finally{clearTimeout(timer);finish();}},listener);
  const dispose=()=>{if(disposed)return;disposed=true;current?.abort();lifetime.abort();dispatcher.dispose();artifacts.dispose();thumbnails.dispose();entries=[];thumbUrls=[];selection.clear();value=undefined;root.replaceChildren();};
  addEventListener('pagehide',dispose,{once:true});addEventListener('pageshow',e=>{if(e.persisted&&disposed)location.reload();});
  sync();return {add,isBusy:()=>busy,dispose};
}
