import { toggleTheme } from './theme.mjs';
// Real built application; real Worker/Canvas, actual downloads. No deployment.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import {base} from '../scripts/base.mjs';
import {ensureDirectionDist} from './direction-dist.mjs';
const dist=resolve('dist'), dir=resolve('qa-results/a2-1-photo'), fx=resolve('qa-results/a2-1-fixtures');
await mkdir(dir,{recursive:true});
const manifest=[],http=[],external=[];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.wasm':'application/wasm','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain','.json':'application/json'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;http.push({method:req.method,url:req.url});
 if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();
 const fp=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
 if(!fp.startsWith(dist+sep))return res.writeHead(404).end();
 try{const bytes=await readFile(fp);res.writeHead(200,{'Content-Type':mime[extname(fp)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes);}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,url=origin+base.slice(0,-1);
const deny=createServer((req,res)=>{external.push(req.url);res.writeHead(502).end();});
deny.on('connect',(req,s)=>{external.push(req.url);s.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await new Promise(r=>deny.listen(0,'127.0.0.1',r));
const proxy={server:'http://127.0.0.1:'+deny.address().port,bypass:'127.0.0.1'};
const sources=names=>names.map(n=>resolve(fx,n));
const route=(lang,rootUrl=url)=>rootUrl+(lang==='en'?'/en':'')+'/photo-to-pdf/';
const local=(u,allowedOrigin=origin)=>u.startsWith(allowedOrigin+'/')||u.startsWith('blob:'+allowedOrigin+'/')||u.startsWith('data:');
function startStaticServer(rootDir){
 const srv=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;http.push({method:req.method,url:req.url});
  if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();
  const fp=resolve(rootDir,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
  if(!fp.startsWith(rootDir+sep))return res.writeHead(404).end();
  try{const bytes=await readFile(fp);res.writeHead(200,{'Content-Type':mime[extname(fp)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes);}catch{res.writeHead(404).end();}
 });
 return new Promise(r=>srv.listen(0,'127.0.0.1',()=>r({srv,srvOrigin:'http://127.0.0.1:'+srv.address().port})));
}
async function context(b,offline=false,fallback=false){
 const c=await b.newContext({acceptDownloads:true,serviceWorkers:offline?'allow':'block',colorScheme:'light'});
 c.setDefaultTimeout(30000);
 const requests=[];c.on('request',r=>requests.push({url:r.url(),method:r.method()}));
 await c.addInitScript(({fallback})=>{
  localStorage.setItem('image-tools.analytics-consent.v1','allowed');
  const state=window.__a21={urls:new Set(),workers:[],writes:[]};
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=b=>{const u=create(b);state.urls.add(u);return u;};
  URL.revokeObjectURL=u=>{state.urls.delete(u);return revoke(u);};
  const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){state.writes.push({key:k,value:String(v)});return set.call(this,k,v);};
  const Worker0=window.Worker;
  window.Worker=class extends Worker0{
   constructor(...args){if(fallback)throw new Error('test: Worker unavailable');super(...args);this.record={tool:null,terminated:false,stages:[]};state.workers.push(this.record);this.addEventListener('message',e=>{this.record.stages.push(e.data?.stage??e.data?.type);});}
   postMessage(data,...args){this.record.tool=data?.job?.tool??null;return super.postMessage(data,...args);}
   terminate(){this.record.terminated=true;return super.terminate();}
  };
 },{fallback});
 return {c,requests};
}
async function open(p,lang='en',rootUrl=url){
 await p.goto(route(lang,rootUrl),{waitUntil:'load'});
 await p.locator('#tool-file-input').waitFor({state:'attached'});
 assert.equal(await p.locator('html').getAttribute('lang'),lang);
 assert.equal(await p.evaluate(()=>typeof window.ym),'undefined');
 assert.ok(await p.locator('meta[http-equiv="Content-Security-Policy"]').count());
}
async function pick(p,files){
 await p.locator('#tool-file-input').setInputFiles(files);
 await p.waitForFunction(n=>document.querySelectorAll('#queue-tabs .q-tab').length===n&&!document.querySelector('#compress-start').disabled,files.length);
}
async function run(p,ok=true){
 await p.locator('#compress-start').click();
 await p.waitForFunction(()=>!document.querySelector('#compress-download').hidden||!document.querySelector('#compression-error').hidden);
 if(ok){
  assert.ok(await p.locator('#compress-download').isVisible(),await p.locator('#compression-error').textContent());
 }else{
  assert.ok(await p.locator('#compression-error').isVisible());
  assert.ok(!await p.locator('#compress-download').isVisible());
 }
}
async function save(p,name,files,mode='fit'){
 const pending=p.waitForEvent('download');await p.locator('#compress-download').click();const d=await pending;
 assert.equal(await d.failure(),null);const bytes=await readFile(await d.path());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 const pdf=name+'.pdf';await writeFile(resolve(dir,pdf),bytes);manifest.push({pdf,sources:files,mode});
}
async function fit(p){await p.locator('[data-pdf-format="fit"]').click();}
async function privacy(p,requests,allowCache=false,allowedOrigin=origin){
 assert.ok(requests.every(r=>local(r.url,allowedOrigin)&&r.method==='GET'),JSON.stringify(requests.filter(r=>!local(r.url,allowedOrigin)||r.method!=='GET')));
 const storage=await p.evaluate(async()=>({
  local:Object.keys(localStorage),session:Object.keys(sessionStorage),
  db:typeof indexedDB.databases==='function'?(await indexedDB.databases()).map(x=>x.name):[],
  cache:await caches.keys(),writes:window.__a21.writes,ym:typeof window.ym
 }));
 assert.equal(storage.ym,'undefined');assert.equal(storage.session.length,0);assert.equal(storage.db.length,0);
 assert.ok(storage.writes.every(x=>x.value.length<128&&!x.value.includes('PRIVATE_')));
 if(!allowCache)assert.equal(storage.cache.length,0);
}
const all=sources([...Array.from({length:8},(_,i)=>'exif-'+(i+1)+'.jpg'),'metadata.jpg','icc.jpg','gamma.jpg','cmyk.jpg','gray.jpg','alpha.png','alpha.webp','opaque.webp','icc.png']);
let failed=0;
try{
 for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
  const b=await engine.launch({proxy});
  try{
   const {c,requests}=await context(b);const p=await c.newPage();
   try{
    await open(p);await pick(p,all);await fit(p);await run(p);await save(p,name+'-all',all);
    await p.locator('#queue-clear').click();assert.ok(!await p.locator('#compress-download').isVisible());
    await p.waitForFunction(()=>window.__a21.urls.size===0);
    const reordered=sources(['exif-1.jpg','alpha.png','exif-8.jpg']);
    await pick(p,reordered);await p.locator('#queue-tabs .q-tab').nth(2).click();
    await p.locator('#pdf-move-prev').click();await p.locator('#pdf-move-prev').click();
    await p.locator('[data-pdf-format="a4"]').click();await p.locator('[data-pdf-orient="landscape"]').click();await p.locator('#pdf-margin').fill('20');
    await run(p);await save(p,name+'-reordered',[reordered[2],reordered[0],reordered[1]],'a4');
    for(const n of ['short.jpg','early-eoi.jpg','no-eoi.jpg','bad-table.jpg','progressive-short.jpg','bad.png','bad.webp','budget.png']){
     await open(p);await p.locator('#tool-file-input').setInputFiles(sources([n]));
     // Malformed headers may be rejected before assembly. In either case no PDF.
     await p.waitForFunction(()=>!document.querySelector('#compress-start').disabled||!document.querySelector('#tool-alert').hidden);
     if(await p.locator('#compress-start').isEnabled())await run(p,false);
     assert.ok(!await p.locator('#compress-download').isVisible(),n);
    }
    await open(p);await pick(p,sources(['exif-1.jpg','short.jpg']));await run(p,false);
    for(const lang of ['ru','en']){
     await open(p,lang);await pick(p,sources(['exif-6.jpg']));
     for(const width of [320,1440]){
      await p.setViewportSize({width,height:900});
      const old=await p.locator('html').getAttribute('data-theme');await toggleTheme(p);
      assert.notEqual(await p.locator('html').getAttribute('data-theme'),old);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     }
    }
    // Chromium: exercise actual large native Worker processing and cancellation.
    if(name==='chromium'){
     for(const n of ['12mp.jpg','24mp.jpg']){
      await open(p);const files=[resolve('qa/fixtures',n)];await pick(p,files);await fit(p);await run(p);await save(p,name+'-'+n,files);
     }
     await open(p);
     const bytes=await readFile('qa/fixtures/24mp.jpg');
     await p.locator('#tool-file-input').setInputFiles(Array.from({length:4},(_,i)=>({name:'large-'+i+'.jpg',mimeType:'image/jpeg',buffer:bytes})));
     await p.waitForFunction(()=>document.querySelectorAll('#queue-tabs .q-tab').length===4&&!document.querySelector('#compress-start').disabled);
     await p.locator('#compress-start').click();
     await p.waitForFunction(()=>window.__a21.workers.some(w=>w.tool==='photo-to-pdf'&&!w.terminated)&&!document.querySelector('#compress-cancel').hidden);
     await p.locator('#compress-cancel').click();
     await p.waitForFunction(()=>document.querySelector('#compress-cancel').hidden);
     assert.ok(!await p.locator('#compress-download').isVisible());
     assert.ok(await p.evaluate(()=>window.__a21.workers.filter(w=>w.tool==='photo-to-pdf').every(w=>w.terminated)));
     await p.locator('#queue-clear').click();
     const small=sources(['exif-1.jpg','alpha.webp']);await pick(p,small);await fit(p);await run(p);await save(p,name+'-after-cancel',small);
     await p.locator('#queue-clear').click();await p.waitForFunction(()=>window.__a21.urls.size===0);
    }
    assert.ok(await p.evaluate(()=>window.__a21.workers.filter(w=>w.tool==='photo-to-pdf').every(w=>w.terminated)));
    await privacy(p,requests);console.log('PASS A2-1',name,'production export, corruption, ordering, themes, privacy');
   }finally{await c.close();}
   if(name==='chromium'){
    const {c,requests}=await context(b,false,true);
    try{const p=await c.newPage(),files=sources(['exif-6.jpg','alpha.webp']);await open(p);await pick(p,files);await fit(p);await run(p);await save(p,'dom-fallback',files);await privacy(p,requests);}
    finally{await c.close();}
    const photoDist=ensureDirectionDist('photo',base);
    const {srv:photoServer,srvOrigin:photoOrigin}=await startStaticServer(photoDist);
    const photoUrl=photoOrigin+base.slice(0,-1);
    const off=await context(b,true);
    try{
     const p=await off.c.newPage();await open(p,'en',photoUrl);
     await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
     await off.c.setOffline(true);
     await open(p,'en',photoUrl);const files=sources(['metadata.jpg','alpha.png']);await pick(p,files);await fit(p);await run(p);await save(p,'offline',files);
     await privacy(p,off.requests,true,photoOrigin);
     assert.ok(await p.evaluate(async()=>{for(const n of await caches.keys())for(const k of await (await caches.open(n)).keys())if(!k.url.startsWith(location.origin+'/')||k.method!=='GET'||k.url.includes('PRIVATE_')||k.url.includes('metadata.jpg'))return false;return true;}));
     console.log('PASS A2-1 Chromium offline (dist-photo) and DOM fallback');
    }finally{await off.c.close();photoServer.closeAllConnections();await new Promise(r=>photoServer.close(r));}
   }
  }catch(e){failed++;console.error('FAIL A2-1',name,e.stack??e);}
  finally{await b.close();}
 }
 assert.equal(failed,0);assert.equal(external.length,0,JSON.stringify(external));assert.ok(http.every(r=>r.method==='GET'));
 assert.ok(manifest.length>=11,JSON.stringify(manifest.map(x=>x.pdf)));
}finally{
 await writeFile(resolve(dir,'manifest.json'),JSON.stringify(manifest,null,2));
 await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>deny.close(r))]);
}
