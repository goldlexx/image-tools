import type { Lang } from '../i18n.ts';
import { bindDrop } from '../ui/dom.ts';
import { formatSize } from '../core/files.ts';
import { DocumentError, documentError, documentLimits, validatePdfInputs, type DocumentProgress, type DocumentResult, type OverlayStamp, type OverlayOptions } from './contracts.ts';
import type { OverlayDocumentId } from './registry.ts';
import { basicCopy,toolWarning } from './basic-copy.ts';
import { DocumentDispatcher } from './dispatcher.ts';
import { DocumentArtifacts } from './artifacts.ts';
import { beginDocumentCheck, documentErrors,renderDocumentResults,updateDocumentProgress } from './workspace.ts';
import { overlayLimits,overlaySelection,numberLabels,type NumberFormat } from './overlay-layout.ts';
import { makeTextStamp,makeImageStamp,makeDrawingStamp } from './overlay-images.ts';
import { awaitPdf,openLocalPdf } from './engines.ts';
import { prepareDocumentOffline } from './offline.ts';

export function mountOverlayWorkspace(root:HTMLElement,lang:Lang,operation:OverlayDocumentId,dispatcher=new DocumentDispatcher()){
 const ru=lang==='ru',t=(r:string,e:string)=>ru?r:e,watermark=operation==='pdf-watermark',signature=operation==='pdf-signature',number=operation==='pdf-number';
 const lifetime=new AbortController(),artifacts=new DocumentArtifacts(),listen={signal:lifetime.signal};
 let file:File|undefined,uploaded:File|undefined,count=0,busy=false,disposed=false,sequence=0,current:AbortController|undefined,value:DocumentResult|undefined;
 const copy=basicCopy[lang][operation];
 const field=(key:string,label:string,type:string,val:string,extra='')=>'<label class="doc-overlay-field"><span>'+label+'</span><input data-doc-'+key+' type="'+type+'" value="'+val+'" '+extra+'></label>';
 const positions=[[0,0,t('Сверху слева','Top left')],[50,0,t('Сверху по центру','Top center')],[100,0,t('Сверху справа','Top right')],[0,50,t('Слева','Middle left')],[50,50,t('По центру','Center')],[100,50,t('Справа','Middle right')],[0,100,t('Снизу слева','Bottom left')],[50,100,t('Снизу по центру','Bottom center')],[100,100,t('Снизу справа','Bottom right')]] as const;
 const initialX=signature?100:50,initialY=watermark?50:100;
 const posSelect=positions.map(([x,y,label])=>'<option value="'+x+','+y+'" '+(x===initialX&&y===initialY?'selected':'')+'>'+label+'</option>').join('');
 const chooseMode=watermark||signature?'<label class="doc-overlay-field"><span>'+t('Источник','Source')+'</span><select data-doc-mode><option value="'+(signature?'draw':'text')+'">'+(signature?t('Нарисовать подпись','Draw signature'):t('Текст','Text'))+'</option><option value="image">'+t('Изображение PNG/JPG','PNG/JPG image')+'</option></select></label>':'';
 const drawing=signature?'<div data-doc-draw-panel><p class="u-note">'+t('Рисуйте мышью или пальцем. Для клавиатурного ввода используйте загрузку готового изображения.','Draw with a mouse or finger. Upload an existing image for keyboard-only use.')+'</p><canvas width="800" height="240" class="doc-sign-canvas" data-doc-drawing role="img" aria-label="'+t('Поле рисования подписи','Signature drawing area')+'"></canvas><button type="button" class="btn btn--secondary" data-doc-erase>'+t('Очистить подпись','Clear signature')+'</button></div>':'';
 const imageField=watermark||signature?'<div data-doc-image-panel hidden><label class="doc-overlay-field"><span>'+t('Изображение PNG или JPG (до 2 Мп, 8 МиБ)','PNG or JPG image (up to 2 MP, 8 MiB)')+'</span><input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" data-doc-image></label><p class="u-note" data-doc-image-name></p></div>':'';
 const format=number?'<label class="doc-overlay-field"><span>'+t('Формат номера','Number format')+'</span><select data-doc-format><option value="single">1</option><option value="total">1/10</option><option value="page">'+t('Страница 1','Page 1')+'</option></select></label>'+field('start',t('Начальный номер','Starting number'),'number','1','min="1" max="999999" step="1"')+'<label><input type="checkbox" data-doc-skip> '+t('Пропустить первую страницу PDF','Skip the first PDF page')+'</label><p class="u-note">'+t('Нумерация последовательная по выбранным страницам в порядке PDF. В формате 1/10 знаменатель — последний присвоенный номер.','Numbering runs sequentially through selected pages in PDF order. In 1/10 format, the denominator is the last assigned number.')+'</p>':'';
 root.innerHTML='<div class="doc-workflow">'+
 '<div class="u-drop-panel"><div class="u-dropzone doc-drop" data-doc-drop><div class="u-dropzone__head"><h2>'+t('Добавить PDF','Add PDF')+'</h2></div><p>'+t('Выберите или перетащите один PDF.','Choose or drop one PDF.')+'</p><label class="btn btn--primary doc-file-picker" for="doc-file-input">'+t('Выбрать файл','Choose file')+'</label><input id="doc-file-input" class="doc-native-input" type="file" accept="application/pdf,.pdf" aria-label="'+t('Добавить PDF','Add PDF')+'" data-doc-input><p class="u-note">'+t('До 25 МиБ и 100 страниц. Результат — до 25 МиБ.','Up to 25 MiB and 100 pages. Result up to 25 MiB.')+'</p></div></div>'+
 '<section class="doc-panel" data-doc-queue hidden aria-labelledby="d5-file-title"><h2 id="d5-file-title">'+t('Выбранный файл','Selected file')+'</h2><p data-doc-file-name></p></section>'+
 '<section class="doc-panel" data-doc-settings hidden aria-labelledby="d5-settings-title"><h2 id="d5-settings-title">'+t('Настройки','Settings')+'</h2><fieldset class="doc-options" data-doc-options><legend>'+copy.title+'</legend>'+
 (signature?'<p class="u-note">'+t('Это визуальная подпись, а не криптографическая электронная подпись.','This is a visual signature, not a cryptographic digital signature.')+'</p>':'')+
 chooseMode+drawing+imageField+
 (watermark?'<div data-doc-text-panel>'+field('text',t('Текст водяного знака','Watermark text'),'text',t('Конфиденциально','Confidential'),'maxlength="100" autocomplete="off" spellcheck="false"')+'</div>':'')+
 format+
 '<div class="doc-overlay-fields">'+
 (!signature?'<div data-doc-type-size>'+field('font-size',t('Размер текста, пт','Text size, pt'),'number',number?'12':'36','min="8" max="'+(number?'72':'144')+'" step="1"')+field('color',t('Цвет текста','Text color'),'color',watermark?'#555555':'#111111')+'</div>':'')+
 (!number?'<div data-doc-image-size>'+field('width',t('Ширина изображения, % страницы','Image width, % of page'),'number',signature?'30':'40','min="1" max="95" step="1"')+'</div>':'')+
 (watermark?field('opacity',t('Непрозрачность, %','Opacity, %'),'number','35','min="5" max="100" step="1"')+field('angle',t('Угол по часовой стрелке, °','Clockwise angle, °'),'number','-45','min="-180" max="180" step="1"'):'')+
 '<label class="doc-overlay-field"><span>'+t('Расположение','Position')+'</span><select data-doc-position>'+posSelect+'<option value="custom">'+t('Своё положение','Custom position')+'</option></select></label>'+
 field('x',t('По горизонтали, %','Horizontal position, %'),'number',String(initialX),'min="0" max="100" step="1"')+
 field('y',t('По вертикали, % сверху','Vertical position, % from top'),'number',String(initialY),'min="0" max="100" step="1"')+'</div>'+
 '<p class="u-note">'+t('Координаты задаются относительно свободной видимой области страницы с небольшим полем; размер не уменьшается автоматически.','Positions use the free visible page area with a small margin; size is never reduced automatically.')+'</p>'+
 '<label class="doc-range-label" for="doc-ranges">'+t('Страницы и диапазоны','Pages and ranges')+'</label><input id="doc-ranges" data-doc-ranges type="text" autocomplete="off" maxlength="800" placeholder="1–3, 5" aria-describedby="d5-selection"><p id="d5-selection" data-doc-selection role="status"></p>'+
 '<p class="u-note">'+t('Пустое поле — все страницы. Текстовое наложение является прозрачным изображением высокого разрешения; существующий текст и векторы PDF не растрируются.','Leave blank for all pages. New text marks are high-resolution transparent images; existing PDF text and vectors are not rasterized.')+'</p>'+
 '<p>'+toolWarning(operation,lang)+'</p><label><input type="checkbox" data-doc-ack> '+t('Понимаю ограничения, оригинал сохранён.','I understand the limitations and have kept the original.')+'</label></fieldset></section>'+
 '<div class="documents-actions doc-action-row"><button type="button" class="btn btn--primary" data-doc-run disabled>'+copy.action+'</button><button type="button" class="btn btn--secondary" data-doc-cancel disabled>'+t('Отменить','Cancel')+'</button><button type="button" class="btn btn--secondary" data-doc-clear disabled>'+t('Очистить','Clear')+'</button></div>'+
 '<progress data-doc-progress aria-label="'+t('Ход обработки','Processing progress')+'" hidden></progress><p role="status" aria-live="polite" data-doc-status></p><p role="alert" data-doc-error></p>'+
 '<section class="doc-panel" data-doc-output hidden aria-labelledby="d5-output-title"><h2 id="d5-output-title">'+t('Предпросмотр результата','Result preview')+'</h2><label class="doc-overlay-field"><span>'+t('Страница для предпросмотра','Preview page')+'</span><select data-doc-preview-page></select></label><p class="u-note">'+t('Отображается фактический новый PDF. Проверьте расположение перед скачиванием.','The actual new PDF is displayed. Check placement before downloading.')+'</p><div class="doc-overlay-preview"><canvas width="0" height="0" data-doc-preview-canvas role="img" aria-label="'+t('Предпросмотр страницы результата','Preview of the result page')+'"></canvas></div><div class="documents-actions" data-doc-results></div></section>'+
 '<div class="doc-offline"><button type="button" class="btn btn--secondary" data-doc-offline>'+t('Подготовить офлайн','Prepare offline')+'</button><p class="u-note">'+t('Загружает только компоненты обработки. Документы и подписи не кешируются.','Downloads processing components only. Documents and signatures are not cached.')+'</p><p data-doc-offline-status role="status"></p></div></div>';
 const get=<T extends HTMLElement=HTMLElement>(key:string)=>root.querySelector<T>('[data-doc-'+key+']')!;
 const input=get<HTMLInputElement>('input'),start=get<HTMLButtonElement>('run'),cancel=get<HTMLButtonElement>('cancel'),clear=get<HTMLButtonElement>('clear'),offline=get<HTMLButtonElement>('offline'),options=get<HTMLFieldSetElement>('options'),ack=get<HTMLInputElement>('ack');
 const status=get('status'),issue=get('error'),progress=get<HTMLProgressElement>('progress'),preview=get<HTMLCanvasElement>('preview-canvas'),previewPage=get<HTMLSelectElement>('preview-page'),drawingCanvas=signature?get<HTMLCanvasElement>('drawing'):undefined;
 const num=(key:string)=>get<HTMLInputElement>(key).valueAsNumber;
 const mode=()=>number?'text':get<HTMLSelectElement>('mode').value;
 const pages=()=>overlaySelection(get<HTMLInputElement>('ranges').value,count,number&&get<HTMLInputElement>('skip').checked);
 function resetResults(){value=undefined;artifacts.clear();preview.width=0;preview.height=0;get('results').replaceChildren();get('output').hidden=true;}
 function erase(){drawingCanvas?.getContext('2d')?.clearRect(0,0,drawingCanvas.width,drawingCanvas.height);}
 function resetFile(){
  file=undefined;uploaded=undefined;count=0;ack.checked=false;get<HTMLInputElement>('ranges').value='';erase();resetResults();get('file-name').textContent='';
  if(!number){get<HTMLInputElement>('image').value='';get('image-name').textContent='';}
 }
 function sync(){
  const m=mode();let valid=false;
  get('queue').hidden=!file;get('settings').hidden=!file;
  if(file){try{const p=pages();valid=true;get('selection').textContent=t('Выбрано страниц: ','Selected pages: ')+p.length+' / '+count;get('ranges').removeAttribute('aria-invalid');}
   catch{get('selection').textContent=documentErrors[lang]['invalid-range'];get('ranges').setAttribute('aria-invalid','true');}}
  if(!number){get('image-panel').hidden=m!=='image';get('image-size').hidden=m==='text';}
  if(watermark){get('text-panel').hidden=m!=='text';get('type-size').hidden=m!=='text';}
  if(signature)get('draw-panel').hidden=m!=='draw';
  options.disabled=busy;input.disabled=busy;start.disabled=busy||!file||!valid||!ack.checked;cancel.disabled=!busy;clear.disabled=busy||!file;offline.disabled=busy||!('serviceWorker' in navigator);previewPage.disabled=busy;
  root.querySelector('.doc-file-picker')?.classList.toggle('is-disabled',busy);
 }
 const update=(p:DocumentProgress)=>updateDocumentProgress(p,lang,status,progress);
 async function task(fn:(signal:AbortSignal)=>Promise<void>){
  if(busy||disposed)return;busy=true;const c=new AbortController();current=c;issue.textContent='';sync();
  const timer=setTimeout(()=>c.abort(new DocumentError('timeout')),documentLimits.timeoutMs);
  try{await fn(c.signal);c.signal.throwIfAborted();}
  catch(e){if(!disposed){issue.textContent=documentErrors[lang][documentError(c.signal.aborted?c.signal.reason:e)];status.textContent='';}}
  finally{clearTimeout(timer);if(current===c)current=undefined;busy=false;if(!disposed){progress.hidden=true;sync();}}
 }
 async function add(picked:File[]){
  if(!picked.length)return;
  await task(async signal=>{
   resetFile();sync();beginDocumentCheck(lang,status,progress);if(picked.length!==1||picked[0].size>overlayLimits.inputBytes)throw new DocumentError('input-limit');
   await validatePdfInputs(picked);
   const meta=await dispatcher.run({id:String(++sequence),operation:'pdf-info',files:picked,options:{}},signal,p=>updateDocumentProgress(p,lang,status,progress,true));
   if(!meta.pageCount||!meta.documents?.[0]?.pages.length)throw new DocumentError('verification-failed');
   signal.throwIfAborted();file=picked[0];count=meta.pageCount;get('file-name').textContent=file.name+' · '+formatSize(file.size,lang)+' · '+count+' '+t('стр.','pages');status.textContent=t('Готово к настройке','Ready to configure');
  });
 }
 async function renderPreview(artifact:Blob,index:number,signal:AbortSignal){
  preview.width=0;preview.height=0;
  const session=await openLocalPdf(new File([artifact],'preview.pdf',{type:'application/pdf'}),undefined,signal);
  try{
   const page=await awaitPdf(session.pdf.getPage(index),signal);
   let render:{promise:Promise<unknown>;cancel():void}|undefined;
   const abort=()=>render?.cancel();signal.addEventListener('abort',abort,{once:true});
   try{
    const full=page.getViewport({scale:1});
    if(!Number.isFinite(full.width)||!Number.isFinite(full.height)||full.width<=0||full.height<=0)throw new DocumentError('invalid-pdf');
    const vp=page.getViewport({scale:Math.min(850/full.width,1050/full.height,2)});
    preview.width=Math.max(1,Math.ceil(vp.width));preview.height=Math.max(1,Math.ceil(vp.height));
    const ctx=preview.getContext('2d');if(!ctx)throw new DocumentError('worker-error');
    signal.throwIfAborted();render=page.render({canvas:preview,canvasContext:ctx,viewport:vp,background:'#ffffff'});await awaitPdf(render.promise,signal);signal.throwIfAborted();
   }finally{signal.removeEventListener('abort',abort);if(signal.aborted){preview.width=0;preview.height=0;}page.cleanup();}
  }finally{await session.close();}
 }
 input.addEventListener('change',()=>{const picked=Array.from(input.files??[]);input.value='';void add(picked);},listen);bindDrop(get('drop'),picked=>void add(picked));
 options.addEventListener('input',()=>{if(!busy){resetResults();issue.textContent='';sync();}},listen);
 if(!number){
  const imageInput=get<HTMLInputElement>('image');
  imageInput.addEventListener('change',()=>{uploaded=imageInput.files?.[0];imageInput.value='';get('image-name').textContent=uploaded?.name??'';resetResults();sync();},listen);
  get('mode').addEventListener('change',()=>{resetResults();sync();},listen);
 }
 get('position').addEventListener('change',()=>{
  const selected=get<HTMLSelectElement>('position').value;
  if(selected!=='custom'){const [x,y]=selected.split(',');get<HTMLInputElement>('x').value=x;get<HTMLInputElement>('y').value=y;}
  resetResults();sync();
 },listen);
 for(const key of ['x','y'])get(key).addEventListener('input',()=>{
  const position=num('x')+','+num('y');get<HTMLSelectElement>('position').value=positions.some(([x,y])=>position===x+','+y)?position:'custom';
 },listen);
 if(drawingCanvas){
  const ctx=drawingCanvas.getContext('2d');let pointer:number|undefined,last:{x:number;y:number}|undefined;
  const coords=(e:PointerEvent)=>{const rect=drawingCanvas.getBoundingClientRect();return {x:(e.clientX-rect.left)*drawingCanvas.width/rect.width,y:(e.clientY-rect.top)*drawingCanvas.height/rect.height};};
  drawingCanvas.addEventListener('pointerdown',e=>{
   if(busy||!ctx||pointer!==undefined||e.button!==0)return;e.preventDefault();pointer=e.pointerId;drawingCanvas.setPointerCapture(pointer);last=coords(e);
   ctx.fillStyle='#111111';ctx.beginPath();ctx.arc(last.x,last.y,2.4,0,2*Math.PI);ctx.fill();resetResults();issue.textContent='';
  },listen);
  drawingCanvas.addEventListener('pointermove',e=>{
   if(busy||!ctx||e.pointerId!==pointer||!last)return;
   const next=coords(e);ctx.strokeStyle='#111111';ctx.lineWidth=4.8;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(next.x,next.y);ctx.stroke();last=next;
  },listen);
  const end=(e:PointerEvent)=>{if(e.pointerId===pointer){pointer=undefined;last=undefined;if(drawingCanvas.hasPointerCapture(e.pointerId))drawingCanvas.releasePointerCapture(e.pointerId);}};
  drawingCanvas.addEventListener('pointerup',end,listen);drawingCanvas.addEventListener('pointercancel',end,listen);drawingCanvas.addEventListener('lostpointercapture',end,listen);
  get('erase').addEventListener('click',()=>{erase();resetResults();},listen);
 }
 start.addEventListener('click',()=>{if(start.disabled||!file)return;const source=file;void task(async signal=>{
  resetResults();const chosen=pages(),stamps:OverlayStamp[]=[],marks:{page:number;stamp:number}[]=[];
  update({stage:'read',completed:0,total:null});
  if(number){
   const size=num('font-size');if(size<8||size>72||!Number.isFinite(size))throw new DocumentError('overlay-invalid');
   for(const label of numberLabels(chosen,num('start'),get<HTMLSelectElement>('format').value as NumberFormat,lang)){
    signal.throwIfAborted();marks.push({page:label.page,stamp:stamps.length});stamps.push(await makeTextStamp(label.text,size,get<HTMLInputElement>('color').value,signal));
    if(stamps.reduce((sum,s)=>sum+s.image.size,0)>overlayLimits.stampBytes)throw new DocumentError('input-limit');
   }
  }else{
   const m=mode();
   if(m==='text')stamps.push(await makeTextStamp(get<HTMLInputElement>('text').value,num('font-size'),get<HTMLInputElement>('color').value,signal));
   else if(m==='image'){if(!uploaded)throw new DocumentError('overlay-image');stamps.push(await makeImageStamp(uploaded,num('width'),signal));}
   else if(m==='draw'&&drawingCanvas)stamps.push(await makeDrawingStamp(drawingCanvas,num('width'),signal));
   else throw new DocumentError('overlay-invalid');
   for(const page of chosen)marks.push({page,stamp:0});
  }
  const opts:OverlayOptions={pages:marks,stamps,opacity:watermark?num('opacity')/100:1,angle:watermark?num('angle'):0,x:num('x'),y:num('y'),acknowledge:ack.checked};
  const result=await dispatcher.run({id:String(++sequence),operation,files:[source],options:opts},signal,update);
  if(result.artifacts.length!==1||result.pageCount!==count)throw new DocumentError('verification-failed');
  update({stage:'verify',completed:0,total:null});
  // The preview is generated from the actual output, not a CSS approximation.
  await renderPreview(result.artifacts[0].blob,chosen[0],signal);signal.throwIfAborted();if(disposed)return;
  previewPage.replaceChildren(...Array.from({length:count},(_,i)=>{const o=document.createElement('option');o.value=String(i+1);o.textContent=t('Страница ','Page ')+(i+1);return o;}));previewPage.value=String(chosen[0]);
  value=result;get('output').hidden=false;renderDocumentResults(result,lang,get('results'),artifacts,()=>{issue.textContent=documentErrors[lang].failed;});status.textContent=t('Готово. Проверьте предпросмотр.','Done. Check the preview.');
 });},listen);
 previewPage.addEventListener('change',()=>{if(!value)return;const artifact=value.artifacts[0].blob,index=Number(previewPage.value);void task(async signal=>{await renderPreview(artifact,index,signal);status.textContent=t('Предпросмотр готов','Preview ready');});},listen);
 cancel.addEventListener('click',()=>{current?.abort(new DocumentError('cancelled'));dispatcher.cancel();},listen);
 clear.addEventListener('click',()=>{if(!busy){resetFile();status.textContent='';issue.textContent='';sync();input.focus();}},listen);
 offline.addEventListener('click',()=>void task(async signal=>{await prepareDocumentOffline(true,signal,(done,total)=>update({stage:'engine',completed:done,total}));get('offline-status').textContent=t('Компоненты сохранены для офлайн-работы.','Components cached for offline use.');}),listen);
 const dispose=()=>{if(disposed)return;disposed=true;current?.abort(new DocumentError('cancelled'));lifetime.abort();dispatcher.dispose();artifacts.dispose();resetFile();if(drawingCanvas){drawingCanvas.width=0;drawingCanvas.height=0;}root.replaceChildren();};
 addEventListener('pagehide',dispose,{once:true});addEventListener('pageshow',e=>{if(e.persisted&&disposed)location.reload();});sync();return {add,dispose,isBusy:()=>busy};
}
