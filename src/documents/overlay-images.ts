import { DocumentError, type OverlayStamp } from './contracts.ts';
import { awaitPdf } from './engines.ts';
import { overlayLimits } from './overlay-layout.ts';
import { readHeader,orientedSize } from '../core/headers.ts';
import { sniff } from '../core/files.ts';

const fail=():never=>{throw new DocumentError('overlay-image');};
function checkedCanvas(width:number,height:number){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>overlayLimits.pixels||Math.max(width,height)>overlayLimits.side)throw new DocumentError('render-limit');
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d');if(!ctx)throw new DocumentError('worker-error');
 return {canvas,ctx};
}
async function encode(canvas:HTMLCanvasElement,signal:AbortSignal){
 signal.throwIfAborted();
 const image=await awaitPdf(new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b&&b.size?resolve(b):reject(new DocumentError('overlay-image')),'image/png')),signal);
 if(image.type!=='image/png'||image.size>overlayLimits.stampBytes)throw new DocumentError('result-limit');
 return image;
}
// The local Manrope subsets are already included in the shell's offline cache.
// Only the newly added mark is rasterized, at four samples per physical PDF point.
export async function makeTextStamp(text:string,size:number,color:string,signal:AbortSignal):Promise<OverlayStamp>{
 if(typeof text!=='string'||!text.trim()||text.length>100||!/^[A-Za-z0-9\u0400-\u045f\u0490-\u0491\u04b0-\u04b1\u00c0-\u00ff .,!?():;/'"&+_—–\-№#%@]+$/u.test(text)||!Number.isFinite(size)||size<8||size>144||!/^#[0-9a-f]{6}$/i.test(color))throw new DocumentError('overlay-invalid');
 const px=size*overlayLimits.scale,font='600 '+px+'px "Manrope Variable"';
 const faces=await awaitPdf(document.fonts.load(font,text),signal);
 if(!faces.length||faces.some(f=>f.status!=='loaded'))throw new DocumentError('engine-unavailable');
 const measure=checkedCanvas(1,1);
 let metrics:TextMetrics;
 try{measure.ctx.font=font;metrics=measure.ctx.measureText(text);}finally{measure.canvas.width=0;measure.canvas.height=0;}
 const pad=Math.max(2,Math.ceil(px*.06));
 const left=Math.max(0,metrics.actualBoundingBoxLeft||0),right=Math.max(metrics.width,metrics.actualBoundingBoxRight||0);
 const ascent=Math.max(px*.78,metrics.actualBoundingBoxAscent||0),descent=Math.max(px*.22,metrics.actualBoundingBoxDescent||0);
 const {canvas,ctx}=checkedCanvas(Math.ceil(left+right+2*pad),Math.ceil(ascent+descent+2*pad));
 try{
  ctx.font=font;ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.fillStyle=color;ctx.fillText(text,pad+left,pad+ascent);
  return {image:await encode(canvas,signal),mode:'points',width:canvas.width/overlayLimits.scale};
 }finally{canvas.width=0;canvas.height=0;}
}
// Normalize only the chosen overlay image. No SVG, remote image, animation or oversized decode.
export async function makeImageStamp(file:File,width:number,signal:AbortSignal):Promise<OverlayStamp>{
 if(!file.size||file.size>overlayLimits.stampBytes)return fail();
 const mime=sniff(new Uint8Array(await file.slice(0,16).arrayBuffer()));
 if(mime!=='image/png'&&mime!=='image/jpeg')return fail();
 let header;try{header=await readHeader(file,mime);}catch{return fail();}
 const expected=orientedSize(header);
 const {canvas,ctx}=checkedCanvas(expected.width,expected.height);
 let bitmap:ImageBitmap|undefined,url:string|undefined;
 try{
  signal.throwIfAborted();
  if(typeof createImageBitmap==='function'){
   try{bitmap=await awaitPdf(createImageBitmap(file,{imageOrientation:'from-image'}).then(b=>{if(signal.aborted)b.close();return b;}),signal);}catch{signal.throwIfAborted();}
  }
  if(bitmap){
   if(bitmap.width!==expected.width||bitmap.height!==expected.height)return fail();
   ctx.drawImage(bitmap,0,0);
  }else{
   const img=new Image();url=URL.createObjectURL(file.slice(0,file.size,mime));img.src=url;
   await awaitPdf(img.decode(),signal);
   if(img.naturalWidth!==expected.width||img.naturalHeight!==expected.height)return fail();
   ctx.drawImage(img,0,0);
  }
  return {image:await encode(canvas,signal),mode:'percent',width};
 }catch(e){if(signal.aborted)throw signal.reason;if(e instanceof DocumentError)throw e;return fail();}
 finally{bitmap?.close();if(url)URL.revokeObjectURL(url);canvas.width=0;canvas.height=0;}
}
// Crop a drawn signature to the actual nontransparent ink bounds, preserving alpha.
export async function makeDrawingStamp(source:HTMLCanvasElement,width:number,signal:AbortSignal):Promise<OverlayStamp>{
 const ctx=source.getContext('2d');if(!ctx)return fail();
 const w=source.width,h=source.height,data=ctx.getImageData(0,0,w,h).data;
 let l=w,t=h,r=-1,b=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 if(r<l||b<t)throw new DocumentError('overlay-invalid');
 l=Math.max(0,l-8);t=Math.max(0,t-8);r=Math.min(w-1,r+8);b=Math.min(h-1,b+8);
 const {canvas,ctx:target}=checkedCanvas(r-l+1,b-t+1);
 try{target.drawImage(source,l,t,canvas.width,canvas.height,0,0,canvas.width,canvas.height);return {image:await encode(canvas,signal),mode:'percent',width};}
 finally{canvas.width=0;canvas.height=0;}
}
