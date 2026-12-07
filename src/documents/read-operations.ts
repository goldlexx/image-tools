import { DocumentError, documentLimits, safeArtifactName, type DocumentProgress, type DocumentResult, type PdfInputInfo, type DocumentOptionsMap } from './contracts.ts';
import { awaitPdf,openLocalPdf } from './engines.ts';
import { selectedPages } from './page-selection.ts';
import { combinePageText, layoutText, rasterDimensions, readLimits } from './read-layout.ts';
import { readHeader } from '../core/headers.ts';
import type { Lang } from '../i18n.ts';
type Session=Awaited<ReturnType<typeof openLocalPdf>>;
type Page=Awaited<ReturnType<Session['pdf']['getPage']>>;
export type ReadOptions=({operation:'pdf-to-images'} & DocumentOptionsMap['pdf-to-images'])|({operation:'pdf-text';lang:Lang} & DocumentOptionsMap['pdf-text']);
function viewportInfo(page:Page){
 const full=page.getViewport({scale:1});
 if(!Number.isFinite(full.width)||!Number.isFinite(full.height)||full.width<=0||full.height<=0)throw new DocumentError('invalid-pdf');
 return full;
}
export async function inspectReadablePdf(file:File,signal:AbortSignal,progress:(p:DocumentProgress)=>void):Promise<PdfInputInfo>{
 progress({stage:'engine',completed:0,total:null});
 const session=await openLocalPdf(file,undefined,signal);
 try{
  const pages=[];
  for(let i=1;i<=session.pdf.numPages;i++){
   signal.throwIfAborted();const page=await awaitPdf<Page>(session.pdf.getPage(i),signal);
   try{const viewport=viewportInfo(page);const rotation=((page.rotate%360)+360)%360;pages.push({rotation,width:rotation%180?viewport.height:viewport.width,height:rotation%180?viewport.width:viewport.height});}
   finally{page.cleanup();}
   progress({stage:'read',completed:i,total:session.pdf.numPages});
  }
  return {pages};
 }finally{await session.close();}
}
// Browser Canvas is only the renderer/encoder. PDF parsing and text extraction run in PDF.js's
// real dedicated Worker (enforced by openLocalPdf). A single canvas is allocated per page.
async function renderBlob(page:Page,scale:number,format:'image/jpeg'|'image/png',quality:number,signal:AbortSignal,width:number,height:number):Promise<Blob>{
 const viewport=page.getViewport({scale});
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 let task:{promise:Promise<unknown>;cancel():void}|undefined;
 const cancel=()=>task?.cancel();signal.addEventListener('abort',cancel,{once:true});
 try{
  signal.throwIfAborted();const context=canvas.getContext('2d',{alpha:format==='image/png'});if(!context)throw new DocumentError('worker-error');
  if(format==='image/jpeg'){context.fillStyle='#fff';context.fillRect(0,0,width,height);}
  // PDF.js treats null/transparent background explicitly; do not rely on its default white fill.
  task=page.render({canvas,canvasContext:context,viewport,background:format==='image/jpeg'?'#ffffff':'rgba(0,0,0,0)'});
  await awaitPdf(task!.promise,signal);signal.throwIfAborted();
  const blob=await awaitPdf(new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new DocumentError('failed')),format,quality)),signal);
  signal.throwIfAborted();if(blob.type!==format||!blob.size)throw new DocumentError('verification-failed');
  const header=await awaitPdf(readHeader(blob,format),signal);if(header.width!==width||header.height!==height)throw new DocumentError('verification-failed');
  return blob;
 }finally{signal.removeEventListener('abort',cancel);canvas.width=0;canvas.height=0;}
}
export async function renderLazyThumbnail(session:Session,index:number,signal:AbortSignal){
 signal.throwIfAborted();const page=await awaitPdf<Page>(session.pdf.getPage(index),signal);
 try{const v=viewportInfo(page);const scale=Math.min(180/v.width,180/v.height,1);const w=Math.max(1,Math.ceil(v.width*scale)),h=Math.max(1,Math.ceil(v.height*scale));return await renderBlob(page,scale,'image/png',1,signal,w,h);}
 finally{page.cleanup();}
}
export async function executeReadPdf(file:File,options:ReadOptions,signal:AbortSignal,progress:(p:DocumentProgress)=>void):Promise<DocumentResult>{
 if(options.operation!=='pdf-to-images'&&options.operation!=='pdf-text')throw new DocumentError('unsupported');
 if(options.operation==='pdf-to-images'&&(!['image/jpeg','image/png'].includes(options.format)||!Number.isFinite(options.quality)||options.quality<.15||options.quality>1))throw new DocumentError('invalid-range');
 if(options.operation==='pdf-text'&&typeof options.separatePages!=='boolean')throw new DocumentError('invalid-range');
 progress({stage:'engine',completed:0,total:null});const session=await openLocalPdf(file,undefined,signal);
 try{
  const pages=selectedPages(options.pages,session.pdf.numPages),stem=safeArtifactName(file.name.replace(/\.pdf$/i,'')).slice(0,120);
  const artifacts:DocumentResult['artifacts'][number][]=[];
  if(options.operation==='pdf-to-images'){
   // Preflight every selected page before exporting; no partially successful output if any page exceeds limits.
   const sizes=[];
   for(const n of pages){signal.throwIfAborted();const page=await awaitPdf<Page>(session.pdf.getPage(n),signal);try{const v=viewportInfo(page);sizes.push(rasterDimensions(v.width,v.height,options.dpi));}finally{page.cleanup();}}
   let bytes=0;
   for(let i=0;i<pages.length;i++){
    signal.throwIfAborted();progress({stage:'process',completed:i,total:pages.length});const page=await awaitPdf<Page>(session.pdf.getPage(pages[i]),signal);
    try{const {width,height}=sizes[i];const blob=await renderBlob(page,options.dpi/72,options.format,options.quality,signal,width,height);
     bytes+=blob.size;if(bytes>documentLimits.resultBytes)throw new DocumentError('result-limit');
     artifacts.push({name:`${stem}-page-${pages[i]}.${options.format==='image/jpeg'?'jpg':'png'}`,blob,width,height});}
    finally{page.cleanup();}
   }
   progress({stage:'export',completed:pages.length,total:pages.length});return {artifacts,pageCount:pages.length};
  }
  const extracted:{page:number;text:string}[]=[];let bytes=0;
  for(let i=0;i<pages.length;i++){
   signal.throwIfAborted();progress({stage:'process',completed:i,total:pages.length});const page=await awaitPdf<Page>(session.pdf.getPage(pages[i]),signal);
   try{const content=await awaitPdf<{items:readonly unknown[]}>(page.getTextContent(),signal);signal.throwIfAborted();const text=layoutText(content.items);bytes+=new Blob([text]).size;if(bytes>readLimits.textBytes)throw new DocumentError('result-limit');extracted.push({page:pages[i],text});}
   finally{page.cleanup();}
  }
  const combined=combinePageText(extracted,options.separatePages,options.lang);
  progress({stage:'export',completed:pages.length,total:pages.length});
  return {artifacts:[{name:`${stem}.txt`,blob:combined.blob}],text:combined.text,emptyPages:combined.emptyPages,pageCount:pages.length};
 }finally{await session.close();}
}
