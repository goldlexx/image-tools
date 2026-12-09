import { buildCollageArtifact } from './collage.ts';
import { adjustPhoto, compress, compressTarget, convertPhoto, cropPhoto, encodePassthroughPreview, encodePhoto, encodeTargetPhoto, fallbackPixels, heifPhoto, removeExifPhoto, resizePhoto, rotatePhoto, watermarkPhoto } from './compress.ts';
import { ImageError, pixelLimit } from './headers.ts';
import { buildPdfArtifact } from './pdf.ts';
import type { Artifact, WorkEvent, WorkRequest, WorkerCommand } from './types.ts';

export async function runFile(job: WorkRequest, signal: AbortSignal, onEvent: (event: WorkEvent) => void): Promise<Artifact> {
  signal.throwIfAborted();
  try {
    return await new Promise<Artifact>((resolve, reject) => {
      let worker: Worker;
      try { worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'}); }
      catch { reject(new ImageError('browser-unsupported')); return; }
      function close() {
        signal.removeEventListener('abort', abort);
        worker.terminate();
      }
      // Do not retry a crashed PDF worker on the UI thread: the crash could
      // have been memory exhaustion. Capability detection still allows fallback.
      const runtimeError=()=>new ImageError(job.tool==='photo-to-pdf'?'pdf-failed':'browser-unsupported');
      function abort() { close(); reject(signal.reason); }
      signal.addEventListener('abort', abort, {once: true});
      worker.onmessage = ({data}: MessageEvent<WorkEvent>) => {
        if (data.id !== job.id || signal.aborted) {
          if (data.type === 'bitmap') data.decoded.bitmap.close();
          return;
        }
        if (data.type === 'running') onEvent(data);
        if (data.type === 'complete') { close(); resolve(data.artifacts[0]); }
        if (data.type === 'bitmap') {
          close();
          const progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) =>
            onEvent({id: job.id, type: 'running', stage, completed: 0, total: 1});
          setTimeout(() => {
            const canvas = document.createElement('canvas');
            const task = data.decoded.passthrough
              ? encodePassthroughPreview(data.decoded, job.files[0].original, canvas, progress, signal)
              : job.tool === 'compress-target'
                ? encodeTargetPhoto(data.decoded, job.files[0].original, job.options, canvas, progress, signal)
                : encodePhoto(data.decoded, job.files[0].original, job.options as {quality: number}, canvas, progress, signal);
            void task.then(resolve, reject);
          }, 0);
        }
        if (data.type === 'failed') { close(); reject(new ImageError(data.issue.code)); }
      };
      worker.onerror = event => {
        event.preventDefault();
        close();
        reject(runtimeError());
      };
      worker.onmessageerror = () => { close(); reject(runtimeError()); };
      const message: WorkerCommand = {type: 'run', job};
      try { worker.postMessage(message); }
      catch { close(); reject(runtimeError()); }
    });
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof ImageError) || error.code !== 'browser-unsupported') throw error;
    if (job.tool === 'photo-to-pdf') {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      return buildPdfArtifact(
        job.files,
        job.options,
        canvas,
        (stage, completed, total) => onEvent({id: job.id, type: 'running', stage, completed, total}),
        true,
        signal,
      );
    }
    if (job.tool === 'collage') {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      return buildCollageArtifact(
        job.files,
        job.options,
        canvas,
        (stage, completed, total) => onEvent({id: job.id, type: 'running', stage, completed, total}),
        true,
        signal,
      );
    }
    const [photo] = job.files;
    const header = photo.header;
    const canLosslessStrip = job.tool === 'remove-exif' && header?.orientation === 1 && header.width * header.height <= pixelLimit;
    if (!canLosslessStrip && (!header || header.width * header.height > fallbackPixels)) throw error;
    // Yield before the lightweight DOM canvas path so status and cancellation can paint.
    await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) =>
      onEvent({id: job.id, type: 'running', stage, completed: 0, total: 1});
    const canvas = document.createElement('canvas');
    return job.tool === 'compress'
      ? compress(photo, job.options, canvas, progress, true, signal)
      : job.tool === 'compress-target'
        ? compressTarget(photo, job.options, canvas, progress, true, signal)
        : job.tool === 'resize'
          ? resizePhoto(photo, job.options, canvas, progress, true, signal)
          : job.tool === 'convert'
            ? convertPhoto(photo, job.options, canvas, progress, true, signal)
            : job.tool === 'crop'
              ? cropPhoto(photo, job.options, canvas, progress, true, signal)
              : job.tool === 'rotate'
                ? rotatePhoto(photo, job.options, canvas, progress, true, signal)
                : job.tool === 'adjust'
                  ? adjustPhoto(photo, job.options, canvas, progress, true, signal)
                  : job.tool === 'remove-exif'
                    ? removeExifPhoto(photo, job.options, canvas, progress, true, signal)
                    : job.tool === 'heic-to-jpg'
                      ? heifPhoto(photo, job.options, canvas, progress, true, signal)
                      : watermarkPhoto(photo, job.options, canvas, progress, true, signal);
  }
}
