import type { Lang } from '../i18n.ts';
import type { FileIssue, ImageMime, LocalPhoto } from './types.ts';
import { ImageError, readHeader } from './headers.ts';

export const maxFileBytes = 50 * 1024 * 1024;
export const maxFiles = 20;
export const standardImages = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
export const heifImages = ['image/heic', 'image/heif'] as const;

export function formatSize(bytes: number, lang: Lang = 'ru') {
  const scale = bytes >= 1024 * 1024 ? 1024 * 1024 : bytes >= 1024 ? 1024 : 1;
  const suffix = lang === 'en'
    ? (scale === 1 ? ' B' : scale === 1024 ? ' KB' : ' MB')
    : (scale === 1 ? ' Б' : scale === 1024 ? ' КБ' : ' МБ');
  return new Intl.NumberFormat(lang, { maximumFractionDigits: scale === 1 ? 0 : 1 }).format(bytes / scale) + suffix;
}

export function sniff(bytes: Uint8Array): ImageMime | undefined {
  const ascii = (start: number, length: number) => String.fromCharCode(...bytes.slice(start, start + length));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (bytes.length < 16 || ascii(4, 4) !== 'ftyp') return;
  const view = new DataView(bytes.buffer);
  const size = view.getUint32(0);
  const offset = size === 1 ? 16 : 8;
  const end = size === 1 && bytes.length >= 16
    ? Math.min(Number(view.getBigUint64(8)), bytes.length)
    : Math.min(size || bytes.length, bytes.length);
  if (end < offset + 8) return;
  const brands = [ascii(offset, 4)];
  for (let i = offset + 8; i + 4 <= end; i += 4) brands.push(ascii(i, 4));
  if (brands.some(brand => brand === 'avif' || brand === 'avis')) return 'image/avif';
  if (brands.some(brand => ['heic', 'heix', 'hevc', 'hevx'].includes(brand))) return 'image/heic';
  if (brands.some(brand => brand === 'mif1' || brand === 'msf1')) return 'image/heif';
}

export async function inspectFiles(files: readonly File[], allowed: readonly ImageMime[], available: number,
  onProgress?: (completed: number, total: number) => void) {
  const photos: LocalPhoto[] = [];
  const issues: FileIssue[] = [];
  if (files.length > available) issues.push({ code: 'file-limit' });
  const pending = files.slice(0, available);
  let completed = 0;
  onProgress?.(0, pending.length);
  for (const original of pending) {
    const fileName = original.name;
    try {
      if (original.size === 0 || original.size > maxFileBytes) {
        issues.push({ code: original.size ? 'file-too-large' : 'empty-file', fileName });
        continue;
      }
      const mime = sniff(new Uint8Array(await original.slice(0, 4096).arrayBuffer()));
      if (mime && allowed.includes(mime)) {
        const header = await readHeader(original, mime);
        photos.push({ original, mime, header });
      }
      else issues.push({ code: 'unsupported-format', fileName });
    } catch (error) {
      issues.push({ code: error instanceof ImageError ? error.code : 'file-read', fileName, ...(error instanceof ImageError && error.dimensions ? { dimensions: error.dimensions } : {}) });
    } finally {
      onProgress?.(++completed, pending.length);
    }
  }
  return { photos, issues };
}

export function previewUrl(photo: LocalPhoto) {
  return URL.createObjectURL(photo.original.slice(0, photo.original.size, photo.mime));
}
