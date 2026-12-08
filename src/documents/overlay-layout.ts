import { DocumentError, documentLimits, type OverlayOptions } from './contracts.ts';
import { selectedPages } from './page-selection.ts';

export const overlayLimits={inputBytes:25*1024*1024,outputBytes:25*1024*1024,stampBytes:8*1024*1024,pixels:2_000_000,totalPixels:16_000_000,side:8192,scale:4} as const;
export type NumberFormat='single'|'total'|'page';
export interface Box {x:number;y:number;width:number;height:number}
export interface OverlayGeometry {media:Box;crop:Box;unit:number;rotation:number}
const fail=():never=>{throw new DocumentError('overlay-invalid');};
function between(n:number,min:number,max:number){return Number.isFinite(n)&&n>=min&&n<=max;}
// Percent positions are over the free area after fitting the mark, so corners never clip.
export function overlayMatrix(g:OverlayGeometry,aspect:number,mode:'points'|'percent',size:number,angle:number,x:number,y:number):readonly number[]{
 const {media:m,crop:c,unit}=g;
 if(![m.x,m.y,m.width,m.height,c.x,c.y,c.width,c.height].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)||m.width<=0||m.height<=0||c.width<=0||c.height<=0||!between(unit,0.0001,75000))return fail();
 const left=Math.max(m.x,c.x),bottom=Math.max(m.y,c.y),right=Math.min(m.x+m.width,c.x+c.width),top=Math.min(m.y+m.height,c.y+c.height);
 if(right<=left||top<=bottom||!Number.isInteger(g.rotation)||g.rotation%90!==0||!between(aspect,1/8192,8192)||!between(x,0,100)||!between(y,0,100)||!between(angle,-180,180))return fail();
 const r=((g.rotation%360)+360)%360, swap=r===90||r===270;
 const W=(swap?top-bottom:right-left)*unit,H=(swap?right-left:top-bottom)*unit;
 if(!Number.isFinite(W)||!Number.isFinite(H)||W<=0||H<=0)return fail();
 if(mode==='points'?!between(size,0.25,4096):mode==='percent'?!between(size,1,100):true)return fail();
 const w=mode==='points'?size:W*size/100,h=w/aspect;
 const radians=-angle*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
 const bw=Math.abs(w*cos)+Math.abs(h*sin),bh=Math.abs(w*sin)+Math.abs(h*cos);
 const margin=Math.min(12,W*.025,H*.025);
 const freeX=W-2*margin-bw,freeY=H-2*margin-bh;
 if(freeX < -1e-7||freeY < -1e-7)throw new DocumentError('overlay-fit');
 const cx=margin+bw/2+Math.max(0,freeX)*x/100,cy=H-(margin+bh/2+Math.max(0,freeY)*y/100);
 const [ox,oy,ux,uy,vx,vy]=r===0?[left,bottom,1,0,0,1]:r===90?[right,bottom,0,1,-1,0]:r===180?[right,top,-1,0,0,-1]:[left,top,0,-1,1,0];
 const a=w*(cos*ux+sin*vx)/unit,b=w*(cos*uy+sin*vy)/unit,cx2=h*(-sin*ux+cos*vx)/unit,d=h*(-sin*uy+cos*vy)/unit;
 const e=ox+(cx*ux+cy*vx)/unit-(a+cx2)/2,f=oy+(cx*uy+cy*vy)/unit-(b+d)/2;
 const result=[a,b,cx2,d,e,f];if(!result.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)||Math.abs(a*d-b*cx2)<1e-12)return fail();
 return result;
}
export function overlaySelection(range:string,count:number,skipFirst=false){
 // Actual range parser is shared with the split tool.
 if(!Number.isInteger(count)||count<1||count>documentLimits.pages)return fail();
 const pages=range.trim()?parseOverlayRanges(range,count):Array.from({length:count},(_,i)=>i+1);
 return selectedPages(pages.filter(n=>!skipFirst||n!==1),count).sort((a,b)=>a-b);
}
import {parseRanges} from './page-selection.ts';
function parseOverlayRanges(range:string,count:number){return parseRanges(range,count).flat();}
export function numberLabels(pages:readonly number[],start:number,format:NumberFormat,lang:'ru'|'en'){
 if(!pages.length||!Number.isSafeInteger(start)||start<1||start+pages.length-1>999999||!['single','total','page'].includes(format))return fail();
 const end=start+pages.length-1;
 return pages.map((page,i)=>({page,text:format==='page'?(lang==='ru'?'Страница ':'Page ')+(start+i):format==='total'?(start+i)+'/'+end:String(start+i)}));
}
export function validateOverlayOptions(options:OverlayOptions,count:number){
 if(!options||options.acknowledge!==true||!Array.isArray(options.pages)||!Array.isArray(options.stamps)||!options.stamps.length||options.stamps.length>documentLimits.pages||!between(options.opacity,.05,1)||!between(options.angle,-180,180)||!between(options.x,0,100)||!between(options.y,0,100))return fail();
 const pages=selectedPages(options.pages.map(p=>p.page),count),used=new Set<number>();let bytes=0;
 for(const p of options.pages){if(!Number.isInteger(p.stamp)||p.stamp<0||p.stamp>=options.stamps.length)return fail();used.add(p.stamp);}
 for(const s of options.stamps){
  if(!(s.image instanceof Blob)||s.image.size<8||s.image.type!=='image/png'||(s.mode==='points'?!between(s.width,.25,4096):s.mode==='percent'?!between(s.width,1,100):true))return fail();
  bytes+=s.image.size;
 }
 if(used.size!==options.stamps.length||bytes>overlayLimits.stampBytes)throw new DocumentError('input-limit');
 return pages;
}
