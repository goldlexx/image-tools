import type { ErrorCode, ImageHeader, RasterMime } from './types.ts';

export const pixelLimit = 12_000_000;
const sourceLimit = 24_000_000;
export const sideLimit = 8192;

export class ImageError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

function invalid(): never { throw new ImageError('invalid-header'); }
const tag = (view: DataView, at: number, length = 4) =>
  String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, length));

async function bytes(blob: Blob, at: number, length: number) {
  if (at < 0 || at + length > blob.size) invalid();
  return new DataView(await blob.slice(at, at + length).arrayBuffer());
}

function exif(view: DataView) {
  const offset = view.byteLength >= 6 && tag(view, 0, 6) === 'Exif\0\0' ? 6 : 0;
  if (view.byteLength < offset + 8) return 1;
  const order = tag(view, offset, 2);
  if (order !== 'II' && order !== 'MM') return 1;
  const le = order === 'II';
  if (view.getUint16(offset + 2, le) !== 42) return 1;
  const ifd = offset + view.getUint32(offset + 4, le);
  if (ifd + 2 > view.byteLength) return 1;
  const count = view.getUint16(ifd, le);
  if (ifd + 2 + count * 12 > view.byteLength) return 1;
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (view.getUint16(entry, le) === 274 && view.getUint16(entry + 2, le) === 3 && view.getUint32(entry + 4, le) === 1) {
      const value = view.getUint16(entry + 8, le);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

async function jpeg(blob: Blob): Promise<ImageHeader> {
  if ((await bytes(blob, 0, 2)).getUint16(0) !== 0xffd8) invalid();
  let width = 0, height = 0, orientation = 1;
  for (let at = 2, count = 0; count < 2048 && at + 4 <= blob.size; count++) {
    const segment = await bytes(blob, at, 4);
    if (segment.getUint8(0) !== 255) invalid();
    const marker = segment.getUint8(1);
    if (marker === 255) { at++; continue; }
    if (marker === 0 || marker === 0xd8 || marker === 0xd9) invalid();
    const length = segment.getUint16(2);
    if (length < 2 || at + 2 + length > blob.size) invalid();
    const start = at + 4;
    if (marker === 0xda && width && height) return {width, height, orientation};
    if (marker === 0xda) invalid();
    if (marker === 0xe1 && length >= 8 && tag(await bytes(blob, start, 6), 0, 6) === 'Exif\0\0') {
      orientation = exif(await bytes(blob, start, length - 2));
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (width || length < 11) invalid();
      const frame = await bytes(blob, start, 5);
      if (frame.getUint8(0) !== 8) invalid();
      height = frame.getUint16(1);
      width = frame.getUint16(3);
    }
    at += 2 + length;
  }
  return invalid();
}

async function png(blob: Blob): Promise<ImageHeader> {
  const view = await bytes(blob, 0, 33);
  if (view.getBigUint64(0) !== 0x89504e470d0a1a0an || view.getUint32(8) !== 13 || tag(view, 12) !== 'IHDR') invalid();
  const width = view.getUint32(16), height = view.getUint32(20);
  if (view.getUint8(24) === 16) throw new ImageError('png-depth');
  const colorType = view.getUint8(25);
  let orientation = 1, imageData = false, dataEnded = false, palette = false;
  // Charge only the headers read here. Large standard IDAT payloads are skipped.
  const headerBudget = 128 * 1024;
  for (let at = 33, scanned = 0; at + 12 <= blob.size && scanned < headerBudget; scanned += 8) {
    const chunk = await bytes(blob, at, 8);
    const length = chunk.getUint32(0);
    const kind = tag(chunk, 4);
    if (length > blob.size - at - 12 || length > 0x7fffffff || kind === 'IHDR') invalid();
    if (['acTL', 'fcTL', 'fdAT'].includes(kind)) throw new ImageError('animated-image');
    if (kind === 'PLTE') {
      if (palette || imageData || !length || length > 768 || length % 3 || colorType === 0 || colorType === 4) invalid();
      palette = true;
    }
    if (kind === 'IDAT') {
      if (dataEnded || colorType === 3 && !palette) invalid();
      imageData = true;
    } else if (imageData) dataEnded = true;
    if (kind === 'eXIf' && length <= 65536) orientation = exif(await bytes(blob, at + 8, length));
    if (kind === 'IEND' && !length && imageData && at + 12 === blob.size) return {width, height, orientation};
    at += 12 + length;
  }
  return invalid();
}

async function webp(blob: Blob): Promise<ImageHeader> {
  const view = await bytes(blob, 0, 12);
  if (tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WEBP' || view.getUint32(4, true) + 8 !== blob.size) invalid();
  let size: [number, number] | undefined;
  let canvas: [number, number] | undefined;
  let orientation = 1, at = 12;
  for (let count = 0; at + 8 <= blob.size && count < 1024; count++) {
    const chunk = await bytes(blob, at, 8);
    const kind = tag(chunk, 0), length = chunk.getUint32(4, true);
    const start = at + 8;
    at = start + length + (length % 2);
    if (at > blob.size) invalid();
    if (kind === 'ANIM' || kind === 'ANMF') throw new ImageError('animated-image');
    if (kind === 'VP8X') {
      if (length !== 10 || canvas || start !== 20) invalid();
      const info = await bytes(blob, start, 10);
      if (info.getUint8(0) & 2) throw new ImageError('animated-image');
      canvas = [(info.getUint32(4, true) & 0xffffff) + 1, (info.getUint16(7, true) | info.getUint8(9) << 16) + 1];
    }
    if (kind === 'VP8 ' || kind === 'VP8L') {
      const need = kind === 'VP8 ' ? 10 : 5;
      if (size || length < need) invalid();
      const info = await bytes(blob, start, need);
      if (kind === 'VP8 ') {
        if ((info.getUint8(0) & 1) || info.getUint8(3) !== 0x9d || info.getUint16(4) !== 0x012a) invalid();
        size = [info.getUint16(6, true) & 0x3fff, info.getUint16(8, true) & 0x3fff];
      } else {
        const bits = info.getUint32(1, true);
        if (info.getUint8(0) !== 0x2f || bits >>> 29) invalid();
        size = [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
      }
    }
    if (kind === 'EXIF' && length <= 65536) orientation = exif(await bytes(blob, start, length));
  }
  if (!size || at !== blob.size || canvas && (canvas[0] !== size[0] || canvas[1] !== size[1])) invalid();
  return {width: size[0], height: size[1], orientation};
}

export async function readHeader(blob: Blob, mime: RasterMime): Promise<ImageHeader> {
  const header = await ({'image/jpeg': jpeg, 'image/png': png, 'image/webp': webp}[mime])(blob);
  const {width, height} = header;
  if (!width || !height) invalid();
  if (width > sideLimit || height > sideLimit || width > sourceLimit / height) throw new ImageError('image-too-large');
  return header;
}

export function orientedSize(header: ImageHeader) {
  return header.orientation >= 5
    ? {width: header.height, height: header.width}
    : {width: header.width, height: header.height};
}
