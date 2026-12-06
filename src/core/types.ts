import type { ToolId } from '../tools.ts';

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif' | 'image/heic' | 'image/heif';
export type RasterMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type ConvertMime = RasterMime | 'image/avif';
export interface ImageHeader { width: number; height: number; orientation: number }
export interface CompressOptions { quality: number; maxWidth: number }
export interface TargetOptions { targetBytes: number; allowResize: boolean }
export interface ResizeOptions {
  mode: 'pixels' | 'percent' | 'preset';
  width?: number;
  height?: number;
  keepAspect: boolean;
  percent?: number;
  quality: number;
  customQuality?: boolean;
}
export interface ConvertOptions {
  targetFormat: ConvertMime;
  quality: number;
}
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface CropOptions {
  rect: CropRect;
  targetFormat: RasterMime;
  quality: number;
}
export type RotateAngle = 0 | 90 | 180 | 270;
export interface RotateTransform {
  angle: RotateAngle;
  flipH: boolean;
  flipV: boolean;
}
export interface RotateOptions extends RotateTransform {
  quality: number;
}
export interface AdjustTransform {
  brightness: number;
  contrast: number;
  saturation: number;
}
export interface AdjustOptions extends AdjustTransform {
  quality: number;
}
export type PdfPageFormat = 'a4' | 'fit';
export type PdfOrientation = 'auto' | 'portrait' | 'landscape';
export interface PdfOptions {
  pageFormat: PdfPageFormat;
  orientation: PdfOrientation;
  marginMm: number;
}
export type WatermarkPosition = 'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br';
export interface WatermarkTransform {
  kind: 'text' | 'logo';
  text: string;
  logo?: Blob;
  logoSize?: { width: number; height: number };
  size: number;
  opacity: number;
  color: string;
  position: WatermarkPosition;
  angle: number;
  tiled: boolean;
}
export interface WatermarkOptions extends WatermarkTransform {
  quality: number;
}
export interface RemoveExifOptions {
  keepColorProfile: boolean;
  quality: number;
}
export interface HeifOptions {
  quality: number;
}
export type CollageLayout = 'horizontal' | 'vertical' | 'grid' | 'hero-left' | 'hero-right' | 'hero-top' | 'hero-bottom' | 'diagonal' | 'diagonal-reverse';
export type CollageFit = 'contain' | 'cover';
export interface CollageFrame {
  zoom: number;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
}
export type CollageShape = 'rectangle' | 'ellipse' | 'diamond' | 'hexagon';
export type CollageTexture = 'dots' | 'grid' | 'stripes';
export interface CollageOptions {
  layout: CollageLayout;
  gap: number;
  padding?: number;
  radius?: number;
  shape?: CollageShape;
  aspectRatio?: number;
  heroShare?: number;
  background: string;
  backgroundMode?: 'solid' | 'gradient' | 'transparent' | 'photo' | 'texture';
  texture?: CollageTexture;
  textureColor?: string;
  backgroundPhotoIndex?: number;
  gradientEnd?: string;
  gradientAngle?: number;
  frames?: readonly CollageFrame[];
  fit: CollageFit;
  targetFormat: RasterMime;
  quality: number;
}
export interface DecodedPhoto {
  bitmap: ImageBitmap;
  mime: ConvertMime;
  source: {width: number; height: number};
  out: {width: number; height: number};
  preview: boolean;
  orientation: number;
  passthrough?: Blob;
  suffix?: 'compressed' | 'resized' | 'converted' | 'cropped' | 'rotated' | 'adjusted' | 'watermarked' | 'clean';
  crop?: CropRect;
  rotate?: RotateTransform;
  adjust?: AdjustTransform;
  watermark?: WatermarkTransform;
  orient?: number;
  metadata?: { mode: 'binary' | 'reencoded'; removedBytes: number; keptIcc: boolean };
}

export interface LocalPhoto {
  original: File;
  mime: ImageMime;
  header?: ImageHeader;
}

export type ErrorCode =
  | 'empty-file' | 'file-too-large' | 'file-limit' | 'unsupported-format' | 'file-read'
  | 'preview-unavailable' | 'image-too-large' | 'decode-failed' | 'encode-failed'
  | 'target-unreachable' | 'target-resize-needed' | 'target-png-unreachable' | 'target-png-resize-needed' | 'target-worker-resize'
  | 'resize-invalid' | 'resize-limit' | 'resize-worker-limit'
  | 'convert-limit' | 'convert-worker-limit'
  | 'crop-invalid' | 'crop-limit' | 'crop-worker-limit'
  | 'rotate-limit' | 'rotate-worker-limit'
  | 'adjust-limit' | 'adjust-worker-limit'
  | 'pdf-empty' | 'pdf-invalid' | 'pdf-limit' | 'pdf-failed'
  | 'watermark-invalid' | 'watermark-logo-missing' | 'watermark-limit' | 'watermark-worker-limit'
  | 'metadata-failed' | 'metadata-limit' | 'metadata-worker-limit'
  | 'heic-limit' | 'heic-worker-limit'
  | 'collage-min-files' | 'collage-max-files' | 'collage-invalid' | 'collage-limit' | 'collage-failed'
  | 'memory-limit' | 'export-failed' | 'invalid-header'
  | 'animated-image' | 'png-depth' | 'browser-unsupported' | 'width-required' | 'result-limit' | 'worker-resize-required';

export interface FileIssue {
  code: ErrorCode;
  fileName?: string;
  dimensions?: { width: number; height: number };
}

export interface Artifact {
  blob: Blob;
  name: string;
  width: number;
  height: number;
  quality?: number;
  passthrough?: boolean;
  originalPreview?: Blob;
  metadata?: { mode: 'binary' | 'reencoded'; removedBytes: number; keptIcc: boolean };
}

export type WorkRequest =
  | { id: string; tool: 'compress'; files: readonly LocalPhoto[]; options: CompressOptions }
  | { id: string; tool: 'compress-target'; files: readonly LocalPhoto[]; options: TargetOptions }
  | { id: string; tool: 'resize'; files: readonly LocalPhoto[]; options: ResizeOptions }
  | { id: string; tool: 'convert'; files: readonly LocalPhoto[]; options: ConvertOptions }
  | { id: string; tool: 'crop'; files: readonly LocalPhoto[]; options: CropOptions }
  | { id: string; tool: 'rotate'; files: readonly LocalPhoto[]; options: RotateOptions }
  | { id: string; tool: 'adjust'; files: readonly LocalPhoto[]; options: AdjustOptions }
  | { id: string; tool: 'photo-to-pdf'; files: readonly LocalPhoto[]; options: PdfOptions }
  | { id: string; tool: 'watermark'; files: readonly LocalPhoto[]; options: WatermarkOptions }
  | { id: string; tool: 'remove-exif'; files: readonly LocalPhoto[]; options: RemoveExifOptions }
  | { id: string; tool: 'collage'; files: readonly LocalPhoto[]; options: CollageOptions }
  | { id: string; tool: 'heic-to-jpg'; files: readonly LocalPhoto[]; options: HeifOptions };

export type WorkerCommand = { type: 'run'; job: WorkRequest } | { type: 'cancel'; id: string };

export type WorkEvent = { id: string } & (
  | { type: 'queued' | 'cancelled' }
  | { type: 'running'; stage: 'read' | 'decode' | 'transform' | 'search' | 'resize' | 'encode' | 'export'; completed: number; total: number }
  | { type: 'complete'; artifacts: readonly Artifact[]; issues: readonly FileIssue[] }
  | { type: 'bitmap'; decoded: DecodedPhoto }
  | { type: 'failed'; issue: FileIssue }
);
