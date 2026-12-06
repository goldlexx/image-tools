import type { CollageFrame, CollageLayout, CollageOptions, CollageFit, CollageShape } from './types.ts';
import { ImageError, pixelLimit, sideLimit } from './headers.ts';

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number; polygon?: readonly Point[]; shape?: CollageShape }
export const COLLAGE_LAYOUTS: readonly CollageLayout[] = ['grid', 'horizontal', 'vertical', 'hero-left', 'hero-right', 'hero-top', 'hero-bottom', 'diagonal', 'diagonal-reverse'];
export const COLLAGE_ASPECTS = ['auto', '1:1', '4:5', '3:4', '4:3', '3:2', '16:9', '9:16', '2:3', 'custom'] as const;
export type CollageAspect = typeof COLLAGE_ASPECTS[number];
export const DEFAULT_FRAME: Readonly<CollageFrame> = Object.freeze({ zoom: 1, x: 0, y: 0, rotation: 0 });
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Parallel diagonal cells tile the inner rectangle. The gap is measured perpendicular
 * to the divider, and capped for extreme aspect ratios to keep every cell usable. */
function diagonalCells(count: number, bounds: Rect, gap: number, reverse: boolean): Rect[] {
  const { x, y, width, height } = bounds;
  const slope = (reverse ? -1 : 1) * 1.25 / count;
  const inset = Math.min(gap * Math.hypot(1, slope * width / height) / 2, width / (8 * count));
  const boundary = (i: number, bottom: boolean) => x + width * (i / count + slope * (bottom ? 0.5 : -0.5));
  return Array.from({ length: count }, (_, i) => {
    const left = (bottom: boolean) => i === 0 ? x : boundary(i, bottom) + inset;
    const right = (bottom: boolean) => i === count - 1 ? x + width : boundary(i + 1, bottom) - inset;
    const polygon = [{ x: left(false), y }, { x: right(false), y }, { x: right(true), y: y + height }, { x: left(true), y: y + height }];
    const minX = Math.min(polygon[0].x, polygon[3].x), maxX = Math.max(polygon[1].x, polygon[2].x);
    return { x: minX, y, width: maxX - minX, height, polygon };
  });
}

export const COLLAGE_SHAPES: readonly CollageShape[] = ['rectangle', 'ellipse', 'diamond', 'hexagon'];

/** A shape never changes the frame geometry or replaces diagonal cell boundaries. */
export function shapeCell(cell: Rect, shape: CollageShape = 'rectangle'): Rect {
  if (cell.polygon || shape === 'rectangle') return cell;
  if (shape === 'ellipse') return { ...cell, shape };
  const vertices = shape === 'diamond'
    ? [[.5, 0], [1, .5], [.5, 1], [0, .5]]
    : [[.25, 0], [.75, 0], [1, .5], [.75, 1], [.25, 1], [0, .5]];
  return { ...cell, shape, polygon: vertices.map(([x, y]) => ({ x: cell.x + x * cell.width, y: cell.y + y * cell.height })) };
}

export function cellContains(cell: Rect, point: Point): boolean {
  if (point.x < cell.x || point.x > cell.x + cell.width || point.y < cell.y || point.y > cell.y + cell.height) return false;
  if (cell.shape === 'ellipse') {
    const dx = (point.x - cell.x) / cell.width * 2 - 1;
    const dy = (point.y - cell.y) / cell.height * 2 - 1;
    return dx * dx + dy * dy <= 1 + 1e-8;
  }
  return !cell.polygon || cell.polygon.every((a, i, points) => {
    const b = points[(i + 1) % points.length];
    return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) >= -1e-8;
  });
}

