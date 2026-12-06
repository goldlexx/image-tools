import { maxFileBytes, sniff } from './files.ts';
import { ImageError, orientedSize, pixelLimit, readHeader, sideLimit } from './headers.ts';
import { stripMetadataLossless } from './metadata.ts';
import type { AdjustOptions, AdjustTransform, Artifact, CompressOptions, ConvertMime, ConvertOptions, CropOptions, CropRect, DecodedPhoto, HeifOptions, ImageHeader, LocalPhoto, RasterMime, RemoveExifOptions, ResizeOptions, RotateOptions, RotateTransform, TargetOptions, WatermarkOptions, WorkEvent } from './types.ts';
import { renderWatermarkLayer } from './watermark.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
export const fallbackPixels = 4_000_000;
export const workingBytes = 128 * 1024 * 1024;

function encode(canvas: Canvas, type: string, quality?: number) {
  return 'convertToBlob' in canvas
    ? canvas.convertToBlob({type, quality})
    : new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new ImageError('encode-failed')), type, quality));
}

export async function encodeChecked(canvas: Canvas, mime: RasterMime, quality?: number) {
  const blob = await encode(canvas, mime, quality);
  if (blob.type !== mime) throw new ImageError('browser-unsupported');
  if (sniff(new Uint8Array(await blob.slice(0, 16).arrayBuffer())) !== mime) throw new ImageError('encode-failed');
  return blob;
}

function extent(width: number, height: number, maxWidth: number) {
  const scale = maxWidth ? Math.min(1, maxWidth / width) : 1;
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}

function fitBudget(pixels: number, outPixels: number, reduced: boolean) {
  const outputBytes = 4 * outPixels;
  const decodePeak = 4 * pixels + (reduced ? outputBytes : 0);
  const drawPeak = (reduced ? outputBytes : 4 * pixels) + outputBytes;
  return Math.max(decodePeak, drawPeak, 2 * outputBytes) <= workingBytes;
}

function buildArtifact(original: File, mime: ConvertMime, out: {width: number; height: number}, blob: Blob,
  quality?: number, originalPreview?: Blob, passthrough?: boolean,
  suffix: 'compressed' | 'resized' | 'converted' | 'cropped' | 'rotated' | 'adjusted' | 'watermarked' | 'clean' = 'compressed',
  metadata?: Artifact['metadata']): Artifact {
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.slice(6);
  const stem = original.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'photo';
  return {...out, blob, name: stem.slice(0, 180) + '-' + suffix + '.' + extension, quality, passthrough, originalPreview, metadata};
}

function context2d(canvas: Canvas) {
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new ImageError('memory-limit');
  return context;
}

function drawBitmap(canvas: Canvas, bitmap: ImageBitmap, width: number, height: number,
  targetMime?: ConvertMime, crop?: CropRect, rotate?: RotateTransform, orient?: number) {
  canvas.width = width;
  canvas.height = height;
  const context = context2d(canvas);
  context.imageSmoothingQuality = 'high';
  if (targetMime === 'image/jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  if (rotate) {
    context.save();
    context.translate(width / 2, height / 2);
    context.scale(rotate.flipH ? -1 : 1, rotate.flipV ? -1 : 1);
    context.rotate((rotate.angle * Math.PI) / 180);
    context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2, bitmap.width, bitmap.height);
    context.restore();
  } else if (crop) {
    context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  } else if (orient && orient > 1) {
    const bw = bitmap.width;
    const bh = bitmap.height;
    context.save();
    switch (orient) {
      case 2: context.setTransform(-1, 0, 0, 1, bw, 0); break;
      case 3: context.setTransform(-1, 0, 0, -1, bw, bh); break;
      case 4: context.setTransform(1, 0, 0, -1, 0, bh); break;
      case 5: context.setTransform(0, 1, 1, 0, 0, 0); break;
      case 6: context.setTransform(0, 1, -1, 0, bh, 0); break;
      case 7: context.setTransform(0, -1, -1, 0, bh, bw); break;
      case 8: context.setTransform(0, -1, 1, 0, 0, bw); break;
    }
    context.drawImage(bitmap, 0, 0);
    context.restore();
  } else {
    context.drawImage(bitmap, 0, 0, width, height);
  }
}

export function adjustFactors(adjust: AdjustTransform) {
  const b = adjust.brightness < 0 ? 1 + (adjust.brightness * 0.85) / 100 : 1 + adjust.brightness / 100;
  const c = adjust.contrast < 0 ? 1 + (adjust.contrast * 0.85) / 100 : 1 + adjust.contrast / 100;
  const s = 1 + adjust.saturation / 100;
  return { b, c, s };
}

