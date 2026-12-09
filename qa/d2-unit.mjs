import {webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
import { readFile,mkdtemp,mkdir,writeFile,rm,cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {parseRanges,splitGroups,selectedPages} from '../src/documents/page-selection.ts';
import {basicDocumentIds,activeDocumentIds,documentToolPath,documentsPath,plannedDocumentTools} from '../src/documents/registry.ts';
import {renderDocumentHtml} from '../src/documents/catalog.ts';
import {allTools,tools} from '../src/tools.ts';
import {documentLimits} from '../src/documents/contracts.ts';
import {approvedPdfAssets,sha256,verifiedPdfAssets} from '../scripts/pdf-assets.mjs';
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS',name);}
await test('D1 limits unchanged and fourteen available document tools',()=>{
  assert.deepEqual(documentLimits,{files:8,totalBytes:32*1024*1024,pages:100,resultBytes:64*1024*1024,timeoutMs:45000});
  assert.equal(tools.length,12);assert.equal(allTools.length,25);assert.equal(plannedDocumentTools.length,0);
  assert.deepEqual(allTools.filter(x=>x.state==='available'&&x.sections.includes('documents')).map(x=>x.id),['photo-to-pdf',...activeDocumentIds]);
});
for(const [input,groups] of [['1–3, 5, 8–10',[[1,2,3],[5],[8,9,10]]],[' 3, 1 ',[[3],[1]]],['100',[[100]]],['1 - 2, 4',[[1,2],[4]]]])await test('valid range '+input,()=>assert.deepEqual(parseRanges(input,100),groups));
for(const input of ['', '0','-1','1,','1.5','2-1','101','1-3,3','1--3','1, 1','1;2','abc','1 2','1e2','1'.repeat(801)])await test('invalid range '+input.slice(0,20),()=>assert.throws(()=>parseRanges(input,100),{code:'invalid-range'}));
await test('all three split modes and original input order',()=>{
 assert.deepEqual(splitGroups('extract','3,1-2',3),[[3,1,2]]);assert.deepEqual(splitGroups('ranges','3,1-2',3),[[3],[1,2]]);
 assert.deepEqual(splitGroups('pages','3,1-2',3),[[3],[1],[2]]);assert.deepEqual(splitGroups('pages','',3),[[1],[2],[3]]);
 assert.throws(()=>splitGroups('pages','',0),{code:'invalid-range'});assert.throws(()=>splitGroups('unknown','1',3),{code:'invalid-range'});
});
await test('rotation selection validation',()=>{assert.deepEqual(selectedPages([3,1],3),[3,1]);for(const input of [[],[0],[1,1],[4],[1.5]])assert.throws(()=>selectedPages(input,3),{code:'invalid-range'});});
const template=await readFile('documents.html','utf8');
for(const base of ['/','/image-tools/'])for(const lang of ['ru','en']){
 await test(`catalog routes ${base} ${lang}`,()=>{
  const html=renderDocumentHtml(template,lang,base,'https://tools.goldlexx.ru');assert.equal((html.match(/class="tool-card feat-card"/g)??[]).length,4);assert.equal((html.match(/class="tool-card compact-tile"/g)??[]).length,10);
  for(const id of activeDocumentIds)assert(html.includes(`href="${base.slice(0,-1)+documentToolPath(id,lang)}"`));
  for(const x of plannedDocumentTools)assert(!html.includes(`href="${base.slice(0,-1)+documentToolPath(x.id,lang)}"`));
 });
 for(const id of activeDocumentIds)await test(`private SSR ${base} ${lang} ${id}`,()=>{
  const html=renderDocumentHtml(template,lang,base,'https://tools.goldlexx.ru',id);
  assert(html.includes(`<html lang="${lang}"`));assert(html.includes(`data-document-tool="${id}"`));assert(html.includes('Content-Security-Policy'));assert(html.includes('no-referrer'));
  const origin='https://tools.goldlexx.ru'+base.slice(0,-1);assert(html.includes(`rel="canonical" href="${origin+documentToolPath(id,lang)}"`));
  for(const l of ['ru','en'])assert(html.includes(`hreflang="${l}" href="${origin+documentToolPath(id,l)}"`));
  assert(!html.includes('<!--DOCUMENT_'));assert(!html.includes('mc.yandex.ru'));assert(html.includes(`href="${base.slice(0,-1)+documentsPath(lang)}"`));
 });
}
await test('all 12 vendor QPDF files match accepted SHA-256',async()=>{
 const paths=Object.keys(approvedPdfAssets).filter(f=>f.startsWith('engine/'));assert.equal(paths.length,12);
 for(const rel of paths)assert.equal(sha256(await readFile('vendor/qpdf/'+rel)),approvedPdfAssets[rel],rel);
 assert.deepEqual(await verifiedPdfAssets(new URL('../vendor/qpdf/',import.meta.url)).catch(()=>[]),[]); // non-public root contains recipe, must not be used as approved pack
 const dir=await mkdtemp(join(tmpdir(),'d2-assets-'));
 try{await cp('vendor/qpdf/engine',join(dir,'engine'),{recursive:true});assert.equal((await verifiedPdfAssets(pathToFileURL(dir+'/'))).length,12);await writeFile(join(dir,'engine/qpdf.wasm'),'changed');await assert.rejects(verifiedPdfAssets(pathToFileURL(dir+'/')),/Unapproved PDF asset/);}finally{await rm(dir,{recursive:true,force:true});}
});
await test('lockfile exact accepted PDF.js 6.5.438 and existing deps unchanged',async()=>{
 const lock=JSON.parse(await readFile('package-lock.json','utf8')),pkg=JSON.parse(await readFile('package.json','utf8'));
 assert.equal(pkg.devDependencies['pdfjs-dist'],'6.5.438');assert.equal(lock.packages[''].devDependencies['pdfjs-dist'],'6.5.438');
 assert.equal(lock.packages['node_modules/pdfjs-dist'].integrity,'sha512-vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==');
 assert.equal(lock.packages['node_modules/pdf-lib'].version,'1.17.1');assert(pkg.scripts.build.startsWith('node scripts/stage-release-pdf-engines.mjs'));
});
await test('stage and static builder fail closed for absent/partial PDF engine pack',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'d2-stage-'));const root=resolve('scripts/stage-release-pdf-engines.mjs');
 try{
  const stage=()=>spawnSync(process.execPath,[root],{cwd:dir,encoding:'utf8'});
  const missing=stage();assert.notEqual(missing.status,0);assert.match(missing.stderr,/pdfjs-dist/);
  await mkdir(join(dir,'public/pdf-engines'),{recursive:true});await cp('vendor/qpdf/engine',join(dir,'public/pdf-engines/engine'),{recursive:true});
  const partial=stage();assert.notEqual(partial.status,0);assert.match(partial.stderr,/Incomplete staged PDF engines/);
  const staticCode=await readFile('scripts/static.mjs','utf8');assert.match(staticCode,/D2 requires both approved PDF engines/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
// Actual SW handler code, simulated CacheStorage/fetch; this is NOT a browser SW test.
const sw=await readFile('scripts/sw.template.js','utf8');
for(const base of ['/','/image-tools/'])await test('SW identical pack survives application release update '+base,async()=>{
 const origin='https://tools.goldlexx.ru',prefix='image-tools-static-'+base+'-',pack='accepted-pack';const store=new Map(),requests=[];
 const normalize=r=>typeof r==='string'?new URL(r,origin).href:r.url;
 const caches={open:async k=>{if(!store.has(k))store.set(k,new Map());const m=store.get(k);return {keys:async()=>[...m.keys()],addAll:async rs=>{for(const r of rs){requests.push(normalize(r));m.set(normalize(r),new Response('shell'));}},match:async r=>m.get(normalize(r))?.clone(),put:async(r,v)=>m.set(normalize(r),v.clone())};},keys:async()=>[...store.keys()],delete:async k=>store.delete(k)};
 const lazy=base+'pdf-engines/engine/qpdf.wasm',shell=[base+'documents/pdf-merge/',base+'pdf-engine-manifest.json'];let network=true;
 function activate(version,packVersion){const handlers={};vm.runInNewContext(`const version=${JSON.stringify(version)},pdfPackVersion=${JSON.stringify(packVersion)},shellPrecache=${JSON.stringify(shell)},photoPrecache=[],pdfLazy=[${JSON.stringify(lazy)}],assetHashes=${JSON.stringify(Object.fromEntries(shell.map(p=>[p,sha256('shell')]).concat([[lazy,sha256('asset')]])))};\n${sw}`,{caches,crypto:webcrypto,URL,Request:class{constructor(path){this.url=normalize(path);}},Response,fetch:async r=>{requests.push(normalize(r));if(!network)throw Error('offline');return new Response('asset');},self:{registration:{scope:origin+base},location:{origin},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(type,fn)=>handlers[type]=fn}});return handlers;}
 const fire=async(h,type)=>{let p;h[type]({waitUntil:v=>{p=v;}});await p;};const request=(h,path,method='GET',mode='cors')=>{let p;h.fetch({request:{url:new URL(path,origin).href,method,mode},respondWith:v=>{p=v;}});return p;};
 const a=activate('v1',pack);await fire(a,'install');await fire(a,'activate');assert(!requests.includes(origin+lazy));assert.equal(await(await request(a,lazy)).text(),'asset');assert(store.has(prefix+'pdf-'+pack));
 const b=activate('v2',pack);await fire(b,'install');await fire(b,'activate');assert(!store.has(prefix+'v1'));assert(store.has(prefix+'pdf-'+pack));network=false;assert.equal(await(await request(b,lazy)).text(),'asset');
 assert.equal(request(b,base+'user.pdf'),undefined);assert.equal(request(b,lazy+'?document=secret'),undefined);assert.equal(request(b,lazy,'POST'),undefined);assert.equal(request(b,'https://external.invalid/file'),undefined);
 network=true;const c=activate('v3','other-pack');await fire(c,'install');await fire(c,'activate');assert(!store.has(prefix+'pdf-'+pack));
});
console.log(`D2 unit/static tests: ${passed} PASS; no production browser or PDF.js tested here.`);
