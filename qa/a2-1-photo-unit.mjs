import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { readHeader } from '../src/core/headers.ts';
import { inspectPdfJpeg } from '../src/core/pdf-jpeg.ts';
import { inspectPdfPng,checkPdfBatch,buildPdfArtifact } from '../src/core/pdf.ts';
const dir='qa-results/a2-1-fixtures/';
const read=async n=>new Uint8Array(await readFile(dir+n));
const budget=128*1024*1024;
let valid=0,rejected=0;
for(const n of (await readdir(dir)).filter(n=>n.startsWith('corpus-'))){
 const b=await read(n),h=await readHeader(new Blob([b]),'image/jpeg');
 inspectPdfJpeg(b,h.width,h.height,budget);valid++;
 for(const f of [.2,.5,.8,.95]){
  const len=Math.floor(b.length*f),t=new Uint8Array(len+2);t.set(b.subarray(0,len));t.set([255,217],len);
  assert.throws(()=>inspectPdfJpeg(t,h.width,h.height,budget),n+' '+f);rejected++;
 }
}
assert.equal(valid,72);assert.equal(rejected,288);
for(const n of ['short.jpg','early-eoi.jpg','no-eoi.jpg','bad-table.jpg','progressive-short.jpg']){
 const b=await read(n);assert.throws(()=>inspectPdfJpeg(b,96,64,budget),n);
}
for(let n=1;n<=8;n++){
 const b=await read('exif-'+n+'.jpg'),h=await readHeader(new Blob([b]),'image/jpeg');
 const result=inspectPdfJpeg(b,h.width,h.height,budget);assert.ok(result.bytes);assert.equal(h.orientation,n);
 assert.ok(!Buffer.from(result.bytes).includes(Buffer.from('PRIVATE_')));
}
assert.ok(!inspectPdfJpeg(await read('icc.jpg'),96,64,budget).direct);
assert.ok(!inspectPdfJpeg(await read('gamma.jpg'),96,64,budget).direct);
assert.ok(!inspectPdfJpeg(await read('cmyk.jpg'),96,64,budget).direct);
assert.throws(()=>inspectPdfJpeg(Buffer.from('not JPEG'),96,64,budget));
assert.throws(()=>inspectPdfJpeg(new Uint8Array([255,216,255,217]),96,64,0));
const progressive=await read('exif-2.jpg');assert.throws(()=>inspectPdfJpeg(progressive,96,64,0));
assert.equal(inspectPdfPng(await read('alpha.png')).profile,false);
assert.equal(inspectPdfPng(await read('icc.png')).profile,true);
const badPng=await read('bad.png');assert.throws(()=>inspectPdfPng(badPng));
checkPdfBatch(Array.from({length:20},()=>({size:1})));
for(const batch of [[],Array.from({length:21},()=>({size:1})),[{size:0}],[{size:51*1024*1024}],Array.from({length:3},()=>({size:50*1024*1024}))]){
 assert.throws(()=>checkPdfBatch(batch));
}
for(const n of ['12mp.jpg','24mp.jpg']){
 const b=new Uint8Array(await readFile('qa/fixtures/'+n)),h=await readHeader(new Blob([b]),'image/jpeg');assert.ok(inspectPdfJpeg(b,h.width,h.height,budget).bytes);
}
for(const n of ['48mp.jpg','wide.jpg']){
 const b=new Uint8Array(await readFile('qa/fixtures/'+n));await assert.rejects(readHeader(new Blob([b]),'image/jpeg'));
}
// Trailing bytes are discarded before native decode and should not be charged
// alongside its raster. Use the actual PDF writer with a stub for browser decode.
const largeJpeg = await readFile('qa/fixtures/24mp.jpg');
const original = new File([largeJpeg, new Uint8Array(30 * 1024 * 1024)], 'padded.jpg', {type:'image/jpeg'});
const header = await readHeader(original, 'image/jpeg');
let closed = false;
globalThis.createImageBitmap = async blob => {
 assert.ok(blob.size < original.size);
 return {width:header.width,height:header.height,close(){closed = true;}};
};
try {
 const pdf = await buildPdfArtifact([{original}], {pageFormat:'fit',orientation:'auto',marginMm:0}, undefined, () => {}, false);
 assert.equal(pdf.blob.type,'application/pdf');
 assert.ok(closed);
} finally { delete globalThis.createImageBitmap; }
console.log('PASS A2-1 JPEG corpus',valid,'valid;',rejected,'truncated with fake EOI rejected; orientations, profiles, PNG CRC, budgets and source limits');
