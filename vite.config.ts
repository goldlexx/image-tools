import { defineConfig } from 'vite';
import { base } from './scripts/base.mjs';

export default defineConfig({
  base,
  css: { postcss: { plugins: [] } },
});
