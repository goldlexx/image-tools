import { DocumentError, documentLimits, type PdfPageInfo } from './contracts.ts';
import { awaitPdf,openLocalPdf } from './engines.ts';
// PDF.js retains a single real parser Worker per preview session. One tiny canvas at a time.
export async function renderPageThumbnails(file:File, pages:readonly PdfPageInfo[], signal:AbortSignal, onPage:(index:number,blob:Blob)=>void) {
  const session=await openLocalPdf(file,undefined,signal);
  let retained=0;
  try {
    if(session.pdf.numPages!==pages.length) throw new DocumentError('verification-failed');
    for(let i=0;i<pages.length;i++) {
      signal.throwIfAborted();
      const page=await awaitPdf<Awaited<ReturnType<typeof session.pdf.getPage>>>(session.pdf.getPage(i+1),signal);
      if(((page.rotate%360)+360)%360!==pages[i].rotation) throw new DocumentError('verification-failed');
      const full=page.getViewport({scale:1});
      if(!Number.isFinite(full.width)||!Number.isFinite(full.height)||full.width<=0||full.height<=0) throw new DocumentError('invalid-pdf');
      const viewport=page.getViewport({scale:Math.min(180/full.width,180/full.height)});
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
      const context=canvas.getContext('2d'); if(!context) throw new DocumentError('worker-error');
      let render: {promise:Promise<unknown>;cancel():void}|undefined;
      const abort=()=>render?.cancel();
      signal.addEventListener('abort',abort,{once:true});
      try {
        signal.throwIfAborted();
        render=page.render({canvas,canvasContext:context,viewport}); await awaitPdf(render!.promise,signal);
        signal.throwIfAborted();
        const blob=await awaitPdf(new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new DocumentError('failed')),'image/png')),signal);
        signal.throwIfAborted();retained+=blob.size;
        if(retained>Math.min(documentLimits.resultBytes,16*1024*1024)) throw new DocumentError('result-limit');
        onPage(i,blob);
      } finally { signal.removeEventListener('abort',abort);canvas.width=0;canvas.height=0;page.cleanup(); }
    }
  } catch(e) { if(signal.aborted) throw new DocumentError('cancelled'); if(e instanceof DocumentError)throw e;throw new DocumentError('invalid-pdf'); }
  finally { await session.close(); }
}
