import { ImageError, readHeader } from './headers.ts';
import type { RasterMime } from './types.ts';

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_ALWAYS_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sBIT', 'pHYs', 'bKGD', 'hIST', 'sPLT']);
const PNG_COLOR_CHUNKS = new Set(['iCCP', 'sRGB', 'gAMA', 'cHRM', 'cICP', 'mDCV', 'cLLI']);

function ascii(bytes: Uint8Array, start: number, length: number) {
  let out = '';
  for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[start + i]);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function stripJpeg(bytes: Uint8Array, keepColorProfile: boolean) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new ImageError('invalid-header');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let removedBytes = 0;
  let keptIcc = false;
  let foundEoi = false;
  let at = 2;

  for (let steps = 0; steps < 4096 && at < bytes.length; steps++) {
    while (at + 1 < bytes.length && bytes[at] === 0xff && bytes[at + 1] === 0xff) {
      at++;
      removedBytes++;
    }
    if (at + 1 >= bytes.length || bytes[at] !== 0xff) {
      throw new ImageError('metadata-failed');
    }
    const marker = bytes[at + 1];
    if (marker === 0xd9) {
      kept.push(new Uint8Array([0xff, 0xd9]));
      if (at + 2 < bytes.length) removedBytes += bytes.length - (at + 2);
      foundEoi = true;
      break;
    }
    if (marker === 0x00 || marker === 0xd8) {
      throw new ImageError('metadata-failed');
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > bytes.length) throw new ImageError('metadata-failed');
    const length = view.getUint16(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) {
      throw new ImageError('metadata-failed');
    }
    const segEnd = at + 2 + length;

    if (marker === 0xda) {
      kept.push(bytes.subarray(at, segEnd));
      let scan = segEnd;
      let nextMarkerAt = -1;
      while (scan < bytes.length) {
        const ff = bytes.indexOf(0xff, scan);
        if (ff === -1 || ff + 1 >= bytes.length) {
          throw new ImageError('metadata-failed');
        }
        const next = bytes[ff + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
          scan = ff + 2;
          continue;
        }
        if (next === 0xff) {
          scan = ff + 1;
          continue;
        }
        nextMarkerAt = ff;
        break;
      }
      if (nextMarkerAt === -1) throw new ImageError('metadata-failed');
      kept.push(bytes.subarray(segEnd, nextMarkerAt));
      at = nextMarkerAt;
      continue;
    }

    const payload = bytes.subarray(at + 4, segEnd);
    if (marker === 0xe0) {
      if (payload.length >= 5 && ascii(payload, 0, 5) === 'JFIF\0') {
        if (payload.length >= 14 && (payload[12] !== 0 || payload[13] !== 0)) {
          // Strip embedded JFIF RGB thumbnail while preserving JFIF density header.
          const cleanJfif = new Uint8Array(18);
          cleanJfif[0] = 0xff;
          cleanJfif[1] = 0xe0;
          cleanJfif[2] = 0x00;
          cleanJfif[3] = 16;
          cleanJfif.set(payload.subarray(0, 14), 4);
          cleanJfif[16] = 0;
          cleanJfif[17] = 0;
          kept.push(cleanJfif);
          removedBytes += (2 + length) - cleanJfif.length;
        } else {
          kept.push(bytes.subarray(at, segEnd));
        }
      } else {
        removedBytes += 2 + length;
      }
    } else if (marker === 0xe2) {
      if (keepColorProfile && payload.length >= 12 && ascii(payload, 0, 12) === 'ICC_PROFILE\0') {
        kept.push(bytes.subarray(at, segEnd));
        keptIcc = true;
      } else {
        removedBytes += 2 + length;
      }
    } else if (marker === 0xee) {
      if (payload.length === 12 && ascii(payload, 0, 6) === 'Adobe\0') {
        kept.push(bytes.subarray(at, segEnd));
      } else {
        removedBytes += 2 + length;
      }
    } else if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      removedBytes += 2 + length;
    } else {
      kept.push(bytes.subarray(at, segEnd));
    }
    at = segEnd;
  }

  if (!foundEoi) throw new ImageError('metadata-failed');
  return { bytes: concatBytes(kept), removedBytes, keptIcc };
}

