// Observe the normal SW lifecycle in QA only. No skipWaiting, forced controller
// changes, production changes, or interception of document bytes.
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';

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
   const response=await fetch(base+'pdf-engine-manifest.json');
   const pack=response.headers.get('X-Goldlexx-PDF-Cache');await response.body?.cancel();
   const keys=(await caches.keys()).filter(k=>k.startsWith(prefix));
   const packPaths=pack&&keys.includes(pack)?(await(await caches.open(pack)).keys()).map(r=>new URL(r.url).pathname).sort():[];
   const cachedPaths=[];
   for(const key of keys)cachedPaths.push(...(await(await caches.open(key)).keys()).map(r=>new URL(r.url).pathname));
   return {keys,shells:keys.filter(k=>!k.startsWith(prefix+'pdf-')),pack,packPaths,cachedPaths};
  },{base,prefix});
 }
 // Read lifecycle fields together, immediately after getRegistration resolves.
 // Do not retain a registration across asynchronous cache/manifest I/O.
 // Poll from Node so assertions consume the exact resolved sample, not a second
 // registration object obtained after a successful waitForFunction.
 async function lifecycle(page){
  return page.evaluate(async()=>{
   const registration=await navigator.serviceWorker.getRegistration();
   const controller=navigator.serviceWorker.controller;
   return {active:registration?.active?.state??null,waiting:registration?.waiting?.state??null,
    installing:registration?.installing?.state??null,controller:controller?.state??null,
    same:controller===window.qaPreviousController,changes:window.qaControllerChanges??null};
  });
 }
 function assertOld(sample){
  assert.equal(sample.same,true,'Old tab lost its controller: '+JSON.stringify(sample));
  assert.equal(sample.changes,0,'Unexpected controllerchange: '+JSON.stringify(sample));
  assert.equal(sample.controller,'activated','Old controller ceased to be active');
 }
 async function waitLifecycle(page,description,predicate,old=false){
  const deadline=performance.now()+timeout;
  let sample;
  do{
   sample=await lifecycle(page);
   if(old)assertOld(sample);
   if(predicate(sample))return sample;
   if(performance.now()>=deadline)break;
   await delay(50);
  }while(performance.now()<deadline);
  assert.fail(description+': '+JSON.stringify(sample));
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
  const observed=await waitLifecycle(page,'Initial active registration not visible',x=>x.active==='activated',true);
  assert.equal(observed.waiting,null,'Unexpected pending update before test');
  assert.equal(observed.installing,null,'Unexpected installing update before test');
  assert.equal(previous.shells.length,1);
  assert(previous.pack?.startsWith(prefix+'pdf-')&&previous.packPaths.length>0,'Expected prepared PDF pack');
  checkPack(previous,previous);return previous;
 }
 const nextShell=(previous,release)=>prefix+label+'-'+release+'-'+previous.shells[0].slice(-16);
 async function waitInstalled(page){
  return waitLifecycle(page,'Update did not reach waiting/installed with old controller intact',
   x=>x.waiting==='installed'&&x.active==='activated',true);
 }
 async function assertWaiting(page,previous,release){
  // Separate cache I/O from lifecycle observations, like the successful D2/D5
  // checks. Every checkpoint must independently observe a real waiting worker.
  // Never treat a missing waiting worker as success or tolerate a controller
  // change: assertOld checks both identity and the persistent event count.
  const before=await waitInstalled(page);
  const current=await state(page);
  assert.deepEqual(current.shells.sort(),[previous.shells[0],nextShell(previous,release)].sort());
  checkPack(current,previous);
  const after=await waitInstalled(page);
  assert.equal(before.waiting,'installed');assert.equal(after.waiting,'installed');
  assertOld(before);assertOld(after);
  return {before,after,pack:current.pack,shells:current.shells};
 }
 async function closeLastAndActivate(page,release){
  // Subscribe before the final old client closes. Marker originates in the
  // actual activate event, never in install or a fabricated client event.
  await Promise.all([once(activations,String(release),{signal:AbortSignal.timeout(timeout)}),page.close()]);
 }
 async function assertActivated(page,previous,release){
  await waitLifecycle(page,'New release did not activate',x=>x.controller==='activated'&&x.active==='activated'&&!x.waiting&&!x.installing);
  const response=await page.reload();
  assert.equal(response?.headers()['x-qa-release'],String(release),'New tab did not load new release');
  const current=await state(page);
  await waitLifecycle(page,'Activation not settled after reload',x=>x.controller==='activated'&&x.active==='activated'&&!x.waiting&&!x.installing);
  assert.deepEqual(current.shells,[nextShell(previous,release)],'Old release cache not removed or new cache missing');
  checkPack(current,previous);
 }
 return {decorate,respond,capture,waitInstalled,assertWaiting,closeLastAndActivate,assertActivated};
}
