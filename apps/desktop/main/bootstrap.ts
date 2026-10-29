import { existsSync, writeFileSync } from 'node:fs';
import { app, Menu, nativeImage, Tray } from 'electron';
import { isAbsolute, join } from 'node:path';
import { ServiceClient } from './service-client.js';
import { installAnswerSurface } from './answer/surface.js';
import { createWindow, showWindow, installBridge, allowWindowExit } from './window.js';
import { handleInstallerEvents } from './squirrel.js';
import { prepareDataDirectory } from '../../../packages/service/storage/directory.js';
import { verifyInstalled } from './verification/installed.js';
import { prepareSession, sessionRequest, writePrepFailure } from './verification/session.js';

let service: ServiceClient | undefined;
let tray: Tray | undefined;
let quitRequested = false;

/** 正常保存并退出自己的子进程与窗口；不关闭 dsh，不删除数据。 */
async function quit(): Promise<void> {
  if (quitRequested) return;
  quitRequested = true;
  allowWindowExit();
  await service?.stop();
  tray?.destroy();
  app.quit();
}

/** 定位随包交付的固定保护助手；打包后位于 resources 根，开发时位于仓库内。 */
function helperScriptPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'protect.ps1')
    : join(app.getAppPath(), 'packages', 'collectors', 'windows', 'protect.ps1');
}

/** 托盘图标：优先取可执行文件图标；Linux 无文件图标时退回内嵌小图，避免空图标导致托盘创建失败。 */
const embeddedTrayIcon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGPQz3/wnxLMMGrAqAGjBgwXAwDHRH0fujp4ZwAAAABJRU5ErkJggg==';

/** 取托盘图标：Windows 用可执行文件图标；Linux 不支持该接口会抛错，统一回退到内嵌图标。 */
async function trayImage(): Promise<ReturnType<typeof nativeImage.createFromDataURL>> {
  if (process.platform === 'win32') {
    try {
      const fileIcon = await app.getFileIcon(process.execPath, { size: 'small' });
      if (!fileIcon.isEmpty()) return fileIcon;
    } catch { /* 取图标失败时回退内嵌图标 */ }
  }
  return nativeImage.createFromDataURL(embeddedTrayIcon);
}

/** 在实际 Electron 就绪后建立包内服务、托盘与沙箱诊断窗口。 */
/** 建立托盘并写入诊断标记；失败只影响提示，不影响采集。 */
async function createTray(): Promise<Tray> {
  const created = new Tray(await trayImage());
  created.setToolTip('MyProjectTool C01 内部验证：关窗后后台仍运行');
  created.setContextMenu(Menu.buildFromTemplate([
    { label: '打开内部诊断', click: showWindow },
    { label: '彻底退出本软件', click: /** 只退出本应用，并完成业务进程收尾。 */ () => { void quit(); } }
  ]));
  markTrayCreated();
  created.on('double-click', showWindow);
  return created;
}

/** 写托盘创建标记；仅用于诊断，写入失败不抛出。 */
function markTrayCreated(): void {
  try {
    writeFileSync(join(app.getPath('temp'), 'c01-tray-created.txt'), 'tray-created', 'utf8');
  } catch { /* 诊断写入失败不影响托盘 */ }
}

/** 会话参数流程：开窗准备后按来源模式退出，其余情况按自检结果决定是否驻留。 */
async function runSessionFlow(client: ServiceClient, verified: boolean, reportPath: string | null): Promise<void> {
  const session = sessionRequest(process.argv);
  if (session !== null) {
    try {
      await prepareSession(client, session);
    } catch (error) {
      writePrepFailure(error instanceof Error ? error.message : "SESSION_PREP_FAILED");
    }
    // 开窗模式必须保持运行：接收入口在业务进程内，退出应用会让插件无法送达候选。
    if (session.kind === "source") await quit();
    return;
  }
  const keepAlive = process.argv.includes('--c01-keep-alive');
  // 普通启动保持窗口常驻；只有显式规模验证/自检模式才自动退出。
  if (!keepAlive && reportPath !== null) await quit();
}

/** 在实际 Electron 就绪后建立包内服务、托盘与沙箱诊断窗口。 */
async function ready(): Promise<void> {
  if (process.platform === 'win32') app.setAppUserModelId('com.myprojecttool.c01.internal');
  service = new ServiceClient(join(app.getPath('userData'), 'C01 数据验证'), helperScriptPath(), scaleArgs());
  installBridge(service);
  installAnswerSurface(service);
  tray = await createTray();
  const window = createWindow();
  const verified = await verifyInstalled(window, service);
  const reportPath = scaleReportPath();
  if (reportPath !== null) await waitForReport(reportPath, 30 * 60 * 1000);
  await runSessionFlow(service, verified, reportPath);
}
/** 规模验证报告路径；只有带 --c01-scale=绝对路径 时才返回，便于在已安装产物上实测。 */
function scaleReportPath(): string | null {
  const prefix = "--c01-scale=";
  const found = process.argv.find(/** 只认单一固定前缀的参数，不接受其他形式。 */ (item) => item.startsWith(prefix));
  return found === undefined ? null : found.slice(prefix.length);
}

/** 交给业务进程的附加参数；没有规模验证请求时为空。 */
function scaleArgs(): string[] {
  const path = scaleReportPath();
  return path === null ? [] : [path];
}

/** 等待报告文件出现；超时即放弃等待，不无限挂起，也不强杀其他进程。 */
async function waitForReport(path: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path)) return;
    await new Promise(/** 短暂等待后重试，避免空转。 */ (resolve) => setTimeout(resolve, 500));
  }
}

/** 数据目录：默认正式目录；只有显式给出绝对路径 C02_USER_DATA_DIR 时才改到隔离目录，供真实窗口回归用。 */
function userDataProfile(): string {
  const override = process.env.C02_USER_DATA_DIR;
  if (override !== undefined && override.length > 0 && isAbsolute(override)) return override;
  return join(app.getPath('appData'), 'myprojecttool C01 内部验证');
}

/** 限定当前用户单实例及本应用数据目录；特殊安装事件不运行数据库或诊断。 */
function start(): void {
  if (handleInstallerEvents()) return;
  app.setName('MyProjectTool C01 内部验证');
  const profile = userDataProfile();
  prepareDataDirectory(profile);
  app.setPath('userData', profile);
  if (!app.requestSingleInstanceLock()) {
    try { writeFileSync(join(app.getPath('temp'), 'c01-lock-miss.txt'), process.argv.join(' '), 'utf8'); } catch { /* 诊断写入失败不阻断退出 */ }
    app.quit();
    return;
  }
  app.on('second-instance', showWindow);
  app.on('before-quit', /** 退出先收尾，仅对自己的后台进程生效。 */ (event) => {
    if (quitRequested) return;
    event.preventDefault();
    void quit();
  });
  app.whenReady().then(ready).catch(/** 初始化失败正常退出；把错误写入临时文件便于 Linux 侧定位，不展示给用户。 */ (error) => {
    try { writeFileSync(join(app.getPath('temp'), 'c01-ready-error.txt'), String((error as Error)?.stack ?? error), 'utf8'); } catch { /* 诊断写入失败不阻断退出 */ }
    void quit();
  });
}

start();
