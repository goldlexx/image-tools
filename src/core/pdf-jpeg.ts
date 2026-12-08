import { ImageError } from './headers.ts';

// Validate the JPEG coding stream without allocating a decoded raster. Native
// decoders may conceal missing MCUs, so successful createImageBitmap alone is
// not sufficient for copying DCT data into a PDF. Supports 8-bit Huffman DCT
// sequential and progressive scans (including restart intervals/refinements).
type Huffman = { max: number[]; first: number[]; offset: number[]; values: Uint8Array };
type Component = { id: number; h: number; v: number; q: number; cols: number; rows: number; stride: number; blocks: number; levels: Int8Array; nonzero?: Uint32Array };
const broken = (): never => { throw new ImageError('decode-failed'); };
const unsupported = (): never => { throw new ImageError('unsupported-format'); };
const ascii = (b: Uint8Array, at: number, s: string) => at + s.length <= b.length && [...s].every((c,i) => b[at+i] === c.charCodeAt(0));

class Entropy {
  private value = 0;
  private remaining = 0;
  private readonly data: Uint8Array;
  at: number;
  constructor(data: Uint8Array, at: number) { this.data=data; this.at=at; }
  bit() {
    if (!this.remaining) {
      if (this.at >= this.data.length) return broken();
      this.value = this.data[this.at++];
      if (this.value === 255 && this.data[this.at++] !== 0) return broken();
      this.remaining = 8;
    }
    return (this.value >> --this.remaining) & 1;
  }
  bits(n: number) { let value = 0; while (n-- > 0) value = value * 2 + this.bit(); return value; }
  symbol(table: Huffman | undefined) {
    if (!table) return broken();
    let code = 0;
    for (let len = 1; len <= 16; len++) {
      code = code * 2 + this.bit();
      if (code >= table.first[len] && code <= table.max[len]) return table.values[table.offset[len] + code - table.first[len]];
    }
    return broken();
  }
  boundary(restart?: number) {
    // JPEG pads the last byte with 1 bits, followed by a marker (not more data).
    const mask = (1 << this.remaining) - 1;
    if ((this.value & mask) !== mask || this.data[this.at] !== 255) return broken();
    this.remaining = 0;
    let p = this.at + 1;
    while (this.data[p] === 255) p++;
    if (p >= this.data.length || this.data[p] === 0) return broken();
    if (restart !== undefined) {
      if (this.data[p] !== 0xd0 + restart) return broken();
      this.at = p + 1;
    }
  }
}
function huffman(counts: Uint8Array, values: Uint8Array): Huffman {
  const max = Array<number>(17).fill(-1), first = Array<number>(17).fill(0), offset = Array<number>(17).fill(0);
  let code = 0, index = 0;
  for (let len = 1; len <= 16; len++) {
    const n = counts[len-1];
    first[len] = code; offset[len] = index;
    if (n && code + n >= (1 << len)) return broken();
    if (n) max[len] = code + n - 1;
    index += n; code = (code + n) * 2;
  }
  if (!index || index !== values.length || index > 256) return broken();
  return { max, first, offset, values };
}

