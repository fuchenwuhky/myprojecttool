import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/**
 * 桌面正式渲染层构建配置。
 * 输入为 apps/desktop/renderer/index.html，打包后输出至 .vite/renderer/product。
 */
export default defineConfig({
  base: './',
  build: {
    minify: false,
    rollupOptions: { input: resolve('apps/desktop/renderer/index.html') }
  }
});
