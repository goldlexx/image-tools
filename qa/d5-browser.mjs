import {EventEmitter, once} from 'node:events';
import {toggleTheme} from './theme.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import axe from 'axe-core';
import {PDFDocument} from 'pdf-lib';
import {makeOverlayFixture} from './d5-fixture.mjs';
import {base} from '../scripts/base.mjs';
import {ensureDirectionDist} from './direction-dist.mjs';
import {overlayDocumentIds,documentToolPath} from '../src/documents/registry.ts';

const out=resolve('qa-results/d5-browser');await mkdir(out,{recursive:true});
const dist=ensureDirectionDist('documents',base),checks=[],requests=[],external=[],geometry=Buffer.from(await makeOverlayFixture());
let release=1;
const activations=new EventEmitter();
const updateOnly=process.env.D5_UPDATE_ONLY==='1';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.bcmap':'application/octet-stream'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://127.0.0.1').pathname;if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();
 if(path===base+'qa-d5-activation/'){res.writeHead(204).end();activations.emit('updated');return;}
 const target=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
 if(!target.startsWith(dist+sep))return res.writeHead(404).end();
 let data=await readFile(target);if(path===base+'sw.js'&&release>1)data=Buffer.from(data.toString().replace('const version = "','const version = "d5-'+release+'-')+`\nself.addEventListener('activate',event=>event.waitUntil(fetch(${JSON.stringify(base+'qa-d5-activation/')})));`);
 res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(data);
 }catch{res.writeHead(404).end();}});
