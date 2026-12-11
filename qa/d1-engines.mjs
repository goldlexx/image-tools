import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { build } from 'vite';
import { base } from '../scripts/base.mjs';
import { ensureDirectionDist } from './direction-dist.mjs';
import { approvedPdfAssets, sha256 } from '../scripts/pdf-assets.mjs';
import { documentPrivacyHead } from '../src/documents/privacy.ts';

const dir=resolve(process.env.D1_QA_DIR??'qa-results/d1-engines');
await mkdir(dir,{recursive:true});
const fixture=await mkdtemp(resolve(tmpdir(),'d1-engine-fixture-'));
const docsDist=ensureDirectionDist('documents',base);
const photoDist=ensureDirectionDist('photo',base);
const report={base,checks:[],http:[],requests:[],workers:[],external:[],versions:{}};
let phase='setup', engineName, reachable=true, photoReachable=true;
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css',
  '.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain'};
const proxy=createServer((req,res)=>{report.external.push([req.method,req.url]);res.writeHead(502).end();});
proxy.on('connect',(req,socket)=>{report.external.push(['CONNECT',req.url]);socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');});
function makeServer(rootDir, isReachable, includeFixture=false){
  return createServer(async(req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    res.once('finish',()=>report.http.push({engine:engineName,phase,url:req.url,method:req.method,
      code:res.statusCode,dest:req.headers['sec-fetch-dest']}));
    if(!isReachable())return res.writeHead(503).end();
    if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();
    try{
      const rel=decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':'');
      const folder=includeFixture&&rel.startsWith('assets/d1-')?fixture:rootDir;
      const target=resolve(folder,rel);
      assert(target.startsWith(folder+sep));
      const bytes=await readFile(target);
      res.writeHead(200,{'Content-Type':types[extname(target)]??'application/octet-stream',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(bytes);
    }catch{res.writeHead(404).end();}
  });
}
const server=makeServer(docsDist,()=>reachable,true);
const photoServer=makeServer(photoDist,()=>photoReachable,false);

try{
  await build({configFile:false,base,publicDir:false,worker:{format:'es',
    rollupOptions:{output:{entryFileNames:'assets/d1-[name]-[hash].js'}}},
    build:{outDir:fixture,emptyOutDir:true,rollupOptions:{input:resolve('qa/d1-engine.html'),
      output:{entryFileNames:'assets/d1-[name]-[hash].js',chunkFileNames:'assets/d1-[name]-[hash].js'}}}});
  await Promise.all([new Promise(r=>proxy.listen(0,'127.0.0.1',r)),new Promise(r=>server.listen(0,'127.0.0.1',r)),new Promise(r=>photoServer.listen(0,'127.0.0.1',r))]);
  const origin='http://127.0.0.1:'+server.address().port;
  const photoOrigin='http://127.0.0.1:'+photoServer.address().port;
  const root=origin+base;
  const photoRoot=photoOrigin+base;
  const fixtureHtml=await readFile(resolve(fixture,'qa/d1-engine.html'),'utf8');
  const fixtureSrc=/<script type="module"[^>]+src="([^"]+)"/.exec(fixtureHtml)?.[1];
  assert(fixtureSrc?.startsWith(base+'assets/d1-'),fixtureSrc);
  const pack=Object.keys(approvedPdfAssets);
  for(const name of pack){
    const bytes=await readFile(resolve(docsDist,'pdf-engines',name));
    assert.equal(sha256(bytes),approvedPdfAssets[name],name);
  }
  report.checks.push({engine:'all',name:'all staged bytes match approved SHA-256 (dist-documents)',status:'PASS',evidence:{files:pack.length}});
  const docsSw=await readFile(resolve(docsDist,'sw.js'),'utf8');
  for(const name of ['shellPrecache','photoPrecache','pdfLazy']){
    const values=JSON.parse(new RegExp('^const '+name+' = (\\[.*\\]);$','m').exec(docsSw)[1]);
    if(name==='pdfLazy')assert.deepEqual([...values].sort(),pack.map(f=>base+'pdf-engines/'+f).sort());
    else assert(!values.some(v=>v.includes('/pdf-engines/')));
  }
  const photoSw=await readFile(resolve(photoDist,'sw.js'),'utf8');
  assert.deepEqual(JSON.parse(photoSw.match(/^const pdfLazy = (\[.*\]);$/m)[1]),[]);
  assert(!(await readdir(docsDist)).includes('qa'));
  assert(!(await readdir(photoDist)).includes('qa'));
  report.checks.push({engine:'all',name:'approved-only lazy manifest (dist-documents) and no public QA entry',status:'PASS'});
  const protectedPdf=Array.from(await readFile('qa/fixtures/d1-protected.pdf'));
  const damaged=Array.from(await readFile('qa/fixtures/d1-damaged.pdf'));
  for(const [name,type] of Object.entries({chromium,firefox,webkit})){
    if(process.env.D1_BROWSER&&process.env.D1_BROWSER!==name)continue;
    engineName=name;
    reachable=true;
    const browser=await type.launch({proxy:{server:'http://127.0.0.1:'+proxy.address().port,bypass:'127.0.0.1'}});
    report.versions[name]=browser.version();
    const context=await browser.newContext();
    context.setDefaultTimeout(10000);
    context.on('request',req=>report.requests.push({engine:name,phase,url:req.url(),method:req.method(),sw:!!req.serviceWorker()}));
    await context.addInitScript(()=>{
      window.d1Csp=[];
      window.d1WorkerEvents=[];
      window.d1Storage=[];
      const NativeWorker=Worker;
      window.Worker=class extends NativeWorker{
        constructor(url,options){
          super(url,options);
          this.record={url:String(url),type:options?.type,count:0,terminated:false};
          window.d1WorkerEvents.push(this.record);
        }
        postMessage(...args){this.record.count++;return super.postMessage(...args);}
        terminate(){this.record.terminated=true;return super.terminate();}
      };
      for(const [prototype,key] of [[Storage.prototype,'setItem'],[IDBFactory.prototype,'open'],[Cache.prototype,'put']]){
        const original=prototype[key];
        prototype[key]=function(...args){
          window.d1Storage.push({key,entry:typeof args[0]==='string'?args[0]:args[0]?.url});
          return original.apply(this,args);
        };
      }
      addEventListener('securitypolicyviolation',e=>window.d1Csp.push([e.violatedDirective,e.blockedURI]));
    });
    const page=await context.newPage();
    const photoPage=await context.newPage();
    const exceptions=[];
    page.on('pageerror',err=>exceptions.push(String(err)));
    photoPage.on('pageerror',err=>exceptions.push(String(err)));
    page.on('worker',worker=>report.workers.push({engine:name,phase,url:worker.url()}));
    const cache=(targetPage=page)=>targetPage.evaluate(async()=>{
      const keys=await caches.keys();
      return Object.fromEntries(await Promise.all(keys.map(async key=>[key,(await (await caches.open(key)).keys()).map(r=>r.url)])));
    });
    async function check(test,run){
      phase=test;
      try{
        const evidence=await run();
        report.checks.push({engine:name,name:test,status:'PASS',evidence});
        console.log('PASS',name,test);
      }catch(error){
        report.checks.push({engine:name,name:test,status:'FAIL',error:String(error.stack??error)});
        await page.screenshot({path:resolve(dir,name+'-fail-'+report.checks.length+'.png'),caret:'initial',timeout:2000}).catch(()=>{});
        console.error('FAIL',name,test,error.message);
      }
    }
    const pdfjs=(bytes,password)=>page.evaluate(({bytes,password})=>window.d1PdfJs(bytes,password),{bytes,password});
    const qpdf=bytes=>page.evaluate(bytes=>window.d1Qpdf(bytes),bytes);
    let sample, cacheBefore;
    try{
      await check('photo shell (dist-photo) and documents pages (dist-documents) do not request new engines',async()=>{
        for(const rel of ['','compress/','en/','photo-to-pdf/']){
          assert.equal((await photoPage.goto(photoRoot+rel)).status(),200);
          await photoPage.waitForFunction(()=>!!navigator.serviceWorker.controller);
          if(rel==='photo-to-pdf/')await photoPage.locator('#tool-file-input').waitFor({state:'attached'});
        }
        for(const rel of ['','en/','documents/pdf-merge/']){
          assert.equal((await page.goto(root+rel)).status(),200);
          await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
        }
        const photoCache=await cache(photoPage);
        assert(Object.keys(photoCache).length>0);
        assert(Object.values(photoCache).flat().every(r=>!r.includes('/pdf-engines/')));
        cacheBefore=await cache(page);
        assert(Object.keys(cacheBefore).length>0);
        assert(Object.values(cacheBefore).flat().every(r=>!r.includes('/pdf-engines/')));
        assert(report.http.every(r=>r.engine!==name||!r.url.includes('/pdf-engines/')));
      });
      await check('private CSP and no loading of either engine on import of adapters',async()=>{
        assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),
          /content="([^"]+)"/.exec(documentPrivacyHead)[1]);
        assert(await page.evaluate(()=>Boolean(navigator.serviceWorker.controller)));
        await page.evaluate(async url=>{
          window.d1Storage.length=0;
          await import(url);
        },origin+fixtureSrc);
        await page.waitForFunction(()=>typeof window.d1PdfLib==='function');
        assert(report.http.every(r=>r.engine!==name||!r.url.includes('/pdf-engines/')));
      });
      await check('existing pdf-lib by real lazy loader',async()=>{
        sample=await page.evaluate(()=>window.d1PdfLib());
        assert.equal(Buffer.from(sample).subarray(0,5).toString(),'%PDF-');
        return {bytes:sample.length};
      });
      await check('PDF.js 6.5.438 real Worker, password errors, Cyrillic and render',async()=>{
        assert.deepEqual(await pdfjs(protectedPdf),{code:'password-required'});
        assert.deepEqual(await pdfjs(protectedPdf,'wrong'),{code:'password-required'});
        const doc=await pdfjs(protectedPdf,'p0-test');
        assert.equal(doc.pages,2);assert.match(doc.text,/Hello PDF/);assert.match(doc.text,/Привет PDF/);
        assert.equal(doc.ink,true);
        assert.deepEqual(await pdfjs(damaged),{code:'invalid-pdf'});
        assert(report.workers.some(w=>w.engine===name&&w.url===root+'pdf-engines/pdfjs/build/pdf.worker.mjs'));
        return doc;
      });
      await check('QPDF 12.4.3 real dedicated Worker, real WASM and file cleanup',async()=>{
        const result=await qpdf(sample);
        assert.deepEqual(result,{version:'qpdf version 12.4.3',check:0,cleaned:true,isolated:false});
        assert(report.workers.some(w=>w.engine===name&&/\/d1-.*qpdf.*\.js$/.test(w.url)));
        assert(report.http.some(r=>r.engine===name&&r.url===base+'pdf-engines/engine/qpdf.wasm'&&r.code===200));
        return result;
      });
      await check('only exact requested approved PDF resources enter separate cache',async()=>{
        const result=await page.evaluate(async urls=>Promise.all(urls.map(url=>fetch(url).then(r=>r.status))),[
          root+'pdf-engines/engine/qpdf.wasm?d1-negative=1',root+'pdf-engines/not-approved.pdf',root+'user-file.pdf']);
        assert.deepEqual(result,[200,404,404]);
        assert.equal(await page.evaluate(url=>fetch(url,{method:'POST',body:'synthetic'}).then(r=>r.status),root+'user-file.pdf'),404);
        await page.waitForFunction(async()=> (await (await caches.open((await caches.keys()).find(x=>x.includes('-pdf-')))).keys()).some(x=>x.url.endsWith('/qpdf.wasm')));
        const cachesNow=await cache();
        const pdfKeys=Object.entries(cachesNow).filter(([id])=>id.includes('-pdf-'));
        assert.equal(pdfKeys.length,1);
        const paths=pdfKeys[0][1].map(u=>u.slice(root.length));
        for(const item of ['pdfjs/build/pdf.mjs','pdfjs/build/pdf.worker.mjs','engine/qpdf.mjs','engine/qpdf.wasm']){
          assert(paths.includes('pdf-engines/'+item),JSON.stringify(paths));
        }
        assert(paths.every(path=>pack.includes(path.slice('pdf-engines/'.length))));
        assert(paths.length<pack.length);
        const all=Object.values(cachesNow).flat();
        assert(!all.some(x=>x.includes('?d1-negative')||x.endsWith('.pdf')));
        return {paths};
      });
      await check('in-memory input, no IDB/Web Storage persistence, Worker termination and CSP',async()=>{
        const observed=await page.evaluate(async()=>({events:window.d1WorkerEvents,storage:window.d1Storage,csp:window.d1Csp,
          dbs:typeof indexedDB.databases==='function'?await indexedDB.databases():[]}));
        assert(observed.events.length>=5&&observed.events.every(w=>w.terminated&&w.type==='module'));
        assert.deepEqual(observed.storage,[]);
        assert.deepEqual(observed.dbs,[]);
        assert.deepEqual(observed.csp,[]);
        assert.deepEqual(exceptions,[]);
        return observed;
      });
      await check('warmed Worker engines (dist-documents) and photo compression (dist-photo) operate offline',async()=>{
        await page.evaluate(()=>window.d1WarmQpdfFixture());
        reachable=false;
        photoReachable=false;
        assert.equal((await fetch(root)).status,503);
        assert.equal((await fetch(photoRoot)).status,503);
        await context.setOffline(true);
        assert.equal((await pdfjs(protectedPdf,'p0-test')).pages,2);
        assert.equal((await qpdf(sample)).check,0);
        const other=await context.newPage();
        try{
          await other.goto(photoRoot+'compress/');
          await other.locator('#tool-file-input').waitFor({state:'attached'});
          await other.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/alpha.png'));
          await other.locator('#compress-start').click();
          await other.locator('#compress-download').waitFor();
        }finally{await other.close();}
      });
    }finally{await browser.close();reachable=true;photoReachable=true;}
  }
  assert.deepEqual(report.external,[]);
  assert(report.requests.every(r=>r.url.startsWith(root)||r.url.startsWith(photoRoot)||r.url.startsWith('blob:')||r.url.startsWith('data:')));
  report.checks.push({engine:'all',name:'network loopback only',status:'PASS'});
}catch(error){
  report.checks.push({engine:'all',name:phase,status:'FAIL',error:String(error.stack??error)});
  console.error(error);
}finally{
  server.closeAllConnections();photoServer.closeAllConnections();
  server.close();photoServer.close();proxy.closeAllConnections();proxy.close();
  await rm(fixture,{recursive:true,force:true});
  await writeFile(resolve(dir,'engines.json'),JSON.stringify(report,null,2));
}
if(report.checks.some(c=>c.status!=='PASS'))process.exitCode=1;
