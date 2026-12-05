import type { WatermarkTransform } from './types.ts';

export type DrawableImage = ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function sourceDimensions(image: DrawableImage) {
  if ('naturalWidth' in image) return { width: image.naturalWidth, height: image.naturalHeight };
  return { width: image.width, height: image.height };
}

/**
 * Renders either a single positioned watermark or a staggered repeating grid
 * using dimensions proportional to the target surface so live preview and
 * final export share identical geometry.
 */
export function renderWatermarkLayer(
  context: Ctx2D,
  width: number,
  height: number,
  options: WatermarkTransform,
  logo?: DrawableImage,
) {
  if (!width || !height) return;
  const minSide = Math.min(width, height);
  const alpha = Math.min(1, Math.max(0.05, options.opacity / 100));
  const rad = (options.angle * Math.PI) / 180;
  let markW = 0;
  let markH = 0;
  let text = '';
  let fontSize = 0;

  context.save();
  try {
    context.globalAlpha = alpha;
    if (options.kind === 'text') {
      text = options.text.trim();
      if (!text) return;
      fontSize = Math.max(1, minSide * (options.size / 100) * 0.16);
      context.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = options.color || '#ffffff';
      const metrics = context.measureText(text);
      markW = Math.max(1, metrics.width);
      markH = Math.max(1, fontSize * 1.15);
    } else {
      if (!logo) return;
      const src = sourceDimensions(logo);
      if (!src.width || !src.height) return;
      const targetMax = Math.max(1, minSide * (options.size / 100) * 0.5);
      const scale = targetMax / Math.max(src.width, src.height);
      markW = Math.max(1, src.width * scale);
      markH = Math.max(1, src.height * scale);
    }

    const drawAt = (cx: number, cy: number) => {
      context.save();
      context.translate(cx, cy);
      if (rad) context.rotate(rad);
      if (options.kind === 'text') {
        context.fillText(text, 0, 0);
      } else if (logo) {
        context.drawImage(logo, -markW / 2, -markH / 2, markW, markH);
      }
      context.restore();
    };

    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const rotW = markW * cos + markH * sin;
    const rotH = markW * sin + markH * cos;

    if (options.tiled) {
      context.beginPath();
      context.rect(0, 0, width, height);
      context.clip();
      const stepX = Math.max(rotW + minSide * 0.08, minSide * 0.16);
      const stepY = Math.max(rotH + minSide * 0.08, minSide * 0.16);
      let row = 0;
      for (let y = stepY * 0.4; y <= height + stepY; y += stepY, row++) {
        const offset = row % 2 ? stepX * 0.5 : 0;
        for (let x = -stepX * 0.5 + offset; x <= width + stepX; x += stepX) {
          drawAt(x, y);
        }
      }
      return;
    }

    const pad = minSide * 0.04;
    const halfW = rotW / 2;
    const halfH = rotH / 2;
    const pos = options.position;
    const cx = pos === 'tl' || pos === 'l' || pos === 'bl'
      ? Math.min(width / 2, pad + halfW)
      : pos === 'tr' || pos === 'r' || pos === 'br'
        ? Math.max(width / 2, width - pad - halfW)
        : width / 2;
    const cy = pos === 'tl' || pos === 't' || pos === 'tr'
      ? Math.min(height / 2, pad + halfH)
      : pos === 'bl' || pos === 'b' || pos === 'br'
        ? Math.max(height / 2, height - pad - halfH)
        : height / 2;
    drawAt(cx, cy);
  } finally {
    context.restore();
  }
}