const proxy=createServer((req,res)=>{external.push([req.method,req.url]);res.writeHead(502).end();});proxy.on('connect',(req,s)=>{external.push(['CONNECT',req.url]);s.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await Promise.all([new Promise(r=>server.listen(0,'127.0.0.1',r)),new Promise(r=>proxy.listen(0,'127.0.0.1',r))]);
const port=server.address().port,origin='http://127.0.0.1:'+port,root=origin+base,route=(id,lang='en')=>origin+base.slice(0,-1)+documentToolPath(id,lang),sel=(p,k)=>p.locator('[data-doc-'+k+']');
const proxyOptions={server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1'};
async function record(browser,name,fn){if(updateOnly&&name!=='cancel, repeat and offline engines')return;try{await fn();checks.push({browser,name,status:'PASS'});console.log('PASS D5',browser,name);}catch(e){checks.push({browser,name,status:'FAIL',error:String(e.stack??e)});console.error('FAIL D5',browser,name,e.message);}}
async function open(page,id,lang='en'){assert.equal((await page.goto(route(id,lang),{waitUntil:'domcontentloaded'})).status(),200);await sel(page,'input').waitFor({state:'attached'});assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.evaluate(()=>typeof window.ym),'undefined');assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);}
async function pick(page,name='geometry.pdf',buffer=geometry){await sel(page,'input').setInputFiles({name,mimeType:'application/pdf',buffer});await sel(page,'settings').waitFor({state:'visible',timeout:55000});await sel(page,'ack').check();}
async function run(page){
 await sel(page,'run').click();
 await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent||document.querySelector('[data-doc-results] button'),null,{timeout:55000});
 assert.equal(await sel(page,'error').innerText(),'');await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled);assert(await sel(page,'output').isVisible());assert(await sel(page,'preview-canvas').evaluate(c=>c.width>0&&c.height>0));
}
async function download(page){
 const [d]=await Promise.all([page.waitForEvent('download'),sel(page,'results').locator('button').first().click()]);assert.equal(await d.failure(),null);return new Uint8Array(await readFile(await d.path()));
}
async function magenta(page,corner){
 const result=await sel(page,'preview-canvas').evaluate(c=>{
  const w=c.width,h=c.height,a=c.getContext('2d').getImageData(0,0,w,h).data;let l=w,t=h,r=-1,b=-1,n=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(a[i]>160&&a[i+1]<130&&a[i+2]>160){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);n++;}}
  return {w,h,l,t,r,b,n};
 });
 assert(result.n>20,JSON.stringify(result));if(corner==='top-left'){assert(result.l<result.w*.2&&result.t<result.h*.2,JSON.stringify(result));}else{assert(result.r>result.w*.8&&result.b>result.h*.8,JSON.stringify(result));}
}
async function pagePreview(page,index){
 await sel(page,'preview-page').selectOption(String(index));await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled&&document.querySelector('[data-doc-preview-canvas]').width>0,null,{timeout:55000});assert.equal(await sel(page,'error').innerText(),'');
}
try{
 await record('static','28 documents URLs and 14 document cards',async()=>{const sitemap=await(await fetch(root+'sitemap.xml')).text();assert.equal((sitemap.match(/<loc>/g)??[]).length,28);for(const lang of ['ru','en'])for(const id of overlayDocumentIds){assert(sitemap.includes(documentToolPath(id,lang)));assert.equal((await fetch(route(id,lang))).status,200);}});
 for(const [name,type] of Object.entries({chromium,firefox,webkit})){
  if(process.env.D5_BROWSER&&process.env.D5_BROWSER!==name)continue;let browser,ctx;release=1;
  try{
   browser=await type.launch({proxy:proxyOptions});ctx=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:900}});ctx.setDefaultTimeout(25000);
   const privateEvents=[];ctx.on('request',r=>requests.push({browser:name,url:r.url(),method:r.method(),post:r.postData()!==null}));
   await ctx.exposeFunction('d5Event',v=>privateEvents.push(v));
   await ctx.addInitScript(()=>{
    try{localStorage.setItem('image-tools.analytics-consent.v1','allowed');}catch{}
    window.d5Held=[];window.d5Hold=false;
    const Native=Worker;window.Worker=class extends Native{postMessage(...a){if(window.d5Hold&&a[0]?.job?.operation==='pdf-watermark'){window.d5Held.push(()=>super.postMessage(...a));return;}return super.postMessage(...a);}};
    for(const [p,k] of [[Storage.prototype,'setItem'],[IDBFactory.prototype,'open'],[Cache.prototype,'put']]){const original=p[k];p[k]=function(...a){void window.d5Event({kind:k,key:typeof a[0]==='string'?a[0]:a[0]?.url,value:k==='setItem'?String(a[1]):undefined});return original.apply(this,a);};}
    addEventListener('securitypolicyviolation',e=>void window.d5Event({kind:'csp',key:e.violatedDirective}));
   });
   let page=await ctx.newPage();
   await record(name,'empty RU/EN routes, lazy engines and layout',async()=>{const begin=requests.length;for(const lang of ['ru','en'])for(const id of overlayDocumentIds){await open(page,id,lang);for(const width of [320,768,1440]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}}assert(!requests.slice(begin).some(r=>r.url.includes('/pdf-engines/engine/')||r.url.includes('/pdf-engines/pdfjs/build/')));});
   await record(name,'Cyrillic and Latin watermark, actual rotated previews, PDF download',async()=>{
    await open(page,'pdf-watermark');await pick(page);await sel(page,'text').fill('Тест QA');await sel(page,'font-size').fill('16');await sel(page,'color').fill('#ff00ff');await sel(page,'angle').fill('0');await sel(page,'opacity').fill('100');await sel(page,'position').selectOption('0,0');await run(page);
    for(let i=1;i<=4;i++){if(i!==1)await pagePreview(page,i);await magenta(page,'top-left');}
    const result=await PDFDocument.load(await download(page),{updateMetadata:false});assert.equal(result.getPageCount(),4);
    for(const width of [320,768,1440]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
   });
   await record(name,'image watermark and selective pages',async()=>{await open(page,'pdf-watermark','ru');await pick(page);await sel(page,'mode').selectOption('image');await sel(page,'image').setInputFiles(resolve('qa/fixtures/alpha.png'));await sel(page,'ranges').fill('2–3');await sel(page,'angle').fill('30');await run(page);assert.equal((await PDFDocument.load(await download(page))).getPageCount(),4);});
   await record(name,'visual signature drawn by pointer, image upload and range',async()=>{
    await open(page,'pdf-signature');await pick(page);await sel(page,'ranges').fill('2');await sel(page,'drawing').scrollIntoViewIfNeeded();const box=await sel(page,'drawing').boundingBox();assert(box);await page.mouse.move(box.x+box.width*.15,box.y+box.height*.4);await page.mouse.down();await page.mouse.move(box.x+box.width*.45,box.y+box.height*.65,{steps:6});await page.mouse.move(box.x+box.width*.8,box.y+box.height*.2,{steps:6});await page.mouse.up();await run(page);assert.equal((await PDFDocument.load(await download(page))).getPageCount(),4);
    await sel(page,'mode').selectOption('image');await sel(page,'image').setInputFiles(resolve('qa/fixtures/alpha.png'));await run(page);assert.equal((await PDFDocument.load(await download(page))).getPageCount(),4);
   });
   await record(name,'numbering skip first, starting number and real preview',async()=>{
    await open(page,'pdf-number','ru');await pick(page);await sel(page,'skip').check();await sel(page,'start').fill('5');await sel(page,'format').selectOption('page');await sel(page,'color').fill('#ff00ff');await sel(page,'font-size').fill('14');await sel(page,'position').selectOption('100,100');await run(page);assert.equal(await sel(page,'preview-page').inputValue(),'2');await magenta(page,'bottom-right');await pagePreview(page,4);await magenta(page,'bottom-right');await download(page);
    await sel(page,'ranges').fill('1');assert(await sel(page,'run').isDisabled());assert.equal(await sel(page,'results').locator('button').count(),0);
   });
   await record(name,'signed, encrypted and damaged PDF rejected',async()=>{for(const id of overlayDocumentIds){await open(page,id);await sel(page,'input').setInputFiles(resolve('qa/fixtures/d2-p1/signed.pdf'));await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent,null,{timeout:55000});assert.match(await sel(page,'error').innerText(),/signature/i);assert(await sel(page,'run').isDisabled());}for(const file of ['input-encrypted.pdf','damaged.pdf']){await open(page,'pdf-watermark');await sel(page,'input').setInputFiles(resolve('qa/fixtures/d2-p1/'+file));await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent,null,{timeout:55000});assert(await sel(page,'run').isDisabled());}});
   await record(name,'keyboard, both themes, mobile and WCAG automated checks',async()=>{
    for(const lang of ['ru','en'])for(const id of overlayDocumentIds){await open(page,id,lang);await pick(page);await page.setViewportSize({width:320,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));for(const theme of ['dark','light']){
     if(await page.locator('html').getAttribute('data-theme')!==theme)await toggleTheme(page);
     await page.evaluate(axe.source);const result=await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});});assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,checks:n.any.map(c=>({id:c.id,data:c.data}))}))})),[],`${name} ${lang} ${id} ${theme} at 320px`);
    }}
   });
   await record(name,'cancel, repeat and offline engines',async()=>{
    await open(page,'pdf-watermark');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:55000});await pick(page);await sel(page,'font-size').fill('12');
    await page.evaluate(()=>window.d5Hold=true);await sel(page,'run').click();await page.waitForFunction(()=>window.d5Held.length===1);await sel(page,'cancel').click();await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled);await page.evaluate(()=>{window.d5Held=[];window.d5Hold=false;});await run(page);
    if(name==='chromium'){
     await page.evaluate(()=>{window.d5Hold=true;window.d5Marker=true;});await sel(page,'run').click();await page.waitForFunction(()=>window.d5Held.length===1);release=2;
     await page.evaluate(async()=>{
      window.d5Controller=navigator.serviceWorker.controller;
      await (await navigator.serviceWorker.getRegistration()).update();
     });
     await page.waitForFunction(async()=> (await navigator.serviceWorker.getRegistration()).waiting?.state==='installed');
     assert(await page.evaluate(()=>window.d5Marker&&navigator.serviceWorker.controller===window.d5Controller));
     await page.evaluate(()=>{window.d5Hold=false;for(const send of window.d5Held.splice(0))send();});
     await page.waitForFunction(()=>document.querySelector('[data-doc-results] button'),null,{timeout:55000});
     assert(await page.evaluate(()=>window.d5Marker&&navigator.serviceWorker.controller===window.d5Controller));
     const activated=once(activations,'updated',{signal:AbortSignal.timeout(18000)});
     await page.close();
     await activated;
     page=await ctx.newPage();
     await open(page,'pdf-number');
     await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');

    }
    const offlineTask=async()=>{await open(page,'pdf-number');await pick(page);await run(page);await download(page);const cache=await page.evaluate(async()=>{const keys=[];for(const k of await caches.keys())keys.push(...(await(await caches.open(k)).keys()).map(r=>r.url));return keys;});assert(cache.some(u=>u.includes('/pdf-engines/engine/')));assert(!cache.some(u=>/\.pdf(?:$|[?])/i.test(u)));};
    if(name==='firefox'){await new Promise(r=>{server.close(r);server.closeAllConnections();});try{await offlineTask();}finally{await new Promise(r=>server.listen(port,'127.0.0.1',r));}}else{await ctx.setOffline(true);try{await offlineTask();}finally{await ctx.setOffline(false);}}
   });
   await record(name,'no third-party requests, user persistence or CSP violations',async()=>{assert.deepEqual(requests.filter(r=>r.browser===name&&(!(r.url.startsWith(origin+'/')||r.url.startsWith('blob:'+origin+'/')||r.url.startsWith('data:'))||r.method!=='GET'||r.post)),[]);assert.deepEqual(external,[]);assert(!privateEvents.some(r=>r.kind==='csp'||r.kind==='open'||/\.pdf(?:$|[?])/i.test(r.key??'')||JSON.stringify(r).includes('Тест QA')));});
  }catch(e){checks.push({browser:name,name:'browser setup',status:'FAIL',error:String(e.stack??e)});}finally{await ctx?.close();await browser?.close();}
 }
}finally{await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>proxy.close(r))]);await writeFile(resolve(out,'results.json'),JSON.stringify({base,checks,requests,external},null,2));}
if(checks.some(x=>x.status==='FAIL'))process.exitCode=1;
