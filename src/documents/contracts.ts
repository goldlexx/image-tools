import type { PlannedDocumentId } from './registry.ts';
export const MiB = 1024 * 1024;
// Conservative P1 envelope; individual operations may choose lower limits.
export const documentLimits = { files: 8, totalBytes: 32 * MiB, pages: 100, resultBytes: 64 * MiB, timeoutMs: 45000 } as const;
export const errorCodes = ['invalid-pdf','input-limit','page-limit','result-limit','password-required','signed-pdf','unsupported','engine-unavailable','worker-error','timeout','cancelled','busy','failed','invalid-range','acknowledgement-required','unsafe-structure','verification-failed','recovery-required','render-limit','no-text','copy-failed','password-invalid','password-mismatch','not-encrypted','invalid-target','overlay-invalid','overlay-image','overlay-fit'] as const;
export type DocumentErrorCode = typeof errorCodes[number];
export class DocumentError extends Error {
  readonly code: DocumentErrorCode;
  constructor(code: DocumentErrorCode) { super(code); this.code = code; this.name = 'DocumentError'; }
}
export function documentError(error: unknown): DocumentErrorCode {
  return error instanceof DocumentError ? error.code : 'failed';
}
export type DocumentStage = 'read' | 'engine' | 'process' | 'verify' | 'export';
export interface DocumentProgress { stage: DocumentStage; completed: number; total: number | null }
export interface DocumentArtifact { name: string; blob: Blob; width?: number; height?: number }
// Options are typed at the operation boundary; no arbitrary CLI command is accepted.
export interface OverlayStamp { image:Blob; mode:'points'|'percent'; width:number }
export interface OverlayOptions { pages:readonly {page:number;stamp:number}[]; stamps:readonly OverlayStamp[]; angle:number;opacity:number;x:number;y:number;acknowledge:boolean }
export interface DocumentOptionsMap {
  inspect: Record<string, never>;
  'pdf-info': Record<string, never>;
  'pdf-compress': { profile: 'structural' | 'jpeg90' | 'jpeg75' | 'jpeg55' };
  'pdf-compress-target': { targetBytes: number; allowLossy: boolean };
  'pdf-merge': { acknowledge: boolean };
  'pdf-split': { mode: 'extract' | 'pages' | 'ranges'; ranges: string; acknowledge: boolean };
  'pdf-to-images': { format: 'image/jpeg' | 'image/png'; dpi: number; quality: number; pages: readonly number[] };
  'pdf-organize': { pages: readonly { source: number; rotation: 0 | 90 | 180 | 270 }[]; acknowledge: boolean };
  'pdf-rotate': { pages: readonly number[]; degrees: 90 | 180 | 270; acknowledge: boolean };
  'pdf-protect': { userPassword: string; ownerPassword: string };
  'pdf-unlock': { password: string };
  'pdf-watermark': OverlayOptions;
  'pdf-signature': OverlayOptions;
  'pdf-number': OverlayOptions;
  'pdf-text': { pages: readonly number[]; separatePages: boolean };
}
export type DocumentOperation = PlannedDocumentId | 'inspect' | 'pdf-info';
export type DocumentRequest = { [K in DocumentOperation]: { id: string; operation: K; files: readonly File[]; options: DocumentOptionsMap[K] } }[DocumentOperation];
export interface PdfPageInfo { rotation: number; width: number; height: number }
export interface PdfInputInfo { pages: readonly PdfPageInfo[] }
export type CompressionProfile = 'original' | 'structural' | 'jpeg90' | 'jpeg75' | 'jpeg55';
export interface CompressionResult { originalBytes: number; resultBytes: number; profile: CompressionProfile; status: 'smaller' | 'original' | 'already-fits' | 'met' | 'unreachable'; targetBytes?: number; imageGuards: readonly string[]; attempts: readonly {profile: CompressionProfile; size: number; accepted: boolean}[] }
export interface DocumentResult { compression?: CompressionResult; artifacts: readonly DocumentArtifact[]; pageCount?: number; documents?: readonly PdfInputInfo[]; text?: string; emptyPages?: readonly number[] }
export type DocumentCommand = { type: 'run'; job: DocumentRequest };
export type DocumentEvent = { id: string } & (
  { type: 'progress'; progress: DocumentProgress } | { type: 'complete'; result: DocumentResult } | { type: 'error'; code: DocumentErrorCode }
);
export async function validatePdfInputs(files: readonly File[]) {
  if (!Array.isArray(files) || !files.length || files.length > documentLimits.files ||
    files.some(file => !(file instanceof File) || !file.size) || files.reduce((total, file) => total + file.size, 0) > documentLimits.totalBytes) {
    throw new DocumentError('input-limit');
  }
  for (const file of files) {
    // Match a versioned header in the readers' supported opening window. The
    // PDF engines still validate document structure and operation-specific rules.
    const opening = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
    if (!/%PDF-\d\.\d[ \t\r\n]/.test(opening)) throw new DocumentError('invalid-pdf');
  }
}
export function safeArtifactName(name: string) {
  const clean = name.replace(/[\\/\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '_').trim().slice(0, 160);
  return clean || 'document';
}
