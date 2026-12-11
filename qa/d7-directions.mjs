import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tools } from '../src/tools.ts';
import { activeDocumentIds } from '../src/documents/registry.ts';

const routeCases = [
  ['combined', '', '/image-tools/en/photo/', '/image-tools/en/documents/', '/image-tools/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
  ['combined', 'photo,documents', 'https://photo.goldlexx.ru/en/', 'https://docs.goldlexx.ru/en/', 'https://photo.goldlexx.ru/en/photo-to-pdf/', 'https://docs.goldlexx.ru/en/documents/pdf-merge/'],
  ['portal', '', 'https://tools.goldlexx.ru/en/photo/', 'https://tools.goldlexx.ru/en/documents/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', 'https://tools.goldlexx.ru/en/documents/pdf-merge/'],
  ['portal', 'photo', 'https://photo.goldlexx.ru/en/', 'https://tools.goldlexx.ru/en/documents/', 'https://photo.goldlexx.ru/en/photo-to-pdf/', 'https://tools.goldlexx.ru/en/documents/pdf-merge/'],
  ['portal', 'documents', 'https://tools.goldlexx.ru/en/photo/', 'https://docs.goldlexx.ru/en/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', 'https://docs.goldlexx.ru/en/documents/pdf-merge/'],
  ['photo', 'documents', '/image-tools/en/', 'https://docs.goldlexx.ru/en/', '/image-tools/en/photo-to-pdf/', 'https://docs.goldlexx.ru/en/documents/pdf-merge/'],
  ['documents', 'photo', 'https://photo.goldlexx.ru/en/', '/image-tools/en/', 'https://photo.goldlexx.ru/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
  ['documents', '', 'https://tools.goldlexx.ru/en/photo/', '/image-tools/en/', 'https://tools.goldlexx.ru/en/photo-to-pdf/', '/image-tools/en/documents/pdf-merge/'],
];

for (const [mode, ready, ...expected] of routeCases) {
  const actual = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { directionHomeHref } from './src/directions.ts';
    import { searchTools } from './src/ui/tool-search.ts';
    const base = '/image-tools/';
    const items = searchTools('en', base, '', 'documents');
    const photo = items.filter(item => item.id === 'photo-to-pdf');
    const merge = items.find(item => item.id === 'pdf-merge');
    console.log(JSON.stringify([
      ...['images', 'documents'].map(id => directionHomeHref(id, base, 'en')),
      photo[0].href, merge.href, photo.length, photo[0].direction, merge.direction
    ]));
  `], { encoding: 'utf8', env: { ...process.env, IMAGE_TOOLS_DIRECTION: mode, IMAGE_TOOLS_READY_DIRECTIONS: ready } }));
  assert.deepEqual(actual, [...expected, 1, 'images', 'documents'], `${mode} (ready: ${ready})`);
}

console.log('D7.7 routing, readiness and search ownership passed');

for (const mode of ['combined', 'portal', 'photo', 'documents']) {
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { renderHeader, renderFooter } from './src/ui/shell.ts';
    import { renderPortal } from './src/portal-content.ts';
    import { catalogContent, renderDocumentHtml } from './src/documents/catalog.ts';
    import { searchTools } from './src/ui/tool-search.ts';
    const mode = process.env.IMAGE_TOOLS_DIRECTION;
    const base = '/';
    const portal = 'https://tools.goldlexx.ru';
    const photo = 'https://photo.goldlexx.ru';
    const docs = 'https://docs.goldlexx.ru';
    const headerDirection = mode === 'photo' ? 'images' : mode === 'documents' ? 'documents' : 'portal';
    for (const [lang, path] of [['ru', '/'], ['en', '/en/']]) {
      const photoHome = (mode === 'photo' ? '' : photo) + path;
      const docsHome = (mode === 'documents' ? '' : docs) + path;
      const header = renderHeader(lang, base, headerDirection);
      for (const [id, href] of [['images', photoHome], ['documents', docsHome]]) {
        assert.ok(header.includes('id="section-' + id + '" href="' + href + '"'), mode + ' header ' + lang + ' ' + id);
        assert.ok(header.includes('id="mobile-section-' + id + '" href="' + href + '"'), mode + ' mobile ' + lang + ' ' + id);
        assert.ok(renderFooter(lang, base, true).includes('class="footer-link" href="' + href + '"'), mode + ' footer ' + lang + ' ' + id);
      }
      const portalHome = (headerDirection === 'portal' ? '' : portal) + path;
      assert.ok(header.includes('href="' + portalHome + '" class="brand"'), mode + ' portal home ' + lang);
      const photoToPdf = (mode === 'photo' ? '' : photo) + path + 'photo-to-pdf/';
      const merge = (mode === 'documents' ? '' : docs) + path + 'documents/pdf-merge/';
      const results = searchTools(lang, base, '');
      assert.equal(results.find(item => item.id === 'photo-to-pdf').href, photoToPdf);
      assert.equal(results.find(item => item.id === 'pdf-merge').href, merge);
      if (headerDirection === 'portal') {
        const html = renderPortal(readFileSync('portal.html', 'utf8'), lang, base, portal);
        assert.ok(html.includes('class="direction-card" data-palette="blue" href="' + photoHome + '"'));
        assert.ok(html.includes('class="direction-card" data-palette="violet" href="' + docsHome + '"'));
        assert.ok(html.includes('rel="canonical" href="' + portal + path + '"'));
      }
      if (mode === 'documents') {
        assert.ok(catalogContent(lang, base).includes('href="' + photoToPdf + '"'));
        const html = renderDocumentHtml(readFileSync('documents.html', 'utf8'), lang, base, docs, 'pdf-merge');
        assert.ok(html.includes('class="u-related__link" href="' + photoToPdf + '"'));
        assert.ok(html.includes('href="/documents/pdf-merge/" data-lang-switch="ru"'));
        assert.ok(html.includes('href="/en/documents/pdf-merge/" data-lang-switch="en"'));
      }
    }
  `], { stdio: 'inherit', env: { ...process.env, IMAGE_TOOLS_DIRECTION: mode, IMAGE_TOOLS_READY_DIRECTIONS: 'photo,documents' } });
}

