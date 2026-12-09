import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tools } from '../src/tools.ts';
import { activeDocumentIds } from '../src/documents/registry.ts';

const routeCases = [
  ['combined', 'photo,documents', '/image-tools/en/photo/', '/image-tools/en/documents/', '/image-tools/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
  ['portal', '', 'https://tools.goldlexx.ru/en/photo/', 'https://tools.goldlexx.ru/en/documents/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', 'https://tools.goldlexx.ru/en/documents/pdf-merge/'],
  ['portal', 'photo', 'https://photo.goldlexx.ru/en/', 'https://tools.goldlexx.ru/en/documents/', 'https://photo.goldlexx.ru/en/photo-to-pdf/', 'https://tools.goldlexx.ru/en/documents/pdf-merge/'],
  ['portal', 'documents', 'https://tools.goldlexx.ru/en/photo/', 'https://docs.goldlexx.ru/en/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', 'https://docs.goldlexx.ru/en/documents/pdf-merge/'],
  ['photo', 'documents', '/image-tools/en/', 'https://docs.goldlexx.ru/en/', '/image-tools/en/photo-to-pdf/', 'https://docs.goldlexx.ru/en/documents/pdf-merge/'],
  ['documents', 'photo', 'https://photo.goldlexx.ru/en/', '/image-tools/en/', 'https://photo.goldlexx.ru/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
  ['documents', '', 'https://tools.goldlexx.ru/en/photo/', '/image-tools/en/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
];

for (const [mode, ready, ...expected] of routeCases) {
  const actual = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { directionHref, directionPath } from './src/directions.ts';
    import { searchTools } from './src/ui/tool-search.ts';
    const base = '/image-tools/';
    const items = searchTools('en', base, '', 'documents');
    const photo = items.filter(item => item.id === 'photo-to-pdf');
    const merge = items.find(item => item.id === 'pdf-merge');
    console.log(JSON.stringify([
      ...['images', 'documents'].map(id => directionHref(id, base, directionPath(id, 'en'))),
      photo[0].href, merge.href, photo.length, photo[0].direction, merge.direction
    ]));
  `], { encoding: 'utf8', env: { ...process.env, IMAGE_TOOLS_DIRECTION: mode, IMAGE_TOOLS_READY_DIRECTIONS: ready } }));
  assert.deepEqual(actual, [...expected, 1, 'images', 'documents'], `${mode} (ready: ${ready})`);
}

console.log('D7.7 routing, readiness and search ownership passed');

if (process.argv.includes('--artifacts')) {
  const photoPaths = tools.map(tool => `/${tool.id}/`);
  const docPaths = activeDocumentIds.map(id => `/documents/${id}/`);
  for (const [mode, host, ruPaths] of [
    ['portal', 'tools.goldlexx.ru', ['/']],
    ['photo', 'photo.goldlexx.ru', ['/', ...photoPaths]],
    ['documents', 'docs.goldlexx.ru', ['/', ...docPaths]],
    ['combined', 'tools.goldlexx.ru', ['/', '/photo/', '/documents/', ...photoPaths, ...docPaths]],
  ]) {
    const dir = mode === 'combined' ? 'dist' : `dist-${mode}`;
    const origin = `https://${host}`;
    const paths = [...ruPaths, ...ruPaths.map(path => '/en' + path)];
    const read = file => readFile(join(dir, file), 'utf8');
    const sitemap = await read('sitemap.xml');
    assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]).sort(),
      paths.map(path => origin + path).sort(), `${mode} sitemap routes and origin`);
    assert.match(await read('robots.txt'), new RegExp(`^Sitemap: ${origin.replaceAll('.', '\\.')}/sitemap\\.xml$`, 'm'));
    for (const ru of ruPaths) {
      const en = '/en' + ru;
      for (const path of [ru, en]) {
        const html = await read(path.slice(1) + 'index.html');
        assert.ok(html.includes(`rel="canonical" href="${origin + path}"`), `${mode} canonical: ${path}`);
        for (const [lang, alternate] of [['ru', ru], ['en', en], ['x-default', ru]]) {
          assert.ok(html.includes(`hreflang="${lang}" href="${origin + alternate}"`), `${mode} ${lang}: ${path}`);
        }
      }
    }

    const files = (await readdir(dir, { recursive: true, withFileTypes: true }))
      .filter(file => file.isFile()).map(file => join(file.parentPath, file.name));
    const names = files.map(file => relative(dir, file).replaceAll('\\', '/'));
    assert.deepEqual(names.filter(file => file.endsWith('index.html')).map(file => '/' + file.slice(0, -10)).sort(),
      paths.toSorted(), `${mode} emitted routes`);
    const hasPdfEngines = mode === 'documents' || mode === 'combined';
    const hasPhoto = mode === 'photo' || mode === 'combined';
    for (const file of ['pdf-engines/engine/qpdf.wasm', 'pdf-engines/pdfjs/build/pdf.worker.mjs', 'pdf-engine-manifest.json']) {
      assert.equal(names.includes(file), hasPdfEngines, `${mode} ${file}`);
    }
    assert.equal(names.some(path => path.startsWith('pdf-engines/')), hasPdfEngines, `${mode} PDF-engine directory`);
    for (const codec of ['heif-preview-worker', 'libheif', 'avif_dec', 'avif_enc']) {
      assert.equal(names.some(path => path.startsWith(`assets/${codec}-`)), hasPhoto, `${mode} ${codec}`);
    }
    if (mode === 'portal') assert.ok(!names.some(path => /(?:worker[^/]*\.js|\.wasm)$/.test(path)), 'portal compute assets');
    if (mode === 'documents') {
      assert.ok(!names.includes('documents/index.html'), 'one canonical DOCUMENTS catalog');
      assert.match(await read('index.html'), /href="https:\/\/tools\.goldlexx\.ru\/photo-to-pdf\/"/);
      assert.match(await read('documents/pdf-merge/index.html'), /class="btn btn--ghost btn--sm" href="\/"/);
    }
    if (mode === 'portal') {
      assert.match(await read('index.html'), /href="https:\/\/tools\.goldlexx\.ru\/photo\/"/);
      assert.match(await read('index.html'), /href="https:\/\/tools\.goldlexx\.ru\/documents\/"/);
    }
    const sw = await read('sw.js');
    const routes = JSON.parse(sw.match(/^const shellPrecache = (.*);$/m)[1]).filter(path => path.endsWith('/'));
    const pdf = JSON.parse(sw.match(/^const pdfLazy = (.*);$/m)[1]);
    assert.deepEqual(routes.sort(), paths.sort(), `${mode} SW routes`);
    assert.equal(pdf.length > 0, hasPdfEngines, `${mode} SW PDF pack`);
    assert.match(await read('THIRD-PARTY-NOTICES.txt'), /SOURCE DOWNLOADS/);
    const sizes = await Promise.all(files.map(file => stat(file)));
    const bytes = sizes.reduce((sum, file) => sum + file.size, 0);
    console.log(`PASS ${mode}: ${bytes} bytes (${(bytes / 1048576).toFixed(2)} MiB)`);
  }
}
