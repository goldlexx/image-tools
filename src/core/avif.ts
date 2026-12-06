/// <reference path="../../node_modules/@jsquash/avif/emscripten-types.d.ts" />
import { sniff } from './files.ts';
import { ImageError } from './headers.ts';

type DecModule = Awaited<ReturnType<typeof import('@jsquash/avif/codec/dec/avif_dec.js')['default']>>;
type EncModule = Awaited<ReturnType<typeof import('@jsquash/avif/codec/enc/avif_enc.js')['default']>>;

let decoderPromise: Promise<DecModule> | undefined;
let encoderPromise: Promise<EncModule> | undefined;

async function loadAvifDecoder() {
  if (!decoderPromise) {
    decoderPromise = (async () => {
      const [{ default: factory }, { initEmscriptenModule }, { default: wasmUrl }] = await Promise.all([
        import('@jsquash/avif/codec/dec/avif_dec.js'),
        import('@jsquash/avif/utils.js'),
        import('@jsquash/avif/codec/dec/avif_dec.wasm?url'),
      ]);
      return initEmscriptenModule(factory, undefined, { locateFile: () => wasmUrl });
    })().catch(error => {
      decoderPromise = undefined;
      throw error;
    });
  }
  return decoderPromise;
}

async function loadAvifEncoder() {
  if (!encoderPromise) {
    encoderPromise = (async () => {
      const [{ default: factory }, { initEmscriptenModule }, { default: wasmUrl }] = await Promise.all([
        import('@jsquash/avif/codec/enc/avif_enc.js'),
        import('@jsquash/avif/utils.js'),
        import('@jsquash/avif/codec/enc/avif_enc.wasm?url'),
      ]);
      return initEmscriptenModule(factory, undefined, { locateFile: () => wasmUrl });
    })().catch(error => {
      encoderPromise = undefined;
      throw error;
    });
  }
  return encoderPromise;
}

export function drawOriented(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  bitmap: ImageBitmap,
  orientation: number,
) {
  const w = bitmap.width;
  const h = bitmap.height;
  ctx.save();
  switch (orientation) {
    case 2: ctx.setTransform(-1, 0, 0, 1, w, 0); break;
    case 3: ctx.setTransform(-1, 0, 0, -1, w, h); break;
    case 4: ctx.setTransform(1, 0, 0, -1, 0, h); break;
    case 5: ctx.setTransform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.setTransform(0, 1, -1, 0, h, 0); break;
    case 7: ctx.setTransform(0, -1, -1, 0, h, w); break;
    case 8: ctx.setTransform(0, -1, 1, 0, 0, w); break;
    default: ctx.setTransform(1, 0, 0, 1, 0, 0); break;
  }
  ctx.drawImage(bitmap, 0, 0);
  ctx.restore();
}

async function orientBitmap(rawBitmap: ImageBitmap, orientation: number): Promise<{ bitmap: ImageBitmap; pendingOrientation: number }> {
  if (orientation === 1) return { bitmap: rawBitmap, pendingOrientation: 1 };
  const outW = orientation >= 5 ? rawBitmap.height : rawBitmap.width;
  const outH = orientation >= 5 ? rawBitmap.width : rawBitmap.height;
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(outW, outH);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      try {
        drawOriented(ctx, rawBitmap, orientation);
        rawBitmap.close();
        return { bitmap: canvas.transferToImageBitmap(), pendingOrientation: 1 };
      } catch {
        rawBitmap.close();
        throw new ImageError('decode-failed');
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      try {
        drawOriented(ctx, rawBitmap, orientation);
        rawBitmap.close();
        return { bitmap: await createImageBitmap(canvas), pendingOrientation: 1 };
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
  }
  return { bitmap: rawBitmap, pendingOrientation: orientation };
}

export async function decodeAvifToBitmap(
  blob: Blob,
  orientation = 1,
  signal?: AbortSignal,
): Promise<{ bitmap: ImageBitmap; pendingOrientation: number }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  signal?.throwIfAborted();
  let mod: DecModule;
  try {
    mod = await loadAvifDecoder();
  } catch {
    throw new ImageError('browser-unsupported');
  }
  signal?.throwIfAborted();
  let imageData: ImageData | null;
  try {
    imageData = mod.decode(bytes, 8);
  } catch {
    throw new ImageError('decode-failed');
  }
  if (!imageData || !imageData.width || !imageData.height) {
    throw new ImageError('decode-failed');
  }
  signal?.throwIfAborted();
  const rawBitmap = await createImageBitmap(imageData);
  return orientBitmap(rawBitmap, orientation);
}

export async function encodeAvifBlob(
  imageData: ImageData,
  quality: number,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  let mod: EncModule;
  let defaultOptions: typeof import('@jsquash/avif/meta.js')['defaultOptions'];
  try {
    [mod, { defaultOptions }] = await Promise.all([
      loadAvifEncoder(),
      import('@jsquash/avif/meta.js'),
    ]);
  } catch {
    throw new ImageError('browser-unsupported');
  }
  signal?.throwIfAborted();
  let out: Uint8Array | null;
  try {
    out = mod.encode(
      new Uint8Array(imageData.data.buffer, imageData.data.byteOffset, imageData.data.byteLength),
      imageData.width,
      imageData.height,
      { ...defaultOptions, quality, speed: 8 },
    );
  } catch {
    throw new ImageError('encode-failed');
  }
  if (!out || !out.byteLength) throw new ImageError('encode-failed');
  const blob = new Blob([new Uint8Array(out)], { type: 'image/avif' });
  if (sniff(new Uint8Array(await blob.slice(0, 32).arrayBuffer())) !== 'image/avif') {
    throw new ImageError('encode-failed');
  }
  return blob;
}

export async function renderAvifPreviewBlob(blob: Blob, orientation = 1): Promise<Blob> {
  if (typeof document === 'undefined') throw new ImageError('preview-unavailable');
  const { bitmap } = await decodeAvifToBitmap(blob, orientation);
  const canvas = document.createElement('canvas');
  try {
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageError('preview-unavailable');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new ImageError('preview-unavailable'))), 'image/png'),
    );
    return pngBlob;
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