console.log('D7.8.3 cross-domain navigation and tool links passed in RU/EN');

if (process.argv.includes('--artifacts')) {
  const ready = (process.env.IMAGE_TOOLS_READY_DIRECTIONS ?? '').split(',').map(mode => mode.trim());
  const photoOrigin = 'https://photo.goldlexx.ru';
  const docsOrigin = 'https://docs.goldlexx.ru';
  const portalOrigin = 'https://tools.goldlexx.ru';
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
        assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${mode} single h1: ${path}`);
        for (const prop of ['og:type', 'og:site_name', 'og:locale', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt']) {
          assert.ok(html.includes(`property="${prop}"`), `${mode} ${prop}: ${path}`);
        }
        for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) {
          assert.ok(html.includes(`name="${name}"`), `${mode} ${name}: ${path}`);
        }
        const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        assert.ok(ldMatch, `${mode} JSON-LD: ${path}`);
        const ld = JSON.parse(ldMatch[1]);
        const types = (Array.isArray(ld) ? ld : [ld]).map(entry => entry['@type']);
        if (mode === 'portal') assert.deepEqual(types, ['WebSite', 'FAQPage'], `${mode} schema types: ${path}`);
        if (mode === 'documents') {
          assert.ok(types.includes('WebApplication') && types.includes('FAQPage'), `${mode} schema types: ${path}`);
          assert.ok(!html.includes('Загрузка рабочей области') && !html.includes('Loading workspace'), `${mode} no static loading placeholder: ${path}`);
        }
      }
    }
    const notFound = await read('404.html');
    assert.match(notFound, /name="viewport"/, `${mode} 404 viewport`);
    assert.match(notFound, /name="robots"\s+content="noindex,nofollow"/, `${mode} 404 robots`);
    assert.match(notFound, /<link rel="stylesheet"/, `${mode} 404 stylesheet`);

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
      assert.ok((await read('index.html')).includes(`href="${ready.includes('photo') ? photoOrigin : portalOrigin}/photo-to-pdf/"`));
      assert.match(await read('documents/pdf-merge/index.html'), /class="btn btn--ghost btn--sm" href="\/"/);
    }
    if (mode === 'portal' || mode === 'combined') {
      for (const prefix of ['', 'en/']) {
        const html = await read(prefix + 'index.html');
        const fallback = mode === 'portal' ? portalOrigin : '';
        const photo = ready.includes('photo') ? photoOrigin + '/' + prefix : fallback + '/' + prefix + 'photo/';
        const docs = ready.includes('documents') ? docsOrigin + '/' + prefix : fallback + '/' + prefix + 'documents/';
        assert.ok(html.includes(`class="direction-card" data-palette="blue" href="${photo}"`), mode + ' PHOTO card');
        assert.ok(html.includes(`class="direction-card" data-palette="violet" href="${docs}"`), mode + ' DOCUMENTS card');
      }
    }
    const sw = await read('sw.js');
    const routes = JSON.parse(sw.match(/^const shellPrecache = (.*);$/m)[1]).filter(path => path.endsWith('/'));
    const photoChunks = JSON.parse(sw.match(/^const photoPrecache = (.*);$/m)[1]);
    const pdf = JSON.parse(sw.match(/^const pdfLazy = (.*);$/m)[1]);
    const expectedSwRoutes = mode === 'combined' ? ['/', '/en/'] : paths;
    assert.deepEqual(routes.sort(), [...expectedSwRoutes].sort(), `${mode} SW routes`);
    if (mode === 'combined') {
      assert.equal(photoChunks.length, 0, 'combined SW omits legacy photo codecs');
      assert.ok(!routes.includes('/photo/') && !routes.includes('/documents/'), 'combined SW omits legacy direction routes');
    }
    assert.equal(pdf.length > 0, mode === 'documents', `${mode} SW PDF pack`);
    assert.match(await read('THIRD-PARTY-NOTICES.txt'), /SOURCE DOWNLOADS/);
    const sizes = await Promise.all(files.map(file => stat(file)));
    const bytes = sizes.reduce((sum, file) => sum + file.size, 0);
    console.log(`PASS ${mode}: ${bytes} bytes (${(bytes / 1048576).toFixed(2)} MiB)`);
  }
}
