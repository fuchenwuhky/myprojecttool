import { readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const groups = {
  unit: ['tests/quality/harness.test.mjs', 'tests/contracts/harness.test.mjs'],
  integration: ['build/tests/tests/service', 'build/tests/tests/collector'],
  installed: ['build/tests/tests/installed'],
  performance: ['build/tests/tests/performance']
};

/** 收集已编译测试文件或可信测试入口；不存在的后续步骤不能当作零测试通过。 */
function findTests(location, files) {
  if (!existsSync(location)) return;
  if (location.endsWith('.test.mjs')) {
    files.push(location);
    return;
  }
  for (const entry of readdirSync(location, { withFileTypes: true })) {
    const path = join(location, entry.name);
    if (entry.isDirectory()) findTests(path, files);
    else if (/\.test\.(js|mjs)$/.test(entry.name)) files.push(path);
  }
}

/** 启动 Node 自带测试运行器并保留退出码；未知分组、缺少编译产物和空组均失败。 */
function main() {
  const group = process.argv[2];
  const locations = groups[group];
  if (!locations || process.argv.length !== 3) {
    process.stderr.write('TEST_GROUP_INVALID\n');
    process.exitCode = 1;
    return;
  }
  const files = [];
  for (const location of locations) findTests(resolve(root, location), files);
  if (!files.length) {
    process.stderr.write('TEST_GROUP_NOT_READY: 当前步骤尚未提供本组真实测试，不计为通过。\n');
    process.exitCode = 1;
    return;
  }
  // 只读测试完成后强制退出：插件测试会留下未关闭的真实句柄，不能让套件因此不返回；
  // 这不跳过任何测试，单个测试的失败仍由退出码表达。
  const result = spawnSync(process.execPath, ['--test', '--test-force-exit', ...files], { cwd: root, stdio: 'inherit', windowsHide: true });
  process.exitCode = result.status ?? 1;
}

main();
