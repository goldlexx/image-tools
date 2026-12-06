import { encodeChecked, fallbackPixels, workingBytes } from './compress.ts';
import { maxFileBytes, sniff } from './files.ts';
import { ImageError, orientedSize, pixelLimit, readHeader, sideLimit } from './headers.ts';
import type { Artifact, CollageFit, CollageOptions, LocalPhoto, WorkEvent } from './types.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Progress = (stage: Extract<WorkEvent, { type: 'running' }>['stage'], completed: number, total: number) => void;

export const COLLAGE_MIN_FILES = 2;
export const COLLAGE_MAX_FILES = 9;

export interface CollageCell {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollagePlan {
  canvasWidth: number;
  canvasHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  cells: CollageCell[];
}

export function isValidCollageOptions(options: CollageOptions) {
  return (options.layout === 'horizontal' || options.layout === 'vertical' || options.layout === 'grid')
    && (options.fit === 'contain' || options.fit === 'cover')
    && Number.isInteger(options.gap) && options.gap >= 0 && options.gap <= 40
    && /^#[0-9a-f]{6}$/i.test(options.background)
    && (options.targetFormat === 'image/jpeg' || options.targetFormat === 'image/png' || options.targetFormat === 'image/webp')
    && Number.isInteger(options.quality) && options.quality >= 15 && options.quality <= 100;
}

function medianAspectRatio(sources: readonly { width: number; height: number }[]) {
  const ratios = sources.map(s => s.width / s.height).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const raw = ratios.length % 2 === 1 ? ratios[mid] : Math.sqrt(ratios[mid - 1] * ratios[mid]);
  return Math.min(2, Math.max(0.5, raw));
}

function medianArea(sources: readonly { width: number; height: number }[]) {
  const areas = sources.map(s => s.width * s.height).sort((a, b) => a - b);
  return areas[Math.floor(areas.length / 2)];
}

export function computeCollageLayout(
  sources: readonly { width: number; height: number }[],
  options: Pick<CollageOptions, 'layout' | 'gap'>,
  maxPixels = pixelLimit,
): CollagePlan {
  const n = sources.length;
  if (!n) throw new ImageError('collage-min-files');
  const cols = options.layout === 'horizontal' ? n : options.layout === 'vertical' ? 1 : n <= 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const gap = options.gap;
  const totalGapW = (cols + 1) * gap;
  const totalGapH = (rows + 1) * gap;
  if (totalGapW >= sideLimit || totalGapH >= sideLimit || totalGapW * totalGapH >= maxPixels) {
    throw new ImageError('collage-limit');
  }

  const aspect = medianAspectRatio(sources);
  const area = medianArea(sources);
  const idealCellW = Math.max(1, Math.round(Math.sqrt(area * aspect)));
  const idealCellH = Math.max(1, Math.round(idealCellW / aspect));

  const A = cols * idealCellW;
  const C = rows * idealCellH;
  const B = totalGapW;
  const D = totalGapH;

  const maxSByW = (sideLimit - B) / A;
  const maxSByH = (sideLimit - D) / C;
  const a = A * C;
  const b = A * D + B * C;
  const c = B * D - maxPixels;
  if (c >= 0) throw new ImageError('collage-limit');
  const maxSByArea = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);

  const scale = Math.min(1, maxSByW, maxSByH, maxSByArea);
  if (!(scale > 0)) throw new ImageError('collage-limit');

  const cellWidth = Math.max(1, Math.floor(idealCellW * scale));
  const cellHeight = Math.max(1, Math.floor(idealCellH * scale));
  const canvasWidth = cols * cellWidth + totalGapW;
  const canvasHeight = rows * cellHeight + totalGapH;
  if (canvasWidth > sideLimit || canvasHeight > sideLimit || canvasWidth * canvasHeight > maxPixels) {
    throw new ImageError('collage-limit');
  }

  const cells: CollageCell[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const itemsInRow = row === rows - 1 ? n - row * cols : cols;
    const rowUsedW = itemsInRow * cellWidth + (itemsInRow - 1) * gap;
    const rowStartX = Math.round((canvasWidth - rowUsedW) / 2);
    cells.push({
      x: rowStartX + col * (cellWidth + gap),
      y: gap + row * (cellHeight + gap),
      width: cellWidth,
      height: cellHeight,
    });
  }

  return { canvasWidth, canvasHeight, cols, rows, cellWidth, cellHeight, cells };
}

export function drawCollageCell(
  ctx: Context2D,
  source: CanvasImageSource,
  sourceW: number,
  sourceH: number,
  cell: CollageCell,
  fit: CollageFit,
) {
  if (!sourceW || !sourceH) return;
  if (fit === 'contain') {
    const scale = Math.min(cell.width / sourceW, cell.height / sourceH);
    const drawW = sourceW * scale;
    const drawH = sourceH * scale;
    const dx = cell.x + (cell.width - drawW) / 2;
    const dy = cell.y + (cell.height - drawH) / 2;
    ctx.drawImage(source, 0, 0, sourceW, sourceH, dx, dy, drawW, drawH);
    return;
  }
  const scale = Math.max(cell.width / sourceW, cell.height / sourceH);
  const cropW = cell.width / scale;
  const cropH = cell.height / scale;
  const sx = (sourceW - cropW) / 2;
  const sy = (sourceH - cropH) / 2;
  ctx.drawImage(source, sx, sy, cropW, cropH, cell.x, cell.y, cell.width, cell.height);
}

