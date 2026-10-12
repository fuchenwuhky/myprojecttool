import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { routeRequest, type CallerEvidence } from './bridge/router.js';
import type { ServiceClient } from './service-client.js';

let window: BrowserWindow | undefined;
let exiting = false;
// Forge Vite 插件以项目根为渲染根，诊断页产物保留其相对路径，故位于 renderer/diagnostic 之下。
const page = join(__dirname, '../renderer/diagnostic/apps/desktop/diagnostic/index.html');

/** 按真实窗口、主框架与包内 URL 生成来源证据；页面自报的身份字段不参与判定。 */
function callerEvidence(event: IpcMainInvokeEvent): CallerEvidence {
  const target = window;
  const frame = event.senderFrame;
  if (!target || target.isDestroyed() || frame === null) {
    return { sameWebContents: false, mainFrame: false, packagedUrl: false };
  }
  return { sameWebContents: event.sender === target.webContents, mainFrame: frame === target.webContents.mainFrame,
    packagedUrl: frame.url === pathToFileURL(page).href };
}

/** 创建只加载包内诊断资源的沙箱窗口，拒绝外部导航、新窗口和网页权限。 */
export function createWindow(): BrowserWindow {
  window = new BrowserWindow({ width: 980, height: 620, title: 'MyProjectTool C01 内部诊断',
    webPreferences: { preload: join(__dirname, 'bridge.cjs'), nodeIntegration: false,
      contextIsolation: true, sandbox: true } });
  window.webContents.on('will-navigate', /** 诊断窗口不跟随任何内容发起的导航。 */ (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(/** 包内诊断没有另开网页或窗口的权限。 */ () => ({ action: 'deny' }));
  window.webContents.session.setPermissionRequestHandler(/** 诊断入口不申请摄像、定位等额外权限。 */ (_contents, _permission, callback) => callback(false));
  window.on('close', /** 普通关窗进入托盘，自身退出时才真正关闭。 */ (event) => {
    if (exiting) return;
    event.preventDefault();
    window?.hide();
  });
  void window.loadFile(page);
  return window;
}

/** 只恢复本应用窗口，不启动或关闭其他开发工具。 */
export function showWindow(): void {
  if (!window || window.isDestroyed()) createWindow();
  window?.show();
  window?.focus();
}

/** 在彻底退出自身前允许窗口正常关闭，解除仅用于托盘的阻止。 */
export function allowWindowExit(): void {
  exiting = true;
}

/** 只登记受限调用入口；任意方法、其他框架或伪造信封都由路由统一拒绝。 */
export function installBridge(service: ServiceClient): void {
  ipcMain.handle('myprojecttool:request', /** 生成真实来源证据后转交受限路由，不直接执行页面请求。 */ (event, request: unknown) =>
    routeRequest(callerEvidence(event), request, service));
}
