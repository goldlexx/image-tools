// Proof of the source-based recombination route, not a native rebuild claim.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile,writeFile,readdir,mkdtemp,rename,rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve,extname,sep } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { base } from '../scripts/base.mjs';
import { ensureDirectionDist } from './direction-dist.mjs';

const wasmPath=resolve('node_modules/libheif-js/libheif-wasm/libheif.wasm');
const original=await readFile(wasmPath);
assert.equal(createHash('sha256').update(original).digest('hex'),'9bf5bc3831018db9c8a44772afe4bdd4580d958564284178de141985606e3ede');
const name=Buffer.from('goldlexx-relink-probe');
const payload=Buffer.concat([Buffer.from([name.length]),name,Buffer.from('compatible replacement')]);
assert(payload.length<128);
const changed=Buffer.concat([original,Buffer.from([0,payload.length]),payload]); // valid custom section
assert(WebAssembly.validate(changed));
const digest=createHash('sha256').update(changed).digest('hex');
const saved=await mkdtemp(resolve('.qa-relink-')),dist=resolve('dist-photo'),backup=resolve(saved,'original-dist'),hadBackup=existsSync(dist);
if(hadBackup)await rename(dist,backup);
let browser,server;
try{
 await writeFile(wasmPath,changed);
 assert.equal(ensureDirectionDist('photo',base),dist);
 const files=await readdir(resolve(dist,'assets'));
 const shipped=[];
 for(const file of files.filter(x=>x.endsWith('.wasm'))){
  const bytes=await readFile(resolve(dist,'assets',file));
  if(createHash('sha256').update(bytes).digest('hex')===digest)shipped.push(file);
 }
 assert.equal(shipped.length,1,'Replacement WASM must be present in built app');
 const urlPath=base+'assets/'+shipped[0];
 const sw=await readFile(resolve(dist,'sw.js'),'utf8');
 const hashes=JSON.parse(sw.match(/^const assetHashes = (.+);$/m)[1]);
 assert.equal(hashes[urlPath],digest,'Recombined build must regenerate integrity metadata');
 const fetched=[];
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.png':'image/png'};
 server=createServer(async(req,res)=>{
  try{
   const p=new URL(req.url,'http://127.0.0.1').pathname;
   if(req.method!=='GET'||!p.startsWith(base))return res.writeHead(404).end();
   const target=resolve(dist,'./'+decodeURIComponent(p.slice(base.length))+(p.endsWith('/')?'index.html':''));
   if(!target.startsWith(dist+sep))return res.writeHead(404).end();
   const bytes=await readFile(target);
   if(p===urlPath)fetched.push(createHash('sha256').update(bytes).digest('hex'));
   res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch();
 const origin='http://127.0.0.1:'+server.address().port;
 const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:true});
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 assert.equal((await page.goto(origin+base+'heic-to-jpg/')).status(),200);
 await page.locator('#tool-file-input').setInputFiles(resolve('qa/fixtures/sample.heic'));
 await page.locator('#compress-start').click();
 await page.locator('#compress-download').waitFor();
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#compress-download').click()]);
 const bytes=await readFile(await download.path());
 assert.deepEqual([...bytes.subarray(0,3)],[255,216,255]);
 assert(fetched.includes(digest),'The real HEIC conversion must fetch the compatible modified WASM');
 console.log('D7.3 recombination: changed WASM, new hash, actual HEIC-to-JPEG conversion PASS');
}finally{
 try{await browser?.close();if(server)await new Promise(r=>server.close(r));}
 finally{await writeFile(wasmPath,original);await rm(dist,{recursive:true,force:true});if(hadBackup)await rename(backup,dist);await rm(saved,{recursive:true,force:true});}
}
