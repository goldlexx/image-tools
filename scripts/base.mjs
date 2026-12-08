const value = process.env.IMAGE_TOOLS_BASE || '/';
if (!/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(value) || value.split('/').some(part => part === '.' || part === '..')) {
  throw new Error('IMAGE_TOOLS_BASE must be an absolute path ending in /');
}
export const base = value;

export const direction = process.env.IMAGE_TOOLS_DIRECTION || 'combined';
if (!['combined', 'photo', 'documents'].includes(direction)) {
  throw new Error('IMAGE_TOOLS_DIRECTION must be combined, photo or documents');
}
export const includePhotos = direction !== 'documents';
export const includeDocuments = direction !== 'photo';
export const outDir = direction === 'combined' ? 'dist' : 'dist-' + direction;