function stripPng(bytes: Uint8Array, keepColorProfile: boolean) {
  if (bytes.length < 33) throw new ImageError('invalid-header');
  for (let i = 0; i < PNG_SIG.length; i++) {
    if (bytes[i] !== PNG_SIG[i]) throw new ImageError('invalid-header');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let removedBytes = 0;
  let keptIcc = false;
  let sawIhdr = false;
  let sawIdat = false;
  let sawIend = false;
  let at = 8;

  for (let count = 0; at + 12 <= bytes.length && count < 65536; count++) {
    const length = view.getUint32(at);
    const kind = ascii(bytes, at + 4, 4);
    if (length > 0x7fffffff || at + 12 + length > bytes.length) {
      throw new ImageError('metadata-failed');
    }
    const chunkEnd = at + 12 + length;
    if (kind === 'IHDR') sawIhdr = true;
    if (kind === 'IDAT') sawIdat = true;

    const keep = PNG_ALWAYS_KEEP.has(kind) || (keepColorProfile && PNG_COLOR_CHUNKS.has(kind));
    if (keep) {
      kept.push(bytes.subarray(at, chunkEnd));
      if (kind === 'iCCP' || kind === 'sRGB') keptIcc = true;
    } else {
      removedBytes += 12 + length;
    }

    at = chunkEnd;
    if (kind === 'IEND') {
      sawIend = length === 0;
      if (at < bytes.length) removedBytes += bytes.length - at;
      break;
    }
  }

  if (!sawIhdr || !sawIdat || !sawIend) throw new ImageError('metadata-failed');
  return { bytes: concatBytes(kept), removedBytes, keptIcc };
}

function stripWebp(bytes: Uint8Array, keepColorProfile: boolean) {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    throw new ImageError('invalid-header');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) {
    throw new ImageError('invalid-header');
  }

  let vp8xPayload: Uint8Array | undefined;
  const keptChunks: { kind: string; raw: Uint8Array }[] = [];
  let removedBytes = 0;
  let keptIcc = false;
  let hasAlph = false;
  let hasImage = false;
  let at = 12;

  for (let count = 0; at + 8 <= bytes.length && count < 1024; count++) {
    const kind = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const padded = length + (length % 2);
    const end = at + 8 + padded;
    if (end > bytes.length) throw new ImageError('metadata-failed');

    if (kind === 'VP8X') {
      if (length !== 10 || vp8xPayload) throw new ImageError('metadata-failed');
      vp8xPayload = new Uint8Array(bytes.subarray(at + 8, at + 18));
    } else if (kind === 'VP8 ' || kind === 'VP8L') {
      hasImage = true;
      keptChunks.push({ kind, raw: bytes.subarray(at, end) });
    } else if (kind === 'ALPH') {
      hasAlph = true;
      keptChunks.push({ kind, raw: bytes.subarray(at, end) });
    } else if (kind === 'ICCP') {
      if (keepColorProfile) {
        keptIcc = true;
        keptChunks.push({ kind, raw: bytes.subarray(at, end) });
      } else {
        removedBytes += 8 + padded;
      }
    } else {
      removedBytes += 8 + padded;
    }
    at = end;
  }

  if (!hasImage || at !== bytes.length) throw new ImageError('metadata-failed');

  const parts: Uint8Array[] = [];
  if (vp8xPayload) {
    // Clear EXIF (0x08) and XMP (0x04) flags; keep ICCP (0x20) only if ICCP chunk kept.
    vp8xPayload[0] &= ~(0x08 | 0x04);
    if (!keptIcc) vp8xPayload[0] &= ~0x20;
    if (hasAlph) vp8xPayload[0] |= 0x10;
    if ((vp8xPayload[0] & 0x3f) !== 0) {
      const vp8xChunk = new Uint8Array(18);
      vp8xChunk.set([0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0], 0);
      vp8xChunk.set(vp8xPayload, 8);
      parts.push(vp8xChunk);
    } else {
      removedBytes += 18;
    }
  }

  for (const chunk of keptChunks) parts.push(chunk.raw);
  const body = concatBytes(parts);
  const out = new Uint8Array(12 + body.byteLength);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  new DataView(out.buffer).setUint32(4, 4 + body.byteLength, true);
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  out.set(body, 12);
  return { bytes: out, removedBytes, keptIcc };
}

