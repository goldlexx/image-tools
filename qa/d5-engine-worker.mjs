import {parentPort,workerData} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import makeQpdf from '../vendor/qpdf/engine/qpdf.mjs';
import {executeOverlayPdf} from '../src/documents/overlay-operations.ts';
import {documentError} from '../src/documents/contracts.ts';
const wasm=await readFile(new URL('../vendor/qpdf/engine/qpdf.wasm',import.meta.url));
let calls=0,q,result,code,errorText;
globalThis.fetch=()=>{calls++;throw Error('Network forbidden');};
const factory=async options=>{
 q=await makeQpdf({...options,wasmBinary:wasm});
 if(workerData.fault){const original=q.FS.writeFile.bind(q.FS);q.FS.writeFile=(name,data,...rest)=>original(name,name==='/job/overlay-result.pdf'?new Uint8Array(workerData.fault):data,...rest);}
 return q;
};
try{
 const job={...workerData.job,files:workerData.job.files.map(f=>new File([f.bytes],f.name,{type:'application/pdf'}))};
 result=await executeOverlayPdf(job,factory,'',progress=>parentPort.postMessage({type:'progress',progress}));
}catch(e){code=documentError(e);errorText=String(e?.stack??e).split('\n').slice(0,4).join('\n');}
const outputs=result?await Promise.all(result.artifacts.map(async a=>({name:a.name,bytes:await a.blob.arrayBuffer()}))):[];
parentPort.postMessage({type:'complete',ok:!!result,code,errorText,outputs,pageCount:result?.pageCount,clean:!q||!q.FS.readdir('/').includes('job'),networkCalls:calls},outputs.map(a=>a.bytes));
