import { ImageError } from './headers.ts';

export async function renderHeifPreviewBlob(blob: Blob, signal: AbortSignal): Promise<Blob> {
  if (typeof document === 'undefined') throw new ImageError('preview-unavailable');
  signal.throwIfAborted();
  const bitmap = await new Promise<ImageBitmap>((resolve, reject) => {
    const worker = new Worker(new URL('./heif-preview-worker.ts', import.meta.url), {type:'module'});
    const close = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.terminate();
    };
    const fail = () => { close(); reject(new ImageError('preview-unavailable')); };
    const abort = () => { close(); reject(signal.reason); };
    const timer = setTimeout(fail, 15000);
    signal.addEventListener('abort', abort, {once:true});
    worker.onerror = event => { event.preventDefault(); fail(); };
    worker.onmessageerror = fail;
    worker.onmessage = ({data}) => {
      if (!(data instanceof ImageBitmap)) { fail(); return; }
      close();
      resolve(data);
    };
    try { worker.postMessage(blob); } catch { fail(); }
  });
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageError('preview-unavailable');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new ImageError('preview-unavailable'))), 'image/png'),
    );
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
