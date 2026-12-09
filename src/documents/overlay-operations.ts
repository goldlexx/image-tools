import { DocumentError, documentLimits, safeArtifactName, validatePdfInputs, type DocumentRequest, type DocumentProgress, type DocumentResult } from './contracts.ts';
import { overlayLimits, overlayMatrix, validateOverlayOptions } from './overlay-layout.ts';
import { executeBasicPdf, type QpdfFactory } from './qpdf-operations.ts';
import { loadPdfLib } from './engines.ts';
import { readHeader } from '../core/headers.ts';
import { sniff } from '../core/files.ts';

type Lib=typeof import('pdf-lib');
type Obj=import('pdf-lib').PDFObject;
type Doc=import('pdf-lib').PDFDocument;
const fail=():never=>{throw new DocumentError('verification-failed');};
const digest=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),b=>b.toString(16).padStart(2,'0')).join('');
const encoder=new TextEncoder();
// Compare the original indirect object graph and raw stream bytes, not just page counts.
// Only the two page keys explicitly changed by this operation may differ.
async function snapshot(doc:Doc,lib:Lib,edited:ReadonlySet<string>=new Set()){
 let budget=0;
 function charge(length:number){
  budget+=length;
  if(budget>96*1024*1024)throw new DocumentError('result-limit');
 }
 function canonical(root:Obj|undefined,skip:readonly string[]=[]){
  const parts:string[]=[];
  function write(value:string){
   const length=value.length+':';
   charge(length.length+value.length);
   parts.push(length,value);
  }
  function visit(o:Obj|undefined,depth:number){
   if(depth>64)throw new DocumentError('unsafe-structure');
   if(o instanceof lib.PDFDict){
    write('dict');
    const entries=o.entries().filter(([key])=>depth!==0||!skip.includes(key.toString()));
    entries.sort(([a],[b])=>a.toString().localeCompare(b.toString()));
    write(String(entries.length));
    for(const [key,value] of entries){write(key.toString());visit(value,depth+1);}
   }else if(o instanceof lib.PDFArray){
    write('array');write(String(o.size()));
    for(let i=0;i<o.size();i++)visit(o.get(i),depth+1);
   }else{
    write(o?'scalar':'undefined');
    if(o)write(o.toString());
   }
  }
  visit(root,0);
  return parts.join('');
 }

 const out=new Map<string,string>(),objects=doc.context.enumerateIndirectObjects();
 if(objects.length>10000)throw new DocumentError('unsafe-structure');
 for(const [ref,o] of objects){
  const key=ref.toString();
  let text:string;
  if(o instanceof lib.PDFStream){
   const data=o.getContents();charge(data.length);
   text=canonical(o.dict,['/Length'])+':'+await digest(data);
  }else text=canonical(o,edited.has(key)?['/Contents','/Resources']:[]);
  out.set(key,await digest(encoder.encode(text)));
 }
 const tr=doc.context.trailerInfo;
 out.set('trailer',await digest(encoder.encode(canonical(tr.Root)+canonical(tr.Info)+canonical(tr.ID)+canonical(tr.Encrypt))));
 return out;
}
function compare(before:Map<string,string>,after:Map<string,string>,exact=false){
 if(exact&&before.size!==after.size)return fail();
 for(const [key,value] of before)if(after.get(key)!==value)return fail();
}
function pdfNumber(n:number){return n.toFixed(8).replace(/\.?0+$/,'')||'0';}
export async function executeOverlayPdf(job:DocumentRequest,factory:QpdfFactory,wasmUrl:string,progress:(p:DocumentProgress)=>void):Promise<DocumentResult>{
 if(job.operation!=='pdf-watermark'&&job.operation!=='pdf-signature'&&job.operation!=='pdf-number')throw new DocumentError('unsupported');
 await validatePdfInputs(job.files);
 if(job.files.length!==1||job.files[0].size>overlayLimits.inputBytes)throw new DocumentError('input-limit');
 const options=job.options,pages=validateOverlayOptions(options,documentLimits.pages);
 const suffix=job.operation==='pdf-watermark'?'watermarked':job.operation==='pdf-signature'?'visual-signature':'numbered';
 const stem=safeArtifactName(job.files[0].name.replace(/\.pdf$/i,'')).slice(0,110);
 // QPDF preflight and output verification share one accepted WASM instance.
 return executeBasicPdf({id:job.id,operation:'pdf-info',files:job.files,options:{}},factory,wasmUrl,progress,{pages,name:stem+'-'+suffix+'.pdf',create:async file=>{
  const lib=await loadPdfLib();
  const {PDFDocument,PDFName,PDFDict,PDFArray,PDFRef,PDFStream,PDFNumber}=lib;
  const load=(bytes:ArrayBuffer|Uint8Array)=>PDFDocument.load(bytes,{updateMetadata:false,ignoreEncryption:false,throwOnInvalidObject:true});
  const doc=await load(await file.arrayBuffer()),ctx=doc.context,all=doc.getPages();
  if(doc.catalog.get(PDFName.of('Version'))?.toString()==='/2.0')throw new DocumentError('unsupported');
  validateOverlayOptions(options,all.length);
  const edited=new Set(pages.map(n=>all[n-1].ref.toString()));
  const before=await snapshot(doc,lib,edited);
  const embedded: {image:import('pdf-lib').PDFImage;aspect:number}[]=[];
  let pixels=0;
  for(const stamp of options.stamps){
   if(sniff(new Uint8Array(await stamp.image.slice(0,16).arrayBuffer()))!=='image/png')throw new DocumentError('overlay-image');
   let header;try{header=await readHeader(stamp.image,'image/png');}catch{throw new DocumentError('overlay-image');}
   const area=header.width*header.height;pixels+=area;
   if(area>overlayLimits.pixels||pixels>overlayLimits.totalPixels||Math.max(header.width,header.height)>overlayLimits.side)throw new DocumentError('render-limit');
   const image=await doc.embedPng(await stamp.image.arrayBuffer());
   if(image.width!==header.width||image.height!==header.height)return fail();
   embedded.push({image,aspect:image.width/image.height});
  }
  const stateRef=ctx.register(ctx.obj({Type:'ExtGState',ca:options.opacity,CA:options.opacity}));
  const push=ctx.register(ctx.flateStream('q\n')),pop=ctx.register(ctx.flateStream('Q\n'));
  const name=(key:string)=>PDFName.of(key);
  function fresh(dict:import('pdf-lib').PDFDict,prefix:string){
   for(let i=0;i<10000;i++){const k=name(prefix+i);if(!dict.has(k))return k;}throw new DocumentError('unsafe-structure');
  }
  for(const [i,item] of options.pages.entries()){
   progress({stage:'process',completed:i,total:pages.length});
   const page=all[item.page-1],node=page.node,stamp=options.stamps[item.stamp],image=embedded[item.stamp];
   const rawUnit=node.lookupMaybe(name('UserUnit'),PDFNumber)?.asNumber()??1;
   const matrix=overlayMatrix({media:page.getMediaBox(),crop:page.getCropBox(),unit:rawUnit,rotation:page.getRotation().angle},image.aspect,stamp.mode,stamp.width,options.angle,options.x,options.y);
   // Copy on write: never edit inherited/shared resource dictionaries or content arrays.
   const resources=node.Resources()?.clone()??ctx.obj({});
   const xobjects=resources.lookupMaybe(name('XObject'),PDFDict)?.clone()??ctx.obj({});
   const states=resources.lookupMaybe(name('ExtGState'),PDFDict)?.clone()??ctx.obj({});
   const markName=fresh(xobjects,'D5Mark'),stateName=fresh(states,'D5State');
   xobjects.set(markName,image.image.ref);states.set(stateName,stateRef);
   resources.set(name('XObject'),xobjects);resources.set(name('ExtGState'),states);
   const original=node.Contents(),old:Obj[]=[];
   if(original instanceof PDFArray){for(let j=0;j<original.size();j++)old.push(original.get(j));}
   else if(original instanceof PDFStream){const ref=node.get(name('Contents'));if(!ref)return fail();old.push(ref);}
   else if(original!==undefined)return fail();
   if(old.some(ref=>!(ref instanceof PDFRef)||!(ctx.lookup(ref) instanceof PDFStream)))return fail();
   const stream=ctx.register(ctx.flateStream('q\n/Artifact BMC\n'+stateName.toString()+' gs\n'+matrix.map(pdfNumber).join(' ')+' cm\n'+markName.toString()+' Do\nEMC\nQ\n'));
   node.set(name('Resources'),resources);node.set(name('Contents'),ctx.obj([push,...old,pop,stream]));
  }
  await doc.flush();
  compare(before,await snapshot(doc,lib,edited));
  const expected=await snapshot(doc,lib);
  const result=await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
  if(result.length>overlayLimits.outputBytes)throw new DocumentError('result-limit');
  const reopened=await load(result);
  compare(expected,await snapshot(reopened,lib),true);
  if(reopened.getPageCount()!==all.length)return fail();
  return result;
 }});
}
