import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const code=await readFile(new URL('../scripts/sw.template.js',import.meta.url),'utf8');
for(const base of ['/','/image-tools/']){
  const origin='https://tools.goldlexx.ru', version='d1-test', handlers={}, store=new Map(), requested=[];
  const normalize=r=>typeof r==='string'?new URL(r,origin).href:r.url;
  const makeCache=()=>{const items=new Map();return {items,addAll:async rs=>{for(const r of rs){requested.push(normalize(r));items.set(normalize(r),new Response('static'));}},match:async r=>items.get(normalize(r)),put:async(r,v)=>{items.set(normalize(r),v);}};};
  const caches={open:async k=>{if(!store.has(k))store.set(k,makeCache());return store.get(k);},keys:async()=>[...store.keys()],delete:async k=>store.delete(k)};
  const shell=[base,base+'documents/',base+'en/documents/'];const photo=[base+'assets/photo.js'];const lazy=[base+'pdf-engines/engine/qpdf.wasm'];
  const globals={caches,URL,Request:class {constructor(path,options){this.url=normalize(path);this.options=options;}},Response,fetch:async r=>{requested.push(normalize(r));return new Response('asset');},self:{registration:{scope:origin+base},location:{origin},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(type,fn)=>handlers[type]=fn}};
  vm.runInNewContext(`const version=${JSON.stringify(version)};const shellPrecache=${JSON.stringify(shell)};const photoPrecache=${JSON.stringify(photo)};const pdfLazy=${JSON.stringify(lazy)};\n`+code,globals);
  let pending;handlers.install({waitUntil:p=>{pending=p;}});await pending;assert.deepEqual(requested.sort(),[...shell,...photo].map(p=>origin+p).sort());
  const fetchEvent=(url,method='GET',mode='cors')=>{let response;handlers.fetch({request:{url,method,mode},respondWith:p=>{response=p;}});return response;};
  assert.equal(fetchEvent('https://external.invalid/file'),undefined);assert.equal(fetchEvent(origin+base+'upload','POST'),undefined);assert.equal(fetchEvent(origin+lazy[0]+'?file=secret'),undefined);assert.equal(fetchEvent(origin+base+'user.pdf'),undefined);
  const before=requested.length;assert.equal(await (await fetchEvent(origin+lazy[0])).text(),'asset');assert.equal(requested.length,before+1);
  assert.equal(await (await fetchEvent(origin+lazy[0])).text(),'asset');assert.equal(requested.length,before+1);
  const prefix='image-tools-static-'+base+'-';await caches.open(prefix+'old');await caches.open('unrelated');handlers.activate({waitUntil:p=>{pending=p;}});await pending;assert.ok(!store.has(prefix+'old'));assert.ok(store.has('unrelated'));assert.ok(store.has(prefix+'pdf-'+version));
  console.log('PASS SW handler simulation',base,'install/cache/allowlist/activation; browser not tested');
}
