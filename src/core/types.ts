import type { ToolId } from '../tools.ts';

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif' | 'image/heic' | 'image/heif';
export type RasterMime = 'image/jpeg' | 'image/png' | 'image/webp';
export interface ImageHeader { width: number; height: number; orientation: number }
export interface CompressOptions { quality: number; maxWidth: number }
export interface DecodedPhoto {
  bitmap: ImageBitmap;
  mime: RasterMime;
  out: {width: number; height: number};
  preview: boolean;
}

export interface LocalPhoto {
  original: File;
  mime: ImageMime;
  header?: ImageHeader;
}

export type ErrorCode =
  | 'empty-file' | 'file-too-large' | 'file-limit' | 'unsupported-format' | 'file-read'
  | 'preview-unavailable' | 'image-too-large' | 'decode-failed' | 'encode-failed'
  | 'target-unreachable' | 'memory-limit' | 'export-failed' | 'invalid-header'
  | 'animated-image' | 'png-depth' | 'browser-unsupported' | 'width-required' | 'result-limit' | 'worker-resize-required';

export interface FileIssue {
  code: ErrorCode;
  fileName?: string;
}

export interface Artifact {
  blob: Blob;
  name: string;
  width: number;
  height: number;
  originalPreview?: Blob;
}

export type WorkRequest<Options = CompressOptions> = {
  id: string;
  tool: ToolId;
  files: readonly LocalPhoto[];
  options: Options;
};

export type WorkerCommand = { type: 'run'; job: WorkRequest } | { type: 'cancel'; id: string };

export type WorkEvent = { id: string } & (
  | { type: 'queued' | 'cancelled' }
  | { type: 'running'; stage: 'read' | 'decode' | 'transform' | 'encode' | 'export'; completed: number; total: number }
  | { type: 'complete'; artifacts: readonly Artifact[]; issues: readonly FileIssue[] }
  | { type: 'bitmap'; decoded: DecodedPhoto }
  | { type: 'failed'; issue: FileIssue }
);
