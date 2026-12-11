import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { base, direction } from './base.mjs';
import { sha256 } from './pdf-assets.mjs';

export const staticOrigin = 'https://static.goldlexx.ru';

export async function buildPortalStatic(dist, manifest) {
  const configuredOrigin = process.env.IMAGE_TOOLS_PORTAL_STATIC_ORIGIN;
  if (!configuredOrigin) return;
  if (direction !== 'portal') throw new Error('Static hosting requires a standalone PORTAL build');
  if (configuredOrigin !== staticOrigin && !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(configuredOrigin)) {
    throw new Error('PORTAL static origin must be the release host or a local test origin');
  }

  const entry = manifest['portal.html'];
  if (!entry?.isEntry || Object.keys(manifest).length !== 1 || entry.css?.length !== 1 ||
    entry.imports?.length || entry.dynamicImports?.length || entry.assets?.length) {
    throw new Error('PORTAL static publication requires one self-contained module and one stylesheet');
  }

  const output = new URL('../dist-portal-static/', dist);
  const urls = new Map();
  const hashes = new Map();
  const files = {};
  const aliases = {};
  async function stage(file, bytes, destination = file) {
    const digest = sha256(bytes);
    const path = `portal/${destination.replace(/(\.[^.]+)$/, `.${digest}$1`)}`;
    const target = new URL(path, output);
    await mkdir(new URL('./', target), { recursive: true });
    await writeFile(target, bytes);
    files[path] = digest;
    urls.set(file, configuredOrigin + '/' + path);
    hashes.set(file, digest);
  }

  await stage(entry.file, await readFile(new URL(entry.file, dist)));
  const fonts = (await readdir(new URL('fonts/', dist))).sort();
  for (const name of fonts) {
    if (name.endsWith('.woff2') || name === 'manrope-LICENSE.txt') {
      await stage('fonts/' + name, await readFile(new URL('fonts/' + name, dist)));
    }
  }

  const [cssFile] = entry.css;
  let css = await readFile(new URL(cssFile, dist), 'utf8');
  for (const file of urls.keys()) {
    if (!file.endsWith('.woff2')) continue;
    const oldUrl = base + file;
    if (!css.includes(oldUrl)) throw new Error('PORTAL stylesheet does not reference ' + oldUrl);
    css = css.replaceAll(oldUrl, '../fonts/' + basename(urls.get(file)));
  }
  await stage(cssFile, Buffer.from(css));
  const notice = 'THIRD-PARTY-NOTICES.txt';
  await stage(notice, await readFile(new URL(notice, dist)), 'legal/' + notice);
  aliases[base + notice] = [urls.get(notice), 'text/plain; charset=utf-8'];

  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

  // Keep legal documents at their existing addresses for direct requests.
  urls.delete('fonts/manrope-LICENSE.txt');
  for (const file of urls.keys()) {
    if (!file.endsWith('.txt')) await unlink(new URL(file, dist));
  }

  const csp = [
    "default-src 'none'", `script-src ${configuredOrigin}`, `style-src ${configuredOrigin}`,
    `font-src ${configuredOrigin}`, "img-src 'self' data:", "worker-src 'self'",
    "base-uri 'none'", "form-action 'none'",
  ].join('; ');
  return {
    urls,
    hashes,
    aliases,
    async stageShell() {
      // These are exact snapshots, served as HTML only by the PORTAL Service Worker.
      for (const [lang, path] of [['ru', ''], ['en', 'en/']]) {
        const page = path + 'index.html';
        await stage(page, await readFile(new URL(page, dist)), `shell/${lang}.txt`);
        aliases[base + path] = [urls.get(page), 'text/html; charset=utf-8'];
      }
      const favicon = 'favicon.svg';
      await stage(favicon, await readFile(new URL(favicon, dist)), 'shell/' + favicon);
      aliases[base + favicon] = [urls.get(favicon), 'image/svg+xml'];
      await mkdir(new URL('portal/releases/', output), { recursive: true });
      await writeFile(new URL(`portal/releases/${sha}.json`, output), JSON.stringify({ sha, files }, null, 2) + '\n');
    },
    rewriteHtml(html, includeModule = true) {
      const assets = [[cssFile, 'href']];
      if (includeModule) assets.push([entry.file, 'src']);
      for (const [file, attribute] of assets) {
        const oldAttribute = `${attribute}="${base + file}"`;
        if (!html.includes(oldAttribute)) throw new Error('Missing PORTAL asset: ' + file);
        const sri = Buffer.from(hashes.get(file), 'hex').toString('base64');
        html = html.replace(oldAttribute, `${attribute}="${urls.get(file)}" crossorigin="anonymous" integrity="sha256-${sri}"`);
      }
      return html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}">\n  <meta name="goldlexx-release" content="${sha}">`);
    },
  };
}
