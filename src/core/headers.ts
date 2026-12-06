import type { ErrorCode, ImageHeader, ImageMime } from './types.ts';

export const pixelLimit = 12_000_000;
export const sourceLimit = 24_000_000;
export const sideLimit = 8192;

export class ImageError extends Error {
  readonly code: ErrorCode;
  readonly dimensions?: { width: number; height: number };
  constructor(code: ErrorCode, dimensions?: { width: number; height: number }) {
    super(code);
    this.code = code;
    if (dimensions) this.dimensions = dimensions;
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

function composeOrientationMatrix(props: readonly ({ kind: 'irot'; angle: number } | { kind: 'imir'; axis: number })[]) {
  // 2x2 matrix [a, b, c, d] applied to (x, y) in screen coordinates (+x right, +y down).
  let a = 1, b = 0, c = 0, d = 1;
  const mul = (m0: number, m1: number, m2: number, m3: number) => {
    const na = m0 * a + m1 * c;
    const nb = m0 * b + m1 * d;
    const nc = m2 * a + m3 * c;
    const nd = m2 * b + m3 * d;
    a = na; b = nb; c = nc; d = nd;
  };
  for (const prop of props) {
    if (prop.kind === 'irot') {
      const ang = prop.angle & 3;
      if (ang === 1) mul(0, 1, -1, 0);
      else if (ang === 2) mul(-1, 0, 0, -1);
      else if (ang === 3) mul(0, -1, 1, 0);
    } else {
      if ((prop.axis & 1) === 0) mul(-1, 0, 0, 1);
      else mul(1, 0, 0, -1);
    }
  }
  if (a === 1 && b === 0 && c === 0 && d === 1) return 1;
  if (a === -1 && b === 0 && c === 0 && d === 1) return 2;
  if (a === -1 && b === 0 && c === 0 && d === -1) return 3;
  if (a === 1 && b === 0 && c === 0 && d === -1) return 4;
  if (a === 0 && b === 1 && c === 1 && d === 0) return 5;
  if (a === 0 && b === -1 && c === 1 && d === 0) return 6;
  if (a === 0 && b === -1 && c === -1 && d === 0) return 7;
  if (a === 0 && b === 1 && c === -1 && d === 0) return 8;
  return 1;
}

async function readBoxHeader(blob: Blob, at: number, limit: number) {
  if (at + 8 > limit) invalid();
  const view = await bytes(blob, at, 8);
  const size32 = view.getUint32(0);
  const type = tag(view, 4);
  let headerSize = 8;
  let size = size32;
  if (size32 === 1) {
    if (at + 16 > limit) invalid();
    const ext = await bytes(blob, at + 8, 8);
    size = Number(ext.getBigUint64(0));
    headerSize = 16;
  } else if (size32 === 0) {
    size = limit - at;
  }
  if (!Number.isFinite(size) || size < headerSize || at + size > limit) invalid();
  return { type, start: at + headerSize, end: at + size };
}

async function isobmff(blob: Blob, kind: 'avif' | 'heif'): Promise<ImageHeader> {
  if (blob.size < 16) invalid();
  const ftyp = await readBoxHeader(blob, 0, blob.size);
  if (ftyp.type !== 'ftyp' || ftyp.end - ftyp.start < 8 || ftyp.end - ftyp.start > 4096) invalid();
  const ftypView = await bytes(blob, ftyp.start, ftyp.end - ftyp.start);
  const major = tag(ftypView, 0, 4);
  const brands = [major];
  for (let i = 8; i + 4 <= ftypView.byteLength; i += 4) brands.push(tag(ftypView, i, 4));
  if (kind === 'avif') {
    if (major === 'avis') throw new ImageError('animated-image');
    if (!brands.includes('avif') && !brands.includes('avis')) invalid();
  } else {
    if (['msf1', 'hevc', 'hevx'].includes(major)) throw new ImageError('animated-image');
    if (!brands.some(brand => ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand))) invalid();
  }

  let primaryId: number | undefined;
  let ispe: { width: number; height: number } | undefined;
  type IsoProp = { kind: 'ispe' | 'clap'; width: number; height: number } | { kind: 'irot'; angle: number } | { kind: 'imir'; axis: number } | { kind: 'other' };
  const props: IsoProp[] = [];
  const associations = new Map<number, number[]>();
  let firstAssocId: number | undefined;

  let at = ftyp.end;
  for (let steps = 0; at < blob.size && steps < 256; steps++) {
    const box = await readBoxHeader(blob, at, blob.size);
    if (box.type === 'moov' || box.type === 'moof') throw new ImageError('animated-image');
    if (box.type === 'meta') {
      if (box.end - box.start < 4) invalid();
      let mAt = box.start + 4;
      for (let mSteps = 0; mAt < box.end && mSteps < 256; mSteps++) {
        const child = await readBoxHeader(blob, mAt, box.end);
        if (child.type === 'pitm' && child.end - child.start >= 6) {
          const v = await bytes(blob, child.start, Math.min(8, child.end - child.start));
          const version = v.getUint8(0);
          primaryId = version === 0 ? v.getUint16(4) : v.byteLength >= 8 ? v.getUint32(4) : undefined;
        } else if (child.type === 'iprp') {
          let pAt = child.start;
          for (let pSteps = 0; pAt < child.end && pSteps < 64; pSteps++) {
            const pBox = await readBoxHeader(blob, pAt, child.end);
            if (pBox.type === 'ipco') {
              let cAt = pBox.start;
              for (let cSteps = 0; cAt < pBox.end && cSteps < 256; cSteps++) {
                const prop = await readBoxHeader(blob, cAt, pBox.end);
                const len = prop.end - prop.start;
                if (prop.type === 'ispe' && len >= 12) {
                  const v = await bytes(blob, prop.start, 12);
                  props.push({ kind: 'ispe', width: v.getUint32(4), height: v.getUint32(8) });
                } else if (prop.type === 'clap' && len >= 32) {
                  const v = await bytes(blob, prop.start, 16);
                  const wN = v.getUint32(0), wD = v.getUint32(4);
                  const hN = v.getUint32(8), hD = v.getUint32(12);
                  const cw = wD ? Math.round(wN / wD) : 0;
                  const ch = hD ? Math.round(hN / hD) : 0;
                  props.push(cw > 0 && ch > 0 ? { kind: 'clap', width: cw, height: ch } : { kind: 'other' });
                } else if (prop.type === 'irot' && len >= 1) {
                  const v = await bytes(blob, prop.start, 1);
                  props.push({ kind: 'irot', angle: v.getUint8(0) & 3 });
                } else if (prop.type === 'imir' && len >= 1) {
                  const v = await bytes(blob, prop.start, 1);
                  props.push({ kind: 'imir', axis: v.getUint8(0) & 1 });
                } else {
                  props.push({ kind: 'other' });
                }
                cAt = prop.end;
              }
            } else if (pBox.type === 'ipma' && pBox.end - pBox.start >= 8 && pBox.end - pBox.start <= 65536) {
              const v = await bytes(blob, pBox.start, pBox.end - pBox.start);
              const version = v.getUint8(0);
              const flags = (v.getUint8(1) << 16) | v.getUint16(2);
              const entryCount = v.getUint32(4);
              let off = 8;
              for (let e = 0; e < entryCount && off + (version < 1 ? 3 : 5) <= v.byteLength; e++) {
                const itemId = version < 1 ? v.getUint16(off) : v.getUint32(off);
                off += version < 1 ? 2 : 4;
                const assocCount = v.getUint8(off++);
                const list: number[] = [];
                for (let k = 0; k < assocCount; k++) {
                  if (flags & 1) {
                    if (off + 2 > v.byteLength) invalid();
                    list.push(v.getUint16(off) & 0x7fff);
                    off += 2;
                  } else {
                    if (off + 1 > v.byteLength) invalid();
                    list.push(v.getUint8(off) & 0x7f);
                    off += 1;
                  }
                }
                if (firstAssocId === undefined) firstAssocId = itemId;
                associations.set(itemId, list);
              }
            }
            pAt = pBox.end;
          }
        }
        mAt = child.end;
      }
    }
    at = box.end;
  }

  let clap: { width: number; height: number } | undefined;
  const targetId = primaryId ?? firstAssocId;
  const itemProps = targetId !== undefined ? associations.get(targetId) : undefined;
  const transforms: ({ kind: 'irot'; angle: number } | { kind: 'imir'; axis: number })[] = [];
  if (itemProps) {
    for (const index of itemProps) {
      const prop = props[index - 1];
      if (!prop) continue;
      if (prop.kind === 'ispe' && !ispe) ispe = { width: prop.width, height: prop.height };
      else if (prop.kind === 'clap' && !clap) clap = { width: prop.width, height: prop.height };
      else if (prop.kind === 'irot' || prop.kind === 'imir') transforms.push(prop);
    }
  } else {
    for (const prop of props) {
      if (prop.kind === 'ispe' && !ispe) ispe = { width: prop.width, height: prop.height };
      else if (prop.kind === 'clap' && !clap) clap = { width: prop.width, height: prop.height };
    }
  }
  if (!ispe || !ispe.width || !ispe.height) invalid();
  const width = clap ? Math.min(ispe.width, clap.width) : ispe.width;
  const height = clap ? Math.min(ispe.height, clap.height) : ispe.height;
  return { width, height, orientation: composeOrientationMatrix(transforms) };
}

export async function readHeader(blob: Blob, mime: ImageMime): Promise<ImageHeader> {
  const header = mime === 'image/jpeg'
    ? await jpeg(blob)
    : mime === 'image/png'
      ? await png(blob)
      : mime === 'image/webp'
        ? await webp(blob)
        : await isobmff(blob, mime === 'image/avif' ? 'avif' : 'heif');
  const {width, height} = header;
  if (!width || !height) invalid();
  if (width > sideLimit || height > sideLimit || width > sourceLimit / height) throw new ImageError('image-too-large', { width, height });
  return header;
}

export function orientedSize(header: ImageHeader) {
  return header.orientation >= 5
    ? {width: header.height, height: header.width}
    : {width: header.width, height: header.height};
}