function applyAdjustments(canvas: Canvas, width: number, height: number, adjust: AdjustTransform) {
  const { b, c, s } = adjustFactors(adjust);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const bright = Math.min(255, Math.max(0, i * b));
    lut[i] = Math.min(255, Math.max(0, Math.round(c * (bright - 127.5) + 127.5)));
  }
  const context = context2d(canvas);
  const imageData = context.getImageData(0, 0, width, height);
  const data = imageData.data;
  const doSat = s !== 1;
  const m00 = 0.2126 + 0.7874 * s, m01 = 0.7152 - 0.7152 * s, m02 = 0.0722 - 0.0722 * s;
  const m10 = 0.2126 - 0.2126 * s, m11 = 0.7152 + 0.2848 * s, m12 = 0.0722 - 0.0722 * s;
  const m20 = 0.2126 - 0.2126 * s, m21 = 0.7152 - 0.7152 * s, m22 = 0.0722 + 0.9278 * s;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = lut[data[i]];
    const g = lut[data[i + 1]];
    const bl = lut[data[i + 2]];
    if (doSat) {
      data[i] = m00 * r + m01 * g + m02 * bl;
      data[i + 1] = m10 * r + m11 * g + m12 * bl;
      data[i + 2] = m20 * r + m21 * g + m22 * bl;
    } else {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = bl;
    }
  }
  context.putImageData(imageData, 0, 0);
}

async function createThumb(canvas: Canvas, bitmap: ImageBitmap, out: {width: number; height: number}) {
  const ratio = Math.min(1, 720 / Math.max(out.width, out.height));
  const thumb = {width: Math.max(1, Math.round(out.width * ratio)), height: Math.max(1, Math.round(out.height * ratio))};
  drawBitmap(canvas, bitmap, thumb.width, thumb.height);
  return encode(canvas, 'image/png');
}

async function openBitmap(original: File, mime: ConvertMime, source: {width: number; height: number},
  out: {width: number; height: number}, reduced: boolean, signal?: AbortSignal) {
  if (typeof createImageBitmap !== 'function') throw new ImageError('browser-unsupported');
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
  return bitmap;
}

async function inspectSource(original: File, progress: Progress) {
  if (!original.size || original.size > maxFileBytes) throw new ImageError(original.size ? 'file-too-large' : 'empty-file');
  progress('read');
  const mime = sniff(new Uint8Array(await original.slice(0, 16).arrayBuffer()));
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') throw new ImageError('unsupported-format');
  const header = await readHeader(original, mime);
  return {mime, header, source: orientedSize(header)};
}

async function inspectConvertSource(original: File, progress: Progress) {
  if (!original.size || original.size > maxFileBytes) throw new ImageError(original.size ? 'file-too-large' : 'empty-file');
  progress('read');
  const mime = sniff(new Uint8Array(await original.slice(0, 4096).arrayBuffer()));
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp' && mime !== 'image/avif') {
    throw new ImageError('unsupported-format');
  }
  const header = await readHeader(original, mime);
  return {mime, header, source: orientedSize(header)};
}

async function inspectHeifSource(original: File, progress: Progress) {
  if (!original.size || original.size > maxFileBytes) throw new ImageError(original.size ? 'file-too-large' : 'empty-file');
  progress('read');
  const mime = sniff(new Uint8Array(await original.slice(0, 4096).arrayBuffer()));
  if (mime !== 'image/heic' && mime !== 'image/heif') throw new ImageError('unsupported-format');
  const header = await readHeader(original, mime);
  return {mime, header, source: orientedSize(header)};
}

type Progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) => void;

export async function decodePhoto(photo: LocalPhoto, options: CompressOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  const pixels = source.width * source.height;
  if (!Number.isInteger(options.quality) || options.quality < 15 || options.quality > 100 ||
      ![0, 2560, 1920, 1200].includes(options.maxWidth)) throw new ImageError('encode-failed');
  const out = extent(source.width, source.height, options.maxWidth);
  if (out.width * out.height > pixelLimit) throw new ImageError('width-required');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && out.width * out.height > fallbackPixels) throw new ImageError('worker-resize-required');
  const reduced = pixels > pixelLimit || mode === 'transfer' && (out.width !== source.width || out.height !== source.height);
  if (!fitBudget(pixels, out.width * out.height, reduced)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, out, reduced, signal);
  return {bitmap, mime, source, out, preview: pixels > pixelLimit, orientation: header.orientation};
}

