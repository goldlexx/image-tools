import { renderPortal } from './src/portal-content.ts';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import { base, includeDocuments, includePhotos, includePortal, outDir, direction, readyDirections, siteOrigin } from './scripts/base.mjs';
import { activeDocumentTools, documentToolPath, isActiveDocumentId } from './src/documents/registry.ts';
import { renderDocumentHtml } from './src/documents/catalog.ts';
import { directionPath } from './src/directions.ts';

export default defineConfig({
  base,
  define: {
    __GOLDLEXX_BUILD__: JSON.stringify(direction),
    __GOLDLEXX_READY_DIRECTIONS__: JSON.stringify(readyDirections),
    __GOLDLEXX_SITE_ORIGIN__: JSON.stringify(siteOrigin),
  },
  build: { outDir, manifest: true, rollupOptions: { input: {
    ...(includePortal ? { portal: resolve(import.meta.dirname, 'portal.html') } : {}),
    ...(includePhotos ? { index: resolve(import.meta.dirname, 'index.html') } : {}),
    ...(includeDocuments ? { documents: resolve(import.meta.dirname, 'documents.html') } : {}),
  } } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/avif'] },
  css: { postcss: { plugins: [] } },
  plugins: [{
    name: 'documents-catalog-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        const lang=path.startsWith(base+'en/')?'en':'ru';
        const prefix=base.slice(0,-1);
        if(includePortal && (path===base || path===base+'en/')) {
          try {
            const template=await readFile(resolve(import.meta.dirname,'portal.html'),'utf8');
            const html=renderPortal(template,lang,base,'http://'+(req.headers.host??'localhost'));
            res.setHeader('Content-Type','text/html; charset=utf-8');
            res.end(await server.transformIndexHtml(path,html));
          } catch(error) { next(error); }
          return;
        }
        if(!includeDocuments)return next();
        const tool=activeDocumentTools.find(t=>path===prefix+documentToolPath(t.id,lang))?.id;
        if(path!==prefix+directionPath('documents',lang)&&(!tool||!isActiveDocumentId(tool)))return next();
        try {
          const template = await readFile(resolve(import.meta.dirname, 'documents.html'), 'utf8');
          const html = renderDocumentHtml(template, lang, base, 'http://' + (req.headers.host ?? 'localhost'),tool&&isActiveDocumentId(tool)?tool:undefined);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(await server.transformIndexHtml(path, html));
        } catch (error) { next(error); }
      });
    },
  }],
});