/** A small, deterministic layout vocabulary, shared by thumbnails and output. */
export function normalizedCells(layout: CollageLayout, count: number, heroShare = 0.62): Rect[] {
  if (!Number.isInteger(count) || count < 1 || count > 9) return [];
  const strip = (n: number, bounds: Rect, vertical: boolean): Rect[] =>
    Array.from({ length: n }, (_, i) => vertical
      ? { x: bounds.x, y: bounds.y + bounds.height * i / n, width: bounds.width, height: bounds.height / n }
      : { x: bounds.x + bounds.width * i / n, y: bounds.y, width: bounds.width / n, height: bounds.height });
  const whole = { x: 0, y: 0, width: 1, height: 1 };
  if (count === 1) return [whole];
  if (layout === 'diagonal' || layout === 'diagonal-reverse') return diagonalCells(count, whole, 0, layout === 'diagonal-reverse');
  if (layout === 'horizontal' || layout === 'vertical') return strip(count, whole, layout === 'vertical');
  if (layout === 'grid') {
    const cols = count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    return Array.from({ length: rows }, (_, row) => {
      const n = Math.min(cols, count - row * cols);
      const width = n / cols;
      return strip(n, { x: (1 - width) / 2, y: row / rows, width, height: 1 / rows }, false);
    }).flat();
  }
  const share = clamp(heroShare, 0.35, 0.75);
  const side = layout === 'hero-left' || layout === 'hero-right';
  const after = layout === 'hero-right' || layout === 'hero-bottom';
  const primary: Rect = side
    ? { x: after ? 1 - share : 0, y: 0, width: share, height: 1 }
    : { x: 0, y: after ? 1 - share : 0, width: 1, height: share };
  const secondary: Rect = side
    ? { x: after ? 0 : share, y: 0, width: 1 - share, height: 1 }
    : { x: 0, y: after ? 0 : share, width: 1, height: 1 - share };
  // The hero always contains the first photo; order remains stable when switching layouts.
  // For a large supporting group, use two balanced strips rather than tiny slivers.
  const remaining = count - 1;
  if (remaining <= 4) return [primary, ...strip(remaining, secondary, side)];
  const first = Math.ceil(remaining / 2);
  const groups = strip(2, secondary, !side);
  return [primary, ...strip(first, groups[0], side), ...strip(remaining - first, groups[1], side)];
}

type GeometryOptions = Pick<CollageOptions, 'layout' | 'gap' | 'padding' | 'radius' | 'aspectRatio' | 'heroShare'>;

/** Decorations scale together with the canvas when a browser requires a smaller output. */
export function decoratedLayout(sources: readonly { width: number; height: number }[], options: GeometryOptions, maxPixels = pixelLimit) {
  const count = sources.length;
  const rects = normalizedCells(options.layout, count, options.heroShare);
  if (!rects.length) throw new ImageError('collage-min-files');
  const areas = sources.map(s => s.width * s.height).sort((a, b) => a - b);
  const ratios = sources.map(s => s.width / s.height).sort((a, b) => a - b);
  const natural = clamp(ratios[Math.floor(count / 2)], 0.5, 2);
  const autoRatio = options.layout === 'horizontal' ? natural * count
    : options.layout === 'vertical' ? natural / count
      : options.layout === 'grid' ? natural * (count <= 4 ? 2 : 3) / Math.ceil(count / (count <= 4 ? 2 : 3))
        : options.layout.startsWith('diagonal') ? natural * Math.min(count, 2)
        : options.layout === 'hero-top' || options.layout === 'hero-bottom' ? natural / 1.4 : natural * 1.4;
  const aspect = options.aspectRatio ?? clamp(autoRatio, 0.15, 6);
  if (!Number.isFinite(aspect) || aspect <= 0 || options.aspectRatio !== undefined && (aspect < 0.2 || aspect > 5)) throw new ImageError('collage-invalid');
  const area = Math.max(256 * 256, Math.min(pixelLimit, areas[Math.floor(count / 2)] * count));
  const canonicalW = Math.sqrt(area * aspect);
  const canonicalH = Math.sqrt(area / aspect);
  const scale = Math.min(1, sideLimit / canonicalW, sideLimit / canonicalH, Math.sqrt(maxPixels / area));
  let width = Math.max(1, Math.floor(canonicalW * scale));
  let height = Math.max(1, Math.floor(canonicalH * scale));
  if (options.aspectRatio !== undefined) {
    // UI ratios are integer fractions. Preserve exact presets/custom ratios in
    // exported pixels instead of independently rounding width and height.
    let numerator = 1, denominator = 1, bestError = Infinity;
    for (let d = 1; d <= 100; d++) {
      const n = Math.round(aspect * d);
      if (n < 1 || n > 100) continue;
      const error = Math.abs(n / d - aspect);
      if (error < bestError) { numerator = n; denominator = d; bestError = error; }
      if (error < 1e-10) break;
    }
    const multiple = Math.floor(Math.min(width / numerator, height / denominator));
    if (multiple < 1) throw new ImageError('collage-limit');
    width = numerator * multiple;
    height = denominator * multiple;
  }
  if (width * height > maxPixels) throw new ImageError('collage-limit');
  // Keep the entire cell usable even for tiny/extreme output dimensions.
  const requestedPadding = options.padding ?? options.gap;
  const styleScale = Math.min(scale, width / Math.max(1, 4 * requestedPadding + 4 * options.gap * count), height / Math.max(1, 4 * requestedPadding + 4 * options.gap * count));
  const padding = requestedPadding * styleScale;
  const gap = options.gap * styleScale;
  const innerW = width - 2 * padding;
  const innerH = height - 2 * padding;
  const eps = 1e-8;
  const cells = options.layout.startsWith('diagonal') && count > 1
    ? diagonalCells(count, { x: padding, y: padding, width: innerW, height: innerH }, gap, options.layout === 'diagonal-reverse')
    : rects.map(rect => {
    const left = rect.x > eps ? gap / 2 : 0;
    const right = rect.x + rect.width < 1 - eps ? gap / 2 : 0;
    const top = rect.y > eps ? gap / 2 : 0;
    const bottom = rect.y + rect.height < 1 - eps ? gap / 2 : 0;
    return {
      x: padding + rect.x * innerW + left,
      y: padding + rect.y * innerH + top,
      width: Math.max(0.01, rect.width * innerW - left - right),
      height: Math.max(0.01, rect.height * innerH - top - bottom),
    };
  });
  return { canvasWidth: width, canvasHeight: height, cols: 0, rows: 0, cellWidth: 0, cellHeight: 0, cells, styleScale };
}

