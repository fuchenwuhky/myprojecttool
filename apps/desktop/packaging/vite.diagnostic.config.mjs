import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    minify: false,
    rollupOptions: { input: resolve('apps/desktop/diagnostic/index.html') }
  }
});