async function finishPassthrough(original: File, mime: RasterMime, header: ImageHeader, source: {width: number; height: number},
  progress: Progress, signal?: AbortSignal, canvas?: Canvas,
  suffix: 'compressed' | 'resized' | 'converted' | 'cropped' | 'rotated' | 'adjusted' | 'clean' = 'compressed',
  overrideBlob?: Blob, metadata?: Artifact['metadata']): Promise<Artifact | DecodedPhoto> {
  const pixels = source.width * source.height;
  signal?.throwIfAborted();
  progress('decode');
  let out = {...source};
  let reduced = false;
  if (pixels > pixelLimit) {
    const ratio = Math.min(1, 720 / Math.max(source.width, source.height));
    out = {width: Math.max(1, Math.round(source.width * ratio)), height: Math.max(1, Math.round(source.height * ratio))};
    reduced = true;
  }
  const passthroughBlob = overrideBlob ?? original.slice(0, original.size, mime);
  const bitmap = reduced || !overrideBlob ? await openBitmap(original, mime, source, out, reduced, signal) : undefined;
  if (bitmap && reduced && !canvas?.getContext('2d')) {
    return {bitmap, mime, source, out, preview: true, orientation: header.orientation, passthrough: passthroughBlob, suffix, metadata};
  }
  let originalPreview: Blob | undefined;
  try {
    if (bitmap && reduced && canvas?.getContext('2d')) {
      originalPreview = await createThumb(canvas, bitmap, out);
      canvas.width = canvas.height = 0;
    }
  } finally {
    bitmap?.close();
  }
  progress('export');
  return buildArtifact(original, mime, source, passthroughBlob, undefined, originalPreview, !metadata, suffix, metadata);
}

export async function passthroughTarget(photo: LocalPhoto, options: TargetOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!Number.isFinite(options.targetBytes) || options.targetBytes < 1024) throw new ImageError('encode-failed');
  if (original.size > options.targetBytes) return;
  return finishPassthrough(original, mime, header, source, progress, signal, canvas, 'compressed');
}

export async function encodePassthroughPreview(decoded: DecodedPhoto, original: File, canvas: Canvas,
  progress: Progress, signal?: AbortSignal): Promise<Artifact> {
  let bitmap: ImageBitmap | undefined = decoded.bitmap;
  try {
    signal?.throwIfAborted();
    if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
    const originalPreview = await createThumb(canvas, bitmap, decoded.out);
    progress('export');
    return buildArtifact(original, decoded.mime, decoded.source, decoded.passthrough!, undefined, originalPreview, !decoded.metadata, decoded.suffix, decoded.metadata);
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

export function resolveResizeSize(source: {width: number; height: number}, options: ResizeOptions): {width: number; height: number} {
  if (!Number.isInteger(options.quality) || options.quality < 15 || options.quality > 100) {
    throw new ImageError('resize-invalid');
  }
  let width = 0;
  let height = 0;
  if (options.mode === 'percent') {
    const pct = options.percent;
    if (pct === undefined || !Number.isFinite(pct) || pct <= 0 || pct > 1000) throw new ImageError('resize-invalid');
    width = Math.max(1, Math.round(source.width * pct / 100));
    height = Math.max(1, Math.round(source.height * pct / 100));
  } else {
    const w = options.width;
    const h = options.height;
    const hasW = w !== undefined;
    const hasH = h !== undefined;
    if (hasW && (!Number.isInteger(w) || w < 1)) throw new ImageError('resize-invalid');
    if (hasH && (!Number.isInteger(h) || h < 1)) throw new ImageError('resize-invalid');
    if (options.mode === 'preset') {
      if (!hasW || !hasH) throw new ImageError('resize-invalid');
      const scale = Math.min(w / source.width, h / source.height);
      width = Math.min(w, Math.max(1, Math.round(source.width * scale)));
      height = Math.min(h, Math.max(1, Math.round(source.height * scale)));
    } else {
      if (!hasW && !hasH) throw new ImageError('resize-invalid');
      if (options.keepAspect) {
        if (hasW && hasH) {
          const scale = Math.min(w / source.width, h / source.height);
          width = Math.min(w, Math.max(1, Math.round(source.width * scale)));
          height = Math.min(h, Math.max(1, Math.round(source.height * scale)));
        } else if (hasW) {
          width = w;
          height = Math.max(1, Math.round(source.height * (w / source.width)));
        } else {
          width = Math.max(1, Math.round(source.width * (h! / source.height)));
          height = h!;
        }
      } else {
        width = w ?? source.width;
        height = h ?? source.height;
      }
    }
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) throw new ImageError('resize-invalid');
  if (width > sideLimit || height > sideLimit || width > pixelLimit / height) throw new ImageError('resize-limit');
  return {width, height};
}

function isResizePassthrough(source: {width: number; height: number}, out: {width: number; height: number},
  mime: RasterMime, options: ResizeOptions) {
  return out.width === source.width && out.height === source.height && (mime === 'image/png' || !options.customQuality);
}

export async function passthroughResize(photo: LocalPhoto, options: ResizeOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  const out = resolveResizeSize(source, options);
  if (!isResizePassthrough(source, out, mime, options)) return;
  return finishPassthrough(original, mime, header, source, progress, signal, canvas, 'resized');
}

export async function decodeResizePhoto(photo: LocalPhoto, options: ResizeOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  const out = resolveResizeSize(source, options);
  const pixels = source.width * source.height;
  const outPixels = out.width * out.height;
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && outPixels > fallbackPixels) throw new ImageError('resize-worker-limit');
  const downOnly = out.width <= source.width && out.height <= source.height && (out.width < source.width || out.height < source.height);
  const reduced = downOnly || pixels > pixelLimit || mode === 'transfer' && pixels > fallbackPixels;
  if (!fitBudget(pixels, outPixels, reduced)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, out, reduced, signal);
  return {bitmap, mime, source, out, preview: pixels > pixelLimit, orientation: header.orientation, suffix: 'resized'};
}

export async function decodeTargetPhoto(photo: LocalPhoto, options: TargetOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!Number.isFinite(options.targetBytes) || options.targetBytes < 1024) throw new ImageError('encode-failed');
  const pixels = source.width * source.height;
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  const maxPixels = mode === 'worker' ? pixelLimit : fallbackPixels;
  let out = {...source};
  if (pixels > maxPixels) {
    if (!options.allowResize) {
      throw new ImageError(mode === 'transfer' && pixels <= pixelLimit ? 'target-worker-resize' : 'target-resize-needed');
    }
    const maxBudgetPixels = Math.floor((workingBytes - 4 * pixels) / 4);
    const allowedPixels = Math.min(maxPixels, maxBudgetPixels);
    if (allowedPixels < 1) throw new ImageError('memory-limit');
    const scale = Math.sqrt(allowedPixels / pixels);
    out = {
      width: Math.max(1, Math.min(source.width, Math.floor(source.width * scale))),
      height: Math.max(1, Math.min(source.height, Math.floor(source.height * scale))),
    };
  }
  const reduced = out.width !== source.width || out.height !== source.height;
  if (!fitBudget(pixels, out.width * out.height, reduced)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, out, reduced, signal);
  return {bitmap, mime, source, out, preview: pixels > pixelLimit, orientation: header.orientation};
}

