import {toggleTheme} from './theme.mjs';
import {swUpdateProbe} from './sw-update.mjs';
// Run after standard production build; all browsers use the accepted local engines.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import axe from 'axe-core';
import {base} from '../scripts/base.mjs';
import {ensureDirectionDist} from './direction-dist.mjs';
import {activeDocumentIds,extendedDocumentIds,plannedDocumentTools,documentToolPath} from '../src/documents/registry.ts';
import {approvedPdfAssets,sha256} from '../scripts/pdf-assets.mjs';
const out=resolve(process.env.D3_BROWSER_RESULTS??'qa-results/d3-browser');await mkdir(out,{recursive:true});
const dist=ensureDirectionDist('documents',base),fixture=name=>resolve('qa/fixtures',name),checks=[],requests=[],serverRequests=[],external=[],versions={};let release=1,phase="setup";
const updates=swUpdateProbe(base,"d3");
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.bcmap':'application/octet-stream'};
const server=createServer(async(req,res)=>{serverRequests.push({phase,method:req.method,url:req.url,body:!!req.headers['content-length']});try{const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();if(updates.respond(url,res))return;const target=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));if(!target.startsWith(dist+sep))return res.writeHead(404).end();let data=await readFile(target);if(path===base+"sw.js")data=updates.decorate(data,release);res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-QA-Release':String(release)}).end(data);}catch{res.writeHead(404).end();}});
const proxy=createServer((req,res)=>{external.push([req.method,req.url]);res.writeHead(502).end();});proxy.on('connect',(req,socket)=>{external.push(['CONNECT',req.url]);socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await Promise.all([new Promise(r=>server.listen(0,'127.0.0.1',r)),new Promise(r=>proxy.listen(0,'127.0.0.1',r))]);
const port=server.address().port,origin='http://127.0.0.1:'+port,root=origin+base,route=(id,lang='en')=>origin+base.slice(0,-1)+documentToolPath(id,lang);
const proxyOptions={server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1'};
const local=u=>u.startsWith(origin+'/')||u.startsWith('blob:'+origin+'/')||u.startsWith('data:');
const sel=(page,key)=>page.locator(`[data-doc-${key}]`);
// Use a real native keyboard activation for checkbox transitions during dynamic
// page-grid updates. A mouse click can race layout/scroll changes from rebuilt
// cards and asynchronously arriving thumbnails. Never force DOM checked state,
// retry a lost event, or accept an already-checked control as a transition.
async function setCheckbox(control,checked,interaction='keyboard'){
 await control.waitFor({state:'visible'});
 assert(await control.isEnabled(),'Checkbox must be enabled');
 assert.equal(await control.getAttribute('type'),'checkbox');
 assert.equal(await control.isChecked(),!checked,'Unexpected checkbox state before transition');
 if(interaction==='pointer'){
  // Retain a mouse test on the fully populated, stable thumbnail grid.
  await control.click();
 }else{
  await control.focus();
  assert(await control.evaluate(el=>document.activeElement===el),'Checkbox must have keyboard focus');
  await control.press('Space');
 }
 assert.equal(await control.isChecked(),checked,'Checkbox did not change via '+interaction);
}
const pageChecks=page=>sel(page,'pages').locator('input[type="checkbox"][data-page]');
async function assertSelection(page,expected){
 const state=await pageChecks(page).evaluateAll(nodes=>({
  count:nodes.length,checked:nodes.filter(n=>n.checked).map(n=>Number(n.dataset.page)),
  cards:nodes.filter(n=>n.closest('.doc-page').classList.contains('is-selected')).map(n=>Number(n.dataset.page))
 }));
 assert.deepEqual(state.checked,expected);
 assert.deepEqual(state.cards,expected,'Selected cards must match checkbox state');
 assert.match(await sel(page,'selection').innerText(),new RegExp('^Selected: '+expected.length+' of '+state.count+'(?:$| · )'));
}
const swOnly=process.env.D3_SW_ONLY==='1';
const swCases=['offline PDF.js-only preparation, cache no PDF, same-pack update while job','100 full-resolution PNG pages and deferred SW activation during live rendering'];
async function record(browser,name,fn){
 if(process.env.D3_CASE&&!name.includes(process.env.D3_CASE))return;
 if(swOnly&&!swCases.includes(name)&&name!=='private network and storage'&&name!=='deny proxy observed no external requests')return;
 phase=name;
 try{const evidence=await fn();checks.push({browser,name,status:'PASS',evidence});console.log('PASS',browser,name);}
 catch(e){const error=String(e.stack??e);checks.push({browser,name,status:'FAIL',error});console.error('FAIL',browser,name,error);}
}
async function open(page,id,lang='en'){
 const clear=sel(page,'clear');
 if(await clear.count()&&await clear.isEnabled()){
  // End the previous independent scenario before replacing its browsing context.
  await clear.press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-doc-clear]').disabled&&window.d3Workers.every(worker=>worker.terminated));
 }
 assert.equal((await page.goto(route(id,lang),{waitUntil:'domcontentloaded'})).status(),200);await sel(page,'input').waitFor({state:'attached'});assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.evaluate(()=>typeof window.ym),'undefined');assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);}
async function pick(page,file,count){await sel(page,'input').setInputFiles(fixture(file));await page.waitForFunction(count=>document.querySelectorAll('[data-doc-pages] .doc-page').length===count&&document.querySelector('[data-doc-cancel]').disabled,count,{timeout:50000});assert.equal(await sel(page,'error').innerText(),'');}
async function run(page,count){await sel(page,'run').click();await waitForResult(page,count);}
async function waitForResult(page,count){await page.waitForFunction(count=>document.querySelectorAll('[data-doc-results] .doc-result').length===count&&document.querySelector('[data-doc-cancel]').disabled,count,{timeout:50000});assert.equal(await sel(page,'error').innerText(),'');}
async function error(page,message){await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent.length>0&&document.querySelector('[data-doc-cancel]').disabled,null,{timeout:50000});assert.match(await sel(page,'error').innerText(),message);assert.equal(await sel(page,'results').locator('button').count(),0);}
async function download(page,button){const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);assert.equal(await d.failure(),null);return {name:d.suggestedFilename(),bytes:await readFile(await d.path())};}
const result=(page,i)=>sel(page,'results').locator('.doc-result').nth(i);
async function pdfInfo(page,bytes){return page.evaluate(async({data,base})=>{const dir=new URL(base+'pdf-engines/pdfjs/',location.origin),pdfjs=await import(new URL('build/pdf.mjs',dir).href);pdfjs.GlobalWorkerOptions.workerSrc=new URL('build/pdf.worker.mjs',dir).href;const worker=new pdfjs.PDFWorker();let task;try{await worker.promise;if(!(worker.port instanceof Worker))throw Error('not real worker');task=pdfjs.getDocument({data:new Uint8Array(data),worker,isEvalSupported:false,enableXfa:false,useSystemFonts:false,stopAtErrors:true,cMapUrl:new URL('cmaps/',dir).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',dir).href,wasmUrl:new URL('wasm/',dir).href,iccUrl:new URL('iccs/',dir).href});const doc=await task.promise,pages=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),viewport=p.getViewport({scale:.35,rotation:0}),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 try{const ctx=canvas.getContext('2d',{willReadFrequently:true});await p.render({canvas,canvasContext:ctx,viewport}).promise;
 const pixels=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',ctx.getImageData(0,0,canvas.width,canvas.height).data)));
 pages.push({pixels,rotation:p.rotate,view:p.view,userUnit:p.userUnit,text:(await p.getTextContent()).items.filter(x=>'str'in x).map(x=>x.str).join(' ')});}finally{canvas.width=0;canvas.height=0;p.cleanup();}}return pages;}finally{try{await task?.destroy();}finally{worker.destroy();}}},{data:Array.from(bytes),base});}
