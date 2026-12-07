// Optional, explicitly invoked local staging. Nothing is downloaded or executed here.
// node scripts/prepare-pdf-engines.mjs --qpdf /path/to/extracted/P1 --pdfjs /path/to/pdfjs-dist
import { mkdir, readFile, writeFile, mkdtemp, rm, rename, access } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approvedPdfAssets, sha256, verifiedPdfAssets } from './pdf-assets.mjs';
const args = process.argv.slice(2);
const roots = new Map();
while (args.length) {
  const key = args.shift(), value = args.shift();
  if (!['--qpdf','--pdfjs'].includes(key) || !value || roots.has(key)) throw new Error('Expected --qpdf P1-directory and/or --pdfjs pdfjs-dist-directory');
  roots.set(key, resolve(value));
}
if (!roots.size) throw new Error('Choose at least one approved component');
const output = resolve('public/pdf-engines');
try { await access(output); throw new Error('Remove existing public/pdf-engines explicitly before staging a new pack'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (roots.has('--pdfjs')) {
  const pkg = JSON.parse(await readFile(join(roots.get('--pdfjs'),'package.json'),'utf8'));
  if (pkg.version !== '6.5.438') throw new Error('PDF.js version mismatch');
}
await mkdir(dirname(output), { recursive: true });
const temp = await mkdtemp(join(dirname(output), '.pdf-stage-'));
try {
  for (const [rel, hash] of Object.entries(approvedPdfAssets)) {
    let source;
    if (rel.startsWith('pdfjs/') && roots.has('--pdfjs')) source = join(roots.get('--pdfjs'), rel.slice('pdfjs/'.length));
    if (rel.startsWith('engine/') && roots.has('--qpdf')) source = rel.startsWith('engine/notices/')
      ? join(roots.get('--qpdf'), 'evidence/notices', rel.slice('engine/notices/'.length))
      : join(roots.get('--qpdf'), 'prototype', rel);
    if (!source) continue;
    const bytes = await readFile(source);
    if (sha256(bytes) !== hash) throw new Error('SHA-256 mismatch: ' + rel);
    const dest = join(temp, rel);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, bytes);
  }
  const paths = await verifiedPdfAssets(pathToFileURL(temp + '/'));
  if (!paths.length) throw new Error('No approved assets staged');
  await rename(temp, output);
  console.log('Verified and staged ' + paths.length + ' files; no engine executed.');
} finally { await rm(temp, { recursive: true, force: true }); }