function isValidRasterOptions(targetFormat: RasterMime, quality: number) {
  return (targetFormat === 'image/jpeg' || targetFormat === 'image/png' || targetFormat === 'image/webp')
    && Number.isInteger(quality) && quality >= 15 && quality <= 100;
}

function isValidConvertOptions(targetFormat: ConvertMime, quality: number) {
  return (targetFormat === 'image/jpeg' || targetFormat === 'image/png' || targetFormat === 'image/webp' || targetFormat === 'image/avif')
    && Number.isInteger(quality) && quality >= 15 && quality <= 100;
}

export async function passthroughConvert(photo: LocalPhoto, options: ConvertOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectConvertSource(original, progress);
  if (!isValidConvertOptions(options.targetFormat, options.quality)) throw new ImageError('encode-failed');
  if (source.width * source.height > pixelLimit) throw new ImageError('convert-limit');
  if (options.targetFormat !== 'image/png' || mime !== 'image/png' || header.orientation !== 1) return;
  return finishPassthrough(original, mime, header, source, progress, signal, canvas, 'converted');
}

export async function decodeConvertPhoto(photo: LocalPhoto, options: ConvertOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectConvertSource(original, progress);
  if (!isValidConvertOptions(options.targetFormat, options.quality)) throw new ImageError('encode-failed');
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('convert-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('convert-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  let bitmap: ImageBitmap;
  let orient: number | undefined;
  if (mime === 'image/avif') {
    try {
      bitmap = await openBitmap(original, mime, source, source, false, signal);
    } catch (error) {
      if (signal?.aborted || (error instanceof ImageError && error.code === 'memory-limit')) throw error;
      const { decodeAvifToBitmap } = await import('./avif.ts');
      const decodedAvif = await decodeAvifToBitmap(original, header.orientation, signal);
      bitmap = decodedAvif.bitmap;
      if (decodedAvif.pendingOrientation !== 1) orient = decodedAvif.pendingOrientation;
      const expected = orient ? header : source;
      if (bitmap.width !== expected.width || bitmap.height !== expected.height) {
        bitmap.close();
        throw new ImageError('decode-failed');
      }
    }
  } else {
    bitmap = await openBitmap(original, mime, source, source, false, signal);
  }
  return {bitmap, mime: options.targetFormat, source, out: {...source}, preview: false, orientation: header.orientation, orient, suffix: 'converted'};
}

export async function decodeHeifPhoto(photo: LocalPhoto, options: HeifOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {header, source} = await inspectHeifSource(original, progress);
  if (!Number.isInteger(options.quality) || options.quality < 15 || options.quality > 100) {
    throw new ImageError('encode-failed');
  }
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('heic-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('heic-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const { decodeHeifToBitmap } = await import('./heif.ts');
  const { bitmap } = await decodeHeifToBitmap(original, signal);
  const actualPixels = bitmap.width * bitmap.height;
  if (actualPixels > pixelLimit || bitmap.width > sideLimit || bitmap.height > sideLimit) {
    bitmap.close();
    throw new ImageError('heic-limit');
  }
  if (mode === 'dom' && actualPixels > fallbackPixels) {
    bitmap.close();
    throw new ImageError('browser-unsupported');
  }
  if (mode === 'transfer' && actualPixels > fallbackPixels) {
    bitmap.close();
    throw new ImageError('heic-worker-limit');
  }
  const out = { width: bitmap.width, height: bitmap.height };
  return { bitmap, mime: 'image/jpeg', source: out, out: { ...out }, preview: false, orientation: header.orientation, suffix: 'converted' };
}

export async function decodeCropPhoto(photo: LocalPhoto, options: CropOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidRasterOptions(options.targetFormat, options.quality)) throw new ImageError('encode-failed');
  const {x, y, width, height} = options.rect;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(width) || !Number.isInteger(height)
      || width < 1 || height < 1 || x < 0 || y < 0 || x + width > source.width || y + height > source.height) {
    throw new ImageError('crop-invalid');
  }
  const out = {width, height};
  const outPixels = width * height;
  if (width > sideLimit || height > sideLimit || outPixels > pixelLimit) throw new ImageError('crop-limit');
  const pixels = source.width * source.height;
  if (mode === 'dom' && Math.max(pixels, outPixels) > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && Math.max(pixels, outPixels) > fallbackPixels) throw new ImageError('crop-worker-limit');
  if (!fitBudget(pixels, outPixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, source, false, signal);
  return {
    bitmap,
    mime: options.targetFormat,
    source,
    out,
    preview: false,
    orientation: header.orientation,
    suffix: 'cropped',
    crop: {x, y, width, height},
  };
}

function isValidRotateOptions(options: RotateOptions) {
  return (options.angle === 0 || options.angle === 90 || options.angle === 180 || options.angle === 270)
    && typeof options.flipH === 'boolean' && typeof options.flipV === 'boolean'
    && Number.isInteger(options.quality) && options.quality >= 15 && options.quality <= 100;
}

export async function passthroughRotate(photo: LocalPhoto, options: RotateOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidRotateOptions(options)) throw new ImageError('encode-failed');
  if (source.width * source.height > pixelLimit) throw new ImageError('rotate-limit');
  if (options.angle !== 0 || options.flipH || options.flipV) return;
  return finishPassthrough(original, mime, header, source, progress, signal, canvas, 'rotated');
}

