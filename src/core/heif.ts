import type { HeifDecodedImage, HeifDecoderInstance, LibheifInstance } from 'libheif-js/libheif-wasm/libheif.js';
import { ImageError, pixelLimit, sideLimit } from './headers.ts';

let libheifPromise: Promise<LibheifInstance> | undefined;

async function loadLibheif(): Promise<LibheifInstance> {
  if (!libheifPromise) {
    libheifPromise = (async () => {
      const [{ default: build }, { default: wasmUrl }] = await Promise.all([
        import('libheif-js/libheif-wasm/libheif.js'),
        import('libheif-js/libheif-wasm/libheif.wasm?url'),
      ]);
      const response = await fetch(wasmUrl);
      if (!response.ok) throw new Error('WASM fetch failed: ' + response.status);
      const wasmBinary = new Uint8Array(await response.arrayBuffer());
      return build({ wasmBinary });
    })().catch(error => {
      libheifPromise = undefined;
      throw error;
    });
  }
  return libheifPromise;
}

export async function decodeHeifToBitmap(
  blob: Blob,
  signal?: AbortSignal,
  maxPixels = pixelLimit,
): Promise<{ bitmap: ImageBitmap; hasAlpha: boolean }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  signal?.throwIfAborted();
  let libheif: LibheifInstance;
  try {
    libheif = await loadLibheif();
  } catch {
    throw new ImageError('browser-unsupported');
  }
  signal?.throwIfAborted();

  let decoder: HeifDecoderInstance | undefined;
  let images: HeifDecodedImage[] = [];
  let imageData: ImageData | undefined;
  try {
    decoder = new libheif.HeifDecoder();
    images = decoder.decode(bytes);
    if (!images?.length) throw new ImageError('decode-failed');
    const primary = images.find(img => img.is_primary()) ?? images[0];
    const width = primary.get_width();
    const height = primary.get_height();
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new ImageError('decode-failed');
    if (width > sideLimit || height > sideLimit || width * height > maxPixels) throw new ImageError('heic-limit');
    const handle = (primary as unknown as { handle?: Parameters<LibheifInstance['heif_image_handle_has_alpha_channel']>[0] }).handle;
    const hasAlpha = typeof primary.has_alpha === 'function'
      ? primary.has_alpha()
      : handle
        ? libheif.heif_image_handle_has_alpha_channel(handle) !== 0
        : true;

    imageData = new ImageData(width, height);
    // Initialize opaque alpha because libheif display leaves alpha untouched when image has no alpha plane.
    for (let i = 3; i < imageData.data.length; i += 4) imageData.data[i] = 255;

    const displayed = await new Promise<ImageData>((resolve, reject) => {
      try {
        primary.display(imageData!, result => {
          if (result) resolve(result);
          else reject(new ImageError('decode-failed'));
        });
      } catch {
        reject(new ImageError('decode-failed'));
      }
    });
    signal?.throwIfAborted();
    const bitmap = await createImageBitmap(displayed);
    if (signal?.aborted) { bitmap.close(); signal.throwIfAborted(); }
    return { bitmap, hasAlpha };
  } catch (error) {
    if (error instanceof ImageError || signal?.aborted) throw error;
    throw new ImageError('decode-failed');
  } finally {
    imageData = undefined;
    for (const img of images) {
      try { img.free(); } catch { /* Ignore cleanup failure on broken handle. */ }
    }
    if (decoder?.decoder) {
      try { libheif.heif_context_free(decoder.decoder); } catch { /* Ignore context cleanup error. */ }
      decoder.decoder = undefined;
    }
  }
}
