import {toggleTheme} from './theme.mjs';
// Actual production build QA, never run against the public domain. npm run build first.
// D2_BROWSER=chromium|firefox|webkit restricts the matrix; default is all three.
// D2_LIVE_SW_ONLY=1 runs the live split and its preceding SW-update setup only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {EventEmitter, once} from 'node:events';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import axe from 'axe-core';
import {base} from '../scripts/base.mjs';
import {basicDocumentIds,plannedDocumentTools,documentToolPath} from '../src/documents/registry.ts';
import {approvedPdfAssets,sha256} from '../scripts/pdf-assets.mjs';
const dir=resolve(process.env.D2_BROWSER_RESULTS??'qa-results/d2-browser');await mkdir(dir,{recursive:true});
const dist=resolve('dist'),fixtureDir=resolve(process.env.D2_P1_FIXTURES??'qa/fixtures/d2-p1');
const expected=JSON.parse(await readFile('qa/fixtures/d2-p1/SHA256.json','utf8'));const fixture=name=>resolve(fixtureDir,name);
for(const name of ['rich.pdf','small.pdf','pages.pdf','signed.pdf','input-encrypted.pdf','recoverable.pdf','damaged.pdf'])assert.equal(sha256(await readFile(fixture(name))),expected[name]);
const activations=new EventEmitter();
const results=[],requests=[],http=[],external=[],versions={};let release=1,phase='setup',browserName='all';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.bcmap':'application/octet-stream'};
const server=createServer(async(req,res)=>{
 const address=new URL(req.url,'http://127.0.0.1'),pathname=address.pathname;
 if(pathname===base+'qa-activation/') {
  res.writeHead(204).end();activations.emit(address.searchParams.get('release'));return;
 }
 http.push({browser:browserName,phase,method:req.method,url:req.url,body:!!req.headers['content-length']});
 if(req.method!=='GET'||!pathname.startsWith(base))return res.writeHead(404).end();
 const target=resolve(dist,'./'+decodeURIComponent(pathname.slice(base.length))+(pathname.endsWith('/')?'index.html':''));
 if(!target.startsWith(dist+sep))return res.writeHead(404).end();
 try{let b=await readFile(target);if(release>1&&pathname===base+'sw.js')b=Buffer.from(b.toString().replace('const version = "',`const version = "d2-qa-${release}-`)+
  `\nself.addEventListener('activate',event=>event.waitUntil(fetch(${JSON.stringify(base+'qa-activation/?release='+release)})));`);res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-QA-Release':String(release)}).end(b);}catch{res.writeHead(404,{'Content-Type':'text/html'}).end(await readFile(resolve(dist,'404.html')));}
});
const proxy=createServer((req,res)=>{external.push([req.method,req.url]);res.writeHead(502).end();});proxy.on('connect',(req,socket)=>{external.push(['CONNECT',req.url]);socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await Promise.all([new Promise(r=>server.listen(0,'127.0.0.1',r)),new Promise(r=>proxy.listen(0,'127.0.0.1',r))]);
const port=server.address().port,origin='http://127.0.0.1:'+port,root=origin+base,prefix=origin+base.slice(0,-1),proxyOptions={server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1'};
const local=u=>u.startsWith(origin+'/')||u.startsWith('blob:'+origin+'/')||u.startsWith('data:');
const route=(id,lang='en')=>prefix+documentToolPath(id,lang);
const sel=(page,key)=>page.locator(`[data-doc-${key}]`);
const liveSwOnly=process.env.D2_LIVE_SW_ONLY==='1';
async function record(name,fn,page){
 if(liveSwOnly&&!['SW update while pending document job, unchanged pack retained and no reload','SW waits for both tabs after QPDF starts a live 100-page split'].includes(name))return;
 phase=name;
 try{const evidence=await fn();results.push({browser:browserName,name,status:'PASS',evidence});console.log('PASS',browserName,name);}
 catch(e){
  let diagnostic;
  if(page&&name.includes('SW ')){
   diagnostic=await Promise.race([page.evaluate(()=>({
    timeline:window.d2Timeline,workers:window.d2Workers,checkpoint:window.d2Checkpoint,
    visibility:document.visibilityState,controller:navigator.serviceWorker.controller?.state,
    status:document.querySelector('[data-doc-status]')?.textContent,error:document.querySelector('[data-doc-error]')?.textContent,
    results:document.querySelectorAll('[data-doc-results] .doc-result').length,
   })).catch(e=>({evaluationError:String(e)})),new Promise(r=>setTimeout(()=>r({evaluationTimeout:true}),3000))]);
   diagnostic={...diagnostic,release,requests:requests.filter(r=>r.phase===name).slice(-80),http: http.filter(r=>r.phase===name).slice(-80)};
   console.error('D2 SW DIAGNOSTIC',JSON.stringify(diagnostic));
  }
  results.push({browser:browserName,name,status:'FAIL',error:String(e.stack??e),diagnostic});
  console.error('FAIL',browserName,name,e.message);
  await page?.screenshot({path:resolve(dir,`${browserName}-fail-${results.length}.png`),fullPage:true,caret:'initial',timeout:3000}).catch(()=>{});
 }
}
async function open(page,id,lang='en'){assert.equal((await page.goto(route(id,lang))).status(),200);await sel(page,'input').waitFor({state:'attached'});assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.evaluate(()=>typeof window.ym),'undefined');assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);}
async function ready(page,n){await page.waitForFunction(n=>document.querySelector('[data-doc-cancel]').disabled&&(document.querySelectorAll('[data-doc-files] li').length===n||!!document.querySelector('[data-doc-error]').textContent),n,{timeout:45000});assert.equal(await sel(page,'error').innerText(),'');}
async function pick(page,names){await sel(page,'input').setInputFiles(names.map(fixture));await ready(page,names.length);}
async function run(page,count=1){await sel(page,'ack').check();await sel(page,'run').click();await page.waitForFunction(n=>document.querySelector('[data-doc-cancel]').disabled&&(document.querySelectorAll('[data-doc-results] .doc-result').length===n||!!document.querySelector('[data-doc-error]').textContent),count,{timeout:50000});assert.equal(await sel(page,'error').innerText(),'');}
async function download(page,locator,keyboard=false){const [d]=await Promise.all([page.waitForEvent('download'),keyboard?locator.press('Enter'):locator.click()]);assert.equal(await d.failure(),null);return {name:d.suggestedFilename(),bytes:await readFile(await d.path())};}
// P1-style independent PDF.js oracle. Real dedicated parser Worker, local approved assets.
async function inspect(page,bytes){return page.evaluate(async({data,base})=>{
 const dir=new URL(base+'pdf-engines/pdfjs/',location.origin),pdfjs=await import(new URL('build/pdf.mjs',dir).href);
 if(pdfjs.version!=='6.5.438')throw Error('wrong PDF.js');pdfjs.GlobalWorkerOptions.workerSrc=new URL('build/pdf.worker.mjs',dir).href;
 const worker=new pdfjs.PDFWorker();let task;try{await worker.promise;if(!(worker.port instanceof Worker))throw Error('not a real PDF.js worker');task=pdfjs.getDocument({data:new Uint8Array(data),worker,isEvalSupported:false,enableXfa:false,useSystemFonts:false,stopAtErrors:true,cMapUrl:new URL('cmaps/',dir).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',dir).href,wasmUrl:new URL('wasm/',dir).href,iccUrl:new URL('iccs/',dir).href});const doc=await task.promise,pages=[];
 for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);const viewport=p.getViewport({scale:0.5,rotation:0});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const context=canvas.getContext('2d',{willReadFrequently:true});await p.render({canvas,canvasContext:context,viewport,annotationMode:pdfjs.AnnotationMode.DISABLE}).promise;const pix=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',context.getImageData(0,0,canvas.width,canvas.height).data)),n=>n.toString(16).padStart(2,'0')).join('');const annotations=await p.getAnnotations();pages.push({rotation:p.rotate,text:(await p.getTextContent()).items.filter(x=>'str'in x).map(x=>x.str).join(' '),view:p.view,userUnit:p.userUnit,pixels:pix,links:annotations.filter(x=>x.subtype==='Link'&&x.url).map(x=>x.url).sort(),widgets:annotations.filter(x=>x.subtype==='Widget').map(x=>({type:x.fieldType,value:x.fieldValue}))});canvas.width=0;canvas.height=0;p.cleanup();}return pages;
 }finally{try{await task?.destroy();}finally{worker.destroy();}}
 },{data:Array.from(bytes),base});}
function zipEntries(buffer){let offset=0;const out=[];while(offset+30<=buffer.length&&buffer.readUInt32LE(offset)===0x04034b50){assert.equal(buffer.readUInt16LE(offset+8),0);const size=buffer.readUInt32LE(offset+18),n=buffer.readUInt16LE(offset+26),extra=buffer.readUInt16LE(offset+28);const start=offset+30+n+extra;out.push({name:buffer.subarray(offset+30,offset+30+n).toString('utf8'),bytes:buffer.subarray(start,start+size)});offset=start+size;}assert.equal(buffer.readUInt32LE(offset),0x02014b50);return out;}
try{
 await record('build complete, approved assets, 56 sitemap URLs and no unfinished routes',async()=>{
  const sitemap=await(await fetch(root+'sitemap.xml')).text();assert.equal((sitemap.match(/<loc>/g)??[]).length,56);
  for(const lang of ['ru','en']){for(const id of basicDocumentIds){const html=await(await fetch(route(id,lang))).text();assert(html.includes(`data-document-tool="${id}"`));assert(html.includes('Content-Security-Policy'));assert(sitemap.includes(documentToolPath(id,lang)));}for(const t of plannedDocumentTools){assert.equal((await fetch(prefix+documentToolPath(t.id,lang))).status,404);assert(!sitemap.includes(documentToolPath(t.id,lang)));}}
  const manifest=JSON.parse(await readFile(resolve(dist,'pdf-engine-manifest.json'),'utf8'));assert.deepEqual([...manifest].sort(),Object.keys(approvedPdfAssets).sort());for(const path of manifest)assert.equal(sha256(await readFile(resolve(dist,'pdf-engines',path))),approvedPdfAssets[path]);
  const sw=await readFile(resolve(dist,'sw.js'),'utf8');for(const name of ['shellPrecache','photoPrecache'])assert(!JSON.parse(new RegExp('^const '+name+' = (\\[.*\\]);$','m').exec(sw)[1]).some(x=>x.includes('/pdf-engines/')));assert.match(sw,/const pdfPackVersion = "[0-9a-f]{16}"/);
 });
 for(const [name,type] of Object.entries({chromium,firefox,webkit})){
  if(process.env.D2_BROWSER&&process.env.D2_BROWSER!==name)continue;browserName=name;release=1;let browser,ctx,page;
  try{
   browser=await type.launch({proxy:proxyOptions});versions[name]=browser.version();ctx=await browser.newContext({acceptDownloads:true,colorScheme:'light'});ctx.setDefaultTimeout(50000);
   ctx.on('request',r=>requests.push({browser:name,phase,url:r.url(),method:r.method(),post:r.postData()!==null}));
   await ctx.addInitScript(()=>{

    window.d2Workers=[];window.d2Violations=[];window.d2Writes=[];window.d2Held=[];window.d2Hold=false;
    const Native=Worker;window.Worker=class extends Native{
     constructor(url,opts){
      super(url,opts);this.record={url:String(url),type:opts?.type,terminated:false,messages:0,created:performance.now(),events:[]};window.d2Workers.push(this.record);
      this.addEventListener('message',({data})=>{
       // Retain stage, counts and timing only. Never log document bytes or passwords.
       const e={ms:Math.round(performance.now()-this.record.created),type:data.type,progress:data.progress,code:data.code};
       this.record.events.push(e);window.d2ObserveProgress?.(data);
      });
      this.addEventListener('error',()=>this.record.events.push({ms:Math.round(performance.now()-this.record.created),type:'worker-error'}));
      this.addEventListener('messageerror',()=>this.record.events.push({ms:Math.round(performance.now()-this.record.created),type:'messageerror'}));
     }
     postMessage(...a){this.record.messages++;this.record.operation=a[0]?.job?.operation;this.record.sent=performance.now();if(window.d2Hold&&a[0]?.job?.operation===window.d2Hold){window.d2Held.push(()=>super.postMessage(...a));return;}return super.postMessage(...a);}
     terminate(){this.record.terminated=true;this.record.elapsed=Math.round(performance.now()-this.record.created);return super.terminate();}
    };
    for(const [prototype,key] of [[globalThis.Storage?.prototype,'setItem'],[globalThis.IDBFactory?.prototype,'open'],[globalThis.Cache?.prototype,'put']]){if(!prototype)continue;const original=prototype[key];prototype[key]=function(...args){window.d2Writes.push({key,name:typeof args[0]==='string'?args[0]:args[0]?.url});return original.apply(this,args);};}
    addEventListener('securitypolicyviolation',e=>window.d2Violations.push([e.violatedDirective,e.blockedURI]));
   });
   // Only existing image analytics may request this intercept; it must never be reached by document pages.
   await ctx.route('https://mc.yandex.ru/**',r=>r.fulfill({status:200,contentType:'application/javascript',body:'window.ym=()=>{};window.d2Metrika=true;'}));
   page=await ctx.newPage();const pageErrors=[];page.on('pageerror',e=>pageErrors.push(String(e)));
   await record('lazy engine loading on image/catalog and empty document pages',async()=>{
    const start=requests.length;assert.equal((await page.goto(root)).status(),200);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    for(const url of [root+'compress/',root+'documents/',route('pdf-merge'),route('pdf-split'),route('pdf-rotate')]){assert.equal((await page.goto(url)).status(),200);if(url.endsWith('/compress/')){await page.locator('#tool-file-input').waitFor({state:'attached'});await page.evaluate(()=>localStorage.setItem('image-tools.analytics-consent.v1','allowed'));}if(url.includes('pdf-'))await sel(page,'input').waitFor({state:'attached'});}
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);assert(!requests.slice(start).some(r=>r.url.includes('/pdf-engines/')));
    const cached=await page.evaluate(async()=>{const out=[];for(const k of await caches.keys())out.push(...(await(await caches.open(k)).keys()).map(x=>x.url));return out;});assert(!cached.some(x=>x.includes('/pdf-engines/')));
   },page);
   await record('all RU/EN tool pages: 320 through 1920, light/dark, keyboard, axe',async()=>{
    let layouts=0, audits=0;
    for(const lang of ['ru','en'])for(const id of basicDocumentIds){
     await open(page,id,lang);
     await page.evaluate(axe.source);
     for(const width of [320,768,1440,1920]){
      await page.setViewportSize({width,height:900});
      for(const theme of ['light','dark']){
       const context=`${id} ${lang} ${width}px ${theme}`;
       if(await page.locator('html').getAttribute('data-theme')!==theme)await toggleTheme(page);
       assert.equal(await page.locator('html').getAttribute('data-theme'),theme,context);
       assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),context);
       layouts++;
       if(width===320||width===1440||width===1920){
        const violations=await page.evaluate(async()=>{
         // Audit the chosen theme once its CSS transitions have settled.
         await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
         await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
         const {violations}=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
         return violations.map(v=>({id:v.id,targets:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
        });
        assert.deepEqual(violations,[],context);
        audits++;
       }
      }
     }
     await page.locator('#theme-toggle').focus();
     await page.keyboard.press('Tab');
     assert(await page.evaluate(()=>document.activeElement!==document.body));
    }
    return {layouts,audits};
   },page);
   await record('merge file counts, keyboard/mouse reorder, removal, PDF download, independent PDF.js comparison',async()=>{
    await page.setViewportSize({width:1024,height:900});await open(page,'pdf-merge');await pick(page,['rich.pdf','small.pdf']);
    const names=()=>page.locator('.doc-file-name').allTextContents();assert.deepEqual(await names(),['rich.pdf','small.pdf']);
    assert.match(await sel(page,'files').innerText(),/3 pages/);assert.match(await sel(page,'files').innerText(),/1 pages/);
    await page.locator('[data-index="1"] [data-control="up"]').click();assert.deepEqual(await names(),['small.pdf','rich.pdf']);
    await page.locator('[data-index="0"] [data-control="drag"]').focus();await page.keyboard.press('ArrowDown');assert.deepEqual(await names(),['rich.pdf','small.pdf']);
    const handle=await page.locator('[data-index="1"] [data-control="drag"]').boundingBox(),target=await page.locator('[data-index="0"]').boundingBox();await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:10});await page.mouse.up();assert.deepEqual(await names(),['small.pdf','rich.pdf']);
    await page.locator('[data-index="0"] [data-control="remove"]').click();assert.deepEqual(await names(),['rich.pdf']);assert(await sel(page,'run').isDisabled());await sel(page,'input').setInputFiles(fixture('small.pdf'));await ready(page,2);assert.deepEqual(await names(),['rich.pdf','small.pdf']);
    const rich=await inspect(page,await readFile(fixture('rich.pdf'))),small=await inspect(page,await readFile(fixture('small.pdf')));await run(page);const result=await download(page,sel(page,'results').locator('.doc-result'));assert.equal(result.name,'merged.pdf');assert.deepEqual(await inspect(page,result.bytes),[...rich,...small]);
    if(name==='chromium')await page.screenshot({path:resolve(dir,'merge-result.png'),fullPage:true});
   },page);
   if(name==='chromium')await record('merge reorder with Chromium touch emulation',async()=>{
    const touchContext=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:900}});
    try{
     const mobile=await touchContext.newPage();
     await open(mobile,'pdf-merge');await pick(mobile,['rich.pdf','small.pdf']);
     const source=mobile.locator('[data-index="1"] [data-control="drag"]');
     await source.scrollIntoViewIfNeeded();
     const a=await source.boundingBox(),b=await mobile.locator('[data-index="0"]').boundingBox();
     const start={x:a.x+a.width/2,y:a.y+a.height/2},end={x:b.x+b.width/2,y:b.y+b.height/2};
     const session=await touchContext.newCDPSession(mobile);
     await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
     for(let step=1;step<=8;step++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
      {x:start.x+(end.x-start.x)*step/8,y:start.y+(end.y-start.y)*step/8}]});
     await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     assert.deepEqual(await mobile.locator('.doc-file-name').allTextContents(),['small.pdf','rich.pdf']);
    }finally{await touchContext.close();}
   },page);
   await record('split range errors, extraction order, individual files and ZIP',async()=>{
    await open(page,'pdf-split');await pick(page,['rich.pdf']);const source=await inspect(page,await readFile(fixture('rich.pdf')));await sel(page,'ack').check();for(const invalid of ['0','2-1','1,1','4','1,']){await sel(page,'ranges').fill(invalid);assert(await sel(page,'run').isDisabled());assert.equal(await sel(page,'ranges').getAttribute('aria-invalid'),'true');}
    await sel(page,'ranges').fill('3, 1');await run(page);let result=await download(page,sel(page,'results').locator('.doc-result'));assert.deepEqual(await inspect(page,result.bytes),[source[2],source[0]]);
    await page.locator('[name="doc-split-mode"][value="pages"]').check();await sel(page,'ranges').fill('');await run(page,3);const zip=await download(page,sel(page,'zip'));assert(zip.name.endsWith('.zip'));const entries=zipEntries(zip.bytes);assert.equal(entries.length,3);for(let i=0;i<3;i++)assert.deepEqual(await inspect(page,entries[i].bytes),[source[i]]);
    await page.locator('[name="doc-split-mode"][value="ranges"]').check();await sel(page,'ranges').fill('1–2, 3');await run(page,2);for(let i=0;i<2;i++){result=await download(page,sel(page,'results').locator('.doc-result').nth(i));assert.deepEqual(await inspect(page,result.bytes),i===0?source.slice(0,2):source.slice(2));}
    if(name==='chromium')await page.screenshot({path:resolve(dir,'split-result.png'),fullPage:true,caret:'initial'});
   },page);
   await record('rotation real PDF.js thumbnails and selected relative rotation',async()=>{
    await open(page,'pdf-rotate');await pick(page,['rich.pdf']);assert.equal(await sel(page,'pages').locator('img').count(),3);await page.waitForFunction(()=>[...document.querySelectorAll('[data-doc-pages] img')].every(img=>img.complete&&img.naturalWidth>0));await sel(page,'none').click();assert(await sel(page,'run').isDisabled());await page.locator('[data-page="2"]').check();await page.locator('[name="doc-angle"][value="90"]').check();assert.match(await sel(page,'pages').locator('.doc-page-angle').nth(1).innerText(),/90° → 180°/);
    const source=await inspect(page,await readFile(fixture('rich.pdf')));
    for(const degrees of [90,180,270]){
     await page.locator(`[name="doc-angle"][value="${degrees}"]`).check();
     const rotation=(90+degrees)%360;
     assert.match(await sel(page,'pages').locator('.doc-page-angle').nth(1).innerText(),new RegExp(`90° → ${rotation}°`));
     await run(page);
     const result=await download(page,sel(page,'results').locator('.doc-result'));
     assert.deepEqual(await inspect(page,result.bytes),source.map((p,i)=>({...p,rotation:i===1?rotation:p.rotation})));
    }
    if(name==='chromium'){await page.setViewportSize({width:320,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:resolve(dir,'rotate-320.png'),fullPage:true,caret:'initial'});}
   },page);
   await record('damaged, recoverable, protected, signed input errors and no output',async()=>{
    for(const id of basicDocumentIds)for(const [file,message] of [['signed.pdf','digital signature'],['input-encrypted.pdf','password protected'],['damaged.pdf','Unable to read PDF'],['recoverable.pdf','needs recovery']]){await open(page,id);await sel(page,'input').setInputFiles(fixture(file));await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent.length>0&&document.querySelector('[data-doc-cancel]').disabled,null,{timeout:45000});assert((await sel(page,'error').innerText()).includes(message),`${id} ${file}`);assert(await sel(page,'run').isDisabled());assert.equal(await sel(page,'results').locator('button').count(),0);}
   },page);
   await record('cancel pending real Worker and retry without stale result',async()=>{
    for(const id of basicDocumentIds){
     await open(page,id);await pick(page,id==='pdf-merge'?['rich.pdf','small.pdf']:['rich.pdf']);
     if(id==='pdf-split')await sel(page,'ranges').fill('1');
     assert(await sel(page,'run').isDisabled());
     assert(await page.locator('.doc-warning').isVisible());
     await sel(page,'ack').check();
     await page.evaluate(id=>{window.d2Hold=id;},id);
     await sel(page,'run').click();await page.waitForFunction(()=>window.d2Held.length===1);
     await sel(page,'cancel').click();
     await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent.includes('cancelled'));
     assert.equal(await sel(page,'results').locator('button').count(),0);
     assert(await page.evaluate(()=>window.d2Workers.at(-1).terminated));
     await page.evaluate(()=>{window.d2Hold=false;window.d2Held=[];});
     await run(page);
     assert.equal((await download(page,sel(page,'results').locator('.doc-result'),true)).bytes.subarray(0,5).toString(),'%PDF-');
    }
   },page);
   await record('prepare approved engines, offline rotation, real Worker and cache privacy',async()=>{
    await open(page,'pdf-rotate');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});const before=await page.evaluate(async()=>{const keys=(await caches.keys()).filter(x=>x.includes('-pdf-'));const paths=[];for(const key of keys)paths.push(...(await(await caches.open(key)).keys()).map(x=>new URL(x.url).pathname));return {keys,paths};});assert(before.paths.includes(base+'pdf-engines/engine/qpdf.wasm'));assert(before.paths.includes(base+'pdf-engines/pdfjs/build/pdf.worker.mjs'));assert(!before.paths.some(p=>p.endsWith('.pdf')));
    if(name==='webkit'){
     await ctx.setOffline(true);
     try{
      await open(page,'pdf-rotate');await pick(page,['rich.pdf']);await run(page);
      assert.equal((await download(page,sel(page,'results').locator('.doc-result'))).bytes.subarray(0,5).toString(),'%PDF-');
     }finally{await ctx.setOffline(false);}
    }else{
     await page.goto(root+'en/documents/');
     await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
     await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
     try{
      await assert.rejects(fetch(root));
      await page.locator(`a[href="${base}en/documents/pdf-rotate/"]`).click();
      await page.waitForURL(route('pdf-rotate'),{waitUntil:'domcontentloaded'});
      await sel(page,'input').waitFor({state:'attached'});
      await pick(page,['rich.pdf']);await run(page);
      assert.equal((await download(page,sel(page,'results').locator('.doc-result'))).bytes.subarray(0,5).toString(),'%PDF-');
     }finally{await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));}
    }
   },page);
   await record('SW update while pending document job, unchanged pack retained and no reload',async()=>{
    await open(page,'pdf-split');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await pick(page,['rich.pdf']);await sel(page,'ranges').fill('1, 3');await sel(page,'ack').check();const keys=await page.evaluate(()=>caches.keys());const pack=keys.find(k=>k.includes('-pdf-'));assert(pack);await page.evaluate(()=>{window.d2Hold='pdf-split';window.d2Sentinel='active';});await sel(page,'run').click();await page.waitForFunction(()=>window.d2Held.length===1);release=2;
    await page.evaluate(async()=>{window.d2PreviousController=navigator.serviceWorker.controller;const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
    await page.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting));
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller===window.d2PreviousController),true);
    assert.equal(await page.evaluate(()=>window.d2Sentinel),'active');
    assert(await sel(page,'cancel').isEnabled());
    assert((await page.evaluate(()=>caches.keys())).includes(pack));
    assert((await page.evaluate(()=>caches.keys())).some(k=>k.includes('d2-qa-2-')));
    await page.evaluate(()=>{window.d2Hold=false;for(const fn of window.d2Held.splice(0))fn();});
    await page.waitForFunction(()=>document.querySelectorAll('[data-doc-results] .doc-result').length===1,null,{timeout:50000});
    assert.equal(await page.evaluate(()=>window.d2Sentinel),'active');
    assert.equal((await download(page,sel(page,'results').locator('.doc-result'))).bytes.subarray(0,5).toString(),'%PDF-');
   },page);
   await record('SW waits for both tabs after QPDF starts a live 100-page split',async()=>{
    const other=await ctx.newPage();
    try {
     assert.equal((await other.goto(route('pdf-split'))).headers()['x-qa-release'],'1');
     await open(page,'pdf-split');
     await page.evaluate(()=>window.d2Checkpoint='preflight');
     await pick(page,['pages.pdf']);
     await page.locator('[name="doc-split-mode"][value="pages"]').check();
     await page.evaluate(()=>{
      window.d2Timeline=[];
      navigator.serviceWorker.addEventListener('controllerchange',()=>window.d2Timeline.push('activated'),{once:true});
      window.d2ObserveProgress=data=>{
       if(data.type==='progress'&&data.progress.stage==='process'&&data.progress.completed===0){
        window.d2Timeline.push('processing');
        void window.d2UpdateRelease().then(async()=>{
         const registration=await navigator.serviceWorker.getRegistration();
         await registration.update();
        }).catch(error=>window.d2Timeline.push(String(error)));
       }else if(data.type==='complete'||data.type==='error')window.d2Timeline.push(data.type);
      };
     });
     await page.evaluate(async()=>{window.d2PreviousWaiting=(await navigator.serviceWorker.getRegistration()).waiting;});
     await page.exposeFunction('d2UpdateRelease',()=>{release=3;});
     await page.evaluate(()=>window.d2Checkpoint='split');
     await run(page,100);
     await page.waitForFunction(async()=>{
      const waiting=(await navigator.serviceWorker.getRegistration()).waiting;
      return waiting?.state==='installed'&&waiting!==window.d2PreviousWaiting;
     });
     assert.deepEqual(await page.evaluate(()=>window.d2Timeline),['processing','complete']);
     assert.equal(zipEntries((await download(page,sel(page,'zip'))).bytes).length,100);
     const timing=await page.evaluate(()=>window.d2Workers.map(w=>({operation:w.operation,elapsed:w.elapsed,events:w.events.length,first:w.events[0],last:w.events.at(-1)})));
     console.log('D2 SW TIMING',JSON.stringify({browser:name,timing}));
     await page.close();
     assert.equal(await other.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting)),true);
    } finally {
     const activated=once(activations,'3',{signal:AbortSignal.timeout(30000)});
     await other.close();
     await activated;
    }
    page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(String(e)));
    await open(page,'pdf-split');
    await page.waitForFunction(async()=>{
     const registration=await navigator.serviceWorker.getRegistration();
     return registration.active?.state==='activated'&&!registration.waiting;
    });
    assert.equal((await page.reload()).headers()['x-qa-release'],'3');
    assert.ok(!(await page.evaluate(()=>caches.keys())).some(k=>k.includes('d2-qa-2-')));
    await pick(page,['rich.pdf']);
   },page);
   await record('document routes: no outbound requests, no user file storage, real dedicated Worker termination',async()=>{
    const req=requests.filter(r=>r.browser===name&&r.phase!=='lazy engine loading on image/catalog and empty document pages');assert(req.every(r=>local(r.url)&&r.method==='GET'&&!r.post),JSON.stringify(req.filter(r=>!local(r.url)||r.method!=='GET'||r.post)));assert(!req.some(r=>/rich\.pdf|small\.pdf|signed\.pdf|pages\.pdf/.test(r.url)));const info=await page.evaluate(async()=>({ym:typeof window.ym,consent:localStorage.getItem('image-tools.analytics-consent.v1'),keys:Object.keys(localStorage),dbs:typeof indexedDB.databases==='function'?await indexedDB.databases():[],violations:window.d2Violations,writes:window.d2Writes,workers:window.d2Workers}));assert.equal(info.ym,'undefined');assert.equal(info.consent,'allowed');assert(info.keys.every(k=>['image-tools.analytics-consent.v1','image-tools-theme'].includes(k)));assert.deepEqual(info.dbs,[]);assert.deepEqual(info.violations,[]);assert(info.workers.some(w=>w.type==='module'&&w.terminated));assert(!info.writes.some(w=>w.key==='open'||/\.pdf($|\?)/.test(w.name??'')));assert.deepEqual(pageErrors,[]);
   },page);
  }catch(e){results.push({browser:name,name:'browser setup',status:'FAIL',error:String(e.stack??e)});}finally{await ctx?.close();await browser?.close();}
 }
 await record('no unhandled external proxy requests or document uploads',async()=>{assert.deepEqual(external,[]);assert(http.every(r=>r.method==='GET'&&!r.body));});
}finally{server.closeAllConnections();server.close();proxy.closeAllConnections();proxy.close();await writeFile(resolve(dir,'results.json'),JSON.stringify({base,versions,results,requests,http,external},null,2));}
console.log(`D2 production browser: ${results.filter(x=>x.status==='PASS').length} PASS, ${results.filter(x=>x.status==='FAIL').length} FAIL`);if(results.some(x=>x.status==='FAIL'))process.exitCode=1;
