import { DocumentError, MiB } from './contracts.ts';
export const readLimits={inputBytes:25*MiB, pixels:10_000_000, side:8192, textBytes:8*MiB, thumbBytes:8*MiB} as const;
export const allowedDpi=[96,150,200,300] as const;
export type ImageDpi=typeof allowedDpi[number];
export function rasterDimensions(width:number,height:number,dpi:number) {
  if(!allowedDpi.includes(dpi as ImageDpi))throw new DocumentError('invalid-range');
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new DocumentError('invalid-pdf');
  const w=Math.ceil(width*dpi/72),h=Math.ceil(height*dpi/72);
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>readLimits.side||h>readLimits.side||w*h>readLimits.pixels)throw new DocumentError('render-limit');
  return {width:w,height:h};
}
export interface TextRun {str:string;dir?:string;transform:readonly number[];width:number;height:number;hasEOL?:boolean}
// Preserve PDF.js logical item order (including RTL), avoid global x/y sort that interleaves columns.
// EOL is authoritative; otherwise use projected baseline displacement and glyph gap.
export function layoutText(items:readonly unknown[]):string {
  let out='', previous:TextRun|undefined;
  for(const item of items){
    if(!item||typeof item!=='object'||!('str' in item)||typeof item.str!=='string')continue;
    const run=item as TextRun;
    if(run.str){
      if(previous&&out&&!/[\s]$/u.test(out)&&!/^\s/u.test(run.str)){
        const a=previous.transform,b=run.transform;
        if(a?.length>=6&&b?.length>=6&&a.every(Number.isFinite)&&b.every(Number.isFinite)){
          const len=Math.hypot(a[0],a[1])||1, ux=a[0]/len,uy=a[1]/len;
          const dx=b[4]-a[4],dy=b[5]-a[5],cross=Math.abs(-uy*dx+ux*dy);
          const h=Math.max(1,Math.abs(previous.height)||len,Math.abs(run.height)||Math.hypot(b[2],b[3])||1);
          const direction=previous.dir==='rtl'?-1:1, advance=(dx*ux+dy*uy)*direction;
          const gap=advance-Math.abs(previous.width||0);
          if(cross>h*.55||advance < -h*.7||Math.abs(ux*b[1]-uy*b[0])>Math.hypot(b[0],b[1])*.35)out+='\n';
          else if(gap>h*.13)out+=' ';
        }else out+=' ';
      }
      out+=run.str;previous=run;
    }
    if(run.hasEOL){if(out&&!out.endsWith('\n'))out+='\n';previous=undefined;}
    // Bound intermediate UTF-16 output; byte budget checked on final UTF-8 too.
    if(out.length>readLimits.textBytes)throw new DocumentError('result-limit');
  }
  return out.replace(/[ \t]+\n/g,'\n').trim();
}
export function combinePageText(pages:readonly {page:number;text:string}[],separate:boolean,lang:'ru'|'en') {
  const emptyPages=pages.filter(p=>!p.text.trim()).map(p=>p.page);
  if(emptyPages.length===pages.length)throw new DocumentError('no-text');
  const text=pages.filter(p=>p.text.trim()).map(p=>separate?`${lang==='ru'?'Страница':'Page'} ${p.page}\n${p.text}`:p.text).join('\n\n');
  const blob=new Blob([text],{type:'text/plain;charset=utf-8'});
  if(blob.size>readLimits.textBytes)throw new DocumentError('result-limit');
  return {text,blob,emptyPages};
}
