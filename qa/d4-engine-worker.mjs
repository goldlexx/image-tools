// Test adapter only: real approved WASM in a Node worker thread, not a browser worker.
import {parentPort,workerData} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import makeQpdf from '../vendor/qpdf/engine/qpdf.mjs';
import {executeSecurityPdf} from '../src/documents/security-operations.ts';
import {documentError} from '../src/documents/contracts.ts';
const wasm=await readFile(new URL('../vendor/qpdf/engine/qpdf.wasm',import.meta.url));
const originalFetch=globalThis.fetch;let networkCalls=0;globalThis.fetch=()=>{networkCalls++;throw Error('Unexpected network request');};
let q, result, code, errorText;const start=performance.now();
const factory=async options=>{
 q=await makeQpdf({...options,wasmBinary:wasm});
 if(workerData.fault){const original=q.callMain.bind(q);q.callMain=args=>{const rc=original(args);if(args.at(-1)==='/job/output.pdf'&&(!workerData.faultJpegOnly||args.includes('--optimize-images')))q.FS.writeFile('/job/output.pdf',new Uint8Array(workerData.fault));return rc;};}
 return q;
};
try{
 const job={...workerData.job,files:workerData.job.files.map(f=>new File([f.bytes],f.name,{type:'application/pdf'}))};
 result=await executeSecurityPdf(job,factory,'',progress=>parentPort.postMessage({type:'progress',progress}));
}catch(e){code=documentError(e);errorText=String(e?.stack??e).split('\n').slice(0,3).join('\n');}
const clean=!q||!q.FS.readdir('/').includes('job');const artifacts=result?await Promise.all(result.artifacts.map(async a=>({name:a.name,bytes:await a.blob.arrayBuffer(),type:a.blob.type}))):[];
parentPort.postMessage({type:'complete',ok:!!result,code,errorText,artifacts,pageCount:result?.pageCount,compression:result?.compression,metrics:{durationMs:Math.round(performance.now()-start),heapBytes:q?.HEAPU8?.byteLength??null,clean,networkCalls}},artifacts.map(a=>a.bytes));globalThis.fetch=originalFetch;