export async function buildCollageArtifact(
  photos: readonly LocalPhoto[],
  options: CollageOptions,
  canvas: Canvas | undefined,
  progress: Progress,
  fallback: boolean,
  signal?: AbortSignal,
): Promise<Artifact> {
  if (photos.length < COLLAGE_MIN_FILES) throw new ImageError('collage-min-files');
  if (photos.length > COLLAGE_MAX_FILES) throw new ImageError('collage-max-files');
  if (!isValidCollageOptions(options)) throw new ImageError('collage-invalid');
  if (typeof createImageBitmap !== 'function') throw new ImageError('browser-unsupported');
  const ctx = canvas?.getContext('2d') as Context2D | null | undefined;
  if (!canvas || !ctx) throw new ImageError('browser-unsupported');

  const inspected: { original: File; mime: 'image/jpeg' | 'image/png' | 'image/webp'; source: { width: number; height: number } }[] = [];
  let maxSourcePixels = 0;

  for (const [index, photo] of photos.entries()) {
    signal?.throwIfAborted();
    progress('read', index, photos.length);
    const original = photo.original;
    if (!original.size || original.size > maxFileBytes) {
      throw new ImageError(original.size ? 'file-too-large' : 'empty-file', );
    }
    const mime = sniff(new Uint8Array(await original.slice(0, 16).arrayBuffer()));
    if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
      throw new ImageError('unsupported-format');
    }
    const header = await readHeader(original, mime);
    const source = orientedSize(header);
    maxSourcePixels = Math.max(maxSourcePixels, source.width * source.height);
    inspected.push({ original, mime, source });
  }

  const baseMaxPixels = fallback ? fallbackPixels : pixelLimit;
  const budgetPixels = Math.floor((workingBytes - 4 * maxSourcePixels) / 4);
  if (budgetPixels < 1) throw new ImageError('memory-limit');
  const maxPixels = Math.min(baseMaxPixels, budgetPixels);
  const plan = computeCollageLayout(inspected.map(item => item.source), options, maxPixels);

  try {
    canvas.width = plan.canvasWidth;
    canvas.height = plan.canvasHeight;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, plan.canvasWidth, plan.canvasHeight);

    for (const [index, item] of inspected.entries()) {
      signal?.throwIfAborted();
      progress('transform', index, inspected.length);
      const cell = plan.cells[index];
      const scale = options.fit === 'contain'
        ? Math.min(cell.width / item.source.width, cell.height / item.source.height)
        : Math.max(cell.width / item.source.width, cell.height / item.source.height);
      const targetW = Math.max(1, Math.round(item.source.width * scale));
      const targetH = Math.max(1, Math.round(item.source.height * scale));
      const downscale = targetW < item.source.width && targetH < item.source.height;

      let bitmap: ImageBitmap | undefined;
      try {
        bitmap = await createImageBitmap(item.original.slice(0, item.original.size, item.mime), {
          imageOrientation: 'from-image',
          ...(downscale ? { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'high' as const } : {}),
        });
        signal?.throwIfAborted();
        drawCollageCell(ctx, bitmap, bitmap.width, bitmap.height, cell, options.fit);
      } catch (error) {
        if (error instanceof ImageError || signal?.aborted) throw error;
        if (error instanceof RangeError || (error instanceof DOMException && error.name === 'QuotaExceededError')) {
          throw new ImageError('memory-limit');
        }
        throw new ImageError('decode-failed');
      } finally {
        bitmap?.close();
      }

      if (fallback) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    signal?.throwIfAborted();
    progress('encode', inspected.length, inspected.length);
    const blob = await encodeChecked(
      canvas,
      options.targetFormat,
      options.targetFormat === 'image/png' ? undefined : options.quality / 100,
    );
    if (blob.size > 128 * 1024 * 1024) throw new ImageError('result-limit');
    progress('export', inspected.length, inspected.length);

    const ext = options.targetFormat === 'image/jpeg' ? 'jpg' : options.targetFormat.slice(6);
    return {
      blob,
      name: `collage.${ext}`,
      width: plan.canvasWidth,
      height: plan.canvasHeight,
      quality: options.targetFormat === 'image/png' ? undefined : options.quality,
    };
  } catch (error) {
    if (error instanceof ImageError || signal?.aborted) throw error;
    if (error instanceof RangeError || (error instanceof DOMException && error.name === 'QuotaExceededError')) {
      throw new ImageError('memory-limit');
    }
    throw new ImageError('collage-failed');
  } finally {
    canvas.width = canvas.height = 0;
  }
}
