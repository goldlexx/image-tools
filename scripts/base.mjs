import { directionForBuild, directionOrigin } from '../src/directions.ts';

const value = process.env.IMAGE_TOOLS_BASE || '/';
if (!/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(value) || value.split('/').some(part => part === '.' || part === '..')) {
  throw new Error('IMAGE_TOOLS_BASE must be an absolute path ending in /');
}
export const base = value;

export const direction = process.env.IMAGE_TOOLS_DIRECTION || 'combined';
const owner = directionForBuild(direction);
if (direction !== 'combined' && !owner) {
  throw new Error('IMAGE_TOOLS_DIRECTION must be combined, portal, photo or documents');
}
export const readyDirections = process.env.IMAGE_TOOLS_READY_DIRECTIONS ?? '';
if (readyDirections.split(',').map(value => value.trim()).filter(Boolean).some(value => !directionForBuild(value))) {
  throw new Error('IMAGE_TOOLS_READY_DIRECTIONS must list portal, photo or documents');
}
const defaultOrigin = directionOrigin(owner ?? 'portal');
export const siteOrigin = (process.env.SITE_ORIGIN || defaultOrigin).replace(/\/$/, '');
if (owner && siteOrigin !== defaultOrigin) throw new Error(`SITE_ORIGIN for ${direction} must be ${defaultOrigin}`);

export const includePhotos = direction === 'combined' || direction === 'photo';
export const includeDocuments = direction === 'combined' || direction === 'documents';
export const includePortal = direction === 'combined' || direction === 'portal';
export const outDir = direction === 'combined' ? 'dist' : 'dist-' + direction;
