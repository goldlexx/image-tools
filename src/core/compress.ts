import { maxFileBytes, sniff } from './files.ts';
import { ImageError, orientedSize, pixelLimit, readHeader } from './headers.ts';
import type { Artifact, CompressOptions, DecodedPhoto, LocalPhoto, WorkEvent } from './types.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
export const fallbackPixels = 4_000_000;
export const workingBytes = 128 * 1024 * 1024;

function encode(canvas: Canvas, type: string, quality?: number) {
  return 'convertToBlob' in canvas
    ? canvas.convertToBlob({type, quality})
    : new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new ImageError('encode-failed')), type, quality));
}

function extent(width: number, height: number, maxWidth: number) {
  const scale = maxWidth ? Math.min(1, maxWidth / width) : 1;
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}

type Progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) => void;

export async function decodePhoto(photo: LocalPhoto, options: CompressOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  if (!original.size || original.size > maxFileBytes) throw new ImageError(original.size ? 'file-too-large' : 'empty-file');
  progress('read');
  const mime = sniff(new Uint8Array(await original.slice(0, 16).arrayBuffer()));
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') throw new ImageError('unsupported-format');
  const header = await readHeader(original, mime);
  const source = orientedSize(header);
  const pixels = source.width * source.height;
  if (!Number.isInteger(options.quality) || options.quality < 15 || options.quality > 100 ||
      ![0, 2560, 1920, 1200].includes(options.maxWidth)) throw new ImageError('encode-failed');
  const out = extent(source.width, source.height, options.maxWidth);
  if (out.width * out.height > pixelLimit) throw new ImageError('width-required');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && out.width * out.height > fallbackPixels) throw new ImageError('worker-resize-required');
  const outputBytes = 4 * out.width * out.height;
  const reduced = pixels > pixelLimit || mode === 'transfer' && (out.width !== source.width || out.height !== source.height);
  // Decode can hold a full raster plus the reduced bitmap. Drawing and encoding happen later.
  const decodePeak = 4 * pixels + (reduced ? outputBytes : 0);
  const drawPeak = (reduced ? outputBytes : 4 * pixels) + outputBytes;
  if (Math.max(decodePeak, drawPeak, 2 * outputBytes) > workingBytes) throw new ImageError('memory-limit');
  if (typeof createImageBitmap !== 'function') throw new ImageError('browser-unsupported');
  signal?.throwIfAborted();
  progress('decode');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(original.slice(0, original.size, mime), {
      imageOrientation: 'from-image',
      ...(reduced ? {resizeWidth: out.width, resizeHeight: out.height, resizeQuality: 'high' as const} : {}),
    });
  } catch (error) {
    if (error instanceof RangeError || error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new ImageError('memory-limit');
    }
    throw new ImageError('decode-failed');
  }
  const decoded = reduced ? out : source;
  if (bitmap.width !== decoded.width || bitmap.height !== decoded.height || signal?.aborted) {
    bitmap.close();
    signal?.throwIfAborted();
    throw new ImageError('browser-unsupported');
  }
  return {bitmap, mime, out, preview: pixels > pixelLimit};
}

export async function encodePhoto(decoded: DecodedPhoto, original: File, options: CompressOptions, canvas: Canvas,
  progress: Progress, signal?: AbortSignal): Promise<Artifact> {
  const {mime, out, preview} = decoded;
  let bitmap: ImageBitmap | undefined = decoded.bitmap;
  try {
    signal?.throwIfAborted();
    if (!('convertToBlob' in canvas) && Math.max(bitmap.width * bitmap.height, out.width * out.height) > fallbackPixels) {
      throw new ImageError('worker-resize-required');
    }
    progress('transform');
    let originalPreview: Blob | undefined;
    if (preview) {
      const ratio = Math.min(1, 720 / Math.max(out.width, out.height));
      const thumb = {width: Math.max(1, Math.round(out.width * ratio)), height: Math.max(1, Math.round(out.height * ratio))};
      canvas.width = thumb.width;
      canvas.height = thumb.height;
      (canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D)
        .drawImage(bitmap, 0, 0, thumb.width, thumb.height);
      originalPreview = await encode(canvas, 'image/png');
    }
    canvas.width = out.width;
    canvas.height = out.height;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) throw new ImageError('memory-limit');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, out.width, out.height);
    bitmap.close();
    bitmap = undefined;
    signal?.throwIfAborted();
    progress('encode');
    const blob = await encode(canvas, mime, mime === 'image/png' ? undefined : options.quality / 100);
    signal?.throwIfAborted();
    if (blob.type !== mime) throw new ImageError('browser-unsupported');
    if (sniff(new Uint8Array(await blob.slice(0, 16).arrayBuffer())) !== mime) throw new ImageError('encode-failed');
    const extension = mime === 'image/jpeg' ? 'jpg' : mime.slice(6);
    const stem = original.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'photo';
    progress('export');
    return {...out, blob, name: stem.slice(0, 180) + '-compressed.' + extension, originalPreview};
  } catch (error) {
    if (error instanceof ImageError || signal?.aborted) throw error;
    if (error instanceof RangeError || error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new ImageError('memory-limit');
    }
    throw new ImageError('encode-failed');
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

export async function compress(photo: LocalPhoto, options: CompressOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodePhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}