export async function decodeRotatePhoto(photo: LocalPhoto, options: RotateOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidRotateOptions(options)) throw new ImageError('encode-failed');
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('rotate-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('rotate-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  const out = options.angle === 90 || options.angle === 270
    ? {width: source.height, height: source.width}
    : {...source};
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, source, false, signal);
  return {
    bitmap,
    mime,
    source,
    out,
    preview: false,
    orientation: header.orientation,
    suffix: 'rotated',
    rotate: {angle: options.angle, flipH: options.flipH, flipV: options.flipV},
  };
}

function isValidAdjustOptions(options: AdjustOptions) {
  return Number.isInteger(options.brightness) && options.brightness >= -100 && options.brightness <= 100
    && Number.isInteger(options.contrast) && options.contrast >= -100 && options.contrast <= 100
    && Number.isInteger(options.saturation) && options.saturation >= -100 && options.saturation <= 100
    && Number.isInteger(options.quality) && options.quality >= 15 && options.quality <= 100;
}

export async function passthroughAdjust(photo: LocalPhoto, options: AdjustOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidAdjustOptions(options)) throw new ImageError('encode-failed');
  if (source.width * source.height > pixelLimit) throw new ImageError('adjust-limit');
  if (options.brightness !== 0 || options.contrast !== 0 || options.saturation !== 0) return;
  return finishPassthrough(original, mime, header, source, progress, signal, canvas, 'adjusted');
}

