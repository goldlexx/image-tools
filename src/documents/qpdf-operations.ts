import { DocumentError, documentLimits, safeArtifactName, validatePdfInputs, type DocumentRequest, type DocumentProgress, type DocumentResult, type PdfPageInfo, type DocumentArtifact } from './contracts.ts';
import { splitGroups, selectedPages } from './page-selection.ts';

import { validatePagePlan } from './page-plan.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Dict = { [key: string]: Json };
export type Qpdf = { callMain(args: string[]): number; FS: { mkdir(path: string): void; writeFile(path: string, bytes: Uint8Array): void; readFile(path: string): Uint8Array; stat(path: string): { size: number }; readdir(path: string): string[]; unlink(path: string): void; rmdir(path: string): void; analyzePath(path: string): { exists: boolean } } };
export type QpdfFactory = (options: { noInitialRun: boolean; thisProgram: string; print: (line: string) => void; printErr: (line: string) => void; locateFile: () => string }) => Promise<Qpdf>;
const refPattern = /^\d+ \d+ R$/;
const dict = (v: Json | undefined): Dict => v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {};
const arr = (v: Json | undefined): Json[] => Array.isArray(v) ? v : [];
const fail = (code: ConstructorParameters<typeof DocumentError>[0]): never => { throw new DocumentError(code); };
const normalize = (n: number) => ((n % 360) + 360) % 360;
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), b => b.toString(16).padStart(2, '0')).join('');
interface Page extends PdfPageInfo { box: string; content: Json; resources: Json; annots: string; annotationGraph: Json; fields: string; fingerprint?: string }
interface Probe { pages: Page[]; objects: Dict; file: string; version:string }

