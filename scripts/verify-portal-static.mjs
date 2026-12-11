import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { sha256 } from './pdf-assets.mjs';
import { staticOrigin } from './portal-static.mjs';

const sha = process.argv[2];
assert.match(sha ?? '', /^[a-f0-9]{40}$/);
const path = `portal/releases/${sha}.json`;
const localManifest = await readFile(new URL('../dist-portal-static/' + path, import.meta.url));
const { files } = JSON.parse(localManifest);
assert.ok(Object.keys(files).length > 0);

const mime = {
  '.js': /^(text|application)\/javascript$/,
  '.css': /^text\/css$/,
  '.woff2': /^(font\/woff2|application\/font-woff2?)$/,
  '.txt': /^text\/plain$/,
  '.svg': /^image\/svg\+xml$/,
  '.json': /^application\/json$/,
};

async function check(path, digest) {
  const response = await fetch(staticOrigin + '/' + path, {
    redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Origin: 'https://tools.goldlexx.ru', 'Cache-Control': 'no-cache' },
  });
  assert.equal(response.status, 200, path);
  assert.ok(['*', 'https://tools.goldlexx.ru'].includes(response.headers.get('access-control-allow-origin')), path + ': CORS');
  assert.match((response.headers.get('content-type') ?? '').split(';')[0], mime[extname(path)], path + ': MIME');
  assert.equal(sha256(Buffer.from(await response.arrayBuffer())), digest, path + ': SHA-256');
}

for (let attempt = 1; ; attempt++) {
  try {
    await check(path, sha256(localManifest));
    await Promise.all(Object.entries(files).map(([file, digest]) => check(file, digest)));
    console.log(`HTTPS, CORS, MIME and SHA-256 verified for ${Object.keys(files).length} assets and the release manifest`);
    break;
  } catch (error) {
    if (attempt === 15) throw error;
    console.log(`Awaiting published asset release (${attempt}/15): ${error.message}`);
    await setTimeout(20_000);
  }
}