export function framePlacement(cell: Rect, sourceW: number, sourceH: number, fit: CollageFit, frame: CollageFrame = DEFAULT_FRAME) {
  const turned = frame.rotation === 90 || frame.rotation === 270;
  const w = turned ? sourceH : sourceW;
  const h = turned ? sourceW : sourceH;
  const scale = (fit === 'contain' ? Math.min(cell.width / w, cell.height / h) : Math.max(cell.width / w, cell.height / h)) * frame.zoom;
  const overflowX = Math.max(0, (w * scale - cell.width) / 2);
  const overflowY = Math.max(0, (h * scale - cell.height) / 2);
  return { scale, overflowX, overflowY, x: cell.x + cell.width / 2 + overflowX * frame.x, y: cell.y + cell.height / 2 + overflowY * frame.y };
}

/** Keep the content beneath the gesture midpoint stable while pinching, unless
 * the frame reaches its pan limits. Single-finger dragging uses the same math. */
export function gestureFramePlacement(cell: Rect, sourceW: number, sourceH: number, fit: CollageFit, frame: CollageFrame, origin: Point, center: Point, scaleRatio: number): CollageFrame {
  const zoom = clamp(frame.zoom * scaleRatio, 1, 4);
  const before = framePlacement(cell, sourceW, sourceH, fit, frame);
  const after = framePlacement(cell, sourceW, sourceH, fit, { ...frame, zoom });
  const ratio = after.scale / before.scale;
  const desiredX = center.x + (before.x - origin.x) * ratio;
  const desiredY = center.y + (before.y - origin.y) * ratio;
  return { ...frame, zoom,
    x: after.overflowX > 0 ? clamp((desiredX - cell.x - cell.width / 2) / after.overflowX, -1, 1) : 0,
    y: after.overflowY > 0 ? clamp((desiredY - cell.y - cell.height / 2) / after.overflowY, -1, 1) : 0,
  };
}

export function isValidFrame(frame: CollageFrame) {
  return Boolean(frame) && Number.isFinite(frame.zoom) && frame.zoom >= 1 && frame.zoom <= 4
    && Number.isFinite(frame.x) && Math.abs(frame.x) <= 1
    && Number.isFinite(frame.y) && Math.abs(frame.y) <= 1
    && [0, 90, 180, 270].includes(frame.rotation);
}