// The only caller is a dedicated per-job Worker (Node QA injects the exact WASM factory).
// Never accept paths, commands or passwords from the UI; MEMFS uses synthetic names.
export async function executeBasicPdf(job: DocumentRequest, factory: QpdfFactory, wasmUrl: string, progress: (p: DocumentProgress) => void, overlay?: {pages:readonly number[];name:string;create:(file:File)=>Promise<Uint8Array>}): Promise<DocumentResult> {
  const op = job.operation;
  if(overlay&&(op!=='pdf-info'||job.files.length!==1||job.files[0].size>25*1024*1024))return fail('input-limit');
  if (op !== 'pdf-info' && op !== 'pdf-merge' && op !== 'pdf-split' && op !== 'pdf-rotate' && op !== 'pdf-organize') return fail('unsupported');
  await validatePdfInputs(job.files);
  if ((op === 'pdf-merge' && job.files.length < 2) || ((op === 'pdf-split' || op === 'pdf-rotate' || op === 'pdf-organize') && job.files.length !== 1)) return fail('input-limit');
  if ((op === 'pdf-rotate'||op === 'pdf-organize') && job.files[0].size > 25 * 1024 * 1024) return fail('input-limit');
  if (op !== 'pdf-info' && job.options.acknowledge !== true) return fail('acknowledgement-required');
  progress({ stage: 'engine', completed: 0, total: null });
  let logs: string[] = [], chars = 0;
  // Cap diagnostic/JSON size. Do not retain or export raw QPDF output (can contain document text).
  const print = (line: string) => { chars += line.length; if (chars > 96 * 1024 * 1024) fail('result-limit'); logs.push(line); };
  let q: Qpdf;
  try { q=await factory({ noInitialRun:true,thisProgram:'qpdf',print,printErr:print,locateFile:()=>wasmUrl }); }
  catch(e) { if(e instanceof DocumentError)throw e; return fail('engine-unavailable'); }
  function cli(args: string[], input = false): string {
    logs = []; chars = 0;
    let rc: number;
    try { rc = q.callMain(args); } catch (e) { const status = (e as { status?: number })?.status; if (!Number.isInteger(status)) throw e; rc = status!; }
    const text = logs.join('\n'); logs = []; chars = 0;
    if (rc === 3) return fail(input ? 'recovery-required' : 'verification-failed');
    if (rc !== 0) return fail(input ? (/invalid password|password required/i.test(text) ? 'password-required' : 'invalid-pdf') : 'verification-failed');
    return text;
  }
  function json(args: string[], input: boolean): Dict {
    const text = cli(args, input);
    try { const result = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); if (result.version !== 2) return fail(input ? 'invalid-pdf' : 'verification-failed'); return result; }
    catch (e) { if (e instanceof DocumentError) throw e; return fail(input ? 'invalid-pdf' : 'verification-failed'); }
  }
  function probe(file: string, input: boolean): Probe {
    const raw = json(['--json', '--json-key=pages', '--json-key=acroform', '--json-key=encrypt', '--json-key=qpdf', '--decode-level=none', file], input);
    if (dict(raw.encrypt).encrypted !== false) return fail('password-required');
    const objects = dict(arr(raw.qpdf)[1]);
    if (!Object.keys(objects).length || Object.keys(objects).length > 50000) return fail('unsafe-structure');
    const fields = arr(dict(raw.acroform).fields).map(dict);
    // Fail closed on signature fields, dictionaries, ByteRange, and document certification.
    let signed = fields.some(f => f.fieldtype === '/Sig');
    let complex = false, tagged = false;
    function examine(v: Json | undefined, depth = 0) {
      if (depth > 64) return fail('unsafe-structure');
      if (Array.isArray(v)) { for (const x of v) examine(x, depth + 1); return; }
      if (v === null || typeof v !== 'object') return;
      if (v['/Type'] === '/Sig' || v['/Type'] === '/DocTimeStamp' || v['/FT'] === '/Sig' || '/ByteRange' in v || '/DocMDP' in v || '/UR3' in v) signed = true;
      if (['/XFA','/Collection','/EmbeddedFiles','/AF','/OCProperties','/NeedsRendering','/JS','/JavaScript','/RichMedia','/3D','/FileAttachment'].some(k => k in v) || ['/Launch','/RichMedia','/Movie','/Sound','/FileAttachment','/3D'].includes(String(v['/Subtype']??v['/S']))) complex = true;
      if ('/StructTreeRoot' in v) tagged = true;
      for (const x of Object.values(v)) examine(x, depth + 1);
    }
    for (const item of Object.values(objects)) examine(item);
    if (signed) return fail('signed-pdf');
    // P1 did not establish preservation for these document-level structures.
    if (complex || (tagged && op !== 'pdf-rotate' && op !== 'pdf-info')) return fail('unsafe-structure');
    cli(['--check', file], input);
    const records = arr(raw.pages).map(dict);
    if (!records.length || records.length > documentLimits.pages) return fail('page-limit');
    const object = (r: string) => dict(objects['obj:' + r]);
    function resolve(v: Json | undefined, depth = 0): Json | undefined {
      if (depth > 40) return fail('unsafe-structure');
      return typeof v === 'string' && refPattern.test(v) ? resolve(object(v).value, depth + 1) : v;
    }
    function inherited(page: Dict, key: string, depth = 0): Json | undefined {
      if (depth > 40) return fail('unsafe-structure');
      if (Object.hasOwn(page, key)) return page[key];
      return typeof page['/Parent'] === 'string' ? inherited(dict(resolve(page['/Parent'])), key, depth + 1) : undefined;
    }
    const pages = records.map((r, i): Page => {
      const p = dict(resolve(r.object));
      const media = arr(resolve(inherited(p, '/MediaBox')));
      const crop = arr(resolve(inherited(p, '/CropBox') ?? media));
      const box = (value: Json[] | undefined) => {
        if (!value || value.length !== 4 || value.some(n => typeof n !== 'number' || !Number.isFinite(n)) || Number(value[2]) <= Number(value[0]) || Number(value[3]) <= Number(value[1])) return fail('invalid-pdf');
        return value;
      };
      box(media); box(crop);
      const rotation = Number(resolve(inherited(p, '/Rotate') ?? 0));
      const unit = Number(resolve(p['/UserUnit'] ?? 1));
      if (!Number.isFinite(rotation) || rotation % 90 !== 0 || !Number.isFinite(unit) || unit <= 0) return fail('invalid-pdf');
      const boxes = [media, crop, ...['/BleedBox','/TrimBox','/ArtBox'].map(key => box(arr(resolve(p[key] ?? crop)))), unit];
      const annotations=arr(resolve(p['/Annots'])).map(a=>dict(resolve(a)));
      const annots=annotations.map(a=>a['/Subtype']??null).sort();
      // Verify annotation appearance and payload, not just count. Exclude only documented
      // page/form references, and internal destination targets (explicitly acknowledged).
      const annotationGraph=annotations.map(a=>{
        if(['/Popup','/IRT'].some(key=>key in a)||a['/Subtype']==='/Popup')return fail('unsafe-structure');
        const copy: Dict={};
        for(const [key,value] of Object.entries(a)) {
          if(['/P','/Parent','/Dest','/StructParent'].includes(key))continue;
          if(a['/Subtype']==='/Widget'&&['/T','/TU','/TM','/Kids','/FT','/V','/DV','/Ff'].includes(key))continue;
          if(key==='/A') {
            const action=dict(resolve(value));
            if(action['/S']==='/GoTo')continue;
            if(action['/S']!=='/URI')return fail('unsafe-structure');
          }
          if(key==='/AA')return fail('unsafe-structure');
          copy[key]=value;
        }
        return copy;
      });
      const pageFields = fields.filter(f => f.pageposfrom1 === i + 1).map(f => JSON.stringify([f.fieldtype, f.value, f.defaultvalue,f.fieldflags,f.choices])).sort();
      return { rotation: normalize(rotation), width: (Number(crop[2])-Number(crop[0]))*unit, height: (Number(crop[3])-Number(crop[1]))*unit,
        box: JSON.stringify(boxes), content: r.contents ?? [], resources: inherited(p, '/Resources') ?? {}, annots: JSON.stringify(annots), annotationGraph, fields: JSON.stringify(pageFields) };
    });
    return { pages, objects, file, version:String(dict(arr(raw.qpdf)[0]).pdfversion??'') };
  }
  // Verify content streams and entire reachable resource graph (fonts, images, XObjects)
  // with object-number-independent digests. Preserve original compressed stream bytes.
  // No rasterization, no decoding images solely to verify them. Cyclic/huge graphs fail closed.
  async function fingerprints(p: Probe) {
    const refs = new Set<string>(), active = new Set<string>();
    const memo = new Map<string, string>();
    const streams = new Map<string, string>();
    const lookup = (r: string) => dict(p.objects['obj:' + r]);
    function gather(v: Json | undefined, depth = 0) {
      if (depth > 64) return fail('unsafe-structure');
      if (typeof v === 'string' && refPattern.test(v)) {
        if (active.has(v)) return fail('unsafe-structure');
        if (refs.has(v)) return;
        if (refs.size >= 10000) return fail('unsafe-structure');
        const o = lookup(v); if (!Object.keys(o).length) return fail('invalid-pdf');
        refs.add(v); active.add(v);
        if (o.stream) gather(dict(o.stream).dict, depth + 1); else gather(o.value, depth + 1);
        active.delete(v);
      } else if (Array.isArray(v)) for (const x of v) gather(x, depth + 1);
      else if (v && typeof v === 'object') for (const [k,x] of Object.entries(v)) if (k !== '/Length') gather(x, depth + 1);
    }
    for (const page of p.pages) { gather(page.content); gather(page.resources); gather(page.annotationGraph); }
    const streamRefs = [...refs].filter(r => lookup(r).stream);
    // Bounded batches by raw stream length, with an explicit cap on unusually large individual streams.
    const groups: string[][] = []; let batch: string[] = [], bytes = 0;
    for (const r of streamRefs) {
      // QPDF JSON omits /Length for streams; in that case use one stream per command.
      const length = dict(dict(lookup(r).stream).dict)['/Length'];
      const size = typeof length === 'number' ? length : 8 * 1024 * 1024;
      if (size > documentLimits.resultBytes) return fail('result-limit');
      if (batch.length && (bytes + size > 8 * 1024 * 1024 || batch.length >= 100)) { groups.push(batch); batch = []; bytes = 0; }
      batch.push(r); bytes += size;
    }
    if (batch.length) groups.push(batch);
    for (const group of groups) {
      const raw = json(['--json','--json-key=qpdf','--json-stream-data=inline','--decode-level=none', ...group.map(r => '--json-object=' + r.split(' ').slice(0,2).join(',')),p.file], false);
      const objects = dict(arr(raw.qpdf)[1]);
      for (const r of group) {
        const data = dict(dict(objects['obj:'+r]).stream).data;
        if (typeof data !== 'string') return fail('verification-failed');
        streams.set(r, await sha(data));
      }
    }
    async function canonical(v: Json | undefined, depth = 0): Promise<string> {
      if (depth > 64) return fail('unsafe-structure');
      if (typeof v === 'string' && refPattern.test(v)) {
        const saved = memo.get(v); if (saved) return saved;
        const o = lookup(v);
        const value = o.stream ? 'stream:' + streams.get(v) + ':' + await canonical(dict(o.stream).dict, depth+1) : await canonical(o.value, depth+1);
        // Hash large canonical subtrees so repeated references cannot expand exponentially.
        const hash = 'ref:' + await sha(value); memo.set(v, hash); return hash;
      }
      if (Array.isArray(v)) return '[' + (await Promise.all(v.map(x => canonical(x,depth+1)))).join(',') + ']';
      if (v && typeof v === 'object') {
        const parts: string[] = [];
        for (const k of Object.keys(v).sort()) if (k !== '/Length') parts.push(JSON.stringify(k)+':'+await canonical(v[k],depth+1));
        return '{'+parts.join(',')+'}';
      }
      return JSON.stringify(v ?? null);
    }
    for (const page of p.pages) page.fingerprint = await sha(await canonical(page.content) + '\n' + await canonical(page.resources) + '\n' + await canonical(page.annotationGraph));
  }
  q.FS.mkdir('/job');
  try {
    const inputs: Probe[] = [];
    for (let i = 0; i < job.files.length; i++) {
      progress({ stage:'read', completed:i, total:job.files.length });
      const path = `/job/input-${i+1}.pdf`;
      q.FS.writeFile(path, new Uint8Array(await job.files[i].arrayBuffer()));
      inputs.push(probe(path, true));
      if (inputs.reduce((n,x)=>n+x.pages.length,0)>documentLimits.pages) return fail('page-limit');
    }
    const allPages = inputs.flatMap(x => x.pages);
    if (op === 'pdf-info' && overlay) {
      const first=inputs[0], selected=new Set(selectedPages(overlay.pages,first.pages.length));
      if(!/^1\.[0-7]$/.test(first.version))return fail('unsupported');
      progress({stage:'verify',completed:0,total:null});
      await fingerprints(first);
      const bytes=await overlay.create(job.files[0]);
      if(bytes.length<5||bytes.length>25*1024*1024)return fail('result-limit');
      const path='/job/overlay-result.pdf';q.FS.writeFile(path,bytes);
      progress({stage:'verify',completed:0,total:null});
      const result=probe(path,false);
      if(result.pages.length!==first.pages.length)return fail('verification-failed');
      for(const [i,p] of result.pages.entries()){
        const old=first.pages[i],contents=arr(p.content),prior=arr(old.content),changed=selected.has(i+1);
        // Original stream references must survive in their original order. Only
        // a push/pop graphics-state pair and the overlay stream may be added.
        if(p.box!==old.box||p.rotation!==old.rotation||p.annots!==old.annots||p.fields!==old.fields||
          contents.length!==prior.length+(changed?3:0)||JSON.stringify(changed?contents.slice(1,1+prior.length):contents)!==JSON.stringify(prior))return fail('verification-failed');
      }
      const projected:Probe={...result,pages:result.pages.map((p,i)=>({...p,content:first.pages[i].content,resources:first.pages[i].resources}))};
      await fingerprints(projected);
      if(projected.pages.some((p,i)=>p.fingerprint!==first.pages[i].fingerprint))return fail('verification-failed');
      progress({stage:'export',completed:1,total:1});
      return {pageCount:result.pages.length,artifacts:[{name:safeArtifactName(overlay.name),blob:new Blob([new Uint8Array(bytes)],{type:'application/pdf'})}]};
    }
    if (op === 'pdf-info') return { artifacts: [], pageCount:allPages.length, documents: inputs.map(p => ({pages:p.pages.map(({rotation,width,height})=>({rotation,width,height}))})) };
    const first = inputs[0];
    const stem = safeArtifactName(job.files[0].name.replace(/\.pdf$/i,'')).slice(0,120);
    const out = '/job/output.pdf';
    const jobs: { args: string[]; expected: Page[]; name: string }[] = [];
    const base = [first.file, '--stream-data=preserve'];
    let organizationSources: number[] | undefined;
    let organizationSelectionArgs: string[] | undefined;
    if (op === 'pdf-merge') jobs.push({args:[...base,'--pages','.',...inputs.slice(1).map(p=>p.file),'--',out],expected:allPages,name:'merged.pdf'});
    if (op === 'pdf-split') {
      if (typeof job.options.ranges !== 'string') return fail('invalid-range');
      const groups = splitGroups(job.options.mode,job.options.ranges,first.pages.length);
      groups.forEach((g,i)=>jobs.push({args:[...base,'--pages','.',g.join(','),'--',out], expected:g.map(n=>first.pages[n-1]), name:`${stem}-${job.options.mode==='extract'?'extracted':`part-${i+1}`}.pdf`}));
    }
    if (op === 'pdf-rotate') {
      const pages=selectedPages(job.options.pages,first.pages.length);
      const degrees=job.options.degrees;
      if (![90,180,270].includes(degrees)) return fail('invalid-range');
      const set=new Set(pages);
      jobs.push({args:[...base,`--rotate=+${degrees}:${pages.join(',')}`,out],expected:first.pages.map((p,i)=>set.has(i+1)?{...p,rotation:normalize(p.rotation+degrees)}:p),name:`${stem}-rotated.pdf`});
    }
    if (op === 'pdf-organize') {
      const plan=validatePagePlan(job.options.pages,first.pages.length);
      organizationSources=plan.map(p=>p.source);
      // Select (including repeated pages) first, then rotate output positions in a second pass.
      // This avoids relying on the CLI's ordering of --pages and --rotate.
      const intermediate='/job/selected.pdf';
      organizationSelectionArgs=[...base,'--pages','.',organizationSources.join(','),'--',intermediate];
      const args=[intermediate,'--stream-data=preserve'];
      for(const angle of [90,180,270]) {
        const positions=plan.flatMap((p,i)=>p.rotation===angle?[i+1]:[]);
        if(positions.length)args.push(`--rotate=+${angle}:${positions.join(',')}`);
      }
      jobs.push({args:[...args,out],expected:plan.map(p=>({...first.pages[p.source-1],rotation:normalize(first.pages[p.source-1].rotation+p.rotation)})),name:`${stem}-organized.pdf`});
    }
    progress({stage:'verify',completed:0,total:null});
    for (const input of inputs) await fingerprints(input);
    // Rotation expected objects copied before digests were calculated; bind by page index.
    if (op==='pdf-rotate') jobs[0].expected.forEach((p,i)=>{p.fingerprint=first.pages[i].fingerprint;});
    if (organizationSources) jobs[0].expected.forEach((p,i)=>{p.fingerprint=first.pages[organizationSources![i]-1].fingerprint;});
    let totalBytes=0;
    const artifacts: DocumentArtifact[]=[];
    for (let i=0;i<jobs.length;i++) {
      const task=jobs[i]; progress({stage:'process',completed:i,total:jobs.length});
      if(organizationSelectionArgs){
        cli(organizationSelectionArgs);
        if(q.FS.stat('/job/selected.pdf').size>documentLimits.resultBytes)return fail('result-limit');
      }
      cli(task.args);
      if(organizationSelectionArgs)q.FS.unlink('/job/selected.pdf');
      const size=q.FS.stat(out).size;
      totalBytes+=size; if (size<5 || totalBytes>documentLimits.resultBytes) return fail('result-limit');
      progress({stage:'verify',completed:i,total:jobs.length});
      const result=probe(out,false); await fingerprints(result);
      if (result.pages.length!==task.expected.length || result.pages.some((p,j)=>{
        const e=task.expected[j]; return !e.fingerprint || p.fingerprint!==e.fingerprint || p.rotation!==e.rotation || p.box!==e.box || p.annots!==e.annots || p.fields!==e.fields;
      })) return fail('verification-failed');
      const bytes=q.FS.readFile(out);
      artifacts.push({name:safeArtifactName(task.name),blob:new Blob([new Uint8Array(bytes)],{type:'application/pdf'})});
      q.FS.unlink(out);
    }
    progress({stage:'export',completed:jobs.length,total:jobs.length});
    return {artifacts,pageCount:jobs.reduce((n,j)=>n+j.expected.length,0)};
  } finally {
    logs=[];
    // Dispatcher terminates the worker even if cleanup itself fails.
    try { for (const name of q.FS.readdir('/job')) if (name!=='.'&&name!=='..') q.FS.unlink('/job/'+name); q.FS.rmdir('/job'); }
    catch { /* Memory is released by termination. */ }
  }
}
