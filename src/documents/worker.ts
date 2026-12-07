import { DocumentError, documentError, documentLimits, validatePdfInputs, type DocumentCommand, type DocumentEvent } from './contracts.ts';
import { loadPdfLib, loadQpdfFactory } from './engines.ts';
import { isSecurityDocumentId, isOverlayDocumentId } from './registry.ts';
import { executeBasicPdf } from './qpdf-operations.ts';
// A fresh dedicated Worker per operation; diagnostic retained for D1 regression.
// Each dispatcher run gets a new dedicated Worker; terminate releases parser memory.
let started = false;
self.addEventListener('message', async (event: MessageEvent<DocumentCommand>) => {
  if (started || event.data?.type !== 'run') return;
  started = true;
  const job = event.data.job;
  const emit = (message: DocumentEvent) => self.postMessage(message);
  try {
    if (job.operation !== 'inspect') {
      if(isOverlayDocumentId(job.operation)){
        const {factory,wasmUrl}=await loadQpdfFactory();
        const {executeOverlayPdf}=await import('./overlay-operations.ts');
        const result=await executeOverlayPdf(job,factory,wasmUrl,progress=>emit({id:job.id,type:'progress',progress}));
        emit({id:job.id,type:'complete',result});return;
      }
      if (isSecurityDocumentId(job.operation)) {
        const { factory, wasmUrl } = await loadQpdfFactory();
        const { executeSecurityPdf } = await import('./security-operations.ts');
        const result = await executeSecurityPdf(job, factory, wasmUrl, progress => emit({id:job.id,type:'progress',progress}));
        emit({id:job.id,type:'complete',result}); return;
      }
      if (!['pdf-info','pdf-merge','pdf-split','pdf-rotate','pdf-organize'].includes(job.operation)) throw new DocumentError('unsupported');
      const { factory, wasmUrl } = await loadQpdfFactory();
      const result = await executeBasicPdf(job, factory, wasmUrl, progress => emit({id:job.id,type:'progress',progress}));
      emit({id:job.id,type:'complete',result}); return;
    }
    if (job.files.length !== 1) throw new DocumentError('input-limit');
    emit({ id: job.id, type: 'progress', progress: { stage: 'read', completed: 0, total: null } });
    await validatePdfInputs(job.files);
    const bytes = await job.files[0].arrayBuffer();
    emit({ id: job.id, type: 'progress', progress: { stage: 'engine', completed: 0, total: null } });
    const { PDFDocument } = await loadPdfLib();
    const pageCount = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false, throwOnInvalidObject: true })
      .then(doc => doc.getPageCount())
      .catch((e: unknown) => {
        if (e instanceof Error && (e.name === 'EncryptedPDFError' || /encrypted/i.test(e.message))) throw new DocumentError('password-required');
        throw new DocumentError('invalid-pdf');
      });
    if (pageCount < 1 || pageCount > documentLimits.pages) throw new DocumentError('page-limit');
    emit({ id: job.id, type: 'complete', result: { pageCount, artifacts: [] } });
  } catch (error) { emit({ id: job.id, type: 'error', code: documentError(error) }); }
});
