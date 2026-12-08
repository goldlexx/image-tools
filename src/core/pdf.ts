import { fallbackPixels, workingBytes } from './compress.ts';
import { maxFileBytes, maxFiles, sniff } from './files.ts';
import { ImageError, orientedSize, readHeader } from './headers.ts';
import { inspectPdfJpeg, jpegPlacement } from './pdf-jpeg.ts';
import { crc32 } from './zip.ts';
import type { Artifact, LocalPhoto, PdfOptions, RasterMime, WorkEvent } from './types.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Progress = (stage: Extract<WorkEvent, { type: 'running' }>['stage'], completed: number, total: number) => void;

export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;
const MM_TO_PT = 72 / 25.4;

export function resolvePdfPageSize(source: { width: number; height: number }, options: PdfOptions) {
  if (options.pageFormat === 'fit') {
    const ptW = Math.max(1, Math.min(14400, source.width * 0.75));
    const ptH = Math.max(1, Math.min(14400, source.height * 0.75));
    return { width: ptW, height: ptH };
  }
  const landscape = options.orientation === 'landscape'
    || (options.orientation === 'auto' && source.width > source.height);
  return landscape
    ? { width: A4_HEIGHT_PT, height: A4_WIDTH_PT }
    : { width: A4_WIDTH_PT, height: A4_HEIGHT_PT };
}

// The existing photo pipeline's 128 MiB working budget is also used here.
// Retained serialized objects, temporary buffers and the final two copies
// (PDF byte array and Blob) are charged separately. This is a conservative
// estimate, not a guarantee of browser RSS. No resolution is silently lowered.
export const pdfInputBudget = workingBytes;
export const pdfOutputBudget = workingBytes;
function charge(retained: number, temporary: number) {
  if (retained<0||temporary<0||!Number.isSafeInteger(retained + temporary) || retained + temporary > workingBytes) throw new ImageError('pdf-limit');
}
export function checkPdfBatch(files: readonly {size:number}[]) {
  if(!files.length)throw new ImageError('pdf-empty');
  if(files.length>maxFiles)throw new ImageError('file-limit');
  for(const file of files)if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxFileBytes)throw new ImageError(file.size?'file-too-large':'empty-file');
  charge(0,files.reduce((sum,file)=>sum+file.size,0));
}
function classify(error: unknown): never {
  if(error instanceof ImageError)throw error;
  if(error instanceof RangeError||error instanceof DOMException&&error.name==='QuotaExceededError')throw new ImageError('pdf-limit');
  throw new ImageError('pdf-failed');
}
async function openPdfBitmap(original: Blob, mime: RasterMime, source: {width:number;height:number}, signal?: AbortSignal) {
  if(typeof createImageBitmap!=='function')throw new ImageError('browser-unsupported');
  signal?.throwIfAborted();let bitmap:ImageBitmap;
  try { bitmap=await createImageBitmap(original.slice(0,original.size,mime),{imageOrientation:'from-image',colorSpaceConversion:'default'}); }
  catch(e){signal?.throwIfAborted();if(e instanceof RangeError||e instanceof DOMException&&e.name==='QuotaExceededError')throw new ImageError('pdf-limit');throw new ImageError('decode-failed');}
  if(signal?.aborted||bitmap.width!==source.width||bitmap.height!==source.height){bitmap.close();signal?.throwIfAborted();throw new ImageError('decode-failed');}
  return bitmap;
}
// Check all PNG chunk CRCs, not just IHDR/IEND. A browser may recover some
// malformed files; do not rely on that recovery for direct embedding.
export function inspectPdfPng(data:Uint8Array) {
  if(sniff(data.subarray(0,16))!=='image/png')throw new ImageError('decode-failed');
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);let profile=false,at=8;
  while(at+12<=data.length){
    const n=view.getUint32(at),end=at+12+n;
    if(end>data.length||crc32(data.subarray(at+4,end-4))!==view.getUint32(end-4))throw new ImageError('decode-failed');
    const kind=String.fromCharCode(...data.subarray(at+4,at+8));
    if(['iCCP','gAMA','cHRM','cICP','mDCV','cLLI'].includes(kind))profile=true;
    if(kind==='IEND'){if(n||end!==data.length)throw new ImageError('decode-failed');return {profile};}
    at=end;
  }
  throw new ImageError('decode-failed');
}
async function normalizeToPng(bitmap:ImageBitmap,canvas:Canvas,signal?:AbortSignal){
  try{
    try{
      signal?.throwIfAborted();canvas.width=bitmap.width;canvas.height=bitmap.height;
      const ctx=canvas.getContext('2d',{colorSpace:'srgb'}) as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null;
      if(!ctx)throw new ImageError('browser-unsupported');
      ctx.drawImage(bitmap,0,0);
    }finally{bitmap.close();}
    // PNG preserves the decoded sRGB pixels and alpha; no second JPEG loss.
    const blob='convertToBlob' in canvas?await canvas.convertToBlob({type:'image/png'}):await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new ImageError('pdf-failed')),'image/png'));
    signal?.throwIfAborted();if(blob.type!=='image/png'||!blob.size)throw new ImageError('pdf-failed');
    return blob;
  }finally{canvas.width=canvas.height=0;}
}

