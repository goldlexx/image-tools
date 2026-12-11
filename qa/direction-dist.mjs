import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BUILD_TRIGGER_FILES = [
  'vite.config.ts',
  'scripts/base.mjs',
  'scripts/static.mjs',
  'scripts/sw.template.js',
  'scripts/pdf-assets.mjs',
  'src/directions.ts',
];

function computeStamp(base) {
  const hash = createHash('sha256').update(base).update('|').update(process.env.IMAGE_TOOLS_READY_DIRECTIONS ?? 'photo,documents');
  for (const rel of BUILD_TRIGGER_FILES) {
    const abs = resolve(rel);
    if (existsSync(abs)) hash.update(rel).update(String(statSync(abs).mtimeMs));
  }
  const combinedSw = resolve('dist/sw.js');
  if (existsSync(combinedSw)) hash.update('dist/sw.js').update(String(statSync(combinedSw).mtimeMs));
  return hash.digest('hex');
}

/**
 * Ensures `dist-<direction>` exists and matches the current workspace sources and `IMAGE_TOOLS_BASE`.
 */
export function ensureDirectionDist(direction, base = '/') {
  const dir = resolve(`dist-${direction}`);
  const stampFile = resolve(dir, '.qa-stamp');
  const expected = computeStamp(base);
  if (existsSync(resolve(dir, 'sw.js')) && existsSync(stampFile)) {
    if (readFileSync(stampFile, 'utf8').trim() === expected) return dir;
  }

  const env = {
    ...process.env,
    IMAGE_TOOLS_BASE: base,
    IMAGE_TOOLS_DIRECTION: direction,
    IMAGE_TOOLS_READY_DIRECTIONS: process.env.IMAGE_TOOLS_READY_DIRECTIONS ?? 'photo,documents',
  };
  execFileSync(process.execPath, [resolve('scripts/stage-release-pdf-engines.mjs')], { env, stdio: 'inherit' });
  execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build'], { env, stdio: 'inherit' });
  execFileSync(process.execPath, [resolve('scripts/static.mjs')], { env, stdio: 'inherit' });
  writeFileSync(stampFile, expected + '\n');
  return dir;
}