export async function stripMetadataLossless(
  blob: Blob,
  mime: RasterMime,
  keepColorProfile: boolean,
): Promise<{ blob: Blob; removedBytes: number; keptIcc: boolean }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const stripped = mime === 'image/jpeg'
    ? stripJpeg(bytes, keepColorProfile)
    : mime === 'image/png'
      ? stripPng(bytes, keepColorProfile)
      : stripWebp(bytes, keepColorProfile);
  const outBlob = new Blob([stripped.bytes as BlobPart], { type: mime });
  try {
    await readHeader(outBlob, mime);
  } catch (error) {
    if (error instanceof ImageError) throw new ImageError('metadata-failed');
    throw error;
  }
  return { blob: outBlob, removedBytes: stripped.removedBytes, keptIcc: stripped.keptIcc };
}

export async function inspectMetadataPresence(blob: Blob, mime: RasterMime) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const segments: string[] = [];
  let hasIcc = false;

  if (mime === 'image/jpeg') {
    let at = 2;
    for (let i = 0; i < 2048 && at + 4 <= bytes.length; i++) {
      if (bytes[at] !== 0xff) break;
      const marker = bytes[at + 1];
      if (marker === 0xff) { at++; continue; }
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
      const len = view.getUint16(at + 2);
      const payload = bytes.subarray(at + 4, Math.min(bytes.length, at + 2 + len));
      if (marker === 0xe1) {
        if (payload.length >= 6 && ascii(payload, 0, 6) === 'Exif\0\0') segments.push('EXIF');
        else if (payload.length >= 28 && ascii(payload, 0, 28).includes('adobe.com/xap')) segments.push('XMP');
        else segments.push('APP1');
      } else if (marker === 0xe2 && payload.length >= 12 && ascii(payload, 0, 12) === 'ICC_PROFILE\0') {
        hasIcc = true;
      } else if (marker === 0xed) {
        segments.push('IPTC');
      } else if (marker === 0xfe) {
        segments.push('COM');
      } else if (marker >= 0xe3 && marker <= 0xef && !(marker === 0xee && ascii(payload, 0, 6) === 'Adobe\0')) {
        segments.push(`APP${marker - 0xe0}`);
      }
      at += 2 + len;
    }
  } else if (mime === 'image/png') {
    let at = 8;
    while (at + 12 <= bytes.length) {
      const len = view.getUint32(at);
      const kind = ascii(bytes, at + 4, 4);
      if (['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME', 'dSIG'].includes(kind)) segments.push(kind);
      if (kind === 'iCCP' || kind === 'sRGB') hasIcc = true;
      if (kind === 'IEND') break;
      at += 12 + len;
    }
  } else if (mime === 'image/webp') {
    let at = 12;
    while (at + 8 <= bytes.length) {
      const kind = ascii(bytes, at, 4);
      const len = view.getUint32(at + 4, true);
      if (kind === 'EXIF' || kind === 'XMP ') segments.push(kind.trim());
      if (kind === 'ICCP') hasIcc = true;
      at += 8 + len + (len % 2);
    }
  }
  return { segments, hasIcc };
}
