import { DocumentError, documentLimits, errorCodes, type DocumentCommand, type DocumentEvent, type DocumentProgress, type DocumentRequest, type DocumentResult } from './contracts.ts';
export type WorkerFactory = () => Worker;
export class DocumentDispatcher {
  private stop: (() => void) | undefined;
  private disposed = false;
  private readonly createWorker: WorkerFactory;
  constructor(createWorker: WorkerFactory = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })) { this.createWorker = createWorker; }
  get busy() { return Boolean(this.stop); }
  run(job: DocumentRequest, signal?: AbortSignal, onProgress?: (progress: DocumentProgress) => void): Promise<DocumentResult> {
    if (this.disposed || signal?.aborted) return Promise.reject(new DocumentError('cancelled'));
    if (this.stop) return Promise.reject(new DocumentError('busy'));
    return new Promise((resolve, reject) => {
      let worker: Worker;
      try { worker = this.createWorker(); }
      catch { reject(new DocumentError('worker-error')); return; }
      let settled = false;
      const finish = (error?: DocumentError, result?: DocumentResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null;
        worker.terminate();
        this.stop = undefined;
        if (error) reject(error); else resolve(result!);
      };
      const cancel = () => finish(new DocumentError('cancelled'));
      const timer = setTimeout(() => finish(new DocumentError('timeout')), documentLimits.timeoutMs);
      this.stop = cancel;
      signal?.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }: MessageEvent<DocumentEvent>) => {
        if (settled || !data || data.id !== job.id) return;
        if (data.type === 'progress') {
          if (!data.progress) { finish(new DocumentError('worker-error')); return; }
          const { stage, completed, total } = data.progress;
          if (['read','engine','process','verify','export'].includes(stage) && Number.isFinite(completed) && completed >= 0 && (total === null || (Number.isFinite(total) && total > 0 && completed <= total))) {
            try { onProgress?.(data.progress); } catch { finish(new DocumentError('failed')); }
          }
        } else if (data.type === 'error') finish(new DocumentError(errorCodes.includes(data.code) ? data.code : 'failed'));
        else if (data.type === 'complete') {
          const result = data.result;
          if (!result || !Array.isArray(result.artifacts) || result.artifacts.some(a => !a || !(a.blob instanceof Blob) || typeof a.name !== 'string') || result.artifacts.reduce((sum, a) => sum + a.blob.size, 0) > documentLimits.resultBytes) {
            finish(new DocumentError('result-limit')); return;
          }
          finish(undefined, result);
        }
      };
      worker.onerror = event => { event.preventDefault(); finish(new DocumentError('worker-error')); };
      worker.onmessageerror = () => finish(new DocumentError('worker-error'));
      if (signal?.aborted) { cancel(); return; }
      try { const message: DocumentCommand = { type: 'run', job }; worker.postMessage(message); }
      catch { finish(new DocumentError('worker-error')); }
    });
  }
  cancel() { this.stop?.(); }
  dispose() { this.disposed = true; this.cancel(); }
}
