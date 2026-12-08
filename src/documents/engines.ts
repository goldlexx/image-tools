import { DocumentError } from './contracts.ts';
// These loaders are NOT imported by either public catalog or legacy image workspace.
// D2 verifies and stages the approved pack during the standard build. Runtime access is lazy.
const root = () => new URL((import.meta.env?.BASE_URL ?? '/') + 'pdf-engines/', globalThis.location.origin);
export function loadPdfLib() { return import('pdf-lib'); }
// Runtime imports of self-hosted, hash-verified ES modules. No CDN fallback.
export async function loadPdfJs() {
  const url = new URL('pdfjs/build/pdf.mjs', root()).href;
  try {
    const pdfjs = await import(/* @vite-ignore */ url);
    if (pdfjs.version !== '6.5.438') throw new Error('version');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs/build/pdf.worker.mjs', root()).href;
    return pdfjs;
  } catch { throw new DocumentError('engine-unavailable'); }
}
export function pdfJsLocalOptions() {
  return {
    cMapUrl: new URL('pdfjs/cmaps/', root()).href, cMapPacked: true,
    standardFontDataUrl: new URL('pdfjs/standard_fonts/', root()).href,
    wasmUrl: new URL('pdfjs/wasm/', root()).href, iccUrl: new URL('pdfjs/iccs/', root()).href,
    isEvalSupported: false, enableXfa: false, useSystemFonts: false, stopAtErrors: true,
  } as const;
}
export async function loadQpdfFactory() {
  const url = new URL('engine/qpdf.mjs', root()).href;
  try {
    // Let the lazy cache see the module before Firefox imports it from a Worker.
    const response = await fetch(url);
    if (!response.ok) throw new Error('module unavailable');
    // Do not block engine startup on cancellation of a service-worker response stream.
    void response.body?.cancel().catch(() => undefined);
    const module = await import(/* @vite-ignore */ url);
    if (typeof module.default !== 'function') throw new Error('factory');
    // P1's factory is worker-only, a fresh WASM instance per job. No main-thread fallback.
    return { factory: module.default, wasmUrl: new URL('engine/qpdf.wasm', root()).href };
  } catch { throw new DocumentError('engine-unavailable'); }
}

// A parser or browser encoder can stop responding on malformed/expensive input.
// Race the caller's wait against cancellation without losing the underlying rejection handler.
export function awaitPdf<T>(promise:Promise<T>,signal?:AbortSignal):Promise<T> {
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason instanceof DocumentError?signal.reason:new DocumentError('cancelled'));};
    const finish=(fn:()=>void)=>{signal.removeEventListener('abort',abort);fn();};
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>finish(()=>resolve(value)),error=>finish(()=>reject(error)));
    if(signal.aborted)abort();
  });
}

// The exact PDF.js ES module is loaded by URL; type only the accepted API surface used here.
export interface LocalPdfPage {
  rotate:number;
  getViewport(options:{scale:number;rotation?:number}):{width:number;height:number};
  render(options:{canvas:HTMLCanvasElement;canvasContext:CanvasRenderingContext2D;viewport:{width:number;height:number};background?:string}):{promise:Promise<unknown>;cancel():void};
  getTextContent():Promise<{items:readonly unknown[]}>;
  cleanup():boolean;
}
export interface LocalPdf {numPages:number;getPage(index:number):Promise<LocalPdfPage>}

// Read-only session adapter for document previews. This mirrors
// P0's real-worker checks. Caller releases render tasks/canvases before close().
// No PDF.js loaded merely by importing this file.
export async function openLocalPdf(file: File, password?: string, signal?: AbortSignal) {
  const { validatePdfInputs, documentLimits, MiB } = await import('./contracts.ts');
  await validatePdfInputs([file]);
  if (file.size > 25 * MiB) throw new DocumentError('input-limit');
  if (signal?.aborted) throw new DocumentError('cancelled');
  const pdfjs = await awaitPdf(loadPdfJs(),signal);
  if (signal?.aborted) throw new DocumentError('cancelled');
  const data = new Uint8Array(await awaitPdf(file.arrayBuffer(),signal));
  if (signal?.aborted) throw new DocumentError('cancelled');
  const worker = new pdfjs.PDFWorker();
  let task: ReturnType<typeof pdfjs.getDocument> | undefined;
  let closing: Promise<void> | undefined;
  const close = () => {
    if (!closing) {
      signal?.removeEventListener('abort', abort);
      closing = (async () => {
        let timer:ReturnType<typeof setTimeout>|undefined;
        try {
          // Graceful PDF.js termination normally completes immediately. A wedged parser
          // must not keep the UI busy forever; hard-stop the real worker after the grace period.
          // Let a starting Worker settle before termination so WebKit can drain its script request.
          const shutdown = task ? Promise.resolve().then(()=>task!.destroy()) : worker.promise;
          await Promise.race([shutdown,new Promise<void>(resolve=>{timer=setTimeout(resolve,1500);})]);
        } finally { clearTimeout(timer);worker.destroy(); }
      })();
    }
    return closing;
  };
  const abort = () => { void close().catch(() => undefined); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    await awaitPdf(worker.promise,signal);
    if (signal?.aborted) throw new DocumentError('cancelled');
    if (!(worker.port instanceof Worker)) throw new DocumentError('worker-error');
    task = pdfjs.getDocument({ data, worker, password: password || undefined, ...pdfJsLocalOptions() });
    const pdf = await awaitPdf<LocalPdf>(task!.promise,signal);
    if (signal?.aborted) throw new DocumentError('cancelled');
    if (pdf.numPages < 1 || pdf.numPages > documentLimits.pages) throw new DocumentError('page-limit');
    return { pdf, close };
  } catch (error) {
    await close().catch(() => undefined);
    if (signal?.aborted) throw new DocumentError('cancelled');
    if (error instanceof DocumentError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') throw new DocumentError('password-required');
    throw new DocumentError('invalid-pdf');
  }
}
