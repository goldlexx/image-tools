import { encodeChecked, fallbackPixels, workingBytes } from './compress.ts';
import { maxFileBytes, sniff } from './files.ts';
import { ImageError, orientedSize, pixelLimit, readHeader, sideLimit } from './headers.ts';
import type { Artifact, CollageFit, CollageFrame, CollageOptions, LocalPhoto, WorkEvent } from './types.ts';
import { COLLAGE_LAYOUTS, COLLAGE_SHAPES, shapeCell, DEFAULT_FRAME, decoratedLayout, framePlacement, isValidFrame, type Rect } from './collage-geometry.ts';

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Progress = (stage: Extract<WorkEvent, { type: 'running' }>['stage'], completed: number, total: number) => void;

export const COLLAGE_MIN_FILES = 2;
export const COLLAGE_MAX_FILES = 9;

export type CollageCell = Rect;

export interface CollagePlan {
  canvasWidth: number;
  canvasHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  cells: CollageCell[];
  styleScale?: number;
}

export function isValidCollageOptions(options: CollageOptions) {
  return COLLAGE_LAYOUTS.includes(options.layout)
    && (options.fit === 'contain' || options.fit === 'cover')
    && Number.isInteger(options.gap) && options.gap >= 0 && options.gap <= 40
    && (options.padding === undefined || Number.isInteger(options.padding) && options.padding >= 0 && options.padding <= 80)
    && (options.shape === undefined || COLLAGE_SHAPES.includes(options.shape))
    && (options.radius === undefined || Number.isInteger(options.radius) && options.radius >= 0 && options.radius <= 80)
    && (options.aspectRatio === undefined || Number.isFinite(options.aspectRatio) && options.aspectRatio >= 0.2 && options.aspectRatio <= 5)
    && (options.heroShare === undefined || Number.isFinite(options.heroShare) && options.heroShare >= 0.35 && options.heroShare <= 0.75)
    && /^#[0-9a-f]{6}$/i.test(options.background)
    && (options.backgroundMode === undefined || ['solid', 'gradient', 'transparent', 'photo', 'texture'].includes(options.backgroundMode))
    && (options.backgroundMode !== 'gradient' || /^#[0-9a-f]{6}$/i.test(options.gradientEnd ?? '') && Number.isFinite(options.gradientAngle) && options.gradientAngle! >= 0 && options.gradientAngle! <= 360)
    && (options.backgroundMode !== 'texture' || ['dots', 'grid', 'stripes'].includes(options.texture ?? '') && /^#[0-9a-f]{6}$/i.test(options.textureColor ?? ''))
    && (options.backgroundMode !== 'photo' || Number.isInteger(options.backgroundPhotoIndex) && options.backgroundPhotoIndex! >= 0 && options.backgroundPhotoIndex! < COLLAGE_MAX_FILES)
    && (options.backgroundMode !== 'transparent' || options.targetFormat !== 'image/jpeg')
    && (options.frames === undefined || Array.isArray(options.frames) && options.frames.length <= COLLAGE_MAX_FILES && options.frames.every(isValidFrame))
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
  options: Pick<CollageOptions, 'layout' | 'gap' | 'padding' | 'radius' | 'aspectRatio' | 'heroShare' | 'shape'>,
  maxPixels = pixelLimit,
): CollagePlan {
  const n = sources.length;
  if (!n) throw new ImageError('collage-min-files');
  if (options.aspectRatio !== undefined || options.padding !== undefined || options.radius || (options.layout.startsWith('hero-') || options.layout.startsWith('diagonal'))) {
    const plan = decoratedLayout(sources, options, maxPixels);
    return { ...plan, cells: plan.cells.map(cell => shapeCell(cell, options.shape)) };
  }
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

  return { canvasWidth, canvasHeight, cols, rows, cellWidth, cellHeight, cells: cells.map(cell => shapeCell(cell, options.shape)) };
}

/** One rendering path for editor and exported pixels. */
export function drawCollageBackground(ctx: Context2D, width: number, height: number, options: CollageOptions, photo?: ImageBitmap) {
  if (options.backgroundMode === 'transparent') return;
  if (options.backgroundMode === 'gradient') {
    const rad = (options.gradientAngle ?? 45) * Math.PI / 180;
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const extent = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
    const gradient = ctx.createLinearGradient(width / 2 - dx * extent, height / 2 - dy * extent, width / 2 + dx * extent, height / 2 + dy * extent);
    gradient.addColorStop(0, options.background);
    gradient.addColorStop(1, options.gradientEnd ?? options.background);
    ctx.fillStyle = gradient;
  } else ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, width, height);
  if (options.backgroundMode === 'texture') {
    // Resolution-independent procedural patterns, bounded work even at 8192px.
    const step = Math.max(4, Math.min(width, height) / 20);
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle = options.textureColor ?? '#cbd5e1';
    if (options.texture === 'dots') {
      ctx.beginPath();
      for (let y = step / 2; y < height; y += step) for (let x = step / 2; x < width; x += step) {
        ctx.moveTo(x + step * 0.13, y); ctx.arc(x, y, step * 0.13, 0, Math.PI * 2);
      }
      ctx.fill();
    } else {
      ctx.lineWidth = Math.max(1, step * 0.11);
      ctx.beginPath();
      if (options.texture === 'grid') {
        for (let x = step / 2; x < width; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
        for (let y = step / 2; y < height; y += step) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
      } else {
        for (let x = -height; x < width; x += step) { ctx.moveTo(x, height); ctx.lineTo(x + height, 0); }
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  if (options.backgroundMode === 'photo' && photo) {
    drawCollageCell(ctx, photo, photo.width, photo.height, { x: 0, y: 0, width, height }, 'cover');
  }
}

/** Shared clipping/outline path for both rectangular and polygonal cells. */
export function traceCollageCell(ctx: Context2D, cell: CollageCell, radius = 0) {
  ctx.beginPath();
  const r = Math.min(radius, cell.width / 2, cell.height / 2);
  if (cell.shape === 'ellipse') {
    ctx.ellipse(cell.x + cell.width / 2, cell.y + cell.height / 2, cell.width / 2, cell.height / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
  } else if (cell.polygon) {
    const points = cell.polygon;
    const toward = (from: typeof points[number], to: typeof points[number]) => {
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      const t = distance ? Math.min(0.45, r / distance) : 0;
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    };
    points.forEach((point, i) => {
      const entry = toward(point, points[(i + points.length - 1) % points.length]);
      const exit = toward(point, points[(i + 1) % points.length]);
      if (i === 0) ctx.moveTo(entry.x, entry.y); else ctx.lineTo(entry.x, entry.y);
      ctx.quadraticCurveTo(point.x, point.y, exit.x, exit.y);
    });
    ctx.closePath();
  } else if (r > 0) {
    const { x, y, width: w, height: h } = cell;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  } else ctx.rect(cell.x, cell.y, cell.width, cell.height);
}

export function drawCollageCell(
  ctx: Context2D,
  source: CanvasImageSource,
  sourceW: number,
  sourceH: number,
  cell: CollageCell,
  fit: CollageFit,
  frame: CollageFrame = DEFAULT_FRAME,
  radius = 0,
) {
  if (!sourceW || !sourceH) return;
  const placement = framePlacement(cell, sourceW, sourceH, fit, frame);
  ctx.save();
  traceCollageCell(ctx, cell, radius);
  ctx.clip();
  ctx.translate(placement.x, placement.y);
  ctx.rotate(frame.rotation * Math.PI / 180);
  const width = sourceW * placement.scale, height = sourceH * placement.scale;
  ctx.drawImage(source, -width / 2, -height / 2, width, height);
  ctx.restore();
}

/** Reserve enough working memory for the largest decoded source and output. */
export function collagePixelBudget(sources: readonly { width: number; height: number }[], fallback = false) {
  const largest = sources.reduce((max, source) => Math.max(max, source.width * source.height), 0);
  const budget = Math.floor((workingBytes - 4 * largest) / 4);
  if (budget < 1) throw new ImageError('memory-limit');
  return Math.min(fallback ? fallbackPixels : pixelLimit, budget);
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
  if (!isValidCollageOptions(options) || options.frames && options.frames.length !== photos.length || options.backgroundMode === 'photo' && options.backgroundPhotoIndex! >= photos.length) throw new ImageError('collage-invalid');
  if (typeof createImageBitmap !== 'function') throw new ImageError('browser-unsupported');
  const ctx = canvas?.getContext('2d') as Context2D | null | undefined;
  if (!canvas || !ctx) throw new ImageError('browser-unsupported');

  const inspected: { original: File; mime: 'image/jpeg' | 'image/png' | 'image/webp'; source: { width: number; height: number } }[] = [];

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
    inspected.push({ original, mime, source });
  }

  const maxPixels = collagePixelBudget(inspected.map(item => item.source), fallback);
  const plan = computeCollageLayout(inspected.map(item => item.source), options, maxPixels);

  try {
    canvas.width = plan.canvasWidth;
    canvas.height = plan.canvasHeight;
    ctx.imageSmoothingQuality = 'high';
    if (options.backgroundMode === 'photo') {
      const item = inspected[options.backgroundPhotoIndex!];
      const scale = Math.min(1, Math.max(plan.canvasWidth / item.source.width, plan.canvasHeight / item.source.height));
      let background: ImageBitmap | undefined;
      try {
        background = await createImageBitmap(item.original.slice(0, item.original.size, item.mime), {
          imageOrientation: 'from-image',
          ...(scale < 1 ? { resizeWidth: Math.max(1, Math.round(item.source.width * scale)), resizeHeight: Math.max(1, Math.round(item.source.height * scale)), resizeQuality: 'high' as const } : {}),
        });
        signal?.throwIfAborted();
        drawCollageBackground(ctx, plan.canvasWidth, plan.canvasHeight, options, background);
      } catch (error) {
        if (error instanceof ImageError || signal?.aborted || error instanceof RangeError || error instanceof DOMException && error.name === 'QuotaExceededError') throw error;
        throw new ImageError('decode-failed');
      } finally { background?.close(); }
    } else drawCollageBackground(ctx, plan.canvasWidth, plan.canvasHeight, options);

    for (const [index, item] of inspected.entries()) {
      signal?.throwIfAborted();
      progress('transform', index, inspected.length);
      const cell = plan.cells[index];
      const frame = options.frames?.[index] ?? DEFAULT_FRAME;
      const scale = framePlacement(cell, item.source.width, item.source.height, options.fit, frame).scale;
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
        drawCollageCell(ctx, bitmap, bitmap.width, bitmap.height, cell, options.fit, frame, (options.radius ?? 0) * (plan.styleScale ?? 1));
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
