import { build } from 'esbuild';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { test } from 'node:test';
const {outputFiles} = await build({entryPoints:['src/core/analytics.ts'],bundle:true,format:'cjs',platform:'browser',write:false,define:{'import.meta.env':JSON.stringify({BASE_URL:'/',VITE_YM_ID:'123456789',VITE_YM_PROFILE:'photo-opt-in'})}});
function fixture(url='https://photo.goldlexx.ru/', stored=null, source='https://example.test/') {
 const location=new URL(url), requests=[], calls=[], events={};
 const exports={}, window={addEventListener:(name,fn)=>{events[name]=fn;},ym:(...args)=>calls.push(args)}, document={referrer:source,head:{append:x=>requests.push(x)},createElement:()=>({remove(){}})};
 const ctx={URL,module:{exports},exports,window,document,location,localStorage:{getItem:()=>stored,setItem:(k,v)=>{stored=v;}}};
 vm.runInNewContext(outputFiles[0].text,ctx);
 return {api:ctx.module.exports,requests,calls,location,events,setStored:value=>{stored=value;}};
}
test('consent, single init/hit, sanitized metadata, revoke',()=>{
 const {api,requests,calls}=fixture();
 api.trackPageView('/');api.trackGoal('tool_open',{tool:'crop'});assert.equal(requests.length,0);
 api.setAnalyticsConsent('allowed');api.trackPageView('/');assert.equal(requests.length,1);requests[0].onload();
 api.trackPageView('/');api.trackGoal('tool_open',{tool:'crop',lang:'ru',files:1,token:'SECRET',filename:'FILE'});
 api.trackPageView('/SECRET/');api.trackPageView('/crop/?token=SECRET');
 assert.deepEqual(calls.map(x=>x[1]),['init','hit','reachGoal']);assert.equal(calls[0][2].webvisor,false);
 assert.equal(calls[1][3].referer,'https://example.test');assert.deepEqual(Object.keys(calls[2][3]).sort(),['lang','tool']);
 api.setAnalyticsConsent('denied');api.trackGoal('support_click');assert.equal(calls.at(-1)[1],'destruct');assert.equal(calls.length,4);
});
test('failed script and revoked pending load',()=>{
 const {api,requests,calls}=fixture();api.setAnalyticsConsent('allowed'); requests[0].onerror();
 api.trackPageView('/');assert.equal(requests.length,2);api.setAnalyticsConsent('denied');
 assert.equal(requests[1].onload,null);assert.equal(calls.length,0);
});
for (const url of ['https://localhost/','https://docs.goldlexx.ru/','https://audio.goldlexx.ru/','https://video.goldlexx.ru/','https://tools.goldlexx.ru/',
 ...['photo-to-pdf/','en/photo-to-pdf/','avif-to-jpg/','documents/','unknown/','crop/?token=secret','crop/#secret'].map(p=>'https://photo.goldlexx.ru/'+p)]) {
 test('no tracker on '+url,()=>{const {api,requests,calls}=fixture(url,'allowed');api.trackPageView('/');api.trackGoal('tool_open',{tool:'crop'});assert.equal(api.isCounterConfigured(),false);assert.equal(requests.length,0);assert.equal(calls.length,0);});
}

test('same-document hash/popstate and SPA route change stop the counter',()=>{
 for (const [part,path,event] of [['hash','#secret','hashchange'],['search','?token=secret','popstate'],['pathname','/avif-to-jpg/',null]]) {
  const {api,requests,calls,location,events}=fixture();
  api.setAnalyticsConsent('allowed');requests[0].onload();
  location[part]=path;
  if (event) events[event](); else api.trackPageView(location.pathname);
  assert.deepEqual(calls.map(x=>x[1]),['init','hit','destruct']);
  api.trackGoal('support_click');assert.equal(calls.length,3);
 }
});

test('SDK bootstrap never receives an unsafe document referrer',()=>{
 for (const ref of ['https://example.test/file?token=PRIVATE','https://example.test/#q','https://user:pw@example.test/', 'file:///local/private.txt']) {
  const {api,requests}=fixture('https://photo.goldlexx.ru/crop/','allowed',ref);
  api.trackPageView('/crop/'); assert.equal(api.isCounterConfigured(),false); assert.equal(requests.length,0);
 }
});
test('revocation and clear in another tab destroy an active SDK',()=>{
 for (const [key,newValue] of [['image-tools.analytics-consent.v1','denied'],[null,null]]) {
  const {api,requests,calls,events,setStored}=fixture('https://photo.goldlexx.ru/', 'allowed');
  api.trackPageView('/'); requests[0].onload(); setStored(newValue); events.storage({key});
  api.trackGoal('support_click'); assert.equal(calls.at(-1)[1],'destruct'); assert.equal(calls.length,3);
 }
});
