// Build-time, local inputs only. Preserve the existing single footer URL.
// Generate before static.mjs hashes the shell; do not append to a deployed SW asset.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { approvedPdfAssets } from './pdf-assets.mjs';

export const runtimePackages = {
  'libheif-js':'1.23.7','@jsquash/avif':'2.1.1','pdf-lib':'1.17.1',
  '@pdf-lib/standard-fonts':'1.0.0','@pdf-lib/upng':'1.0.1','pako':'1.0.11',
  'tslib':'1.14.1','wasm-feature-detect':'1.10.1',
  'vite':'6.4.6','rollup':'4.70.0','esbuild':'0.25.12',
};
const nativeDir=resolve('vendor/legal/notices');
const gitBlobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export const nativeNoticeBlobs = {
  "PDFJS-standard-fonts-README.md": "7ee4ce37db96690cb809a320bb4c851d62580e70",
  "jsquash-LICENSE.txt": "64bfa05ff7ec68de204c1de2c47901a52cc9bd45",
  "libaom-3.7.0-LICENSE.txt": "fc340c37643472ced912d5acc4ec21a722505e30",
  "libaom-3.7.0-PATENTS.txt": "fc4de9edf8952978e0a84b51cab0f1e37fc47ef7",
  "libavif-1.0.1-LICENSE.txt": "734b2b602676195e7bab089ff1c9fdd6c2027c0a",
  "libde265-1.0.15-AUTHORS.txt": "2a7a5f5dc188bf30ab90fd06a6976245501e06e6",
  "libde265-1.0.15-COPYING.txt": "141eb2f0050e87306e27da91c8f2b1d4a4e40fee",
  "libheif-1.23.7-COPYING.txt": "f80407e7d5827a93d97767679d3521991e62d8cb",
  "libheif-js-1.23.7-LICENSE.txt": "0a041280bd00a9d068f503b8ee7ce35214bd24a1",
  "libsharpyuv-COPYING.txt": "7a6f99547d4d6b4c5e6d5321acfaeba313e08de3",
  "libsharpyuv-PATENTS.txt": "caedf607e95ae4c3dc84d057fddcc301cd0e4863",
  "mimalloc-LICENSE.txt": "670b668a0c928e5c29439d6dbf43091ed8932f56"
};
const sdkNoticeBlobs = {
  "EMSCRIPTEN-LICENSE.txt": "70cabe388d27da221bd769c50b427a35354f4f1d",
  "LLVM-COMPILER-RT-LICENSE.txt": "5a79a1b9d5cb0af9a779751f07033e44ca3b14d8",
  "LLVM-LIBCXX-LICENSE.txt": "e159d283443f92ac78b964d2bccebe8f95d5d445",
  "LLVM-LIBCXXABI-LICENSE.txt": "b75c0441bcd5be32b5a07e2a1ffc7e67b6d99f16",
  "LLVM-LIBUNWIND-LICENSE.txt": "1e3120621caeb62648745a42f7a9a25d1e2731ab",
  "MUSL-COPYRIGHT.txt": "c1628e9ac84f927fe791124ec172fb61c760bb9b"
};
// The SDK files are shared with the accepted QPDF pack; the blob IDs for
// the HEIF/AVIF SDKs were compared against the pinned source trees.
const noticeName=name=>/(?:licen[cs]e|copying|copyright|notice|patents)/i.test(name)&&!/\.(?:js|mjs|ts|json|map)$/i.test(name);
export async function collectPackageNotices(name,version){
 const dir=resolve('node_modules',name),pkg=JSON.parse(await readFile(join(dir,'package.json'),'utf8'));
 if(pkg.version!==version)throw Error('Incorrect license input version: '+name);
 const entries=(await readdir(dir,{withFileTypes:true})).filter(e=>e.isFile()&&noticeName(e.name));
 if(!entries.length)throw Error('Missing installed package license: '+name);
 const out=[];
 for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name)))out.push({label:name+'@'+version+' / '+e.name,text:await readFile(join(dir,e.name),'utf8')});
 // Pako contains the zlib-derived sources under separate notices.
 if(name==='pako'){
  const zlibDir=join(dir,'lib/zlib'),headers=new Set();
  for(const file of (await readdir(zlibDir)).sort()){
   if(!file.endsWith('.js'))continue;
   const source=await readFile(join(zlibDir,file),'utf8');
   for(const m of source.slice(0,8000).matchAll(/\/\*[\s\S]*?\*\//g))if(/copyright/i.test(m[0]))headers.add(m[0]);
  }
  for(const [i,header] of [...headers].entries())out.push({label:name+'@'+version+' / zlib source notice '+(i+1),text:header});
 }
 return out;
}
export async function writeReleaseNotices(dist,origin,base,includeDocuments){
 const target=new URL('THIRD-PARTY-NOTICES.txt',dist);
 const parts=[await readFile(target,'utf8')];
 const append=(label,text)=>{if(!text.trim())throw Error('Empty notice: '+label);parts.push('\n===== '+label+' =====\n\n'+text+'\n');};
 for(const file of ['PROVENANCE.md','RELINKING.md'])append(file,await readFile(resolve('vendor/legal',file),'utf8'));
 for(const [name,sha] of Object.entries(nativeNoticeBlobs)){
  const bytes=await readFile(join(nativeDir,name));
  if(gitBlobHash(bytes)!==sha)throw Error('Native notice changed: '+name);
  append(name,bytes.toString('utf8'));
 }
 for(const [name,version] of Object.entries(runtimePackages))for(const item of await collectPackageNotices(name,version))append(item.label,item.text);
 append('Manrope / original OFL notice',await readFile(new URL('fonts/manrope-LICENSE.txt',dist),'utf8'));
 const sdkDir=resolve('vendor/qpdf/engine/notices');
 for(const [name,sha] of Object.entries(sdkNoticeBlobs)){
  const bytes=await readFile(join(sdkDir,name));
  if(gitBlobHash(bytes)!==sha)throw Error('SDK notice changed: '+name);
  append('Emscripten/LLVM/musl runtime / '+name,bytes.toString('utf8'));
 }
 if(includeDocuments){
  const files=Object.keys(approvedPdfAssets).filter(f=>/license|notice|copyright|readme/i.test(f));
  for(const path of files)append('PDF engine / '+path,await readFile(new URL('pdf-engines/'+path,dist),'utf8'));
 }
 let sha;
 try{sha=execFileSync('git',['rev-parse','--verify','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{/* Unpacked source can be built without git. */}
 const sources=JSON.parse(await readFile(resolve('vendor/legal/sources.json'),'utf8'));
 const prefix=origin+base+'legal-sources/';
 const links=['SOURCE DOWNLOADS / ИСХОДНЫЕ КОДЫ',
  'Published release source archives (not prefetched; download on request).',
  'SHA-256 and exact inputs: '+prefix+'manifest.json',
  'The source mirror is assembled and checked by the release workflow, not fetched by the browser.'];
 if(sha&&/^[a-f0-9]{40}$/.test(sha)){
  links.push('Application source for this build: '+prefix+'goldlexx-'+sha+'.tar.gz');
  links.push('Immutable repository reference: https://github.com/goldlexx/image-tools/tree/'+sha);
 }
 for(const item of sources)links.push(item.name+' ('+item.revision+'):\n  '+prefix+item.name+'\n  Upstream: '+item.url);
 append('Release source access / Доступ к исходникам',links.join('\n'));
 await writeFile(target,parts.join('\n'),'utf8');
}