async function imageInfo(page,bytes,type){return page.evaluate(async({data,type})=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(data)],{type})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const {width,height}=canvas,pixels=ctx.getImageData(0,0,width,height).data;let nonwhite=0,partialAlpha=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]&&Math.min(pixels[i],pixels[i+1],pixels[i+2])<200)nonwhite++;if(pixels[i+3]>0&&pixels[i+3]<255)partialAlpha++;}const corner=[...pixels.slice(0,4)];canvas.width=0;canvas.height=0;return {width,height,corner,nonwhite,partialAlpha};},{data:Array.from(bytes),type});}
function zipEntries(buffer){let offset=0;const items=[];while(offset+30<=buffer.length&&buffer.readUInt32LE(offset)===0x04034b50){assert.equal(buffer.readUInt16LE(offset+8),0);const size=buffer.readUInt32LE(offset+18),n=buffer.readUInt16LE(offset+26),extra=buffer.readUInt16LE(offset+28),start=offset+30+n+extra;const bytes=buffer.subarray(start,start+size);let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}assert.equal((crc^0xffffffff)>>>0,buffer.readUInt32LE(offset+14));items.push({name:buffer.subarray(offset+30,offset+30+n).toString('utf8'),bytes});offset=start+size;}assert.equal(buffer.readUInt32LE(offset),0x02014b50);return items;}
try{
 await record('static','28 documents sitemap URLs, thirteen active tools and approved pack',async()=>{const sitemap=await(await fetch(root+'sitemap.xml')).text();assert.equal((sitemap.match(/<loc>/g)??[]).length,28);for(const lang of ['ru','en']){for(const id of activeDocumentIds){const r=await fetch(route(id,lang));assert.equal(r.status,200);const h=await r.text();assert(h.includes('Content-Security-Policy'));assert(h.includes(`data-document-tool="${id}"`));assert(sitemap.includes(documentToolPath(id,lang)));}for(const t of plannedDocumentTools){assert.equal((await fetch(route(t.id,lang))).status,404);assert(!sitemap.includes(documentToolPath(t.id,lang)));}}for(const [f,h] of Object.entries(approvedPdfAssets))assert.equal(sha256(await readFile(resolve(dist,'pdf-engines',f))),h);});
 for(const [name,type] of Object.entries({chromium,firefox,webkit})){
  if(process.env.D3_BROWSER&&name!==process.env.D3_BROWSER)continue;
  let browser,ctx;release=1;try{
   browser=await type.launch({proxy:proxyOptions});versions[name]=browser.version();
   const pageErrors=[],privacyEvents=[];
   async function newContext(){
    const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:900},colorScheme:'light'});
    context.setDefaultTimeout(25000);
    context.on('request',r=>requests.push({browser:name,phase,url:r.url(),method:r.method(),post:r.postData()!==null}));
    await context.addInitScript(()=>{window.d3Workers=[];window.d3Urls=new Map();window.d3Canvases=new Set();
    const toBlob=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(...args){
     window.d3Canvases.add(this);
     if(window.d3ObserveCanvas?.(this)){
      // Real native encoding; delay only the first callback to ensure the
      // update installs while the real job remains active.
      const [callback,...rest]=args;
      return toBlob.call(this,blob=>{
       window.d3Encoded=blob?{type:blob.type,size:blob.size}:null;
       window.d3ReleasePng=()=>{window.d3ReleasePng=undefined;callback(blob);};
      },...rest);
     }
     return toBlob.apply(this,args);
    };window.d3Writes=[];window.d3Csp=[];window.d3Held=[];window.d3Hold=false;const Native=Worker;window.Worker=class extends Native{constructor(url,opts){super(url,opts);this.record={url:String(url),terminated:false};window.d3Workers.push(this.record);}postMessage(...args){if(window.d3Hold&&args[0]?.job?.operation==='pdf-organize'){window.d3HeldWorker=this.record;window.d3Held.push(()=>super.postMessage(...args));return;}return super.postMessage(...args);}terminate(){this.record.terminated=true;return super.terminate();}};const create=URL.createObjectURL,revoke=URL.revokeObjectURL;URL.createObjectURL=function(b){const u=create.call(this,b);window.d3Urls.set(u,{size:b.size,revoked:false});return u;};URL.revokeObjectURL=function(u){const r=window.d3Urls.get(u);if(r)r.revoked=true;return revoke.call(this,u);};for(const [p,k] of [[Storage.prototype,'setItem'],[IDBFactory.prototype,'open'],[Cache.prototype,'put']]){const orig=p[k];p[k]=function(...args){const record={kind:k,key:typeof args[0]==='string'?args[0]:args[0]?.url};window.d3Writes.push(record);void window.d3RecordPrivacy?.(record);return orig.apply(this,args);};}addEventListener('securitypolicyviolation',e=>{window.d3Csp.push([e.violatedDirective,e.blockedURI]);void window.d3RecordPrivacy?.({kind:'csp',key:e.violatedDirective});});});
    await context.exposeFunction('d3NextRelease',()=>{release=3;});
    await context.exposeFunction('d3RecordPrivacy',value=>privacyEvents.push(value));
    return context;
   }
   const newPage=async()=>{const p=await ctx.newPage();p.on('pageerror',e=>pageErrors.push({phase,error:String(e)}));return p;};
   ctx=await newContext();let page=await newPage();
   async function isolatedUpdate(task){
    // Close the entire previous context, not merely its visible tab. Release,
    // cache, and controller state must not leak into the next test on failure.
    // Request/error/privacy evidence stays shared across contexts.
    await ctx.close();release=1;
    ctx=await newContext();
    try{page=await newPage();return await task();}
    finally{
     await ctx.close();release=1;
     ctx=await newContext();page=await newPage();
    }
   }
   async function offline(task){
    if(name==='firefox'){
     await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
     try{await assert.rejects(fetch(root));await task();}
     finally{await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));}
    }else{
     await ctx.setOffline(true);
     try{await task();}finally{await ctx.setOffline(false);}
    }
   }
   await record(name,'empty D3 routes lazy, RU/EN theme keyboard and WCAG',async()=>{const n=requests.length;await open(page,'pdf-text');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    for(const lang of ['ru','en'])for(const id of extendedDocumentIds){await open(page,id,lang);for(const w of [320,768,1440]){await page.setViewportSize({width:w,height:900});for(const theme of ['light','dark']){if(await page.locator('html').getAttribute('data-theme')!==theme)await toggleTheme(page);assert.equal(await page.locator('html').getAttribute('data-theme'),theme);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.evaluate(axe.source);const v=await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));return(await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>[n.target,n.failureSummary])}));});assert.deepEqual(v,[],`${id} ${lang} ${w} ${theme}`);}}await page.locator('#theme-toggle').focus();await page.keyboard.press('Tab');assert(await page.locator(':focus').count());}assert(!requests.slice(n).some(r=>r.url.includes('/pdf-engines/')));});
   await record(name,'read-only tools prepare PDF.js without loading QPDF',async()=>{const before=requests.length;await open(page,'pdf-text');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});await pick(page,'d3/p0-bilingual.pdf',2);await run(page,1);const paths=await page.evaluate(async()=>{const a=[];for(const k of await caches.keys())a.push(...(await(await caches.open(k)).keys()).map(r=>new URL(r.url).pathname));return a;});assert(paths.includes(base+'pdf-engines/pdfjs/build/pdf.worker.mjs'));assert(!paths.some(x=>x.includes('/pdf-engines/engine/')));assert(!requests.slice(before).some(r=>r.url.includes('/pdf-engines/engine/')));});
   await record(name,'organize actual thumbnails, keyboard/mouse reorder, duplicate, delete, rotate and reset',async()=>{await open(page,'pdf-organize');await pick(page,'d3/mixed.pdf',3);await sel(page,'pages').locator('.doc-page').first().scrollIntoViewIfNeeded();await sel(page,'pages').locator('img').first().waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('[data-doc-pages] .doc-page')].every(c=>c.querySelector('img')?.naturalWidth>0));await assertSelection(page,[1,2,3]);await setCheckbox(pageChecks(page).first(),false,'pointer');await assertSelection(page,[2,3]);await setCheckbox(pageChecks(page).first(),true,'pointer');await assertSelection(page,[1,2,3]);await sel(page,'none').click();await assertSelection(page,[]);const drag=sel(page,'pages').locator('[data-control="drag"]').nth(2);await drag.focus();await drag.press('ArrowUp');assert.deepEqual(await sel(page,'pages').locator('.doc-page').evaluateAll(x=>x.map(n=>Number(n.dataset.source))),[1,3,2]);const source=sel(page,'pages').locator('[data-control="drag"]').nth(1),target=sel(page,'pages').locator('.doc-page').first();await source.scrollIntoViewIfNeeded();const a=await source.boundingBox(),b=await target.boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:10});await page.mouse.up();assert.deepEqual(await sel(page,'pages').locator('.doc-page').evaluateAll(x=>x.map(n=>Number(n.dataset.source))),[3,1,2]);await setCheckbox(pageChecks(page).nth(1),true);await assertSelection(page,[2]);await sel(page,'duplicate').click();await assertSelection(page,[2]);await setCheckbox(pageChecks(page).nth(1),false);await setCheckbox(pageChecks(page).nth(2),true);await assertSelection(page,[3]);await page.locator('[data-doc-turn="90"]').click();await setCheckbox(pageChecks(page).nth(2),false);await setCheckbox(pageChecks(page).nth(3),true);await assertSelection(page,[4]);await sel(page,'remove').click();await assertSelection(page,[]);
    const visible=await sel(page,'pages').locator('.doc-page').evaluateAll(cards=>cards.map(c=>[Number(c.dataset.source),c.querySelector('.doc-page-angle').textContent,c.querySelector('img')?.style.transform,c.querySelector('img')?.src]));
    assert.deepEqual(visible.map(([source,angle,transform])=>[source,angle,transform]),[[3,'0°','rotate(0deg)'],[1,'0°','rotate(0deg)'],[1,'90°','rotate(90deg)']]);
    assert(visible[1][3]?.startsWith('blob:')&&visible[1][3]===visible[2][3]);
    await sel(page,'all').click();assert(await sel(page,'remove').isDisabled());await setCheckbox(sel(page,'ack'),true);await run(page,1);const output=await download(page,result(page,0));const original=await pdfInfo(page,await readFile(fixture('d3/mixed.pdf'))),actual=await pdfInfo(page,output.bytes);assert.deepEqual(actual,[original[2],original[0],{...original[0],rotation:90}]);if(name==='chromium'){
     await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:resolve(out,'organize.png'),fullPage:true});
     await writeFile(resolve(out,'organized.pdf'),output.bytes);
    }await sel(page,'reset').click();assert.deepEqual(await sel(page,'pages').locator('.doc-page').evaluateAll(x=>x.map(n=>Number(n.dataset.source))),[1,2,3]);assert(await sel(page,'run').isDisabled());});
   if(name==='chromium')await record(name,'trusted touch pointer reorders pages',async()=>{await open(page,'pdf-organize');await pick(page,'d3/mixed.pdf',3);const source=sel(page,'pages').locator('[data-control="drag"]').nth(1),target=sel(page,'pages').locator('.doc-page').first();await source.scrollIntoViewIfNeeded();const a=await source.boundingBox(),b=await target.boundingBox(),cdp=await ctx.newCDPSession(page);try{await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});const start={x:Math.round(a.x+a.width/2),y:Math.round(a.y+a.height/2)},end={x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:Math.round(start.x+(end.x-start.x)*i/8),y:Math.round(start.y+(end.y-start.y)*i/8)}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.deepEqual(await sel(page,'pages').locator('.doc-page').evaluateAll(x=>x.map(n=>Number(n.dataset.source))),[2,1,3]);}finally{await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});await cdp.detach();}});
   await record(name,'100-page lazy preview generates only visible original pages',async()=>{await open(page,'pdf-organize');await pick(page,'d2-p1/pages.pdf',100);const first=sel(page,'pages').locator('.doc-page').first(),last=sel(page,'pages').locator('.doc-page').last();await first.scrollIntoViewIfNeeded();await first.locator('img').waitFor();assert(await sel(page,'pages').locator('img').count()<100);await last.scrollIntoViewIfNeeded();await last.locator('img').waitFor();assert(await sel(page,'pages').locator('img').count()<100);
    assert(await sel(page,'duplicate').isDisabled());assert(await sel(page,'remove').isDisabled());await sel(page,'clear').click();await page.waitForFunction(()=>window.d3Workers.every(w=>w.terminated)&&[...window.d3Urls.values()].every(u=>u.revoked));});
   await record(name,'JPG/PNG actual size, rotated CropBox, transparent alpha, white JPEG, quality, ZIP CRC',async()=>{await open(page,'pdf-to-images');await pick(page,'d3/mixed.pdf',3);await sel(page,'format').selectOption('image/png');await sel(page,'dpi').selectOption('150');await run(page,3);const files=[];for(let i=0;i<3;i++)files.push(await download(page,result(page,i)));const sizes=[];for(const f of files){assert(f.name.endsWith('.png'));sizes.push(await imageInfo(page,f.bytes,'image/png'));}assert.deepEqual(sizes.map(({width,height})=>[width,height]),[[750,500],[792,584],[417,625]]);assert.equal(sizes[0].corner[3],0);assert(sizes[0].partialAlpha>0&&sizes[0].nonwhite>0);assert(sizes[2].nonwhite>0);const zip=await download(page,sel(page,'zip'));const entries=zipEntries(zip.bytes);assert.deepEqual(entries,files);
    if(name==='chromium'){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:resolve(out,'images.png'),fullPage:true});await writeFile(resolve(out,'example.png'),files[0].bytes);}
    await sel(page,'none').click();await setCheckbox(pageChecks(page).first(),true);await sel(page,'format').selectOption('image/jpeg');await sel(page,'quality').fill('90');await sel(page,'dpi').selectOption('96');await run(page,1);const hi=await download(page,result(page,0));const decoded=await imageInfo(page,hi.bytes,'image/jpeg');assert.deepEqual([decoded.width,decoded.height],[480,320]);assert(decoded.corner.every(v=>v>=250));await sel(page,'quality').fill('15');await run(page,1);const lo=await download(page,result(page,0));assert.notDeepEqual(lo.bytes,hi.bytes);assert.deepEqual([(await imageInfo(page,lo.bytes,'image/jpeg')).width,(await imageInfo(page,lo.bytes,'image/jpeg')).height],[480,320]);if(name==='chromium')await writeFile(resolve(out,'example.jpg'),hi.bytes);return sizes;});
   await record(name,'P0 geometry and ICC/JPX decoder pixel oracle through exported PNG',async()=>{for(const f of ['p0-geometry.pdf','p0-icc.pdf','p0-jpx.pdf']){await open(page,'pdf-to-images');await pick(page,'d3/'+f,1);await sel(page,'format').selectOption('image/png');await sel(page,'dpi').selectOption('96');await run(page,1);const output=await download(page,result(page,0));const colors=await page.evaluate(async data=>{const b=await createImageBitmap(new Blob([new Uint8Array(data)],{type:'image/png'}));const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();const pixel=(x,y)=>[...ctx.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data];const res={size:[c.width,c.height],red:pixel(.2,.25),blue:pixel(.75,.75),center:pixel(.5,.5)};c.width=0;c.height=0;return res;},Array.from(output.bytes));assert.deepEqual(colors.size,[267,267]);if(f==='p0-geometry.pdf'){assert.deepEqual(colors.red,[255,0,0,255]);assert.deepEqual(colors.blue,[0,0,255,255]);assert.equal(colors.center[3],0);}else assert.deepEqual(colors.center,[32,176,224,255]);}});
   await record(name,'DPI limits, no hidden reduction, 300dpi and 200dpi',async()=>{await open(page,'pdf-to-images');await pick(page,'d3/large.pdf',1);await sel(page,'dpi').selectOption('300');assert(await sel(page,'run').isDisabled());assert.match(await sel(page,'selection').innerText(),/memory limit/);await sel(page,'dpi').selectOption('96');await run(page,1);const small=await download(page,result(page,0));const s=await imageInfo(page,small.bytes,'image/jpeg');assert.deepEqual([s.width,s.height],[1920,1920]);await open(page,'pdf-to-images');await pick(page,'d3/standard.pdf',1);for(const [dpi,w,h] of [['200',1700,2200],['300',2550,3300]]){await sel(page,'dpi').selectOption(dpi);await run(page,1);const f=await download(page,result(page,0));const info=await imageInfo(page,f.bytes,'image/jpeg');assert.deepEqual([info.width,info.height],[w,h]);}});
   await record(name,'text bilingual, mixed scan and columns, selection, UTF-8, no empty output',async()=>{await open(page,'pdf-text');await pick(page,'d3/mixed.pdf',3);await run(page,1);let preview=await sel(page,'text').inputValue();assert.match(preview,/Привет мир/);assert.match(preview,/Hello world/);assert.match(preview,/Left column/);assert.match(preview,/Right column/);assert.match(await sel(page,'empty').innerText(),/3/);const txt=await download(page,result(page,0));assert.equal(new TextDecoder('utf-8',{fatal:true}).decode(txt.bytes),preview);
    assert.match(preview,/Привет мир \/ Hello world\nВторая строка \/ Second line/);
    assert.match(preview,/Левая колонка\nLeft column\nПравая колонка\nRight column/);
    if(name==='chromium'){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:resolve(out,'text.png'),fullPage:true});await writeFile(resolve(out,'example.txt'),txt.bytes);}await sel(page,'none').click();await setCheckbox(pageChecks(page).nth(1),true);await setCheckbox(sel(page,'separate'),false);await run(page,1);preview=await sel(page,'text').inputValue();assert.match(preview,/Левая колонка/);assert(!preview.includes('Привет мир')&&!preview.includes('Page 2'));await open(page,'pdf-text');await pick(page,'d3/scan-only.pdf',1);await sel(page,'run').click();await error(page,/OCR/);});
   await record(name,'clipboard text matches preview',async()=>{
    if(name==='chromium')await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});else if(name==='webkit')await ctx.grantPermissions(['clipboard-read'],{origin});await open(page,'pdf-text');await pick(page,'d3/p0-bilingual.pdf',2);await run(page,1);const text=await sel(page,'text').inputValue();await sel(page,'copy').click();await page.waitForFunction(()=>document.querySelector('[data-doc-status]').textContent.includes('Text copied'));if(name!=='firefox')assert.equal(await page.evaluate(async()=> (await navigator.clipboard.readText()).replace(/\r\n/g,'\n')),text);
    else{
     await page.evaluate(()=>{const input=document.createElement('textarea');input.id='d3-paste-probe';document.body.prepend(input);});
     const input=page.locator('#d3-paste-probe');await input.press('Control+v');
     assert.equal(await input.inputValue(),text);
    }});
   await record(name,'loaded D3 pages 320px and axe',async()=>{for(const id of extendedDocumentIds){await page.setViewportSize({width:320,height:900});await open(page,id,'ru');await pick(page,'d3/mixed.pdf',3);for(const theme of ['light','dark']){if(await page.locator('html').getAttribute('data-theme')!==theme)await toggleTheme(page);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.evaluate(axe.source);const v=await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));return(await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>[n.target,n.failureSummary])}));});assert.deepEqual(v,[],`${id} ${theme}`);}}await page.setViewportSize({width:1440,height:900});});
   await record(name,'accepted P0 bilingual and 100 pages, CMap text',async()=>{for(const [f,n,pattern] of [['p0-bilingual.pdf',2,/Привет PDF/],['p0-100-pages.pdf',100,/100/],['p0-cmap.pdf',1,/日本/]]){await open(page,'pdf-text');await pick(page,'d3/'+f,n);await run(page,1);const value=await sel(page,'text').inputValue();assert.match(value,pattern);if(n===100){for(let i=1;i<=100;i++)assert(value.includes('Page '+String(i).padStart(3,'0')));}}});
   await record(name,'signed read allowed, signed mutation blocked, encrypted and damaged errors',async()=>{await open(page,'pdf-text');await pick(page,'d2-p1/signed.pdf',3);await run(page,1);assert.match(await sel(page,'text').inputValue(),/Привет PDF/);await open(page,'pdf-to-images');await pick(page,'d2-p1/signed.pdf',3);await sel(page,'none').click();await setCheckbox(pageChecks(page).first(),true);await sel(page,'dpi').selectOption('96');await run(page,1);await open(page,'pdf-organize');await sel(page,'input').setInputFiles(fixture('d2-p1/signed.pdf'));await error(page,/digital signature/);for(const id of extendedDocumentIds)for(const [f,p] of [['input-encrypted.pdf',/password protected/],['damaged.pdf',/Unable to read PDF/]]){await open(page,id);await sel(page,'input').setInputFiles(fixture('d2-p1/'+f));await error(page,p);assert(await sel(page,'run').isDisabled());}});
   await record(name,'cancel actual read and repeat; Worker and Blob URL cleanup',async()=>{await open(page,'pdf-to-images');await pick(page,'d2-p1/pages.pdf',100);await sel(page,'dpi').selectOption('200');await sel(page,'run').click();await sel(page,'cancel').click();await error(page,/cancelled/);await sel(page,'none').click();await setCheckbox(pageChecks(page).first(),true);await sel(page,'dpi').selectOption('96');await run(page,1);await download(page,result(page,0));await sel(page,'clear').click();await page.waitForFunction(()=>document.querySelector('[data-doc-clear]').disabled&&window.d3Workers.every(w=>w.terminated)&&[...window.d3Urls.values()].every(u=>u.revoked));assert(await page.evaluate(()=>window.d3Workers.length>0&&window.d3Canvases.size>0&&[...window.d3Canvases].every(c=>c.width===0&&c.height===0)));});
   await record(name,swCases[0],()=>isolatedUpdate(async()=>{await open(page,'pdf-text');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});const cached=await page.evaluate(async()=>{const paths=[];for(const key of await caches.keys())paths.push(...(await(await caches.open(key)).keys()).map(r=>new URL(r.url).pathname));return paths;});assert(cached.includes(base+'pdf-engines/pdfjs/build/pdf.worker.mjs'));assert(!cached.some(x=>x.endsWith('.pdf')));await offline(async()=>{await open(page,'pdf-text');await pick(page,'d3/p0-bilingual.pdf',2);await run(page,1);assert.match(await sel(page,'text').inputValue(),/Привет PDF/);await open(page,'pdf-to-images');await pick(page,'d3/mixed.pdf',3);await sel(page,'dpi').selectOption('96');await run(page,3);});await open(page,'pdf-organize');await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});await offline(async()=>{await open(page,'pdf-organize');await pick(page,'d3/mixed.pdf',3);await setCheckbox(sel(page,'ack'),true);await run(page,1);});await open(page,'pdf-organize');await pick(page,'d3/mixed.pdf',3);await setCheckbox(sel(page,'ack'),true);const previous=await updates.capture(page);assert(previous.packPaths.includes(base+'pdf-engines/engine/qpdf.wasm'));await page.evaluate(()=>{window.d3Hold=true;window.d3ReloadMarker=true;});await sel(page,'run').click();await page.waitForFunction(()=>window.d3Held.length===1);release=2;
    await page.evaluate(async()=> (await navigator.serviceWorker.getRegistration()).update());
    await updates.waitInstalled(page);await updates.assertWaiting(page,previous,release);
    assert(await sel(page,'cancel').isEnabled());assert(await page.evaluate(()=>window.d3ReloadMarker));
    await page.evaluate(()=>{window.d3Hold=false;for(const send of window.d3Held.splice(0))send();});
    await waitForResult(page,1);assert(await page.evaluate(()=>window.d3ReloadMarker));
    const organized=await download(page,result(page,0));
    assert.deepEqual(await pdfInfo(page,organized.bytes),await pdfInfo(page,await readFile(fixture('d3/mixed.pdf'))));
    await updates.assertWaiting(page,previous,release);
    await updates.closeLastAndActivate(page,release);
    page=await newPage();await open(page,'pdf-text');await updates.assertActivated(page,previous,release);
    await offline(async()=>{await open(page,'pdf-text');await pick(page,'d3/p0-bilingual.pdf',2);await run(page,1);assert.match(await sel(page,'text').inputValue(),/Привет PDF/);});
    return {update:'installed while busy; activated after close',pack:previous.pack};
   }));
   await record(name,swCases[1],()=>isolatedUpdate(async()=>{
    await open(page,'pdf-to-images');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    // Make targeted D3_CASE runs self-contained.
    await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});
    await pick(page,'d3/p0-100-pages.pdf',100);
    await sel(page,'format').selectOption('image/png');await sel(page,'dpi').selectOption('300');
    const previous=await updates.capture(page),other=await newPage();
    try{
     const response=await other.goto(route('pdf-text'),{waitUntil:'domcontentloaded'});
     assert.equal(response?.headers()['x-qa-release'],String(release));
     await sel(other,'input').waitFor({state:'attached'});
     const otherPrevious=await updates.capture(other);assert.equal(otherPrevious.shells[0],previous.shells[0]);
     await page.evaluate(()=>{
      window.d3Timeline=[];
      navigator.serviceWorker.addEventListener('controllerchange',()=>window.d3Timeline.push('activated-too-early'),{once:true});
      window.d3ObserveCanvas=canvas=>{
       if(canvas.width!==834||canvas.height!==834||window.d3Timeline.length)return false;
       window.d3Timeline.push('rendering');
       void window.d3NextRelease().then(async()=>{
        const registration=await navigator.serviceWorker.getRegistration();await registration.update();
       }).catch(e=>{window.d3UpdateError=String(e);});
       return true;
      };
     });
     await sel(page,'run').click();
     await page.waitForFunction(()=>typeof window.d3ReleasePng==='function'||window.d3UpdateError);
     assert.equal(await page.evaluate(()=>window.d3UpdateError),undefined);
     const encoded=await page.evaluate(()=>window.d3Encoded);
     assert(encoded?.type==='image/png'&&encoded.size>0,'First native full-resolution PNG must exist');
     await updates.waitInstalled(page);await updates.assertWaiting(page,previous,release);
     await updates.assertWaiting(other,otherPrevious,release);
     assert(await sel(page,'cancel').isEnabled());
     await page.evaluate(()=>{window.d3Timeline.push('waiting');window.d3ReleasePng();});
     await waitForResult(page,100);
     const timeline=await page.evaluate(()=>[...window.d3Timeline,'complete']);
     assert.deepEqual(timeline,['rendering','waiting','complete']);
     const archive=await download(page,sel(page,'zip')),entries=zipEntries(archive.bytes);
     assert.equal(entries.length,100);
     entries.forEach(({name,bytes},i)=>{
      assert.equal(name,'p0-100-pages-page-'+(i+1)+'.png');
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[834,834]);
     });
     let firstPixels;
     for(const i of [0,49,99]){
      const pixels=await imageInfo(page,entries[i].bytes,'image/png');
      assert.equal(pixels.corner[3],0);assert(pixels.nonwhite>100);
      if(i===0)firstPixels=pixels;
     }
     assert.notDeepEqual(entries[0].bytes,entries[99].bytes);
     await page.waitForFunction(()=>window.d3Canvases.size>0&&[...window.d3Canvases].every(c=>c.width===0&&c.height===0));
     await updates.assertWaiting(page,previous,release);
     await page.close();
     await updates.assertWaiting(other,otherPrevious,release);
     await updates.closeLastAndActivate(other,release);
     timeline.push('activated');
     page=await newPage();await open(page,'pdf-to-images');await updates.assertActivated(page,previous,release);
     await offline(async()=>{
      await open(page,'pdf-to-images');await pick(page,'d3/p0-100-pages.pdf',100);
      await sel(page,'none').click();
      // Deselect all rebuilds the 100-card grid while thumbnail loading is
      // asynchronous. Use native keyboard activation on the newly rendered
      // checkbox, not a coordinate click that can race scrolling in WebKit.
      const checks=sel(page,'pages').locator('input[type="checkbox"][data-page]');
      assert.equal(await checks.count(),100);
      assert.equal(await checks.evaluateAll(nodes=>nodes.filter(n=>n.checked).length),0);
      assert.match(await sel(page,'selection').innerText(),/^Selected: 0 of 100$/);
      assert(await sel(page,'run').isDisabled());
      const first=sel(page,'pages').locator('input[data-page="1"]');
      await setCheckbox(first,true);
      assert.deepEqual(await checks.evaluateAll(nodes=>nodes.filter(n=>n.checked).map(n=>n.dataset.page)),['1']);
      assert.match(await sel(page,'selection').innerText(),/^Selected: 1 of 100$/);
      await sel(page,'format').selectOption('image/png');await sel(page,'dpi').selectOption('300');
      assert(await sel(page,'run').isEnabled());
      await run(page,1);
      const repeated=await download(page,result(page,0));
      assert.equal(repeated.name,'p0-100-pages-page-1.png');
      assert.deepEqual(await imageInfo(page,repeated.bytes,'image/png'),firstPixels);
     });
     assert.deepEqual(timeline,['rendering','waiting','complete','activated']);
     return {pages:100,pixels:[834,834],timeline,pack:previous.pack};
    }finally{if(!other.isClosed())await other.close();}
   }));
   await record(name,'organize held worker cancellation and successful retry',async()=>{
    await open(page,'pdf-organize');await pick(page,'d3/mixed.pdf',3);
    await sel(page,'none').click();
    const cards=sel(page,'pages').locator('.doc-page');
    for(const n of [0,2])await setCheckbox(pageChecks(page).nth(n),true);
    await assertSelection(page,[1,3]);
    await page.locator('[data-doc-turn="180"]').click();
    assert.deepEqual(await cards.locator('.doc-page-angle').allTextContents(),['180°','90°','180°']);
    await sel(page,'reset').click();
    assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.source))),[1,2,3]);
    assert.deepEqual(await cards.locator('.doc-page-angle').allTextContents(),['0°','90°','0°']);
    await assertSelection(page,[1,2,3]);
    assert(await sel(page,'run').isDisabled(),'Reset must require renewed acknowledgement');
    await setCheckbox(sel(page,'ack'),true);
    assert(await sel(page,'run').isEnabled(),'Acknowledgement must enable processing');
    await page.evaluate(()=>{window.d3Hold=true;});
    try{
     await sel(page,'run').click();await page.waitForFunction(()=>window.d3Held.length===1);
     assert(await sel(page,'cancel').isEnabled());
     assert(await sel(page,'ack').isDisabled());
     await sel(page,'cancel').click();await error(page,/cancelled/);
     assert(await page.evaluate(()=>window.d3HeldWorker.terminated));
     await assertSelection(page,[1,2,3]);
     assert(await sel(page,'ack').isChecked());
     assert(await sel(page,'run').isEnabled());
    }finally{
     if(await sel(page,'cancel').isEnabled()){
      await sel(page,'cancel').click();
      await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled);
     }
     await page.evaluate(()=>{window.d3Hold=false;window.d3Held=[];});
    }
    await run(page,1);
    const output=await download(page,result(page,0));
    assert.equal(output.bytes.subarray(0,5).toString(),'%PDF-');
    assert.deepEqual(await pdfInfo(page,output.bytes),await pdfInfo(page,await readFile(fixture('d3/mixed.pdf'))),'Retry must preserve the restored original pages');
   });
   await record(name,'cancel active text extraction and retry',async()=>{
    await open(page,'pdf-text');await pick(page,'d3/p0-100-pages.pdf',100);
    await page.evaluate(()=>{
     const status=document.querySelector('[data-doc-status]');
     const observer=new MutationObserver(()=>{
      if(!status.textContent.startsWith('Processing'))return;
      observer.disconnect();
      document.querySelector('[data-doc-cancel]').click();
     });
     observer.observe(status,{childList:true});
    });
    await sel(page,'run').click();await error(page,/cancelled/);
    assert(await page.evaluate(()=>window.d3Workers.every(worker=>worker.terminated)));
    await sel(page,'none').click();await setCheckbox(pageChecks(page).first(),true);
    await run(page,1);assert.match(await sel(page,'text').inputValue(),/Page 001/);
   });
   await record(name,'private network and storage',async()=>{if(swOnly)await open(page,'pdf-text');assert.equal(requests.filter(r=>r.browser===name&&!local(r.url)).length,0);assert(!requests.some(r=>r.browser===name&&(r.method!=='GET'||r.post)));assert(!serverRequests.some(r=>r.method!=='GET'||r.body||/mixed\.pdf|signed\.pdf|scan-only\.pdf/.test(r.url)));assert.deepEqual(pageErrors,[]);const state=await page.evaluate(()=>({writes:window.d3Writes,csp:window.d3Csp,ym:typeof window.ym}));assert.equal(state.ym,'undefined');assert.deepEqual(state.csp,[]);assert(![...state.writes,...privacyEvents].some(x=>x.kind==='csp'||x.kind==='open'||/\.pdf($|\?)/.test(x.key??'')||(x.kind==='setItem'&&x.key!=='image-tools-theme')));});
  }catch(e){checks.push({browser:name,name:'browser setup',status:'FAIL',error:String(e.stack??e)});}finally{await ctx?.close();await browser?.close();}
 }
 await record('all','deny proxy observed no external requests',()=>assert.deepEqual(external,[]));
 if(swOnly&&!process.env.D3_CASE){
  const expected=Object.keys({chromium,firefox,webkit}).filter(name=>!process.env.D3_BROWSER||name===process.env.D3_BROWSER);
  for(const name of expected)for(const test of [...swCases,'private network and storage']){
   if(!checks.some(x=>x.browser===name&&x.name===test))checks.push({browser:name,name:test,status:'FAIL',error:'Required targeted SW case not executed'});
  }
 }
}finally{await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>proxy.close(r))]);await writeFile(resolve(out,'results.json'),JSON.stringify({base,versions,checks,requests,serverRequests,external},null,2));}
console.log(`D3 production browser tests: ${checks.filter(x=>x.status==='PASS').length} PASS, ${checks.filter(x=>x.status==='FAIL').length} FAIL`);if(checks.some(x=>x.status==='FAIL'))process.exitCode=1;
