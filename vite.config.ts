import { defineConfig } from 'vite';
import { base } from './scripts/base.mjs';

export default defineConfig({
  base,
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/avif'] },
  css: { postcss: { plugins: [] } },
});
