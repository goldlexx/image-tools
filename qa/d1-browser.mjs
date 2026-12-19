// Run on a REAL production build: VITE_YM_ID=99999999 npm run build
// Then node qa/d1-browser.mjs. Repeat with IMAGE_TOOLS_BASE=/image-tools/.
// This script never deploys. The analytics endpoint is intercepted locally.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import axe from 'axe-core';
import { base } from '../scripts/base.mjs';
import { ensureDirectionDist } from './direction-dist.mjs';
import { tools } from '../src/tools.ts';
import { plannedDocumentTools } from '../src/documents/registry.ts';
const resultDir = resolve(process.env.D1_QA_DIR ?? 'qa-results/d1'); await mkdir(resultDir,{recursive:true});
const dist=resolve('dist');
const metricaTag='https://mc.yandex.ru/metrika/tag.js';
const stubPath=base+'__d1-metrica.js';
const stubBody='window.__d1Metrica = true; window.__d1YmCalls = []; window.ym = (...a) => window.__d1YmCalls.push(a);';
const network = { browsers: [], http: [], proxy: [], proxyPhases: [], versions: {} };
let activeBrowser='setup', phase='setup';
function logProxy(method,url){network.proxy.push([method,url]);network.proxyPhases.push({browser:activeBrowser,phase,method,url});console.error('DENY PROXY',activeBrowser,phase,method,url);}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.wasm':'application/wasm','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.xml':'application/xml; charset=utf-8'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  res.once('finish',()=>network.http.push({url:req.url,method:req.method,status:res.statusCode,dest:req.headers['sec-fetch-dest']}));
  if(path===stubPath)return res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'}).end(stubBody);
  if(!path.startsWith(base))return res.writeHead(404).end();
  const fp=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
  if(!fp.startsWith(dist+sep))return res.writeHead(404).end();
  try { const bytes=await readFile(fp);res.writeHead(200,{'Content-Type':mime[extname(fp)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes); }
  catch {res.writeHead(404,{'Content-Type':'text/html'}).end(await readFile(resolve(dist,'404.html')));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port; const url=origin+base.slice(0,-1);
const denyProxy=createServer((req,res)=>{logProxy(req.method,req.url);res.writeHead(502).end();});
denyProxy.on('connect',(req,socket)=>{logProxy('CONNECT',req.url);socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
await new Promise(r=>denyProxy.listen(0,'127.0.0.1',r));
const proxy={server:'http://127.0.0.1:'+denyProxy.address().port,bypass:'127.0.0.1'};
const report=[];
const offlinePaths=['/','/en/','/photo-to-pdf/','/en/photo-to-pdf/','/compress/','/heic-to-jpg/'];
function startDistServer(rootDir) {
  const srv = createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    if(!path.startsWith(base))return res.writeHead(404).end();
    const fp=resolve(rootDir,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
    if(!fp.startsWith(rootDir+sep))return res.writeHead(404).end();
    try { const bytes=await readFile(fp);res.writeHead(200,{'Content-Type':mime[extname(fp)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes); }
    catch {res.writeHead(404,{'Content-Type':'text/html'}).end(await readFile(resolve(rootDir,'404.html')));}
  });
  return new Promise(r=>srv.listen(0,'127.0.0.1',()=>r({ srv, origin:'http://127.0.0.1:'+srv.address().port })));
}
const localResource=value=>value.startsWith(origin+'/')||value.startsWith('blob:'+origin+'/')||value.startsWith('data:');
function docPath(lang){return lang==='en'?'/en/documents/':'/documents/';}
function privateAssertions(page){return page.evaluate(()=>({ym:typeof window.ym,csp:!!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),consent:localStorage.getItem('image-tools.analytics-consent.v1')}));}
let failurePage;
async function record(browser,name,fn){
  phase=name;
  try{await fn();report.push({browser,name,status:'PASS'});console.log('PASS',browser,name);}catch(error){
    report.push({browser,name,status:'FAIL',error:String(error.stack??error)});
    await failurePage?.screenshot({path:resolve(resultDir,`${browser}-failure-${report.length}.png`),caret:'initial',timeout:2000}).catch(()=>{});
    console.error('FAIL',browser,name,String(error));
  }
}
try {
  const sitemap=await (await fetch(url+'/sitemap.xml')).text(); assert.equal((sitemap.match(/<loc>/g)??[]).length,64);
  for(const tool of plannedDocumentTools){assert.ok(!sitemap.includes('/documents/'+tool.id+'/'));assert.equal((await fetch(url+'/documents/'+tool.id+'/')).status,404);}
  for(const lang of ['ru','en'])for(const tool of tools){const rel=(lang==='en'?'/en/':'/')+tool.id+'/';assert.equal((await fetch(url+rel)).status,200);}
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    if(process.env.D1_BROWSER&&process.env.D1_BROWSER!==name)continue;
    activeBrowser=name;
    phase='launch';
    // Chromium can speculatively open TCP connections before Playwright fulfills the mocked consented PHOTO script.
    // Disable that test-browser optimization only; retain the deny proxy and all actual request assertions.
    const browser=await engine.launch({proxy,...(name==='chromium'?{args:['--disable-preconnect']}: {})});
    network.versions[name]=browser.version();
    const ctx=await browser.newContext({serviceWorkers:'block',acceptDownloads:true,colorScheme:'light'});
    ctx.setDefaultTimeout(9000);
    const page=await ctx.newPage(); const requests=[];const errors=[];
    failurePage=page;
    const observe=c=>{
      c.on('request',r=>network.browsers.push({browser:name,phase,url:r.url(),method:r.method(),fromSW:!!r.serviceWorker()}));
      c.on('requestfailed',r=>network.browsers.push({browser:name,phase,url:r.url(),error:r.failure()?.errorText}));
    };
    observe(ctx);
    page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(String(e)));
    const allowedPaths=['compress/','photo/'].map(path=>base+path);
    const stubAttempts=[];
    await ctx.exposeBinding('__d1RecordMetricaStub',({page:sourcePage},attempt)=>{
      const source=new URL(sourcePage.url());
      if(source.origin!==origin||!allowedPaths.includes(source.pathname)||attempt.tag!==metricaTag||attempt.path!==source.pathname||attempt.consent!=='allowed'){
        logProxy('UNEXPECTED_MOCK',sourcePage.url()+' → '+attempt.tag);return;
      }
      stubAttempts.push(attempt.path);
    });
    // Browser routing may fulfill the JS after Chromium has already started a speculative
    // CONNECT. Swap only the known positive fixture before native DOM insertion. Leave
    // all ineligible/unknown attempts visible to the deny proxy and interception below.
    await ctx.addInitScript(({fixtureOrigin,allowedPaths,metricaTag,stubPath})=>{
      const append=Element.prototype.append;
      Element.prototype.append=function(...nodes){
        const node=nodes.length===1 ? nodes[0] : null;
        if(node instanceof HTMLScriptElement&&node.src===metricaTag&&location.origin===fixtureOrigin&&
           allowedPaths.includes(location.pathname)&&!location.search&&!location.hash&&
           localStorage.getItem('image-tools.analytics-consent.v1')==='allowed'){
          const attempt={tag:node.src,path:location.pathname,consent:'allowed'};
          void window.__d1RecordMetricaStub(attempt);
          node.src=stubPath;
        }
        return append.apply(this,nodes);
      };
    },{fixtureOrigin:origin,allowedPaths,metricaTag,stubPath});
    await ctx.route('https://mc.yandex.ru/**',async route=>{
      logProxy('UNEXPECTED_MOCK',route.request().frame().url()+' → '+route.request().url());
      await route.abort();
    });
    for(const lang of ['ru','en'])for(const id of ['','photo','documents',...tools.map(t=>t.id)]){
      const rel=(lang==='en'?'/en/':'/')+(id?id+'/':'');
      await record(name,'direct and reload '+rel,async()=>{
        assert.equal((await page.goto(url+rel)).status(),200);
        assert.equal((await page.reload()).status(),200);
        assert.equal(page.url(),url+rel);
        assert.equal(await page.locator('html').getAttribute('lang'),lang);
        await page.locator('html[data-theme] h1:visible').first().waitFor();
      });
    }
    for(const lang of ['ru','en'])for(const width of [320,375,768,1024,1440])for(const theme of ['light','dark']){
      await record(name,`catalog ${lang} ${width}px ${theme}`,async()=>{
        requests.length=0;errors.length=0;await page.setViewportSize({width,height:900});await page.goto(url+docPath(lang));
        await page.evaluate(t=>localStorage.setItem('image-tools-theme',t),theme);await page.reload();await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
        assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.locator('.documents-grid .feat-card').count(),4);assert.equal(await page.locator('.documents-grid .compact-tile').count(),11);
        const hrefs=await page.locator('.documents-grid :is(.feat-card, .compact-tile)').evaluateAll(cards=>cards.map(card=>card.getAttribute('href')));
        const langBase=base+(lang==='en'?'en/':'');
        assert.deepEqual([...hrefs].sort(),['photo-to-pdf/','documents/pdf-merge/','documents/pdf-split/','documents/pdf-rotate/','documents/pdf-crop/','documents/pdf-organize/','documents/pdf-to-images/','documents/pdf-text/','documents/pdf-protect/','documents/pdf-unlock/','documents/pdf-compress/','documents/pdf-compress-target/','documents/pdf-watermark/','documents/pdf-signature/','documents/pdf-number/'].map(path=>langBase+path).sort());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.ok(requests.every(r=>r.startsWith(origin+'/')));assert.ok(!requests.some(r=>r.includes('/pdf-engines/')));assert.deepEqual(errors,[]);
        await page.evaluate(async()=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
        });
        await page.evaluate(axe.source);const violations=await page.evaluate(async()=> (await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));assert.deepEqual(violations,[]);
        if(name==='chromium'&&((lang==='ru'&&[320,1440].includes(width)&&theme==='light')||(lang==='en'&&width===768&&theme==='dark')))await page.screenshot({path:resolve(resultDir,`${name}-${lang}-${width}-${theme}.png`),fullPage:true,caret:'initial'});
      });
    }
    await record(name,'keyboard + theme + section links',async()=>{
      await page.goto(url+'/documents/');await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('class'),'skip-link');await page.keyboard.press('Enter');assert.equal(await page.locator(':focus').getAttribute('id'),'main-content');
      const previous=await page.locator('html').getAttribute('data-theme');await page.locator('#theme-toggle').focus();await page.keyboard.press('Space');assert.notEqual(await page.locator('html').getAttribute('data-theme'),previous);
      await page.locator('#section-images').focus();await page.keyboard.press('Enter');await page.waitForURL(url+'/photo/');assert.ok(await page.locator('#section-documents').isVisible());
      await page.goto(url+'/documents/');
      await page.locator('#lang-switch').getByRole('link',{name:'EN',exact:true}).click();
      await page.waitForURL(url+'/en/documents/');
      await page.locator('#lang-switch').getByRole('link',{name:'RU',exact:true}).click();
      await page.waitForURL(url+'/documents/');
    });
    await record(name,'privacy with prior consent, real document navigation, Photo to PDF export',async()=>{
      await page.goto(url+'/compress/');await page.evaluate(()=>localStorage.setItem('image-tools.analytics-consent.v1','allowed'));await page.reload();await page.waitForFunction(()=>window.__d1Metrica===true);
      await page.waitForFunction(()=>window.__d1YmCalls.some(x=>x[1]==='hit'&&x[2].endsWith('/compress/')));
      await page.evaluate(()=>{window.__d1Realm='old';});requests.length=0;errors.length=0;
      await page.locator('#section-documents').click();await page.waitForURL(url+'/documents/');await page.waitForLoadState('networkidle');
      assert.equal(await page.evaluate(()=>typeof window.__d1Realm),'undefined');assert.equal((await privateAssertions(page)).ym,'undefined');
      await page.locator('.documents-grid .feat-card[href$="/photo-to-pdf/"]').click();await page.waitForURL(url+'/photo-to-pdf/');await page.locator('#tool-file-input').waitFor({state:'attached'});
      assert.deepEqual(await privateAssertions(page),{ym:'undefined',csp:true,consent:'allowed'});assert.ok(await page.locator('#privacy-settings-btn').isHidden());
      await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));await page.locator('#compress-start').click();await page.locator('#compress-download').waitFor();
      const downloadP=page.waitForEvent('download');await page.locator('#compress-download').click();const download=await downloadP;const bytes=await readFile(await download.path());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
      if(name==='chromium')await page.screenshot({path:resolve(resultDir,'photo-to-pdf-export.png'),fullPage:true,caret:'initial'});
      assert.deepEqual(errors,[]);assert.ok(requests.every(localResource),requests.join('\n'));
      const storage=await page.evaluate(async()=>({keys:Object.keys(localStorage),dbs:typeof indexedDB.databases==='function'?await indexedDB.databases():[]}));assert.ok(!storage.keys.some(k=>/pdf|file|document/i.test(k)));assert.deepEqual(storage.dbs,[]);
      await page.locator('#section-images').click();await page.waitForURL(url+'/photo/');await page.waitForFunction(()=>window.__d1Metrica===true);
      await page.evaluate(()=>{window.__d1Realm='old';});requests.length=0;await page.locator('a[data-nav="photo-to-pdf"]').first().click();await page.waitForURL(url+'/photo-to-pdf/');await page.locator('#tool-file-input').waitFor({state:'attached'});assert.equal(await page.evaluate(()=>typeof window.__d1Realm),'undefined');assert.deepEqual(await privateAssertions(page),{ym:'undefined',csp:true,consent:'allowed'});assert.ok(requests.every(r=>r.startsWith(origin+'/')));
      await page.locator('#lang-switch [data-lang-switch="en"]').click();await page.waitForURL(url+'/en/photo-to-pdf/');await page.locator('#tool-file-input').waitFor({state:'attached'});assert.deepEqual(await privateAssertions(page),{ym:'undefined',csp:true,consent:'allowed'});
    });
    await record(name,'back/forward across consented photo, catalog and protected PDF',async()=>{
      await page.goto(url+'/compress/');
      await page.waitForFunction(()=>window.__d1Metrica===true);
      await page.locator('#section-documents').click();
      await page.waitForURL(url+'/documents/');
      await page.locator('.documents-grid .feat-card[href$="/photo-to-pdf/"]').click();
      await page.waitForURL(url+'/photo-to-pdf/');
      await page.locator('#tool-file-input').waitFor({state:'attached'});
      const assertPrivate=async()=>assert.deepEqual(await privateAssertions(page),{ym:'undefined',csp:true,consent:'allowed'});
      requests.length=0;
      await page.goBack();await page.waitForURL(url+'/documents/');await assertPrivate();
      assert(requests.every(r=>r.startsWith(origin+'/')));
      await page.goBack();await page.waitForURL(url+'/compress/');await page.waitForFunction(()=>window.__d1Metrica===true);
      requests.length=0;
      await page.goForward();await page.waitForURL(url+'/documents/');await assertPrivate();
      await page.goForward();await page.waitForURL(url+'/photo-to-pdf/');await assertPrivate();
      assert(requests.every(r=>r.startsWith(origin+'/')));
    });
    await record(name,'only the expected consented PHOTO fixtures were remapped',async()=>assert.deepEqual([...new Set(stubAttempts)].sort(),[...allowedPaths].sort()));
    await ctx.close();
    await record(name,'combined SW caches portal only; legacy routes go to network',async()=>{
      const c=await browser.newContext({acceptDownloads:true});const p=await c.newPage();const net=[];c.on('request',r=>net.push(r.url()));
      failurePage=p; observe(c);
      try{
        await p.goto(url+'/');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
        const cached=await p.evaluate(async()=>{const out=[];for(const key of await caches.keys())for(const req of await(await caches.open(key)).keys())out.push(new URL(req.url).pathname);return out;});
        for(const rel of ['/','/en/'])assert.ok(cached.includes(base.slice(0,-1)+rel));
        for(const legacy of ['/documents/','/photo-to-pdf/','/compress/'])assert.ok(!cached.includes(base.slice(0,-1)+legacy));
        assert.ok(!cached.some(path=>path.includes('/pdf-engines/')));assert.ok(!net.some(path=>path.includes('/pdf-engines/')));
        await c.setOffline(true);
        await p.goto(url+'/');await p.locator('#portal-title').waitFor();
        await p.goto(url+'/en/');await p.locator('#portal-title').waitFor();
      }finally{await c.close();}
    });
    await record(name,'PHOTO SW install + offline direct navigation and PDF export (dist-photo)',async()=>{
      const photoDir=ensureDirectionDist('photo',base);
      const { srv, origin: pOrigin }=await startDistServer(photoDir);
      const pUrl=pOrigin+base.slice(0,-1);
      const c=await browser.newContext({acceptDownloads:true});const p=await c.newPage();const net=[];c.on('request',r=>net.push(r.url()));
      failurePage=p; observe(c);
      try{
        await p.goto(pUrl+'/');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
        const cached=await p.evaluate(async()=>{const out=[];for(const key of await caches.keys())for(const req of await(await caches.open(key)).keys())out.push(new URL(req.url).pathname);return out;});
        for(const rel of offlinePaths)assert.ok(cached.includes(base.slice(0,-1)+rel), rel);
        assert.ok(!cached.some(path=>path.includes('/pdf-engines/')));assert.ok(!net.some(path=>path.includes('/pdf-engines/')));
        await c.setOffline(true);for(const rel of offlinePaths){await p.goto(pUrl+rel);await p.locator(rel==='/'||rel==='/en/'?'#utility-title':'#tool-file-input').waitFor({state:'attached'});}
        await p.goto(pUrl+'/photo-to-pdf/');await p.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));await p.locator('#compress-start').click();await p.locator('#compress-download').waitFor();
      }finally{await c.close();srv.closeAllConnections();await new Promise(r=>srv.close(r));}
    });
    await record(name,'DOCUMENTS SW install + offline catalog & tool (dist-documents)',async()=>{
      const docsDir=ensureDirectionDist('documents',base);
      const { srv, origin: dOrigin }=await startDistServer(docsDir);
      const dUrl=dOrigin+base.slice(0,-1);
      const c=await browser.newContext({acceptDownloads:true});const p=await c.newPage();const net=[];c.on('request',r=>net.push(r.url()));
      failurePage=p; observe(c);
      try{
        await p.goto(dUrl+'/');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
        const cached=await p.evaluate(async()=>{const out=[];for(const key of await caches.keys())for(const req of await(await caches.open(key)).keys())out.push(new URL(req.url).pathname);return out;});
        for(const rel of ['/','/en/','/documents/pdf-merge/'])assert.ok(cached.includes(base.slice(0,-1)+rel), rel);
        assert.ok(!cached.some(path=>path.includes('/pdf-engines/')));assert.ok(!net.some(path=>path.includes('/pdf-engines/')));
        await c.setOffline(true);
        await p.goto(dUrl+'/');assert.equal(await p.locator('.documents-grid :is(.feat-card, .compact-tile)').count(),15);
        await p.goto(dUrl+'/documents/pdf-merge/');await p.locator('#doc-file-input').waitFor({state:'attached'});
      }finally{await c.close();srv.closeAllConnections();await new Promise(r=>srv.close(r));}
    });
    phase='close';await browser.close();
  }
  await record('all','no unhandled external proxy requests',async()=>assert.deepEqual(network.proxy,[]));
}finally{
  denyProxy.closeAllConnections();denyProxy.close();
  await new Promise(r=>server.close(r));
  await writeFile(resolve(resultDir,'results.json'),JSON.stringify({base,report},null,2));
  await writeFile(resolve(resultDir,'network.json'),JSON.stringify(network,null,2));
}
if(report.some(x=>x.status!=='PASS'))process.exitCode=1;
