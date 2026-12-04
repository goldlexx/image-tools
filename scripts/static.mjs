import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tools, toolPath } from '../src/tools.ts';
import { base } from './base.mjs';

const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const toolShell = html.replace('<section id="view-home" ', '<section id="view-home" hidden ');
const precache = new Map([[base, 'index.html']]);

for (const tool of tools) {
  const path = base.slice(0, -1) + toolPath(tool.id);
  const directory = new URL(tool.id + '/', dist);
  await mkdir(directory, { recursive: true });
  const title = (tool.heading ?? tool.title).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  await writeFile(new URL('index.html', directory), toolShell.replace('<title>IMAGE TOOLS</title>', `<title>${title} · IMAGE TOOLS</title>`));
  precache.set(path, tool.id + '/index.html');
}
await writeFile(new URL('404.html', dist), html.replace('<title>IMAGE TOOLS</title>', '<title>Страница не найдена · IMAGE TOOLS</title>'));
for (const folder of ['assets', 'fonts']) {
  for (const name of (await readdir(new URL(folder + '/', dist))).sort()) {
    if (!/\.(css|js|wasm|woff2)$/.test(name)) continue;
    const path = folder + '/' + name;
    precache.set(base + path, path);
  }
}

const worker = await readFile(new URL('./sw.template.js', import.meta.url), 'utf8');
const hash = createHash('sha256').update(worker);
for (const [url, file] of precache) hash.update(url).update(await readFile(new URL(file, dist)));
await writeFile(new URL('sw.js', dist),
  `const version = "${hash.digest('hex').slice(0, 16)}";\nconst precache = ${JSON.stringify([...precache.keys()])};\n${worker}`);
