import { buildCollageArtifact } from './collage.ts';
import { adjustPhoto, compress, compressTarget, convertPhoto, cropPhoto, decodeAdjustPhoto, decodeConvertPhoto, decodeCropPhoto, decodeHeifPhoto, decodePhoto, decodeRemoveExifPhoto, decodeResizePhoto, decodeRotatePhoto, decodeTargetPhoto, decodeWatermarkPhoto, heifPhoto, passthroughAdjust, passthroughConvert, passthroughRemoveExif, passthroughResize, passthroughRotate, passthroughTarget, removeExifPhoto, resizePhoto, rotatePhoto, watermarkPhoto } from './compress.ts';
import { ImageError } from './headers.ts';
import { buildPdfArtifact } from './pdf.ts';
import type { WorkerCommand, WorkEvent } from './types.ts';

self.addEventListener('message', async (event: MessageEvent<WorkerCommand>) => {
  if (event.data.type !== 'run') return;
  const job = event.data.job;
  const {id, tool, files} = job;
  const emit = (message: WorkEvent) => self.postMessage(message);
  const [photo] = files;
  try {
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : undefined;
    const hasOffscreen = Boolean(canvas?.getContext('2d') && typeof canvas.convertToBlob === 'function');
    if (job.tool === 'photo-to-pdf') {
      const artifact = await buildPdfArtifact(
        files,
        job.options,
        hasOffscreen ? canvas : undefined,
        (stage, completed, total) => emit({id, type: 'running', stage, completed, total}),
        false,
      );
      emit({id, type: 'complete', artifacts: [artifact], issues: []});
      return;
    }
    if (job.tool === 'collage') {
      if (!hasOffscreen || !canvas) throw new ImageError('browser-unsupported');
      const artifact = await buildCollageArtifact(
        files,
        job.options,
        canvas,
        (stage, completed, total) => emit({id, type: 'running', stage, completed, total}),
        false,
      );
      emit({id, type: 'complete', artifacts: [artifact], issues: []});
      return;
    }
    if (files.length !== 1 || (tool !== 'compress' && tool !== 'compress-target' && tool !== 'resize' && tool !== 'convert' && tool !== 'crop' && tool !== 'rotate' && tool !== 'adjust' && tool !== 'watermark' && tool !== 'remove-exif' && tool !== 'heic-to-jpg')) {
      throw new ImageError('browser-unsupported');
    }
    const progress = (stage: Extract<WorkEvent, {type: 'running'}>['stage']) =>
      emit({id, type: 'running', stage, completed: 0, total: 1});
    if (!hasOffscreen) {
      if (job.tool === 'compress-target' || job.tool === 'resize' || job.tool === 'convert' || job.tool === 'rotate' || job.tool === 'adjust' || job.tool === 'remove-exif') {
        const passthrough = job.tool === 'compress-target'
          ? await passthroughTarget(photo, job.options, progress)
          : job.tool === 'resize'
            ? await passthroughResize(photo, job.options, progress)
            : job.tool === 'convert'
              ? await passthroughConvert(photo, job.options, progress)
              : job.tool === 'rotate'
                ? await passthroughRotate(photo, job.options, progress)
                : job.tool === 'adjust'
                  ? await passthroughAdjust(photo, job.options, progress)
                  : await passthroughRemoveExif(photo, job.options, progress);
        if (passthrough) {
          if ('blob' in passthrough) {
            emit({id, type: 'complete', artifacts: [passthrough], issues: []});
            return;
          }
          try {
            const message: WorkEvent = {id, type: 'bitmap', decoded: passthrough};
            self.postMessage(message, {transfer: [passthrough.bitmap]});
          } catch {
            passthrough.bitmap.close();
            throw new ImageError('browser-unsupported');
          }
          return;
        }
      }
      const decoded = job.tool === 'compress'
        ? await decodePhoto(photo, job.options, progress, 'transfer')
        : job.tool === 'compress-target'
          ? await decodeTargetPhoto(photo, job.options, progress, 'transfer')
          : job.tool === 'resize'
            ? await decodeResizePhoto(photo, job.options, progress, 'transfer')
            : job.tool === 'convert'
              ? await decodeConvertPhoto(photo, job.options, progress, 'transfer')
              : job.tool === 'crop'
                ? await decodeCropPhoto(photo, job.options, progress, 'transfer')
                : job.tool === 'rotate'
                  ? await decodeRotatePhoto(photo, job.options, progress, 'transfer')
                  : job.tool === 'adjust'
                    ? await decodeAdjustPhoto(photo, job.options, progress, 'transfer')
                    : job.tool === 'remove-exif'
                      ? await decodeRemoveExifPhoto(photo, job.options, progress, 'transfer')
                      : job.tool === 'heic-to-jpg'
                        ? await decodeHeifPhoto(photo, job.options, progress, 'transfer')
                        : await decodeWatermarkPhoto(photo, job.options, progress, 'transfer');
      try {
        const message: WorkEvent = {id, type: 'bitmap', decoded};
        self.postMessage(message, {transfer: [decoded.bitmap]});
      } catch {
        decoded.bitmap.close();
        throw new ImageError('browser-unsupported');
      }
      return;
    }
    const artifact = job.tool === 'compress'
      ? await compress(photo, job.options, canvas!, progress)
      : job.tool === 'compress-target'
        ? await compressTarget(photo, job.options, canvas!, progress)
        : job.tool === 'resize'
          ? await resizePhoto(photo, job.options, canvas!, progress)
          : job.tool === 'convert'
            ? await convertPhoto(photo, job.options, canvas!, progress)
            : job.tool === 'crop'
              ? await cropPhoto(photo, job.options, canvas!, progress)
              : job.tool === 'rotate'
                ? await rotatePhoto(photo, job.options, canvas!, progress)
                : job.tool === 'adjust'
                  ? await adjustPhoto(photo, job.options, canvas!, progress)
                  : job.tool === 'remove-exif'
                    ? await removeExifPhoto(photo, job.options, canvas!, progress)
                    : job.tool === 'heic-to-jpg'
                      ? await heifPhoto(photo, job.options, canvas!, progress)
                      : await watermarkPhoto(photo, job.options, canvas!, progress);
    emit({id, type: 'complete', artifacts: [artifact], issues: []});
  } catch (error) {
    emit({id, type: 'failed', issue: {code: error instanceof ImageError ? error.code : 'browser-unsupported', fileName: photo?.original.name}});
  }
});
