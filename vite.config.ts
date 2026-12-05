import { defineConfig } from 'vite';
import { base } from './scripts/base.mjs';

export default defineConfig({
  base,
  worker: { format: 'es' },
  css: { postcss: { plugins: [] } },
});
