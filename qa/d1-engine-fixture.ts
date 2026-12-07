import { loadPdfLib, openLocalPdf } from '../src/documents/engines.ts';

let warmed: Worker | undefined;
const makeWorker = () => new Worker(new URL('./d1-qpdf-probe.ts', import.meta.url), { type: 'module' });

Object.assign(window, {
  async d1PdfLib() {
    const { PDFDocument } = await loadPdfLib();
    const document = await PDFDocument.create();
    document.addPage();
    return Array.from(await document.save());
  },
  async d1PdfJs(bytes: number[], password?: string) {
    try {
      const session = await openLocalPdf(new File([new Uint8Array(bytes)], 'synthetic-d1.pdf'), password);
      try {
        const page = await session.pdf.getPage(1);
        const text = (await page.getTextContent()).items.map((item: { str?: string }) => item.str || '').join(' ');
        const viewport = page.getViewport({ scale: 0.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d')!;
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const ink = context.getImageData(0, 0, canvas.width, canvas.height).data.some((x, i) => i % 4 !== 3 && x < 220);
        canvas.width = 0;
        canvas.height = 0;
        return { pages: session.pdf.numPages, text, ink };
      } finally { await session.close(); }
    } catch (error) {
      return { code: (error as { code?: string }).code };
    }
  },
  d1WarmQpdfFixture() {
    const worker = makeWorker();
    return new Promise<void>((resolve, reject) => {
      worker.onmessage = event => {
        if (event.data.ready) {
          warmed = worker;
          resolve();
        }
      };
      worker.onerror = event => { worker.terminate(); reject(Error(event.message)); };
    });
  },
  d1Qpdf(bytes: number[]) {
    const worker = warmed ?? makeWorker();
    warmed = undefined;
    return new Promise((resolve, reject) => {
      const finish = (fn: (value: unknown) => void, value: unknown) => {
        clearTimeout(timer);
        worker.terminate();
        fn(value);
      };
      const timer = setTimeout(() => finish(reject, Error('QPDF timeout')), 15000);
      worker.onmessage = event => { if (!event.data.ready) finish(resolve, event.data); };
      worker.onerror = event => finish(reject, Error(event.message));
      worker.postMessage(bytes);
    });
  },
});
