import { triggerDownload } from '../core/download.ts';
import { buildZipBlob } from '../core/zip.ts';
import { safeArtifactName, type DocumentArtifact } from './contracts.ts';
export class DocumentArtifacts {
  private readonly urls = new Map<Blob, string>();
  private zipController?: AbortController;
  private disposed = false;
  url(blob: Blob) {
    if (this.disposed) throw new Error('disposed');
    const existing = this.urls.get(blob);
    if (existing) return existing;
    const url = URL.createObjectURL(blob);
    this.urls.set(blob, url);
    return url;
  }
  download(artifact: DocumentArtifact) { triggerDownload(this.url(artifact.blob), safeArtifactName(artifact.name)); }
  async downloadZip(artifacts: readonly DocumentArtifact[], name = 'documents.zip') {
    this.zipController?.abort();
    const controller = new AbortController();
    this.zipController = controller;
    let zip: Blob;
    try {
      zip = await buildZipBlob(artifacts.map(a => ({ name: safeArtifactName(a.name), blob: a.blob })), controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      throw error;
    } finally {
      if (this.zipController === controller) this.zipController = undefined;
    }
    if (this.disposed || controller.signal.aborted) return;
    // Repeated ZIP download should not accumulate Blob URLs.
    if (this.zipBlob) { const url = this.urls.get(this.zipBlob); if (url) URL.revokeObjectURL(url); this.urls.delete(this.zipBlob); }
    this.zipBlob = zip;
    this.download({ name, blob: zip });
  }
  private zipBlob: Blob | undefined;
  clear() { this.zipController?.abort(); this.zipController = undefined; for (const url of this.urls.values()) URL.revokeObjectURL(url); this.urls.clear(); this.zipBlob = undefined; }
  dispose() { this.disposed = true; this.clear(); }
}
