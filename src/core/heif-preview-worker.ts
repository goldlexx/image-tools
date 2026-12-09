import { decodeHeifToBitmap } from './heif.ts';

self.addEventListener('message', async ({data}: MessageEvent<Blob>) => {
  try {
    const {bitmap} = await decodeHeifToBitmap(data);
    self.postMessage(bitmap, {transfer:[bitmap]});
  } catch {
    self.postMessage(null);
  }
});
