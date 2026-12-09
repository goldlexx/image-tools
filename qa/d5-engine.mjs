import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {PDFDocument,PDFName,PDFNumber,PDFArray,PDFStream,PDFString} from 'pdf-lib';
import {makeOverlayFixture} from './d5-fixture.mjs';
import {documentLimits} from '../src/documents/contracts.ts';
const png=new Blob([await readFile('qa/fixtures/alpha.png')],{type:'image/png'});
const geometry=await makeOverlayFixture();
const source=async name=>name==='geometry.pdf'?geometry:new Uint8Array(await readFile('qa/fixtures/'+name));
const options=(pages,extra={})=>({pages:pages.map(page=>({page,stamp:0})),stamps:[{image:png,mode:'percent',width:20}],angle:0,opacity:.8,x:50,y:50,acknowledge:true,...extra});
function run(operation,bytes,opts,{cancel=false,fault}={}){
 return new Promise((resolve,reject)=>{
  const w=new Worker(new URL('./d5-engine-worker.mjs',import.meta.url),{workerData:{job:{id:'d5',operation,files:[{name:'fixture.pdf',bytes}],options:opts},fault}});
  let done=false;const finish=async(e,r)=>{if(done)return;done=true;clearTimeout(timer);await w.terminate();e?reject(e):resolve(r);};
  const timer=setTimeout(()=>void finish(Error('D5 worker timed out')),documentLimits.timeoutMs);
  w.on('message',m=>{if(m.type==='complete')void finish(null,m);else if(cancel&&m.progress.stage==='process')void finish(null,{ok:false,code:'cancelled'});});w.on('error',e=>void finish(e));w.on('exit',c=>{if(!done)void finish(Error('D5 worker exited '+c));});
 });
}
function content(page,doc){
 const c=page.node.Contents();if(!c)return [];
 const values=c instanceof PDFArray?Array.from({length:c.size()},(_,i)=>doc.context.lookup(c.get(i))):[c];
 return values.map(v=>{assert(v instanceof PDFStream);return Buffer.from(v.getContents()).toString('base64');});
}
let pass=0;async function test(name,fn){await fn();pass++;console.log('PASS D5 engine',name);}
async function verify(beforeBytes,afterBytes,pages){
 const before=await PDFDocument.load(beforeBytes,{updateMetadata:false}),after=await PDFDocument.load(afterBytes,{updateMetadata:false});
 assert.equal(after.getPageCount(),before.getPageCount());
 for(const [i,old] of before.getPages().entries()){
  const page=after.getPage(i),a=content(old,before),b=content(page,after);
  assert.deepEqual(page.getMediaBox(),old.getMediaBox());assert.deepEqual(page.getCropBox(),old.getCropBox());assert.equal(page.getRotation().angle,old.getRotation().angle);assert.equal(page.node.lookupMaybe(PDFName.of('UserUnit'),PDFNumber)?.asNumber(),old.node.lookupMaybe(PDFName.of('UserUnit'),PDFNumber)?.asNumber());
  assert.equal(page.node.Annots()?.size(),old.node.Annots()?.size());
  if(pages.includes(i+1)){assert.equal(b.length,a.length+3);assert.deepEqual(b.slice(1,1+a.length),a);}else assert.deepEqual(b,a);
 }
}
for(const [op,name,pages,angle] of [['pdf-watermark','geometry.pdf',[1,2,3,4],37],['pdf-signature','d2-p1/rich.pdf',[2],0],['pdf-number','d3/p0-bilingual.pdf',[2],0],['pdf-watermark','d3/mixed.pdf',[1,2,3],-45]])await test(op+' '+name,async()=>{
 const input=await source(name),r=await run(op,input,options(pages,{angle}));
 assert(r.ok,r.code+' '+r.errorText);assert(r.clean);assert.equal(r.networkCalls,0);assert.equal(r.outputs.length,1);await verify(input,new Uint8Array(r.outputs[0].bytes),pages);
});
for(const [name,code] of [['signed.pdf','signed-pdf'],['input-encrypted.pdf','password-required'],['recoverable.pdf','recovery-required'],['damaged.pdf','invalid-pdf']])await test('reject '+name,async()=>{
 const r=await run('pdf-watermark',await source('d2-p1/'+name),options([1]));assert.equal(r.code,code,r.errorText);assert(!r.ok);assert(r.clean);assert.equal(r.networkCalls,0);
});
await test('preserve a nested dictionary value without expanding escaped strings',async()=>{
 const doc=await PDFDocument.load(geometry,{updateMetadata:false}),key=PDFName.of('FixtureNested');
 let value=PDFString.of('Nested test value');
 for(let depth=0;depth<26;depth++)value=doc.context.obj([value]);
 doc.catalog.set(key,value);
 const input=await doc.save({useObjectStreams:false,updateFieldAppearances:false});
 const result=await run('pdf-watermark',input,options([2]));
 assert(result.ok,result.code+' '+result.errorText);
 const output=await PDFDocument.load(result.outputs[0].bytes,{updateMetadata:false});
 assert.equal(output.catalog.get(key).toString(),value.toString());
});
await test('attachment blocked',async()=>{const r=await run('pdf-signature',await source('d3/attachment.pdf'),options([1]));assert.equal(r.code,'unsafe-structure');assert(!r.ok);});
await test('too-large mark, invalid stamp, invalid page',async()=>{
 for(const [opts,code] of [[options([1],{stamps:[{image:png,mode:'points',width:4096}]}),'overlay-fit'],[options([1],{stamps:[{image:new Blob(['not a PNG'],{type:'image/png'}),mode:'percent',width:20}]}),'overlay-image'],[options([5]),'invalid-range']]){
  const r=await run('pdf-number',geometry,opts);assert.equal(r.code,code,r.errorText);assert(!r.ok);assert(r.clean);
 }
});
await test('valid but substituted output is rejected',async()=>{const r=await run('pdf-watermark',geometry,options([2]),{fault:geometry});assert.equal(r.code,'verification-failed',r.errorText);assert(!r.ok);});
await test('cancel active worker then repeat',async()=>{const r=await run('pdf-signature',geometry,options([1]),{cancel:true});assert.equal(r.code,'cancelled');const retry=await run('pdf-signature',geometry,options([1]));assert(retry.ok,retry.code+' '+retry.errorText);});
console.log('D5 real QPDF + pdf-lib worker: '+pass+' PASS');
