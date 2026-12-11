import assert from 'node:assert/strict';
import { readFile,readdir,stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { runtimePackages, nativeNoticeBlobs, collectPackageNotices } from '../scripts/legal-notices.mjs';
import { approvedPdfAssets } from '../scripts/pdf-assets.mjs';
import { base,outDir,includeDocuments } from '../scripts/base.mjs';

const dist=resolve(outDir),read=p=>readFile(resolve(dist,p),'utf8'),notice=await read('THIRD-PARTY-NOTICES.txt');
let checks=0;
function includes(value,description){assert(notice.includes(value),description);checks++;}
includes('Правовое уведомление','RU legal notice');includes('Legal notice','EN legal notice');
includes('Настоящее уведомление не ограничивает права, предоставленные пользователям открытыми лицензиями и применимым законодательством.','RU rights');
includes('This notice does not restrict rights granted to users by open-source licenses and applicable law.','EN rights');
includes('LGPLv3 section 4(d)(0)','Recombination permission');includes('Alliance for Open Media Patent License 1.0','AOM patent terms');
includes('this software is based in part on the work of the Independent JPEG Group','IJG attribution');
for(const [file,sha] of Object.entries(nativeNoticeBlobs)){
 const bytes=await readFile(resolve('vendor/legal/notices',file));
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha);
 includes(bytes.toString('utf8'),file+' full native notice');
}
for(const [pkg,version] of Object.entries(runtimePackages))for(const item of await collectPackageNotices(pkg,version))includes(item.text,item.label+' full installed notice');
includes(await read('fonts/manrope-LICENSE.txt'),'Manrope original notice');
if(includeDocuments)for(const path of Object.keys(approvedPdfAssets).filter(f=>/license|notice|copyright|readme/i.test(f))){
 const bytes=await readFile(resolve(dist,'pdf-engines',path));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),approvedPdfAssets[path]);
 includes(bytes.toString('utf8'),'PDF full notice '+path);
}
const sw=await read('sw.js');
const hashes=JSON.parse(sw.match(/^const assetHashes = (.+);$/m)[1]);
const noticeHash=createHash('sha256').update(notice).digest('hex');
const staticHost=process.env.IMAGE_TOOLS_PORTAL_STATIC_ORIGIN;
const noticeKey=staticHost ? `${staticHost}/portal/legal/THIRD-PARTY-NOTICES.${noticeHash}.txt` : base+'THIRD-PARTY-NOTICES.txt';
assert.equal(hashes[noticeKey],noticeHash);
if(staticHost) assert.equal(createHash('sha256').update(await readFile(resolve('dist-portal-static',new URL(noticeKey).pathname.slice(1)))).digest('hex'),noticeHash);
assert(!Object.keys(hashes).some(p=>p.includes('/legal-sources/')),'Source archives must not inflate precache');
const config=JSON.parse(await readFile(resolve('vendor/legal/sources.json'),'utf8'));
for(const entry of config)includes(base+'legal-sources/'+entry.name,'Source link '+entry.name);
if(!process.argv.includes('--notices-only')){
 const manifest=JSON.parse(await read('legal-sources/manifest.json'));
 assert.match(manifest.applicationCommit,/^[a-f0-9]{40}$/);
 const expected=[...config.map(x=>x.name),'goldlexx-'+manifest.applicationCommit+'.tar.gz'];
 assert.deepEqual(manifest.sources.map(e=>e.name).sort(),expected.sort());
 for(const e of manifest.sources){
  const bytes=await readFile(resolve(dist,'legal-sources',e.name));
  assert.equal(bytes.length,e.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),e.sha256);
  includes(base+'legal-sources/'+e.name,'Mirrored source '+e.name);
 }
 checks+=manifest.sources.length;
}
console.log('D7.3 legal release checks:',checks,'PASS',base);
