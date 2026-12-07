// Real approved QPDF WASM; Node worker thread, no browser claims. Reuse D2 adapter and independent oracle format.
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {documentLimits} from '../src/documents/contracts.ts';
const out=resolve(process.env.D3_ENGINE_RESULTS??'qa-results/d3-engine');await mkdir(resolve(out,'outputs'),{recursive:true});
const fixtures=resolve('qa/fixtures'),checks=[],outputs=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
async function launch(name,plan,{acknowledge=true,cancel=false,fault}={}){const bytes=await readFile(resolve(fixtures,name));return new Promise((resolve,reject)=>{const worker=new Worker(new URL('./d2-engine-worker.mjs',import.meta.url),{workerData:{job:{operation:'pdf-organize',id:'1',files:[{name:name.split('/').at(-1),bytes}],options:{pages:plan,acknowledge}},fault}});let settled=false;const finish=async(e,r)=>{if(settled)return;settled=true;clearTimeout(timer);await worker.terminate();e?reject(e):resolve(r);};const timer=setTimeout(()=>void finish(Error('timeout')),documentLimits.timeoutMs);worker.on('error',e=>void finish(e));worker.on('exit',c=>{if(!settled)void finish(Error('worker exited '+c));});worker.on('message',m=>{if(cancel&&m.type==='progress'&&m.progress.stage==='engine')void finish(null,{cancelled:true});else if(m.type==='complete')void finish(null,m);});});}
const plan=(pairs)=>pairs.map(([source,rotation=0])=>({source,rotation}));
async function record(name,fn){try{const evidence=await fn();checks.push({name,status:'PASS',evidence});console.log('PASS',name);}catch(e){checks.push({name,status:'FAIL',error:String(e.stack??e)});console.error('FAIL',name,e.message);}}
async function good(name,file,p){await record(name,async()=>{const r=await launch(file,p);assert(r.ok,r.errorText??r.code);assert.equal(r.artifacts.length,1);assert.equal(r.pageCount,p.length);assert.equal(r.artifacts[0].type,'application/pdf');assert(r.metrics.clean);assert.equal(r.metrics.networkCalls,0);const bytes=Buffer.from(r.artifacts[0].bytes),path=`outputs/${name}.pdf`;await writeFile(resolve(out,path),bytes);outputs.push({output:path,sha256:sha(bytes),expected:p.map(x=>({source:file,page:x.source,delta:x.rotation}))});return r.metrics;});}
async function bad(name,file,p,code,options){await record(name,async()=>{const r=await launch(file,p,options);assert(!r.ok);assert.equal(r.code,code,r.errorText);assert.equal(r.artifacts.length,0);assert(r.metrics.clean);assert.equal(r.metrics.networkCalls,0);return r.metrics;});}
await good('reorder-delete-duplicate-mixed','d3/mixed.pdf',plan([[3,90],[1,180],[1,270]]));
await good('different-rotations-same-source','d3/mixed.pdf',plan([[2,90],[2,180],[2,270],[2,0]]));
await good('original-restored','d3/mixed.pdf',plan([[1],[2],[3]]));
await good('rich-reorder','d2-p1/rich.pdf',plan([[3,270],[2,90],[1,180]]));
await good('rich-duplicate-form','d2-p1/rich.pdf',plan([[1],[1,90],[3,180]]));
await good('rich-delete','d2-p1/rich.pdf',plan([[1,90],[3,180]]));
await good('scan-duplicate','d3/scan-only.pdf',plan([[1,0],[1,90],[1,180],[1,270]]));
await good('max-100-pages','d2-p1/pages.pdf',Array.from({length:100},(_,i)=>({source:100-i,rotation:[0,90,180,270][i%4]})));
await good('max-100-duplicates','d2-p1/small.pdf',Array.from({length:100},(_,i)=>({source:1,rotation:[0,90,180,270][i%4]})));
for(const [name,file,code] of [['signed','signed.pdf','signed-pdf'],['encrypted','input-encrypted.pdf','password-required'],['damaged','damaged.pdf','invalid-pdf'],['recoverable','recoverable.pdf','recovery-required'],['too-many-input-pages','over-pages.pdf','page-limit']])await bad(name,'d2-p1/'+file,plan([[1]]),code);
await bad('embedded-attachment','d3/attachment.pdf',plan([[1]]),'unsafe-structure');
await bad('wrong-output','d3/mixed.pdf',plan([[1]]),'verification-failed',{fault:await readFile(resolve(fixtures,'d2-p1/small.pdf'))});
await bad('no-output-pages','d3/mixed.pdf',[],'invalid-range');await bad('too-many-output-pages','d3/mixed.pdf',Array(101).fill({source:1,rotation:0}),'invalid-range');await bad('bad-source','d3/mixed.pdf',plan([[4]]),'invalid-range');await bad('bad-angle','d3/mixed.pdf',plan([[1,45]]),'invalid-range');await bad('ack-required','d3/mixed.pdf',plan([[1]]),'acknowledgement-required',{acknowledge:false});
await record('cancel and fresh run',async()=>{assert((await launch('d3/mixed.pdf',plan([[1]]),{cancel:true})).cancelled);const r=await launch('d3/mixed.pdf',plan([[2,90]]));assert(r.ok);assert(r.metrics.clean);});
await writeFile(resolve(out,'results.json'),JSON.stringify({checks},null,2));await writeFile(resolve(out,'oracle.json'),JSON.stringify({fixtures,outputs},null,2));console.log(`D3 QPDF: ${checks.filter(x=>x.status==='PASS').length} PASS, ${checks.filter(x=>x.status==='FAIL').length} FAIL`);if(checks.some(x=>x.status==='FAIL'))process.exitCode=1;
