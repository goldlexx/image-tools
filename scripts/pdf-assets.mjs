import { readFile, readdir, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const approved = JSON.parse(await readFile(new URL('./pdf-assets-approved.json', import.meta.url), 'utf8')).files;
export const approvedPdfAssets = Object.freeze(approved);
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
// Optional staging directory, exact manifest. Partial groups and extra assets fail build.
export async function verifiedPdfAssets(root) {
  try { if ((await lstat(root)).isSymbolicLink()) throw new Error('PDF root symlink rejected'); await readdir(root); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const paths = [];
  async function walk(url, prefix = '') {
    for (const name of await readdir(url)) {
      const rel = prefix + name;
      const path = new URL(encodeURIComponent(name), url);
      const stat = await lstat(path);
      if (stat.isSymbolicLink()) throw new Error('PDF asset symlink rejected: ' + rel);
      if (stat.isDirectory()) await walk(new URL(encodeURIComponent(name) + '/', url), rel + '/');
      else if (stat.isFile()) paths.push(rel);
      else throw new Error('Unsupported PDF asset: ' + rel);
    }
  }
  await walk(root);
  for (const rel of paths) {
    if (!Object.hasOwn(approved, rel) || sha256(await readFile(new URL(rel, root))) !== approved[rel]) throw new Error('Unapproved PDF asset: ' + rel);
  }
  for (const prefix of ['pdfjs/', 'engine/']) {
    if (paths.some(p => p.startsWith(prefix))) {
      for (const rel of Object.keys(approved).filter(p => p.startsWith(prefix))) if (!paths.includes(rel)) throw new Error('Missing approved PDF asset: ' + rel);
    }
  }
  return paths.sort();
}
