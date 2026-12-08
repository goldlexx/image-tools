import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {overlayMatrix,overlaySelection,numberLabels,validateOverlayOptions,overlayLimits} from '../src/documents/overlay-layout.ts';
import {activeDocumentIds,plannedDocumentTools,overlayDocumentIds,documentToolPath} from '../src/documents/registry.ts';
import {catalogContent,renderDocumentHtml} from '../src/documents/catalog.ts';
let n=0;
function test(name,fn){fn();n++;console.log('PASS D5',name);}
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,String(a)+' != '+b);
const media={x:-30,y:-20,width:350,height:450},crop={x:10,y:15,width:250,height:350};
const corners=([a,b,c,d,e,f])=>[[e,f],[e+a,f+b],[e+c,f+d],[e+a+c,f+b+d]];
// Independent top-left viewport projection (same convention as the PDF specification).
function project([x,y],g){
 const l=Math.max(g.media.x,g.crop.x),b=Math.max(g.media.y,g.crop.y),r=Math.min(g.media.x+g.media.width,g.crop.x+g.crop.width),t=Math.min(g.media.y+g.media.height,g.crop.y+g.crop.height),u=g.unit;
 const rotation=(g.rotation%360+360)%360;
 return (rotation===0?[x-l,t-y]:rotation===90?[y-b,x-l]:rotation===180?[r-x,y-b]:[t-y,r-x]).map(z=>z*u);
}
for(const rotation of [0,90,180,270,-90])for(const unit of [.5,1,2])for(const angle of [0,-45,90,135])test('matrix rotation '+rotation+' unit '+unit+' angle '+angle,()=>{
 const g={media,crop,unit,rotation},m=overlayMatrix(g,2,'points',24,angle,0,100);
 const q=corners(m).map(p=>project(p,g)),W=(rotation%180===0?250:350)*unit,H=(rotation%180===0?350:250)*unit;
 const margin=Math.min(12,W*.025,H*.025);
 near(Math.min(...q.map(p=>p[0])),margin);near(Math.max(...q.map(p=>p[1])),H-margin);
 near(Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1]),24);near(Math.hypot(q[2][0]-q[0][0],q[2][1]-q[0][1]),12);
 near(Math.atan2(q[1][1]-q[0][1],q[1][0]-q[0][0])*180/Math.PI,angle);
 assert(q.every(([x,y])=>x>=0&&x<=W&&y>=0&&y<=H));
});
test('CropBox intersected with MediaBox, not blindly used',()=>{
 const g={media:{x:0,y:0,width:200,height:200},crop:{x:-20,y:10,width:160,height:250},unit:2,rotation:0};
 const q=corners(overlayMatrix(g,2,'percent',25,0,100,0)).map(p=>project(p,g));near(Math.max(...q.map(p=>p[0])),280-7);near(Math.min(...q.map(p=>p[1])),7);near(q[1][0]-q[0][0],70);
});
test('centered mark with real physical sizes',()=>{
 const g={media,crop,unit:2,rotation:90};const q=corners(overlayMatrix(g,2,'percent',20,0,50,50)).map(p=>project(p,g));
 near((Math.min(...q.map(p=>p[0]))+Math.max(...q.map(p=>p[0])))/2,350);
 near((Math.min(...q.map(p=>p[1]))+Math.max(...q.map(p=>p[1])))/2,250);
 near(q[1][0]-q[0][0],140);
});
test('do not silently shrink, invalid geometry and bounds',()=>{
 const g={media,crop,unit:1,rotation:0};assert.throws(()=>overlayMatrix(g,1,'points',500,0,50,50),{code:'overlay-fit'});
 for(const bad of [{...g,rotation:45},{...g,unit:0},{...g,crop:{x:1000,y:1000,width:10,height:10}}])assert.throws(()=>overlayMatrix(bad,2,'points',24,0,50,50),{code:'overlay-invalid'});
 for(const x of [NaN,-1,101])assert.throws(()=>overlayMatrix(g,2,'points',24,0,x,50),{code:'overlay-invalid'});
});
test('selection, ranges, skip physical first, numbering',()=>{
 assert.deepEqual(overlaySelection('4, 1–2',4),[1,2,4]);assert.deepEqual(overlaySelection('',4,true),[2,3,4]);assert.throws(()=>overlaySelection('1',4,true),{code:'invalid-range'});
 for(const v of ['1,1','0','5','3-2','1e2'])assert.throws(()=>overlaySelection(v,4),{code:'invalid-range'});
 assert.deepEqual(numberLabels([2,4],5,'total','en'),[{page:2,text:'5/6'},{page:4,text:'6/6'}]);
 assert.deepEqual(numberLabels([3],7,'page','ru'),[{page:3,text:'Страница 7'}]);assert.deepEqual(numberLabels([3],1,'page','en'),[{page:3,text:'Page 1'}]);assert.deepEqual(numberLabels([1],1,'single','ru'),[{page:1,text:'1'}]);
 assert.throws(()=>numberLabels([1,2],999999,'single','en'),{code:'overlay-invalid'});
});
test('validated worker options and byte limits',()=>{
 const blob=new Blob([new Uint8Array(8)],{type:'image/png'}),options={pages:[{page:1,stamp:0},{page:2,stamp:0}],stamps:[{image:blob,mode:'percent',width:20}],x:50,y:50,angle:0,opacity:1,acknowledge:true};
 assert.deepEqual(validateOverlayOptions(options,2),[1,2]);
 assert.throws(()=>validateOverlayOptions({...options,pages:[{page:1,stamp:1}]},2),{code:'overlay-invalid'});
 assert.throws(()=>validateOverlayOptions({...options,acknowledge:false},2),{code:'overlay-invalid'});
 assert.throws(()=>validateOverlayOptions({...options,opacity:0},2),{code:'overlay-invalid'});
 assert.throws(()=>validateOverlayOptions({...options,stamps:[{...options.stamps[0],image:new Blob([new Uint8Array(overlayLimits.stampBytes+1)],{type:'image/png'})}]},2),{code:'input-limit'});
});
const template=await readFile('documents.html','utf8');
for(const lang of ['ru','en'])for(const base of ['/','/image-tools/'])test('14 document cards and D5 private routes '+base+lang,()=>{
 assert.equal(activeDocumentIds.length,13);assert.equal(plannedDocumentTools.length,0);const catalog=catalogContent(lang,base);assert.equal((catalog.match(/class="tool-card feat-card"/g)??[]).length,4);assert.equal((catalog.match(/class="tool-card compact-tile"/g)??[]).length,10);
 for(const id of overlayDocumentIds){const html=renderDocumentHtml(template,lang,base,'https://tools.goldlexx.ru',id);assert(html.includes('Content-Security-Policy'));assert(html.includes('no-referrer'));assert(html.includes('https://tools.goldlexx.ru'+base.slice(0,-1)+documentToolPath(id,lang)));assert(html.includes('data-document-tool="'+id+'"'));}
});
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
test('fontkit is not shipped, approved engine versions unchanged',()=>{assert(!Object.keys(lock.packages).some(k=>k.includes('fontkit')));assert.equal(lock.packages['node_modules/pdf-lib'].version,'1.17.1');assert.equal(lock.packages['node_modules/pdfjs-dist'].version,'6.5.438');});
console.log('D5 unit: '+n+' PASS');
