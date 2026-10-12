import { defineConfig } from 'vite';
import { execFileSync } from 'node:child_process';

/** 读取构建时的真实提交与工作区状态；取不到时按未取得记录并保守标为可能有改动。 */
function buildIdentity() {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain=v1'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
    if (!commit) return { commit: '未取得', dirty: true };
    return { commit, dirty };
  } catch {
    return { commit: '未取得', dirty: true };
  }
}

const identity = buildIdentity();

export default defineConfig({
  define: { __BUILD_COMMIT__: JSON.stringify(identity.commit), __BUILD_DIRTY__: JSON.stringify(identity.dirty) },
  build: {
    minify: false,
    sourcemap: true,
    rollupOptions: { external: ['better-sqlite3'] }
  }
});
