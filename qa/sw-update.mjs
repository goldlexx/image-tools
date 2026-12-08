// Observe the normal SW lifecycle in QA only. No skipWaiting, forced controller
// changes, production changes, or interception of document bytes.
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';

export function swUpdateProbe(base,label){
 const activations=new EventEmitter();
 const path=base+'qa-'+label+'-activation/';
 const prefix='image-tools-static-'+base+'-';
 const timeout=18000; // Existing D3/D4 update deadline.
 function decorate(bytes,release){
  if(release===1)return bytes;
  const source=bytes.toString();
  assert.match(source,/^const version = "[0-9a-f]{16}";/);
  return Buffer.from(source.replace('const version = "','const version = "'+label+'-'+release+'-')+
   '\nself.addEventListener("activate",event=>event.waitUntil(fetch('+JSON.stringify(path+'?release='+release)+')));\n');
 }
 function respond(url,res){
  if(url.pathname!==path)return false;
  res.writeHead(204).end();activations.emit(url.searchParams.get('release'));return true;
 }
 async function state(page){
  return page.evaluate(async ({base,prefix})=>{
   const registration=await navigator.serviceWorker.getRegistration(),controller=navigator.serviceWorker.controller;
   const response=await fetch(base+'pdf-engine-manifest.json');
   const pack=response.headers.get('X-Goldlexx-PDF-Cache');await response.body?.cancel();
   const keys=(await caches.keys()).filter(k=>k.startsWith(prefix));
   const packPaths=pack&&keys.includes(pack)?(await(await caches.open(pack)).keys()).map(r=>new URL(r.url).pathname).sort():[];
   const cachedPaths=[];
   for(const key of keys)cachedPaths.push(...(await(await caches.open(key)).keys()).map(r=>new URL(r.url).pathname));
   return {keys,shells:keys.filter(k=>!k.startsWith(prefix+'pdf-')),pack,packPaths,cachedPaths,
    active:registration?.active?.state,waiting:registration?.waiting?.state,
    controller:controller?.state,same:controller===window.qaPreviousController,changes:window.qaControllerChanges};
  },{base,prefix});
 }
 function checkPack(current,previous){
  assert.equal(current.pack,previous.pack,'Unchanged PDF pack identity changed');
  assert(current.keys.includes(previous.pack),'PDF pack missing');
  assert(previous.packPaths.every(p=>current.packPaths.includes(p)),'Prepared engine resources were lost');
  assert(!current.cachedPaths.some(p=>/\.pdf$/i.test(p)),'User PDF present in cache');
 }
 async function capture(page){
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
  await page.evaluate(()=>{
   window.qaPreviousController=navigator.serviceWorker.controller;window.qaControllerChanges=0;
   navigator.serviceWorker.addEventListener('controllerchange',()=>window.qaControllerChanges++);
  });
  const previous=await state(page);
  assert.equal(previous.active,'activated');assert.equal(previous.controller,'activated');
  assert.equal(previous.waiting,undefined,'Unexpected pending update before test');
  assert.equal(previous.shells.length,1);
  assert(previous.pack?.startsWith(prefix+'pdf-')&&previous.packPaths.length>0,'Expected prepared PDF pack');
  checkPack(previous,previous);return previous;
 }
 const nextShell=(previous,release)=>prefix+label+'-'+release+'-'+previous.shells[0].slice(-16);
 async function waitInstalled(page){
  await page.waitForFunction(async()=> (await navigator.serviceWorker.getRegistration())?.waiting?.state==='installed',null,{timeout});
 }
 async function assertWaiting(page,previous,release){
  const current=await state(page);
  assert.equal(current.waiting,'installed');
  assert.equal(current.active,'activated');assert.equal(current.controller,'activated');
  assert.equal(current.same,true,'Old tab lost its controller');assert.equal(current.changes,0,'Unexpected controllerchange');
  assert.deepEqual(current.shells.sort(),[previous.shells[0],nextShell(previous,release)].sort());
  checkPack(current,previous);
 }
 async function closeLastAndActivate(page,release){
  // Subscribe before the final old client closes. Marker originates in the
  // actual activate event, never in install or a fabricated client event.
  await Promise.all([once(activations,String(release),{signal:AbortSignal.timeout(timeout)}),page.close()]);
 }
 async function assertActivated(page,previous,release){
  await page.waitForFunction(async()=>{
   const registration=await navigator.serviceWorker.getRegistration();
   return navigator.serviceWorker.controller?.state==='activated'&&registration?.active?.state==='activated'&&!registration.waiting;
  },null,{timeout});
  const response=await page.reload();
  assert.equal(response?.headers()['x-qa-release'],String(release),'New tab did not load new release');
  const current=await state(page);
  assert.equal(current.controller,'activated');assert.equal(current.waiting,undefined);
  assert.deepEqual(current.shells,[nextShell(previous,release)],'Old release cache not removed or new cache missing');
  checkPack(current,previous);
 }
 return {decorate,respond,capture,waitInstalled,assertWaiting,closeLastAndActivate,assertActivated};
}
