import { fallbackPixels, workingBytes } from './compress.ts';
import { maxFileBytes, sniff } from './files.ts';
import { ImageError, orientedSize, pixelLimit, readHeader, sideLimit } from './headers.ts';
import type { Artifact, LocalPhoto, PdfOptions, RasterMime, WorkEvent } from './types.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Progress = (stage: Extract<WorkEvent, { type: 'running' }>['stage'], completed: number, total: number) => void;

export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;
const MM_TO_PT = 72 / 25.4;

export function resolvePdfPageSize(source: { width: number; height: number }, options: PdfOptions) {
  if (options.pageFormat === 'fit') {
    const ptW = Math.max(1, Math.min(14400, source.width * 0.75));
    const ptH = Math.max(1, Math.min(14400, source.height * 0.75));
    return { width: ptW, height: ptH };
  }
  const landscape = options.orientation === 'landscape'
    || (options.orientation === 'auto' && source.width > source.height);
  return landscape
    ? { width: A4_HEIGHT_PT, height: A4_WIDTH_PT }
    : { width: A4_WIDTH_PT, height: A4_HEIGHT_PT };
}

function encodeCanvas(canvas: Canvas, type: 'image/jpeg' | 'image/png', quality?: number) {
  return 'convertToBlob' in canvas
    ? canvas.convertToBlob({ type, quality })
    : new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new ImageError('pdf-failed')), type, quality));
}

function hasTransparency(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, width: number, height: number) {
  const data = context.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
}

function fitPdfBitmapSize(source: { width: number; height: number }, maxPixels: number) {
  const pixels = source.width * source.height;
  if (pixels <= maxPixels && source.width <= sideLimit && source.height <= sideLimit && 8 * pixels <= workingBytes) {
    return { width: source.width, height: source.height, reduced: false };
  }
  const budgetPixels = Math.min(maxPixels, Math.floor((workingBytes - 4 * pixels) / 4));
  if (budgetPixels < 1) throw new ImageError('pdf-limit');
  const scale = Math.min(1, Math.sqrt(budgetPixels / pixels), sideLimit / Math.max(source.width, source.height));
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
    reduced: true,
  };
}

async function normalizeToPdfImage(
  original: File,
  mime: RasterMime,
  source: { width: number; height: number },
  canvas: Canvas,
  fallback: boolean,
  signal?: AbortSignal,
) {
  if (typeof createImageBitmap !== 'function') throw new ImageError('browser-unsupported');
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new ImageError('browser-unsupported');
  const maxPixels = fallback ? fallbackPixels : pixelLimit;
  const target = fitPdfBitmapSize(source, maxPixels);
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(original.slice(0, original.size, mime), {
      imageOrientation: 'from-image',
      ...(target.reduced ? { resizeWidth: target.width, resizeHeight: target.height, resizeQuality: 'high' as const } : {}),
    });
    signal?.throwIfAborted();
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
    bitmap.close();
    bitmap = undefined;
    const needPng = mime === 'image/png' || (mime === 'image/webp' && hasTransparency(context, canvas.width, canvas.height));
    const outMime = needPng ? 'image/png' : 'image/jpeg';
    const blob = await encodeCanvas(canvas, outMime, outMime === 'image/jpeg' ? 0.92 : undefined);
    return { kind: outMime === 'image/png' ? 'png' as const : 'jpg' as const, bytes: new Uint8Array(await blob.arrayBuffer()) };
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

export async function buildPdfArtifact(
  photos: readonly LocalPhoto[],
  options: PdfOptions,
  canvas: Canvas | undefined,
  progress: Progress,
  fallback: boolean,
  signal?: AbortSignal,
): Promise<Artifact> {
  if (!photos.length) throw new ImageError('pdf-empty');
  if ((options.pageFormat !== 'a4' && options.pageFormat !== 'fit')
      || (options.orientation !== 'auto' && options.orientation !== 'portrait' && options.orientation !== 'landscape')
      || !Number.isInteger(options.marginMm) || options.marginMm < 0 || options.marginMm > 50) {
    throw new ImageError('pdf-invalid');
  }

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  let firstSize = { width: A4_WIDTH_PT, height: A4_HEIGHT_PT };

  for (const [index, photo] of photos.entries()) {
    signal?.throwIfAborted();
    progress('read', index, photos.length);
    const original = photo.original;
    if (!original.size || original.size > maxFileBytes) {
      throw new ImageError(original.size ? 'file-too-large' : 'empty-file');
    }
    const mime = sniff(new Uint8Array(await original.slice(0, 16).arrayBuffer()));
    if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
      throw new ImageError('unsupported-format');
    }
    const header = await readHeader(original, mime);
    const source = orientedSize(header);
    const pixels = source.width * source.height;
    const directEligible = header.orientation === 1 && pixels <= pixelLimit;

    let embedded;
    if (directEligible && mime === 'image/jpeg') {
      embedded = await pdfDoc.embedJpg(new Uint8Array(await original.arrayBuffer()));
    } else if (directEligible && mime === 'image/png') {
      try {
        embedded = await pdfDoc.embedPng(new Uint8Array(await original.arrayBuffer()));
      } catch {
        if (!canvas?.getContext('2d')) throw new ImageError('browser-unsupported');
        const normalized = await normalizeToPdfImage(original, mime, source, canvas, fallback, signal);
        embedded = normalized.kind === 'png'
          ? await pdfDoc.embedPng(normalized.bytes)
          : await pdfDoc.embedJpg(normalized.bytes);
      }
    } else {
      if (!canvas?.getContext('2d')) throw new ImageError('browser-unsupported');
      progress('transform', index, photos.length);
      const normalized = await normalizeToPdfImage(original, mime, source, canvas, fallback, signal);
      embedded = normalized.kind === 'png'
        ? await pdfDoc.embedPng(normalized.bytes)
        : await pdfDoc.embedJpg(normalized.bytes);
    }

    const pageSize = resolvePdfPageSize(source, options);
    if (index === 0) firstSize = pageSize;
    const page = pdfDoc.addPage([pageSize.width, pageSize.height]);
    const marginPt = options.pageFormat === 'fit' ? 0 : options.marginMm * MM_TO_PT;
    const availW = Math.max(1, pageSize.width - 2 * marginPt);
    const availH = Math.max(1, pageSize.height - 2 * marginPt);
    const scale = Math.min(availW / source.width, availH / source.height);
    const drawW = source.width * scale;
    const drawH = source.height * scale;
    page.drawImage(embedded, {
      x: (pageSize.width - drawW) / 2,
      y: (pageSize.height - drawH) / 2,
      width: drawW,
      height: drawH,
    });

    if (fallback) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  signal?.throwIfAborted();
  progress('encode', photos.length, photos.length);
  const pdfBytes = await pdfDoc.save();
  if (pdfBytes.byteLength > 128 * 1024 * 1024) throw new ImageError('result-limit');
  progress('export', photos.length, photos.length);

  const firstStem = photos[0].original.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'photos';
  const name = photos.length === 1 ? firstStem.slice(0, 180) + '.pdf' : 'photos.pdf';
  return {
    blob: new Blob([pdfBytes as BlobPart], { type: 'application/pdf' }),
    name,
    width: Math.round(firstSize.width),
    height: Math.round(firstSize.height),
  };
}
