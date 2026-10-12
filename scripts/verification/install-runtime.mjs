import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, copyFileSync, constants } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
const approvedInstallers = ['electron/install.js'];

/** 执行已核对版本的 Electron 安装助手；不运行任意脚本，不自动安装系统编译链。 */
function runInstaller(path) {
  const target = join(root, 'node_modules', path);
  if (!approvedInstallers.includes(path) || !existsSync(target)) throw new Error('INSTALLER_NOT_AVAILABLE');
  const result = spawnSync(process.execPath, [target], { cwd: root, encoding: 'utf8', windowsHide: true,
    timeout: 180000, maxBuffer: 1024 * 1024,
    env: { ...process.env, ELECTRON_MIRROR: 'https://github.com/electron/electron/releases/download/' } });
  if (result.status !== 0) throw new Error('RUNTIME_DOWNLOAD_OR_INSTALL_FAILED');
}

/** 根据已确认 x64 平台准备包内 7-Zip 资源；仅复制生成依赖内固定文件，不修改第三方源码。 */
function prepareWindowsInstaller() {
  const directory = join(root, 'node_modules/electron-winstaller/vendor');
  for (const extension of ['exe', 'dll']) {
    const source = join(directory, `7z-x64.${extension}`);
    const target = join(directory, `7z.${extension}`);
    if (existsSync(target)) {
      if (!readFileSync(source).equals(readFileSync(target))) throw new Error('INSTALLER_RESOURCE_CONFLICT');
    } else {
      copyFileSync(source, target, constants.COPYFILE_EXCL);
    }
  }
}

/** 核对直接依赖未离开锁定版本；只有 Windows x64 的本次开发基线能执行此准备。 */
function verifyBaseline() {
  if (process.platform !== 'win32' || process.arch !== 'x64' || process.version !== 'v24.14.0') throw new Error('DEVELOPMENT_RUNTIME_MISMATCH');
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const [name, expected] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
    const item = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));
    if (item.version !== expected) throw new Error('DEPENDENCY_VERSION_MISMATCH');
  }
}

/** 在开发 Node 中验证包内原生文件和一次内存事务；此结果不代替 Electron 安装产物验证。 */
function verifyNativePackage() {
  const Database = require('better-sqlite3');
  const database = new Database(':memory:');
  try {
    database.exec('CREATE TABLE probe(value TEXT NOT NULL)');
    const write = database.transaction(/** 写入一条无敏感探针，验证实际事务和预构建绑定。 */ () => {
      database.prepare('INSERT INTO probe VALUES (?)').run('C01_NON_SENSITIVE_PROBE');
    });
    write();
    const count = database.prepare('SELECT count(*) AS count FROM probe').get().count;
    if (count !== 1) throw new Error('NATIVE_TRANSACTION_FAILED');
    return database.prepare('SELECT sqlite_version() AS version').get().version;
  } finally {
    database.close();
  }
}

/** 准备既有官方预构建物和桌面运行时，报告安全指纹；失败不打印下载链接、环境或堆栈。 */
function main() {
  try {
    verifyBaseline();
    const sqlite = verifyNativePackage();
    for (const installer of approvedInstallers) runInstaller(installer);
    prepareWindowsInstaller();
    const binary = join(root, 'node_modules/electron/dist/electron.exe');
    if (!existsSync(binary)) throw new Error('ELECTRON_BINARY_NOT_AVAILABLE');
    const sha256 = createHash('sha256').update(readFileSync(binary)).digest('hex');
    process.stdout.write(`${JSON.stringify({ prepared: true, electron: '44.7.0', developmentNode: process.version, sqlite, electronExeSha256: sha256,
      scope: '仅开发依赖准备；包内业务进程与安装仍待 S02' })}\n`);
  } catch (error) {
    const known = new Set(['INSTALLER_NOT_AVAILABLE', 'RUNTIME_DOWNLOAD_OR_INSTALL_FAILED', 'DEVELOPMENT_RUNTIME_MISMATCH',
      'DEPENDENCY_VERSION_MISMATCH', 'NATIVE_TRANSACTION_FAILED', 'ELECTRON_BINARY_NOT_AVAILABLE', 'INSTALLER_RESOURCE_CONFLICT']);
    const category = known.has(error.message) ? error.message : 'NATIVE_RUNTIME_UNAVAILABLE';
    process.stderr.write(`${JSON.stringify({ prepared: false, category })}\n`);
    process.exitCode = 1;
  }
}

main();
