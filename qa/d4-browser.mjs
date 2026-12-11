import {toggleTheme} from './theme.mjs';
import {swUpdateProbe} from './sw-update.mjs';
// Run after standard production build; all browsers use the accepted local engines.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import axe from 'axe-core';
import { PDFDocument } from 'pdf-lib';
import {base} from '../scripts/base.mjs';
import {ensureDirectionDist} from './direction-dist.mjs';
import {activeDocumentIds,securityDocumentIds,plannedDocumentTools,documentToolPath} from '../src/documents/registry.ts';
import {approvedPdfAssets,sha256} from '../scripts/pdf-assets.mjs';
const out=resolve(process.env.D4_BROWSER_RESULTS??'qa-results/d4-browser');await mkdir(out,{recursive:true});
const dist=ensureDirectionDist('documents',base),fixture=name=>resolve('qa/fixtures',name),checks=[],requests=[],serverRequests=[],external=[],versions={};let release=1,phase="setup";
const updates=swUpdateProbe(base,"d4");
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.bcmap':'application/octet-stream'};
const server=createServer(async(req,res)=>{serverRequests.push({phase,method:req.method,url:req.url,body:!!req.headers['content-length']});try{const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();if(updates.respond(url,res))return;const target=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));if(!target.startsWith(dist+sep))return res.writeHead(404).end();let data=await readFile(target);if(path===base+"sw.js")data=updates.decorate(data,release);res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-QA-Release':String(release)}).end(data);}catch{res.writeHead(404).end();}});
const proxy=createServer((req,res)=>{external.push([req.method,req.url]);res.writeHead(502).end();});proxy.on('connect',(req,socket)=>{external.push(['CONNECT',req.url]);socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await Promise.all([new Promise(r=>server.listen(0,'127.0.0.1',r)),new Promise(r=>proxy.listen(0,'127.0.0.1',r))]);
const port=server.address().port,origin='http://127.0.0.1:'+port,root=origin+base,route=(id,lang='en')=>origin+base.slice(0,-1)+documentToolPath(id,lang);
const proxyOptions={server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1'};
const local=u=>u.startsWith(origin+'/')||u.startsWith('blob:'+origin+'/')||u.startsWith('data:');
const sel=(page,key)=>page.locator(`[data-doc-${key}]`);
async function record(browser,name,fn){if(process.env.D4_CASE&&!name.includes(process.env.D4_CASE))return;phase=name;try{const evidence=await fn();checks.push({browser,name,status:'PASS',evidence});console.log('PASS',browser,name);}catch(e){checks.push({browser,name,status:'FAIL',error:String(e.stack??e)});console.error('FAIL',browser,name,e.message);}}
const corpus=JSON.parse(await readFile('qa/fixtures/d4/corpus.json','utf8'));
const fixtureHashes=JSON.parse(await readFile('qa/fixtures/d4/SHA256.json','utf8'));
assert.equal(sha256(await readFile(corpus['photo-flate.pdf'])),fixtureHashes['photo-flate.pdf']);
async function open(page,id,lang='en'){assert.equal((await page.goto(route(id,lang),{waitUntil:'domcontentloaded'})).status(),200);await sel(page,'input').waitFor({state:'attached'});assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.evaluate(()=>typeof window.ym),'undefined');assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);}
async function pick(page,f){await sel(page,'input').setInputFiles(resolve(corpus[f]));await sel(page,'run').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-doc-run]').disabled);}
async function run(page){await page.waitForFunction(()=>!document.querySelector('[data-doc-run]').disabled);await sel(page,'run').press('Enter');await page.waitForFunction(()=>!document.querySelector('[data-doc-cancel]').disabled||document.querySelector('[data-doc-error]').textContent||document.querySelector('[data-doc-results] button'));await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled&&(document.querySelector('[data-doc-error]').textContent||document.querySelector('[data-doc-results] button')),null,{timeout:55000});assert.equal(await sel(page,'error').innerText(),'');}
async function error(page,pattern){await sel(page,'run').click();await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled&&document.querySelector('[data-doc-error]').textContent,null,{timeout:55000});assert.match(await sel(page,'error').innerText(),pattern);assert.equal(await sel(page,'results').locator('button').count(),0);}
async function download(page,button){const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);assert.equal(await d.failure(),null);return {name:d.suggestedFilename(),bytes:await readFile(await d.path())};}
const result=page=>sel(page,'results').locator('button').first();
const password='QA-Привет-🔐-12345';
try{
 await record('static','28 documents sitemap URLs, active and planned routes, engine hashes',async()=>{const sitemap=await(await fetch(root+'sitemap.xml')).text();assert.equal((sitemap.match(/<loc>/g)??[]).length,28);for(const lang of ['ru','en']){for(const id of activeDocumentIds){const r=await fetch(route(id,lang));assert.equal(r.status,200);assert((await r.text()).includes('Content-Security-Policy'));assert(sitemap.includes(documentToolPath(id,lang)));}for(const t of plannedDocumentTools){assert.equal((await fetch(route(t.id,lang))).status,404);assert(!sitemap.includes(documentToolPath(t.id,lang)));}}for(const [f,h] of Object.entries(approvedPdfAssets))assert.equal(sha256(await readFile(resolve(dist,'pdf-engines',f))),h);});
 for(const [name,type] of Object.entries({chromium,firefox,webkit})){
  if(process.env.D4_BROWSER&&name!==process.env.D4_BROWSER)continue;
  let browser,ctx;release=1;try{
   browser=await type.launch({proxy:proxyOptions});versions[name]=browser.version();ctx=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:900}});ctx.setDefaultTimeout(25000);
   ctx.on('request',r=>requests.push({browser:name,phase,url:r.url(),method:r.method(),post:r.postData()!==null}));
   const privacy=[];await ctx.exposeFunction('d4Privacy',v=>privacy.push(v));
   await ctx.addInitScript(()=>{try{localStorage.setItem('image-tools.analytics-consent.v1','allowed');}catch{}window.d4Workers=[];window.d4Held=[];window.d4Hold=false;const Native=Worker;window.Worker=class extends Native{constructor(...a){super(...a);this.record={terminated:false};window.d4Workers.push(this.record);}postMessage(...a){if(window.d4Hold&&a[0]?.job?.operation==='pdf-compress'){window.d4Held.push(()=>super.postMessage(...a));return;}return super.postMessage(...a);}terminate(){this.record.terminated=true;return super.terminate();}};for(const [p,k] of [[Storage.prototype,'setItem'],[IDBFactory.prototype,'open'],[Cache.prototype,'put']]){const original=p[k];p[k]=function(...a){void window.d4Privacy({kind:k,key:typeof a[0]==='string'?a[0]:a[0]?.url,value:k==='setItem'?String(a[1]):undefined});return original.apply(this,a);};}addEventListener('securitypolicyviolation',e=>void window.d4Privacy({kind:'csp',key:e.violatedDirective}));});
   let page=await ctx.newPage();
   await record(name,'empty routes, lazy engines, RU/EN, dark/light, 320px and axe',async()=>{const from=requests.length;for(const lang of ['ru','en'])for(const id of securityDocumentIds){await open(page,id,lang);await pick(page,'small.pdf');for(const width of [320,768,1440,1920]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}for(const scheme of ['dark','light']){
    if(await page.locator('html').getAttribute('data-theme')!==scheme)await toggleTheme(page);
    assert.equal(await page.locator('html').getAttribute('data-theme'),scheme);
    await page.evaluate(axe.source);const a=await page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
    return window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});});assert.deepEqual(a.violations.map(v=>v.id),[]);}}assert(!requests.slice(from).some(r=>r.url.includes('/pdf-engines/engine/')));});
   let encrypted,ownerPassword;
   await record(name,'AES-256 protection Unicode, owner export, roundtrip',async()=>{await open(page,'pdf-protect');await pick(page,'small.pdf');assert.match(await sel(page,'owner').inputValue(),/^[a-f0-9]{48}$/);const saved=await download(page,sel(page,'owner-save'));ownerPassword=await sel(page,'owner').inputValue();assert.equal(saved.bytes.toString(),ownerPassword);await page.locator('[data-secret-toggle="password"]').click();assert.equal(await sel(page,'password').getAttribute('type'),'text');await sel(page,'password').fill('😀'.repeat(32));await sel(page,'confirmation').fill('😀'.repeat(32));await error(page,/127|password/i);await sel(page,'password').fill(password);await sel(page,'confirmation').fill('different');await error(page,/match|password/i);await sel(page,'confirmation').fill(password);await run(page);encrypted=await download(page,result(page));assert(encrypted.bytes.includes(Buffer.from('/Encrypt')));assert.equal(await sel(page,'password').inputValue(),'');assert(await page.evaluate(()=>window.d4Workers.length>0&&window.d4Workers.every(w=>w.terminated)));});
   await record(name,'known password wrong / correct; clear PDF error',async()=>{assert(encrypted);await open(page,'pdf-unlock');await sel(page,'input').setInputFiles({name:'protected.pdf',mimeType:'application/pdf',buffer:encrypted.bytes});await page.waitForFunction(()=>!document.querySelector('[data-doc-run]').disabled);await sel(page,'password').fill('bad');await error(page,/password/i);await sel(page,'password').fill(password);await run(page);const plain=await download(page,result(page));assert(!plain.bytes.includes(Buffer.from('/Encrypt')));
   await sel(page,'password').fill(ownerPassword);await run(page);
   const byOwner=await download(page,result(page));
   assert(!byOwner.bytes.includes(Buffer.from('/Encrypt')));
   const sizes=async bytes=>(await PDFDocument.load(bytes)).getPages().map(p=>p.getSize());
   assert.deepEqual(await sizes(byOwner.bytes),await sizes(plain.bytes));
   assert.deepEqual(await sizes(plain.bytes),await sizes(await readFile(corpus['small.pdf'])));
   await open(page,'pdf-unlock');await pick(page,'small.pdf');await error(page,/encrypt|protect|password/i);});
   await record(name,'compression default and explicit lossy; actual bytes',async()=>{await open(page,'pdf-compress');await pick(page,'photo-flate.pdf');assert(await page.locator('input[value="structural"]').isChecked());await run(page);const a=await download(page,result(page));assert(a.bytes.length<= (await readFile(corpus['photo-flate.pdf'])).length);for(const [quality,expected] of [[90,35330],[75,22968],[55,18834]]){
    await page.locator(`input[value="jpeg${quality}"]`).check();await run(page);
    const resultDownload=await download(page,result(page));
    assert.equal(resultDownload.bytes.length,expected);
    const summary=await sel(page,'summary').innerText();
    assert(summary.includes('JPEG '+quality)&&summary.includes(expected.toLocaleString('en')));
   }});
   await record(name,'exact target and unreachable alternative',async()=>{await open(page,'pdf-compress-target');await pick(page,'photo-flate.pdf');await sel(page,'unit').selectOption('KiB');await sel(page,'lossy').check();await sel(page,'target').fill(String(35330/1024));await run(page);assert.match(await sel(page,'summary').innerText(),/Target size reached/);assert.equal((await download(page,result(page))).bytes.length,35330);await sel(page,'target').fill(String(18833/1024));await run(page);assert.match(await sel(page,'summary').innerText(),/cannot be reached/);assert.match(await result(page).innerText(),/alternative/);assert.equal((await download(page,result(page))).bytes.length,18834);});
   await record(name,'signed and damaged files blocked',async()=>{for(const id of ['pdf-protect','pdf-compress','pdf-compress-target']){await open(page,id);await pick(page,'signed.pdf');if(id==='pdf-protect'){await sel(page,'password').fill(password);await sel(page,'confirmation').fill(password);}await error(page,/signature|signed/i);}await open(page,'pdf-compress');await pick(page,'recoverable.pdf');await error(page,/PDF|damaged|read/i);});
   await record(name,'cancel, repeat, offline prep and same-pack SW update',async()=>{await open(page,'pdf-compress');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await sel(page,'offline').click();await page.waitForFunction(()=>document.querySelector('[data-doc-offline-status]').textContent.includes('cached for offline use'),null,{timeout:50000});await pick(page,'photo-flate.pdf');await page.evaluate(()=>window.d4Hold=true);await sel(page,'run').click();await page.waitForFunction(()=>window.d4Held.length===1);await sel(page,'cancel').click();await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled);await page.evaluate(()=>{window.d4Held=[];window.d4Hold=false;});await run(page);const before=await download(page,result(page));const previous=await updates.capture(page);assert(previous.packPaths.includes(base+'pdf-engines/engine/qpdf.wasm'));await page.evaluate(()=>{window.d4Hold=true;window.d4Marker=true;});await sel(page,'run').click();await page.waitForFunction(()=>window.d4Held.length===1);release=2;
    await page.evaluate(async()=> (await navigator.serviceWorker.getRegistration()).update());
    await updates.waitInstalled(page);await updates.assertWaiting(page,previous,release);
    assert(await page.evaluate(()=>window.d4Marker));assert(await sel(page,'cancel').isEnabled());
    await page.evaluate(()=>{window.d4Hold=false;for(const send of window.d4Held.splice(0))send();});
    await page.waitForFunction(()=>document.querySelector('[data-doc-results] button')&&document.querySelector('[data-doc-cancel]').disabled,null,{timeout:50000});
    assert.equal(await sel(page,'error').innerText(),'');assert(await page.evaluate(()=>window.d4Marker));
    const after=await download(page,result(page));
    assert.equal(after.bytes.length,before.bytes.length);
    const sizes=async bytes=>(await PDFDocument.load(bytes)).getPages().map(p=>p.getSize());
    assert.deepEqual(await sizes(after.bytes),await sizes(before.bytes));
    await updates.assertWaiting(page,previous,release);
    await updates.closeLastAndActivate(page,release);
    page=await ctx.newPage();await open(page,'pdf-compress');await updates.assertActivated(page,previous,release);
    const offlineTask=async()=>{await open(page,'pdf-compress');await pick(page,'small.pdf');await run(page);const output=await download(page,result(page));assert.deepEqual(await sizes(output.bytes),await sizes(await readFile(corpus['small.pdf'])));const cache=await page.evaluate(async()=>{const a=[];for(const k of await caches.keys())a.push(...(await(await caches.open(k)).keys()).map(r=>r.url));return a;});assert(cache.some(u=>u.includes('/pdf-engines/engine/')));assert(!cache.some(u=>u.endsWith('.pdf')));};if(name==='firefox'){await new Promise(r=>{server.close(r);server.closeAllConnections();});try{await offlineTask();}finally{await new Promise(r=>server.listen(port,'127.0.0.1',r));}}else{await ctx.setOffline(true);try{await offlineTask();}finally{await ctx.setOffline(false);}}});
   await record(name,'no third-party requests, user content persistence or CSP violations',async()=>{assert.deepEqual(requests.filter(r=>r.browser===name&&(!local(r.url)||r.method!=='GET'||r.post)),[]);assert.deepEqual(external,[]);assert(!privacy.some(r=>r.kind==='csp'||r.kind==='open'||JSON.stringify(r).includes(password)||(ownerPassword&&JSON.stringify(r).includes(ownerPassword))||/\.pdf(?:$|[?])/i.test(r.key??'')));});
  }catch(e){checks.push({browser:name,name:'browser setup',status:'FAIL',error:String(e.stack??e)});}finally{await ctx?.close();await browser?.close();}
 }
}finally{await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>proxy.close(r))]);await writeFile(resolve(out,'results.json'),JSON.stringify({base,versions,checks,requests,serverRequests,external},null,2));}
if(checks.some(x=>x.status==='FAIL'))process.exitCode=1;
