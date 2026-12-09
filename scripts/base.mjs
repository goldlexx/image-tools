const value = process.env.IMAGE_TOOLS_BASE || '/';
if (!/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(value) || value.split('/').some(part => part === '.' || part === '..')) {
  throw new Error('IMAGE_TOOLS_BASE must be an absolute path ending in /');
}
export const base = value;

export const direction = process.env.IMAGE_TOOLS_DIRECTION || 'combined';
if (!['combined', 'portal', 'photo', 'documents'].includes(direction)) {
  throw new Error('IMAGE_TOOLS_DIRECTION must be combined, portal, photo or documents');
}
export const includePhotos = direction === 'combined' || direction === 'photo';
export const includeDocuments = direction === 'combined' || direction === 'documents';
export const includePortal = direction === 'combined' || direction === 'portal';
export const outDir = direction === 'combined' ? 'dist' : 'dist-' + direction;