export async function buildPdfArtifact(
  photos: readonly LocalPhoto[], options: PdfOptions, canvas: Canvas | undefined,
  progress: Progress, fallback: boolean, signal?: AbortSignal,
): Promise<Artifact> {
  try {
    checkPdfBatch(photos.map(p=>p.original));
    if ((options.pageFormat !== 'a4' && options.pageFormat !== 'fit')
      || (options.orientation !== 'auto' && options.orientation !== 'portrait' && options.orientation !== 'landscape')
      || !Number.isInteger(options.marginMm) || options.marginMm < 0 || options.marginMm > 50) throw new ImageError('pdf-invalid');
    const { PDFDocument, degrees } = await import('pdf-lib');
    signal?.throwIfAborted();
    const pdfDoc=await PDFDocument.create();
    let retained=0,firstSize={width:A4_WIDTH_PT,height:A4_HEIGHT_PT};
    for(const [index,photo] of photos.entries()){
      signal?.throwIfAborted();progress('read',index,photos.length);
      const original=photo.original,mime=sniff(new Uint8Array(await original.slice(0,16).arrayBuffer()));
      if(mime!=='image/jpeg'&&mime!=='image/png'&&mime!=='image/webp')throw new ImageError('unsupported-format');
      const header=await readHeader(original,mime),source=orientedSize(header),pixels=source.width*source.height;
      // A main-thread fallback follows the existing smaller canvas budget.
      if(fallback&&pixels>fallbackPixels)throw new ImageError('pdf-limit');
      // JPEG inspection holds the input and stripped stream before any raster is opened.
      charge(retained,2*original.size+(mime==='image/jpeg'?0:4*pixels));
      signal?.throwIfAborted();
      let raw:Uint8Array|undefined=mime==='image/webp'?undefined:new Uint8Array(await original.arrayBuffer());
      signal?.throwIfAborted();
      let jpeg:Uint8Array|undefined,plainPng=false;
      if(mime==='image/jpeg'){
        const checked=inspectPdfJpeg(raw!,header.width,header.height,workingBytes-retained-2*raw!.length);
        jpeg=checked.bytes;
      }else if(mime==='image/png')plainPng=!inspectPdfPng(raw!).profile&&header.orientation===1;
      // The decoder must actually open every image before it may be embedded.
      // Keep at most one bitmap and one canvas for the entire job.
      if(jpeg||!plainPng)raw=undefined;
      if(jpeg)charge(retained,2*jpeg.length+4*pixels);
      else charge(retained,16*pixels+2*original.size);
      progress('transform',index,photos.length);
      // Validate the exact sanitized DCT bytes to be embedded; no EXIF decoder
      // behavior is needed for direct JPEGs because PDF geometry handles it.
      const bitmap=jpeg?await openPdfBitmap(new Blob([jpeg as BlobPart],{type:'image/jpeg'}),'image/jpeg',header,signal):await openPdfBitmap(original,mime,source,signal);
      let png:Blob|undefined;
      if(jpeg||plainPng)bitmap.close();
      else if(!canvas){bitmap.close();throw new ImageError('browser-unsupported');}
      else png=await normalizeToPng(bitmap,canvas,signal);
      signal?.throwIfAborted();
      let embedded;
      if(jpeg){
        charge(retained,2*jpeg.length);
        charge(retained+jpeg.length,2*(retained+jpeg.length));
        embedded=await pdfDoc.embedJpg(jpeg);
        if(embedded.width!==header.width||embedded.height!==header.height)throw new ImageError('decode-failed');
      }else{
        const size=png?.size??raw!.length;
        // pdf-lib PNG decoding holds RGBA, separated RGB/alpha and compressed
        // buffers; allow 16 bytes/pixel (inflate, RGBA, channels, deflate) plus two encoded copies. No downsampling.
        charge(retained,16*pixels+2*size);
        const data=png?new Uint8Array(await png.arrayBuffer()):raw!;
        try{embedded=await pdfDoc.embedPng(data);}catch(e){if(e instanceof RangeError)throw e;throw new ImageError('decode-failed');}
        if(embedded.width!==source.width||embedded.height!==source.height)throw new ImageError('decode-failed');
      }
      signal?.throwIfAborted();
      const pageSize=resolvePdfPageSize(source,options);if(index===0)firstSize=pageSize;
      const page=pdfDoc.addPage([pageSize.width,pageSize.height]);
      const margin=options.pageFormat==='fit'?0:options.marginMm*MM_TO_PT;
      const scale=Math.min(Math.max(1,pageSize.width-2*margin)/source.width,Math.max(1,pageSize.height-2*margin)/source.height);
      const w=source.width*scale,h=source.height*scale,x=(pageSize.width-w)/2,y=(pageSize.height-h)/2;
      const placement=jpegPlacement(jpeg?header.orientation:1,x,y,w,h);
      page.drawImage(embedded,{x:placement.x,y:placement.y,width:placement.width,height:placement.height,rotate:degrees(placement.angle)});
      // Embed immediately: PDFImage.embed releases its input embedder. Flush
      // page content so the retained object estimate includes all current data.
      await embedded.embed();await pdfDoc.flush();
      raw=undefined;jpeg=undefined;png=undefined;
      const objects=pdfDoc.context.enumerateIndirectObjects();
      retained=1024+objects.reduce((sum,[,obj])=>sum+obj.sizeInBytes()+96,0);
      // PDF serialization and Blob construction can coexist with the graph.
      charge(retained,2*retained);
      signal?.throwIfAborted();
      if(fallback)await new Promise(resolve=>setTimeout(resolve,0));
    }
    signal?.throwIfAborted();progress('encode',photos.length,photos.length);
    signal?.throwIfAborted();
    const bytes=await pdfDoc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
    signal?.throwIfAborted();if(bytes.length>pdfOutputBudget)throw new ImageError('result-limit');
    charge(retained,2*bytes.length);
    const blob=new Blob([bytes as BlobPart],{type:'application/pdf'});
    signal?.throwIfAborted();progress('export',photos.length,photos.length);
    const stem=photos[0].original.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim()||'photos';
    return {blob,name:photos.length===1?stem.slice(0,180)+'.pdf':'photos.pdf',width:Math.round(firstSize.width),height:Math.round(firstSize.height)};
  }catch(error){signal?.throwIfAborted();return classify(error);}
  finally{if(canvas)canvas.width=canvas.height=0;}
}