// Only the coding markers and a minimal, synthetic JFIF header survive the
// direct path. ICC/Adobe-marked images require color-managed raster conversion;
// source ICC bytes can themselves contain arbitrary private tags.
const jfifHeader = new Uint8Array([255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0]);
export function inspectPdfJpeg(data: Uint8Array, width: number, height: number, stateBudget: number) {
  if (data[0] !== 255 || data[1] !== 216) return broken();
  const parts: Uint8Array[] = [data.subarray(0,2), jfifHeader];
  const view = new DataView(data.buffer,data.byteOffset,data.byteLength);
  const dc: (Huffman | undefined)[] = [], ac: (Huffman | undefined)[] = [], quant = new Set<number>();
  const components: Component[] = [];
  let at=2, progressive=false, frame=false, scans=0, mcuCols=0, mcuRows=0, interval=0, stateBytes=0;
  let jfif=false, icc=false, adobe=false, exif=false;
  for (let segments=0; at<data.length && segments<4096; segments++) {
    const start=at;
    if(data[at++]!==255)return broken();
    while(data[at]===255)at++;
    const marker=data[at++];
    if(marker===0xd9){
      if(!frame||!scans||components.some(c=>c.levels.some(v=>v<0)))return broken();
      parts.push(new Uint8Array([255,217]));
      const direct=!icc&&!adobe&&(components.length===1||(components.length===3&&(jfif||components.every((c,i)=>c.id===i+1))));
      if(!direct)return {direct,bytes:undefined};
      const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;
      for(const part of parts){out.set(part,pos);pos+=part.length;}
      return {direct,bytes:out};
    }
    if(at+2>data.length||marker===0||marker===0xd8||marker===1||(marker>=0xd0&&marker<=0xd7))return broken();
    const length=view.getUint16(at),p=at+2,end=at+length;
    if(length<2||end>data.length)return broken();
    if(marker>=0xe0&&marker<=0xef||marker===0xfe){
      const payload=data.subarray(p,end);
      if(marker===0xe0&&ascii(payload,0,'JFIF\0'))jfif=true;
      if(marker===0xe2&&ascii(payload,0,'ICC_PROFILE\0'))icc=true;
      if(marker===0xe2&&ascii(payload,0,'MPF\0'))return unsupported();
      if(marker===0xee)adobe=true;
      if(marker===0xe1&&ascii(payload,0,'Exif\0\0')){if(exif||scans)return unsupported();exif=true;}
      at=end;continue;
    }
    if(marker===0xc0||marker===0xc1||marker===0xc2){
      if(frame||length<11||data[p]!==8||view.getUint16(p+1)!==height||view.getUint16(p+3)!==width)return broken();
      const n=data[p+5];if(![1,3,4].includes(n)||length!==8+3*n)return unsupported();
      frame=true;progressive=marker===0xc2;
      for(let i=0;i<n;i++){
        const j=p+6+3*i,id=data[j],h=data[j+1]>>4,v=data[j+1]&15,q=data[j+2];
        if(h<1||h>4||v<1||v>4||q>3||components.some(c=>c.id===id))return broken();
        components.push({id,h,v,q,cols:0,rows:0,stride:0,blocks:0,levels:new Int8Array(64).fill(-1)});
      }
      if(components.reduce((n,c)=>n+c.h*c.v,0)>10)return unsupported();
      const h=Math.max(...components.map(c=>c.h)),v=Math.max(...components.map(c=>c.v));
      mcuCols=Math.ceil(width/(8*h));mcuRows=Math.ceil(height/(8*v));
      for(const c of components){c.cols=Math.ceil(width*c.h/(8*h));c.rows=Math.ceil(height*c.v/(8*v));c.stride=mcuCols*c.h;c.blocks=c.stride*mcuRows*c.v;stateBytes+=progressive?8*c.blocks:0;}
      if(stateBytes>stateBudget)throw new ImageError('memory-limit');
      if(progressive)for(const c of components)c.nonzero=new Uint32Array(2*c.blocks);
    }else if(marker===0xdb){
      let j=p;while(j<end){const t=data[j++],precision=t>>4,id=t&15;if(precision>1||id>3||j+64*(precision+1)>end)return broken();for(let i=0;i<64;i++){const value=precision?view.getUint16(j):data[j];if(!value)return broken();j+=precision+1;}quant.add(id);}if(j!==end||j===p)return broken();
    }else if(marker===0xc4){
      let j=p;while(j<end){const t=data[j++],kind=t>>4,id=t&15;if(kind>1||id>3||j+16>end)return broken();const counts=data.subarray(j,j+16);j+=16;const n=counts.reduce((a,b)=>a+b,0);if(j+n>end)return broken();(kind?ac:dc)[id]=huffman(counts,data.subarray(j,j+n));j+=n;}if(j!==end||j===p)return broken();
    }else if(marker===0xdd){if(length!==4)return broken();interval=view.getUint16(p);}
    else if(marker===0xda){
      if(!frame||length<8)return broken();
      const n=data[p];if(n<1||n>components.length||length!==6+2*n)return broken();
      const chosen:{c:Component;dc:number;ac:number}[]=[];
      for(let i=0;i<n;i++){
        const c=components.find(c=>c.id===data[p+1+2*i]),t=data[p+2+2*i];
        if(!c||chosen.some(s=>s.c===c)||!quant.has(c.q)||(t>>4)>3||(t&15)>3)return broken();
        chosen.push({c,dc:t>>4,ac:t&15});
      }
      const ss=data[end-3],se=data[end-2],ah=data[end-1]>>4,al=data[end-1]&15;
      if(progressive){if(ss>se||se>63||(!ss&&se!==0)||(ss>0&&n!==1)||ah>13||al>13||(ah&&al!==ah-1))return broken();}
      else if(ss!==0||se!==63||ah||al)return broken();
      for(const {c} of chosen){if(ss&&c.levels[0]<0)return broken();for(let k=ss;k<=se;k++){if(c.levels[k]!== (ah?ah:-1))return broken();c.levels[k]=al;}}
      const reader=new Entropy(data,end);let eob=0;
      function block(s:typeof chosen[number],index:number){
        const {c}=s;
        if(index<0||index>=c.blocks)return broken();
        if(!progressive||ss===0){
          if(progressive&&ah){reader.bit();return;}
          const size=reader.symbol(dc[s.dc]);if(size>11)return broken();reader.bits(size);
          if(progressive)return;
        }
        if(!progressive){
          for(let k=1;k<=63;){const rs=reader.symbol(ac[s.ac]),r=rs>>4,size=rs&15;if(!size){if(!r)return;if(r!==15||k+16>64)return broken();k+=16;}else{if(size>10||k+r>63)return broken();k+=r+1;reader.bits(size);}}return;
        }
        const mask=c.nonzero!;
        const nonzero=(k:number)=>Boolean(mask[2*index+(k>>5)]&(1<<(k&31)));
        const set=(k:number)=>{mask[2*index+(k>>5)]|=1<<(k&31);};
        let k=ss;
        if(!ah){
          if(eob){eob--;return;}
          while(k<=se){const rs=reader.symbol(ac[s.ac]),r=rs>>4,size=rs&15;
            if(size){if(size>10||k+r>se)return broken();k+=r;reader.bits(size);set(k++);}
            else if(r===15){k+=16;if(k>se+1)return broken();}
            else{eob=(1<<r)+reader.bits(r)-1;return;}
          }return;
        }
        if(!eob){
          while(k<=se){const rs=reader.symbol(ac[s.ac]),r=rs>>4,size=rs&15;
            if(size>1)return broken();
            if(!size&&r<15){eob=(1<<r)+reader.bits(r);break;}
            if(size)reader.bit(); // sign of the newly nonzero coefficient
            let zeros=size?r:16,placed=false;
            while(k<=se){if(nonzero(k)){reader.bit();k++;continue;}if(zeros){zeros--;k++;if(!size&&!zeros)break;continue;}if(size){set(k++);placed=true;break;}return broken();}
            if(zeros||(size&&!placed))return broken();
          }
        }
        if(eob){for(;k<=se;k++)if(nonzero(k))reader.bit();eob--;}
      }
      const total=n===1?chosen[0].c.cols*chosen[0].c.rows:mcuCols*mcuRows;
      let restart=0;
      for(let i=0;i<total;i++){
        if(interval&&i&&i%interval===0){if(eob)return broken();reader.boundary(restart++%8);}
        if(n===1){const s=chosen[0];block(s,Math.floor(i/s.c.cols)*s.c.stride+i%s.c.cols);}
        else for(const s of chosen){const c=s.c,x=i%mcuCols*c.h,y=Math.floor(i/mcuCols)*c.v;for(let row=0;row<c.v;row++)for(let col=0;col<c.h;col++)block(s,(y+row)*c.stride+x+col);}
      }
      if(eob)return broken();reader.boundary();scans++;parts.push(data.subarray(start,reader.at));at=reader.at;continue;
    }else return unsupported();
    parts.push(data.subarray(start,end));at=end;
  }
  return broken();
}

// Map raw JPEG coordinates to the upright PDF rectangle, including mirror
// orientations. PDF rotation is counterclockwise about the image's origin.
export function jpegPlacement(orientation:number,x:number,y:number,w:number,h:number) {
  switch(orientation){
    case 1:return {x,y,width:w,height:h,angle:0};
    case 2:return {x:x+w,y,width:-w,height:h,angle:0};
    case 3:return {x:x+w,y:y+h,width:-w,height:-h,angle:0};
    case 4:return {x,y:y+h,width:w,height:-h,angle:0};
    case 5:return {x:x+w,y:y+h,width:h,height:-w,angle:-90};
    case 6:return {x,y:y+h,width:h,height:w,angle:-90};
    case 7:return {x,y,width:h,height:-w,angle:90};
    case 8:return {x:x+w,y,width:h,height:w,angle:90};
    default:return broken();
  }
}
