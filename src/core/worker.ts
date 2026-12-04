import { compress, decodePhoto } from './compress.ts';
import { ImageError } from './headers.ts';
import type { WorkerCommand, WorkEvent } from './types.ts';

self.addEventListener('message', async (event: MessageEvent<WorkerCommand>) => {
  if (event.data.type !== 'run') return;
  const {id, tool, files, options} = event.data.job;
  const emit = (message: WorkEvent) => self.postMessage(message);
  const [photo] = files;
  try {
    if (tool !== 'compress' || files.length !== 1) throw new ImageError('browser-unsupported');
    const progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) =>
      emit({id, type: 'running', stage, completed: 0, total: 1});
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : undefined;
    if (!canvas?.getContext('2d') || typeof canvas.convertToBlob !== 'function') {
      const decoded = await decodePhoto(photo, options, progress, 'transfer');
      try {
        const message: WorkEvent = {id, type: 'bitmap', decoded};
        self.postMessage(message, {transfer: [decoded.bitmap]});
      } catch {
        decoded.bitmap.close();
        throw new ImageError('browser-unsupported');
      }
      return;
    }
    const artifact = await compress(photo, options, canvas, progress);
    emit({id, type: 'complete', artifacts: [artifact], issues: []});
  } catch (error) {
    emit({id, type: 'failed', issue: {code: error instanceof ImageError ? error.code : 'browser-unsupported', fileName: photo?.original.name}});
  }
});
