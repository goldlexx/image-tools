import { DocumentError } from './contracts.ts';
// Only approved release resources; no user-controlled URL or payload. Fetch sequentially.
export async function prepareDocumentOffline(rotate:boolean,signal:AbortSignal,onProgress:(done:number,total:number)=>void, qpdf=true) {
  if(!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) throw new DocumentError('engine-unavailable');
  const base=import.meta.env.BASE_URL;
  const response=await fetch(base+'pdf-engine-manifest.json',{signal});
  if(!response.ok)throw new DocumentError('engine-unavailable');
  const files:unknown=await response.json();
  if(!Array.isArray(files)||files.some(f=>typeof f!=='string'||! /^(engine|pdfjs)\/[a-zA-Z0-9._/-]+$/.test(f)||f.includes('..')))throw new DocumentError('engine-unavailable');
  const targets=(files as string[]).filter(f=>qpdf&&f.startsWith('engine/')&&!f.startsWith('engine/notices/')||rotate&&f.startsWith('pdfjs/'));
  if((qpdf&&(!targets.includes('engine/qpdf.wasm')||!targets.includes('engine/qpdf.mjs')))||(rotate&&!targets.includes('pdfjs/build/pdf.worker.mjs')))throw new DocumentError('engine-unavailable');
  for(let i=0;i<targets.length;i++){
    signal.throwIfAborted();const path=base+'pdf-engines/'+targets[i];const res=await fetch(path,{signal});if(!res.ok||res.redirected)throw new DocumentError('engine-unavailable');
    // Consume no more than one asset at a time. SW caches the verified allowlisted response.
    await res.body?.cancel();onProgress(i+1,targets.length);
  }
  // Verify cache presence rather than claiming success for an uncontrolled HTTP cache.
  const cached=new Set<string>();for(const key of await caches.keys())if(key.startsWith('image-tools-static-'+base+'-pdf-'))for(const req of await(await caches.open(key)).keys())cached.add(new URL(req.url).pathname);
  if(targets.some(f=>!cached.has(base+'pdf-engines/'+f)))throw new DocumentError('engine-unavailable');
}
