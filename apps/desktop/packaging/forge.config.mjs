import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));

/** 从根清单出发递归收集生产依赖名；未安装的项直接跳过，不猜测版本范围。 */
function collectProductionModules() {
  const modules = new Set();
  const pending = Object.keys(JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).dependencies ?? {});
  while (pending.length > 0) {
    const name = pending.pop();
    if (typeof name !== 'string' || modules.has(name)) continue;
    const manifest = join(projectRoot, 'node_modules', name, 'package.json');
    if (!existsSync(manifest)) continue;
    modules.add(name);
    const item = JSON.parse(readFileSync(manifest, 'utf8'));
    pending.push(...Object.keys(item.dependencies ?? {}), ...Object.keys(item.optionalDependencies ?? {}));
  }
  return modules;
}

const productionModules = collectProductionModules();

/** 判断路径是否属于随包保留的桌面图标资产或其父级遍历目录。 */
function isIconAssetPath(file) {
  return '/apps/desktop/packaging/icons'.startsWith(file) || file.startsWith('/apps/desktop/packaging/icons/');
}

/**
 * 判定一个项目相对路径是否进入安装包。
 * Vite 插件默认只保留 /.vite，会把 node_modules 一起排除，导致包内业务进程
 * 无法加载 better-sqlite3 原生绑定。这里只放行清单、Vite 产物和上面按清单图
 * 算出的生产依赖，开发依赖、作用域空目录和 node_modules 生成内容都不进包。
 */
function keepInPackage(file) {
  if (file === '/package.json') return true;
  if (file.startsWith('/.vite') || isIconAssetPath(file)) return true;
  if (file === '/node_modules') return true;
  if (!file.startsWith('/node_modules/') || file.startsWith('/node_modules/.')) return false;
  const parts = file.split('/').filter(Boolean);
  const scope = parts[1];
  if (scope === undefined) return true;
  return productionModules.has(scope.startsWith('@') ? `${scope}/${parts[2] ?? ''}` : scope);
}

/** 打包器逐项询问是否忽略一个项目相对路径；空路径代表项目根，必须放行才能继续遍历。 */
function ignorePath(file) {
  if (!file) return false;
  return !keepInPackage(file);
}

export default {
  packagerConfig: {
    // 离线打包：设置 C02_ELECTRON_ZIP 指向本地 electron zip 时不再联网下载。
    ...(process.env.C02_ELECTRON_ZIP ? { electronZipDir: process.env.C02_ELECTRON_ZIP } : {}),
    asar: true,
    icon: 'apps/desktop/packaging/icons/app',
    executableName: 'MyProjectToolC01Internal',
    appBundleId: 'com.myprojecttool.c01.internal',
    ignore: ignorePath,
    // 关闭打包器自带的生产依赖裁剪，只由上面的清单图过滤决定包内模块；
    // 该裁剪会漏掉 react-dom 的运行期依赖 scheduler，两套规则并存会让包内容不可预期。
    prune: false,
    extraResource: [
      // 已认可草案 UI：随包放到 resources/c02，窗口按 app.isPackaged 选择路径加载。
      'apps/desktop/renderer/c02',
      // 主进程答复窗口页面：随包放到 resources/answer，只由主进程窗口加载。
      'apps/desktop/renderer/answer',
      'docs/work-items/2026/C01/delivery/S01/THIRD_PARTY_NOTICES.json',
      'docs/work-items/2026/C01/delivery/S01/license-declarations.json',
      'docs/work-items/2026/C01/delivery/S01/license-standard-texts.json',
      // Windows 侧配置保护助手；Linux 走 AES 密钥文件，不需要该脚本。
      ...(process.platform === 'win32' ? ['packages/collectors/windows/protect.ps1'] : [])
    ]
  },
  // 使用已锁定的 Node-API 预构建物；S02 必须在实际 utilityProcess 验证，不能以跳过重编译代替兼容结论。
  rebuildConfig: { onlyModules: [] },
  /** Windows 用 Squirrel；Linux 产出 deb 与 zip 两种形态（LNX-P1）。 */
  makers: process.platform === 'win32'
    ? [{ name: '@electron-forge/maker-squirrel', config: {
      name: 'MyProjectToolC01Internal', authors: 'myprojecttool contributors',
      description: 'C01 内部验证：安装壳与本机数据库，不是完整软件'
    } }]
    : [
      { name: '@electron-forge/maker-deb', config: { options: {
        name: 'myprojecttool-c01-internal',
        productName: 'MyProjectTool C01 内部验证',
        genericName: 'MyProjectTool C01 Internal Verification',
        description: 'C01 内部验证：安装壳与本机数据库，不是完整软件',
        categories: ['Utility'],
        bin: 'MyProjectToolC01Internal',
        maintainer: 'myprojecttool contributors'
      } } },
      { name: '@electron-forge/maker-zip', platforms: ['linux'] }
    ],
  plugins: [
    { name: '@electron-forge/plugin-vite', config: {
      concurrent: false,
      build: [
        { entry: 'apps/desktop/main/bootstrap.ts', config: 'apps/desktop/packaging/vite.runtime.config.mjs', target: 'main' },
        { entry: 'apps/desktop/preload/bridge.ts', config: 'apps/desktop/packaging/vite.runtime.config.mjs', target: 'preload' },
        // 主进程答复窗口的受控预加载：独立入口，只暴露答复窗口需要的四个方法。
        { entry: 'apps/desktop/preload/answer.ts', config: 'apps/desktop/packaging/vite.runtime.config.mjs', target: 'preload' },
        { entry: 'packages/service/runtime/entry.ts', config: 'apps/desktop/packaging/vite.runtime.config.mjs', target: 'main' }
      ],
      renderer: [{ name: 'diagnostic', config: 'apps/desktop/packaging/vite.diagnostic.config.mjs' }]
    } },
    { name: '@electron-forge/plugin-auto-unpack-natives', config: {} }
  ]
};