export async function decodeAdjustPhoto(photo: LocalPhoto, options: AdjustOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidAdjustOptions(options)) throw new ImageError('encode-failed');
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('adjust-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('adjust-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, source, false, signal);
  return {
    bitmap,
    mime,
    source,
    out: {...source},
    preview: false,
    orientation: header.orientation,
    suffix: 'adjusted',
    adjust: {brightness: options.brightness, contrast: options.contrast, saturation: options.saturation},
  };
}

export async function decodeWatermarkPhoto(photo: LocalPhoto, options: WatermarkOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (options.kind === 'text' && !options.text.trim()) throw new ImageError('watermark-invalid');
  if (options.kind === 'logo' && !options.logo) throw new ImageError('watermark-logo-missing');
  if (!Number.isInteger(options.size) || options.size < 5 || options.size > 100
      || !Number.isInteger(options.opacity) || options.opacity < 5 || options.opacity > 100
      || !Number.isInteger(options.angle) || options.angle < -180 || options.angle > 180
      || !Number.isInteger(options.quality) || options.quality < 15 || options.quality > 100) {
    throw new ImageError('encode-failed');
  }
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('watermark-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('watermark-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, source, false, signal);
  return {
    bitmap,
    mime,
    source,
    out: {...source},
    preview: false,
    orientation: header.orientation,
    suffix: 'watermarked',
    watermark: {
      kind: options.kind,
      text: options.text,
      logo: options.logo,
      logoSize: options.logoSize,
      size: options.size,
      opacity: options.opacity,
      color: options.color,
      position: options.position,
      angle: options.angle,
      tiled: options.tiled,
    },
  };
}

function isValidRemoveExifOptions(options: RemoveExifOptions) {
  return typeof options.keepColorProfile === 'boolean'
    && Number.isInteger(options.quality) && options.quality >= 15 && options.quality <= 100;
}

export async function passthroughRemoveExif(photo: LocalPhoto, options: RemoveExifOptions, progress: Progress,
  signal?: AbortSignal, canvas?: Canvas): Promise<Artifact | DecodedPhoto | undefined> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidRemoveExifOptions(options)) throw new ImageError('encode-failed');
  if (header.orientation !== 1) return;
  signal?.throwIfAborted();
  progress('transform');
  const stripped = await stripMetadataLossless(original, mime, options.keepColorProfile);
  return finishPassthrough(
    original,
    mime,
    header,
    source,
    progress,
    signal,
    canvas,
    'clean',
    stripped.blob,
    { mode: 'binary', removedBytes: stripped.removedBytes, keptIcc: stripped.keptIcc },
  );
}

export async function decodeRemoveExifPhoto(photo: LocalPhoto, options: RemoveExifOptions, progress: Progress,
  mode: 'worker' | 'transfer' | 'dom', signal?: AbortSignal): Promise<DecodedPhoto> {
  const original = photo.original;
  const {mime, header, source} = await inspectSource(original, progress);
  if (!isValidRemoveExifOptions(options)) throw new ImageError('encode-failed');
  const pixels = source.width * source.height;
  if (pixels > pixelLimit) throw new ImageError('metadata-limit');
  if (mode === 'dom' && pixels > fallbackPixels) throw new ImageError('browser-unsupported');
  if (mode === 'transfer' && pixels > fallbackPixels) throw new ImageError('metadata-worker-limit');
  if (!fitBudget(pixels, pixels, false)) throw new ImageError('memory-limit');
  signal?.throwIfAborted();
  progress('decode');
  const bitmap = await openBitmap(original, mime, source, source, false, signal);
  return {
    bitmap,
    mime,
    source,
    out: {...source},
    preview: false,
    orientation: header.orientation,
    suffix: 'clean',
    metadata: { mode: 'reencoded', removedBytes: 0, keptIcc: false },
  };
}

