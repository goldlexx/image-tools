import { DocumentError, documentLimits, safeArtifactName, validatePdfInputs, type CompressionProfile, type CompressionResult, type DocumentRequest, type DocumentProgress, type DocumentResult } from './contracts.ts';
import type { Qpdf, QpdfFactory } from './qpdf-operations.ts';
import { validPassword, validateProtection } from './security-settings.ts';
import { imageFilters, imageFeatures, jpegHeader, jpegMarkerGuard } from './compression-guards.ts';

type Json = null | boolean | number | string | Json[] | {[key:string]:Json};
type Dict = {[key:string]:Json};
const dict=(v:Json|undefined):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v:{};
const arr=(v:Json|undefined):Json[]=>Array.isArray(v)?v:[];
const refPattern=/^\d+ \d+ R$/;
const fail=(code:ConstructorParameters<typeof DocumentError>[0]):never=>{throw new DocumentError(code);};
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
const structural=['--object-streams=generate','--compress-streams=y','--decode-level=generalized','--recompress-flate','--compression-level=9'];
const qualities=[90,75,55] as const;
interface Probe { file:string; password:string; objects:Dict; pages:Json[]; encrypt:Dict; fields:Json[]; }
interface Snapshot { graph:string; images:readonly {raw:string; filters:Json; dict:string}[] }
export async function executeSecurityPdf(job:DocumentRequest,factory:QpdfFactory,wasmUrl:string,progress:(p:DocumentProgress)=>void):Promise<DocumentResult>{
  if(job.operation!=='pdf-protect'&&job.operation!=='pdf-unlock'&&job.operation!=='pdf-compress'&&job.operation!=='pdf-compress-target')return fail('unsupported');
  await validatePdfInputs(job.files);if(job.files.length!==1)return fail('input-limit');
  const op=job.operation, file=job.files[0], protect=op==='pdf-protect', unlock=op==='pdf-unlock', target=op==='pdf-compress-target';
  const passwords=protect?validateProtection(job.options.userPassword,job.options.ownerPassword):undefined;
  const password=unlock?validPassword(job.options.password,true):'';
  const requested=op==='pdf-compress'?job.options.profile:'structural';
  if(!['structural','jpeg90','jpeg75','jpeg55'].includes(requested))return fail('unsupported');
  const goal=target?job.options.targetBytes:undefined;
  if(target&&(!Number.isSafeInteger(goal)||goal!<1||goal!>documentLimits.resultBytes||typeof job.options.allowLossy!=='boolean'))return fail('invalid-target');
  const allowImages=target?job.options.allowLossy:requested!=='structural';
  const input='/job/input.pdf', output='/job/output.pdf';
  const stem=safeArtifactName(file.name.replace(/\.pdf$/i,'')).slice(0,120);
  let lines:string[]=[], chars=0, capture=true;
  const print=(line:string)=>{if(!capture)return;chars+=line.length;if(chars>24*1024*1024)return fail('result-limit');lines.push(line);};
  progress({stage:'engine',completed:0,total:null});
  let q:Qpdf;
  try {q=await factory({noInitialRun:true,thisProgram:'qpdf',print,printErr:print,locateFile:()=>wasmUrl});}catch(e){if(e instanceof DocumentError)throw e;return fail('engine-unavailable');}
  function cli(args:string[],collect=true){
    lines=[];chars=0;capture=collect;let rc:number;
    try{rc=q.callMain(args);}catch(e){const status=(e as {status?:number})?.status;if(!Number.isInteger(status))throw e;rc=status!;}
    const text=lines.join('\n');lines=[];chars=0;return {rc,text};
  }
  function checked(args:string[],inputCheck=false,collect=true){
    const result=cli(args,collect);
    if(result.rc===3)return fail(inputCheck?'recovery-required':'verification-failed');
    if(result.rc!==0)return fail(inputCheck?(/invalid password|password required/i.test(result.text)?'password-required':'invalid-pdf'):'verification-failed');
    return result.text;
  }
  function json(args:string[],inputCheck=false):Dict{
    const raw=checked(args,inputCheck);
    try{const parsed=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));if(parsed.version!==2)return fail(inputCheck?'invalid-pdf':'verification-failed');return parsed;}catch(e){if(e instanceof DocumentError)throw e;return fail(inputCheck?'invalid-pdf':'verification-failed');}
  }
  function probe(path:string,pw:string,inputCheck:boolean):Probe{
    const raw=json(['--password='+pw,'--json','--json-key=pages','--json-key=acroform','--json-key=encrypt','--json-key=qpdf','--decode-level=none',path],inputCheck);
    const objects=dict(arr(raw.qpdf)[1]),pages=arr(raw.pages),encrypt=dict(raw.encrypt),fields=arr(dict(raw.acroform).fields);
    if(!pages.length||pages.length>documentLimits.pages)return fail('page-limit');
    if(!Object.keys(objects).length||Object.keys(objects).length>50000)return fail('unsafe-structure');
    let signed=fields.some(f=>dict(f).fieldtype==='/Sig'),complex=false;
    function examine(v:Json|undefined,depth=0){
      if(depth>64)return fail('unsafe-structure');if(Array.isArray(v)){for(const x of v)examine(x,depth+1);return;}
      if(v===null||typeof v!=='object')return;
      if(v['/Type']==='/Sig'||v['/Type']==='/DocTimeStamp'||v['/FT']==='/Sig'||'/ByteRange' in v||'/DocMDP' in v||'/UR3' in v)signed=true;
      if(['/XFA','/Collection','/EmbeddedFiles','/AF','/OCProperties','/NeedsRendering','/JS','/JavaScript','/RichMedia','/3D','/FileAttachment'].some(k=>k in v)||['/Launch','/RichMedia','/Movie','/Sound','/FileAttachment','/3D'].includes(String(v['/Subtype']??v['/S'])))complex=true;
      for(const x of Object.values(v))examine(x,depth+1);
    }
    for(const obj of Object.values(objects))examine(obj);
    if(signed)return fail('signed-pdf');if(complex)return fail('unsafe-structure');
    checked(['--password='+pw,'--check',path],inputCheck);
    return {file:path,password:pw,objects,pages,encrypt,fields};
  }
  // P2's document-wide image guards. No JPEG conversion if any image is ambiguous.
  function imageGuards(doc:Probe):string[]{
    const objects=Object.entries(doc.objects).flatMap(([key,x])=>{const obj=dict(x);const value=obj.stream?dict(dict(obj.stream).dict):dict(obj.value);return [[key,value] as const];});
    const images=objects.filter(([,x])=>x['/Subtype']==='/Image');
    const reasons=new Set<string>(),jpegRefs:{number:string;generation:string;filters:string[]}[]=[];
    for(const [key,img] of images){
      if(!['/DeviceRGB','/DeviceGray'].includes(String(img['/ColorSpace'])))reasons.add('COLORSPACE');
      if(img['/BitsPerComponent']!==8||img['/ImageMask'])reasons.add('IMAGE_DEPTH_OR_STENCIL');
      if(imageFeatures.some(k=>k in img))reasons.add('MASK_OR_IMAGE_ATTRIBUTES');
      const filter=img['/Filter'],filters=(Array.isArray(filter)?filter:filter?[filter]:[]).map(String);
      if(!filters.every(f=>imageFilters.has(f))||filters.length>2||filters.length===2&&!['/ASCIIHexDecode','/ASCII85Decode'].includes(filters[0])||filters.length===2&&!['/DCTDecode','/FlateDecode'].includes(filters[1]))reasons.add('FILTER');
      if(filters.includes('/DCTDecode')){
        if(img['/DecodeParms'])reasons.add('JPEG_DECODE_PARAMETERS');
        const ref=/^obj:(\d+) (\d+) R$/.exec(key);if(!ref)reasons.add('JPEG_STREAM_UNKNOWN');else jpegRefs.push({number:ref[1],generation:ref[2],filters});
      }
      if(!Number.isSafeInteger(img['/Width'])||!Number.isSafeInteger(img['/Height'])||Number(img['/Width'])<1||Number(img['/Height'])<1||Number(img['/Width'])*Number(img['/Height'])>12_000_000)reasons.add('IMAGE_PIXELS');
    }
    if(!images.length)reasons.add('NO_ELIGIBLE_XOBJECT');
    const painted=new Set<string>();
    const refObject=(ref:Json|undefined)=>typeof ref==='string'&&refPattern.test(ref)?dict(doc.objects['obj:'+ref]):{};
    function resources(ref:Json|undefined,depth=0):Json|undefined {
      if(depth>40){reasons.add('RESOURCE_GRAPH');return undefined;}
      const page=dict(refObject(ref).value);return page['/Resources']??(page['/Parent']?resources(page['/Parent'],depth+1):undefined);
    }
    for(const page of doc.pages){
      const refs=new Set(arr(dict(page).images).map(img=>dict(img).object).filter((ref):ref is string=>typeof ref==='string'));
      // P2's painted-image references plus the inherited and nested resource graph;
      // deliberately conservative for images shared through Form XObjects or patterns.
      const visited=new Set<string>();
      function visit(value:Json|undefined,depth=0){
        if(depth>64||visited.size>10000){reasons.add('RESOURCE_GRAPH');return;}
        if(typeof value==='string'&&refPattern.test(value)){
          if(visited.has(value))return;visited.add(value);
          const obj=refObject(value),d=obj.stream?dict(dict(obj.stream).dict):dict(obj.value);
          if(!Object.keys(obj).length){reasons.add('RESOURCE_GRAPH');return;}
          if(d['/Subtype']==='/Image')refs.add(value);
          visit(obj.stream?dict(obj.stream).dict:obj.value,depth+1);return;
        }
        if(Array.isArray(value))for(const x of value)visit(x,depth+1);
        else if(value&&typeof value==='object')for(const [k,x] of Object.entries(value))if(!['/Parent','/P','/Dest','/A','/Length'].includes(k))visit(x,depth+1);
      }
      if(allowImages&&!reasons.size)visit(resources(dict(page).object));
      if([...refs].some(ref=>painted.has(ref)))reasons.add('SHARED_ACROSS_PAGES');for(const ref of refs)painted.add(ref);
    }
    if(!reasons.size&&allowImages){
      if(jpegRefs.length>256)reasons.add('JPEG_INSPECTION_LIMIT');
      for(const {number,generation,filters} of jpegRefs){
        if(reasons.size)break;const path='/job/jpeg-'+number;
        const res=cli(['--json','--json-key=qpdf','--json-object='+number+','+generation,'--decode-level=none','--json-stream-data=file','--json-stream-prefix=/job/jpeg',doc.file],false);
        if(res.rc!==0||!q.FS.analyzePath(path).exists){reasons.add('JPEG_STREAM_UNKNOWN');break;}
        const guard=jpegMarkerGuard(jpegHeader(q.FS.readFile(path),filters));q.FS.unlink(path);if(guard)reasons.add(guard);
      }
    }
    return [...reasons];
  }
  // Object-number-independent reachable graph, including pages, annotations, outlines, forms,
  // fonts and content streams. Generalized filters are decoded by QPDF, so structural
  // recompression is compared by decoded bytes, not compressed representation.
  // Cycles are represented by deterministic traversal IDs; non-reachable objects may disappear.
  async function snapshot(doc:Probe,lossy:boolean,security:boolean):Promise<Snapshot>{
    const visited=new Map<string,number>(),images:{raw:string;filters:Json;dict:string}[]=[];
    let streamBytes=0;
    async function walk(v:Json|undefined,depth=0):Promise<string>{
      if(depth>96)return fail('unsafe-structure');
      if(typeof v==='string'&&refPattern.test(v)){
        if(visited.has(v))return '@'+visited.get(v);
        if(visited.size>=10000)return fail('unsafe-structure');
        const index=visited.size;visited.set(v,index);
        const obj=dict(doc.objects['obj:'+v]);if(!Object.keys(obj).length)return fail('verification-failed');
        if(obj.stream){
          const parsed=json(['--password='+doc.password,'--json','--json-key=qpdf','--json-object='+v.split(' ').slice(0,2).join(','),'--decode-level=generalized','--json-stream-data=inline',doc.file]);
          const stream=dict(dict(dict(arr(parsed.qpdf)[1])['obj:'+v]).stream),data=stream.data,sd=dict(stream.dict);
          if(typeof data!=='string')return fail('verification-failed');streamBytes+=data.length;if(streamBytes>96*1024*1024)return fail('result-limit');
          const digest=await sha(data),isImage=sd['/Subtype']==='/Image';
          delete sd['/Length'];
          if(lossy&&isImage){const filter=sd['/Filter']??null;delete sd['/Filter'];delete sd['/DecodeParms'];const key=await walk(sd,depth+1);images.push({raw:digest,filters:filter,dict:key});return '@'+index+':image:'+key;}
          return '@'+index+':stream:'+digest+':'+await walk(sd,depth+1);
        }
        return '@'+index+':'+await walk(obj.value,depth+1);
      }
      if(Array.isArray(v)){const parts:string[]=[];for(const x of v)parts.push(await walk(x,depth+1));return '['+parts.join(',')+']';}
      if(v&&typeof v==='object'){
        const parts:string[]=[];for(const k of Object.keys(v).sort()){
          // QPDF can add the AES extension/version declaration to the Catalog. Only these
          // declaration keys are excluded during encryption/decryption, not page objects.
          if(security&&v['/Type']==='/Catalog'&&k==='/Extensions') {
            const extensions={...dict(v[k])},adbe=dict(extensions['/ADBE']);
            if(adbe['/BaseVersion']==='/1.7'&&adbe['/ExtensionLevel']===8&&Object.keys(adbe).length===2)delete extensions['/ADBE'];
            if(!Object.keys(extensions).length)continue;
            parts.push(JSON.stringify(k)+':'+await walk(extensions,depth+1));continue;
          }
          parts.push(JSON.stringify(k)+':'+await walk(v[k],depth+1));
        }return '{'+parts.join(',')+'}';
      }
      return JSON.stringify(v??null);
    }
    const trailer=dict(dict(doc.objects.trailer).value);
    if(!trailer['/Root'])return fail('verification-failed');
    const graph=await sha(await walk(trailer['/Root'])+'\n'+await walk(trailer['/Info']));
    return {graph,images};
  }
  async function verify(before:Snapshot,after:Probe,lossy:boolean,security:boolean){
    const actual=await snapshot(after,lossy,security);
    if(before.graph!==actual.graph||before.images.length!==actual.images.length)return fail('verification-failed');
    let changes=0;
    for(let i=0;i<before.images.length;i++){
      const a=before.images[i],b=actual.images[i];
      if(a.dict!==b.dict)return fail('verification-failed');
      if(a.raw!==b.raw||JSON.stringify(a.filters)!==JSON.stringify(b.filters)){
        if(b.filters!=='/DCTDecode'&&JSON.stringify(b.filters)!=='["/DCTDecode"]')return fail('verification-failed');changes++;
      }
    }return changes;
  }
  q.FS.mkdir('/job');
  try{
    progress({stage:'read',completed:0,total:1});q.FS.writeFile(input,new Uint8Array(await file.arrayBuffer()));
    const doc=probe(input,password,true);
    if(unlock&&doc.encrypt.encrypted!==true)return fail('not-encrypted');
    if(!unlock&&doc.encrypt.encrypted!==false)return fail('password-required');
    if(protect||unlock){
      progress({stage:'verify',completed:0,total:null});const before=await snapshot(doc,false,true);
      progress({stage:'process',completed:0,total:1});
      checked(protect?[input,'--stream-data=preserve','--password-mode=unicode','--encrypt','--user-password='+passwords!.user,'--owner-password='+passwords!.owner,'--bits=256','--',output]:['--password='+password,input,'--stream-data=preserve','--decrypt',output]);
      const size=q.FS.stat(output).size;if(size<5||size>documentLimits.resultBytes)return fail('result-limit');
      progress({stage:'verify',completed:0,total:1});
      const after=probe(output,protect?passwords!.user:'',false);
      if(after.pages.length!==doc.pages.length)return fail('verification-failed');
      if(protect){
        const params=dict(after.encrypt.parameters);
        if(after.encrypt.encrypted!==true||after.encrypt.userpasswordmatched!==true||after.encrypt.ownerpasswordmatched===true||params.bits!==256||params.R!==6||params.method!=='AESv3')return fail('verification-failed');
        const owner=probe(output,passwords!.owner,false);if(owner.encrypt.ownerpasswordmatched!==true||owner.encrypt.userpasswordmatched===true)return fail('verification-failed');
        for(const wrong of ['', 'invalid-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')]){
          const invalid=cli(['--password='+wrong,'--check',output]);if(invalid.rc!==2||!/invalid password/i.test(invalid.text))return fail('verification-failed');
        }
      }else if(after.encrypt.encrypted!==false)return fail('verification-failed');
      await verify(before,after,false,true);
      progress({stage:'export',completed:1,total:1});
      return {pageCount:doc.pages.length,artifacts:[{name:`${stem}-${protect?'protected':'unlocked'}.pdf`,blob:new Blob([new Uint8Array(q.FS.readFile(output))],{type:'application/pdf'})}]};
    }
    const reasons=target&&file.size<=goal!?[]:imageGuards(doc);
    let bestProfile:CompressionProfile='original', bestSize=file.size,bestBlob:Blob=file;
    const attempts:CompressionResult['attempts'][number][]=[];
    const done=(status:CompressionResult['status']):DocumentResult=>({pageCount:doc.pages.length,artifacts:[{name:bestProfile==='original'?safeArtifactName(file.name):`${stem}-compressed.pdf`,blob:bestBlob}],compression:{originalBytes:file.size,resultBytes:bestSize,profile:bestProfile,status,targetBytes:goal,imageGuards:allowImages?reasons:[],attempts}});
    if(target&&file.size<=goal!)return done('already-fits');
    progress({stage:'verify',completed:0,total:null});
    const exact=await snapshot(doc,false,false);
    const profiles:CompressionProfile[]=['structural',...(allowImages&&!reasons.length?(target?qualities.map(n=>`jpeg${n}` as CompressionProfile):[requested]):[])];
    let lossySnapshot:Snapshot|undefined;
    let structuralBest:{profile:CompressionProfile;size:number;blob:Blob}={profile:bestProfile,size:bestSize,blob:bestBlob};
    for(let i=0;i<profiles.length;i++){
      const profile=profiles[i],lossy=profile!=='structural';
      progress({stage:'process',completed:i,total:profiles.length});
      let size=0,accepted=false,applied=profile;
      try {
        checked([input,...structural,...(lossy?['--optimize-images','--jpeg-quality='+profile.slice(4),'--keep-inline-images']:[]),output]);
        size=q.FS.stat(output).size;
        if(size>=5&&size<=documentLimits.resultBytes&&size<bestSize){
          progress({stage:'verify',completed:i,total:profiles.length});const after=probe(output,'',false);
          if(after.encrypt.encrypted!==false||after.pages.length!==doc.pages.length)return fail('verification-failed');
          if(lossy){lossySnapshot??=await snapshot(doc,true,false);const changes=await verify(lossySnapshot,after,true,false);if(!changes)applied='structural';}
          else await verify(exact,after,false,false);
          bestBlob=new Blob([new Uint8Array(q.FS.readFile(output))],{type:'application/pdf'});bestSize=size;bestProfile=applied;accepted=true;
        }
        if(!lossy)structuralBest={profile:bestProfile,size:bestSize,blob:bestBlob};
      } catch(error) {
        // A failed JPEG candidate is never returned, even if its byte count meets the target.
        // Fall back to the independently verified structural result or original.
        if(!lossy||!(error instanceof DocumentError))throw error;
        reasons.push('JPEG_VERIFICATION_FAILED');bestProfile=structuralBest.profile;bestSize=structuralBest.size;bestBlob=structuralBest.blob;
        attempts.push({profile,size,accepted:false});break;
      } finally { if(q.FS.analyzePath(output).exists)q.FS.unlink(output); }
      attempts.push({profile,size,accepted});
      if(target&&bestSize<=goal!)break;
    }
    progress({stage:'export',completed:1,total:1});
    return done(target?(bestSize<=goal!?'met':'unreachable'):bestProfile==='original'?'original':'smaller');
  }finally{
    lines=[];chars=0;
    try{for(const entry of q.FS.readdir('/job'))if(entry!=='.'&&entry!=='..')q.FS.unlink('/job/'+entry);q.FS.rmdir('/job');}catch{throw new DocumentError('verification-failed');}
  }
}
