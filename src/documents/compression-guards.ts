// P2 approved image filter/feature and JPEG APP2 guards.
export const imageFilters=new Set(['/DCTDecode','/FlateDecode','/ASCIIHexDecode','/ASCII85Decode']);
export const imageFeatures=['/SMask','/Mask','/Decode','/Intent','/SMaskInData','/Alternates','/OC'];
export function jpegMarkerGuard(bytes: Uint8Array): string | null {
  if(bytes[0]!==255||bytes[1]!==216)return 'JPEG_STREAM_UNKNOWN';
  let at=2;
  while(at<bytes.length){
    if(bytes[at++]!==255)return 'JPEG_STREAM_UNKNOWN';
    while(bytes[at]===255)at++;
    const marker=bytes[at++];
    if(marker===218)return null;
    const size=bytes[at]*256+bytes[at+1];
    if(size<2||at+size>bytes.length)return 'JPEG_STREAM_UNKNOWN';
    if(marker===226){
      const signature=String.fromCharCode(...bytes.subarray(at+2,at+14));
      return signature==='ICC_PROFILE\0'?'JPEG_EMBEDDED_ICC':'JPEG_APP2';
    }
    at+=size;
  }
  return 'JPEG_STREAM_UNKNOWN';
}

// Decode only the PDF ASCII85 wrapper and only enough bytes for JPEG metadata.
export function jpegHeader(bytes: Uint8Array,filters: string[]): Uint8Array {
  if(filters.length===1)return bytes;
  if(filters.length!==2||filters[0]!=='/ASCII85Decode')return new Uint8Array();
  const limit=256*1024, header=new Uint8Array(limit);
  let at=bytes[0]===60&&bytes[1]===126?2:0, length=0, value=0, digits=0;
  const put=()=>{
    if(value>0xffffffff)return false;
    for(let i=3;i>=0;i--)header[length++]=value>>>(i*8);
    value=0;digits=0;
    return true;
  };
  for(;at<bytes.length&&length<=limit-4;at++){
    const byte=bytes[at];
    if(byte===126)break;
    if(byte===0||byte===9||byte===10||byte===12||byte===13||byte===32)continue;
    if(byte===122&&digits===0){length+=4;continue;}
    if(byte<33||byte>117)return new Uint8Array();
    value=value*85+byte-33;
    digits++;
    if(digits===5&&!put())return new Uint8Array();
  }
  return header.subarray(0,length);
}