export async function encodePhoto(decoded: DecodedPhoto, original: File, options: {quality: number}, canvas: Canvas,
  progress: Progress, signal?: AbortSignal): Promise<Artifact> {
  const {mime, out, preview, suffix, crop, rotate, adjust, watermark, orient, metadata} = decoded;
  let bitmap: ImageBitmap | undefined = decoded.bitmap;
  let logoBitmap: ImageBitmap | undefined;
  try {
    signal?.throwIfAborted();
    if (!('convertToBlob' in canvas) && Math.max(bitmap.width * bitmap.height, out.width * out.height) > fallbackPixels) {
      const code = suffix === 'resized' ? 'resize-worker-limit'
        : suffix === 'converted' ? 'convert-worker-limit'
          : suffix === 'cropped' ? 'crop-worker-limit'
            : suffix === 'rotated' ? 'rotate-worker-limit'
              : suffix === 'adjusted' ? 'adjust-worker-limit'
                : suffix === 'watermarked' ? 'watermark-worker-limit'
                  : suffix === 'clean' ? 'metadata-worker-limit' : 'worker-resize-required';
      throw new ImageError(code);
    }
    progress('transform');
    const originalPreview = preview ? await createThumb(canvas, bitmap, out) : undefined;
    drawBitmap(canvas, bitmap, out.width, out.height, mime, crop, rotate, orient);
    bitmap.close();
    bitmap = undefined;
    if (adjust) applyAdjustments(canvas, out.width, out.height, adjust);
    if (watermark) {
      if (watermark.kind === 'logo' && watermark.logo) {
        logoBitmap = await createImageBitmap(watermark.logo, {imageOrientation: 'from-image'});
      }
      renderWatermarkLayer(context2d(canvas), out.width, out.height, watermark, logoBitmap);
      logoBitmap?.close();
      logoBitmap = undefined;
    }
    signal?.throwIfAborted();
    progress('encode');
    let blob: Blob;
    if (mime === 'image/avif') {
      const imageData = context2d(canvas).getImageData(0, 0, out.width, out.height);
      canvas.width = canvas.height = 0;
      const { encodeAvifBlob } = await import('./avif.ts');
      blob = await encodeAvifBlob(imageData, options.quality, signal);
    } else {
      blob = await encodeChecked(canvas, mime, mime === 'image/png' ? undefined : options.quality / 100);
    }
    signal?.throwIfAborted();
    progress('export');
    // Ordinary compression should not replace a smaller original with a larger
    // re-encode. A requested size change still takes precedence over byte size.
    if (!suffix && out.width === decoded.source.width && out.height === decoded.source.height && blob.size >= original.size) {
      return buildArtifact(original, mime, out, original.slice(0, original.size, mime), undefined, originalPreview, true);
    }
    return buildArtifact(original, mime, out, blob, mime === 'image/png' ? undefined : options.quality, originalPreview, false, suffix, metadata);
  } catch (error) {
    if (error instanceof ImageError || signal?.aborted) throw error;
    if (error instanceof RangeError || error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new ImageError('memory-limit');
    }
    throw new ImageError('encode-failed');
  } finally {
    bitmap?.close();
    logoBitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

async function yieldFrame(yieldMain: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!yieldMain) return;
  await new Promise(resolve => setTimeout(resolve, 0));
  signal?.throwIfAborted();
}

async function searchQuality(canvas: Canvas, mime: RasterMime, targetBytes: number, yieldMain: boolean, signal?: AbortSignal):
  Promise<{blob: Blob; quality: number} | {minSize: number}> {
  await yieldFrame(yieldMain, signal);
  const full = await encodeChecked(canvas, mime, 1);
  if (full.size <= targetBytes) return {blob: full, quality: 100};
  await yieldFrame(yieldMain, signal);
  const lowest = await encodeChecked(canvas, mime, 0.15);
  if (lowest.size > targetBytes) return {minSize: lowest.size};
  let best = {blob: lowest, quality: 15};
  let low = 16;
  let high = 99;
  while (low <= high) {
    const mid = (low + high) >> 1;
    await yieldFrame(yieldMain, signal);
    const candidate = await encodeChecked(canvas, mime, mid / 100);
    if (candidate.size <= targetBytes) {
      best = {blob: candidate, quality: mid};
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

function nextSize(source: {width: number; height: number}, current: {width: number; height: number},
  targetBytes: number, observedBytes: number) {
  const minSide = Math.min(120, Math.min(source.width, source.height));
  if (Math.min(current.width, current.height) <= minSide) return;
  const ratio = Math.min(0.78, Math.max(0.4, Math.sqrt(targetBytes / observedBytes) * 0.88));
  let candidate = extent(source.width, source.height, Math.max(1, Math.min(current.width - 1, Math.round(current.width * ratio))));
  if (Math.min(candidate.width, candidate.height) < minSide) {
    const scale = minSide / Math.min(source.width, source.height);
    candidate = {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    };
  }
  if (candidate.width >= current.width) return;
  return candidate;
}

function downscaleDomCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  const temp = document.createElement('canvas');
  try {
    temp.width = width;
    temp.height = height;
    const tempContext = context2d(temp);
    tempContext.imageSmoothingQuality = 'high';
    tempContext.drawImage(canvas, 0, 0, width, height);
    canvas.width = width;
    canvas.height = height;
    context2d(canvas).drawImage(temp, 0, 0);
  } finally {
    temp.width = temp.height = 0;
  }
}

export async function encodeTargetPhoto(decoded: DecodedPhoto, original: File, options: TargetOptions, canvas: Canvas,
  progress: Progress, signal?: AbortSignal): Promise<Artifact> {
  const {source, preview, orientation} = decoded;
  if (decoded.mime === 'image/avif') throw new ImageError('unsupported-format');
  const mime: RasterMime = decoded.mime;
  const mainThread = !('convertToBlob' in canvas);
  let bitmap: ImageBitmap | undefined = decoded.bitmap;
  let current = {...decoded.out};
  try {
    signal?.throwIfAborted();
    if (mainThread && Math.max(bitmap.width * bitmap.height, current.width * current.height) > fallbackPixels) {
      throw new ImageError('worker-resize-required');
    }
    progress('transform');
    const originalPreview = preview ? await createThumb(canvas, bitmap, current) : undefined;
    drawBitmap(canvas, bitmap, current.width, current.height);
    bitmap.close();
    bitmap = undefined;

    for (let round = 0; round < 8; round++) {
      signal?.throwIfAborted();
      let failedBytes = 0;
      if (mime === 'image/png') {
        progress('encode');
        await yieldFrame(mainThread, signal);
        const blob = await encodeChecked(canvas, 'image/png');
        const resized = current.width !== source.width || current.height !== source.height;
        if (blob.size <= options.targetBytes && (blob.size <= original.size || resized || orientation !== 1)) {
          progress('export');
          return buildArtifact(original, mime, current, blob, undefined, originalPreview);
        }
        if (!resized && orientation === 1 && original.size <= options.targetBytes) {
          progress('export');
          return buildArtifact(original, mime, current, original.slice(0, original.size, mime), undefined, originalPreview);
        }
        failedBytes = blob.size;
      } else {
        progress('search');
        const found = await searchQuality(canvas, mime, options.targetBytes, mainThread, signal);
        if ('blob' in found) {
          progress('export');
          return buildArtifact(original, mime, current, found.blob, found.quality, originalPreview);
        }
        failedBytes = found.minSize;
      }

      const next = nextSize(source, current, options.targetBytes, failedBytes);
      if (!options.allowResize) {
        if (mime === 'image/png') throw new ImageError(next ? 'target-png-resize-needed' : 'target-png-unreachable');
        throw new ImageError('target-resize-needed');
      }
      if (!next) break;
      progress('resize');
      if (mainThread) {
        downscaleDomCanvas(canvas as HTMLCanvasElement, next.width, next.height);
      } else {
        canvas.width = canvas.height = 0;
        const pixels = source.width * source.height;
        if (!fitBudget(pixels, next.width * next.height, true)) throw new ImageError('memory-limit');
        bitmap = await openBitmap(original, mime, source, next, true, signal);
        drawBitmap(canvas, bitmap, next.width, next.height);
        bitmap.close();
        bitmap = undefined;
      }
      current = next;
    }
    throw new ImageError(mime === 'image/png' ? 'target-png-unreachable' : 'target-unreachable');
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

export async function compressTarget(photo: LocalPhoto, options: TargetOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  const passthrough = await passthroughTarget(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeTargetPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodeTargetPhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function resizePhoto(photo: LocalPhoto, options: ResizeOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  if (fallback && photo.header && photo.header.width * photo.header.height > fallbackPixels) {
    throw new ImageError('browser-unsupported');
  }
  const passthrough = await passthroughResize(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeResizePhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function convertPhoto(photo: LocalPhoto, options: ConvertOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  const passthrough = await passthroughConvert(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeConvertPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function cropPhoto(photo: LocalPhoto, options: CropOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeCropPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function rotatePhoto(photo: LocalPhoto, options: RotateOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  const passthrough = await passthroughRotate(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeRotatePhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function adjustPhoto(photo: LocalPhoto, options: AdjustOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  const passthrough = await passthroughAdjust(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeAdjustPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function watermarkPhoto(photo: LocalPhoto, options: WatermarkOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeWatermarkPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function removeExifPhoto(photo: LocalPhoto, options: RemoveExifOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  const passthrough = await passthroughRemoveExif(photo, options, progress, signal, canvas);
  if (passthrough) {
    return 'blob' in passthrough ? passthrough : encodePassthroughPreview(passthrough, photo.original, canvas, progress, signal);
  }
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeRemoveExifPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}

export async function heifPhoto(photo: LocalPhoto, options: HeifOptions, canvas: Canvas,
  progress: Progress, fallback = false, signal?: AbortSignal): Promise<Artifact> {
  if (!canvas.getContext('2d')) throw new ImageError('browser-unsupported');
  const decoded = await decodeHeifPhoto(photo, options, progress, fallback ? 'dom' : 'worker', signal);
  return encodePhoto(decoded, photo.original, options, canvas, progress, signal);
}
