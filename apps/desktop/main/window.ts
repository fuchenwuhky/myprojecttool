import { app, BrowserWindow, ipcMain, Notification, type IpcMainInvokeEvent } from "electron";
import { join } from "node:path";
import { callerEvidenceFor } from "./bridge/caller-evidence.js";
import { chooseDirectory } from "./bridge/directory-grant.js";
import { isTrustedCaller, routeRequest, type CallerEvidence, type DirectoryChoice } from "./bridge/router.js";
import type { ServiceClient } from "./service-client.js";
import { isVerificationRun, verificationDirectory } from "./verification/evidence.js";

let window: BrowserWindow | undefined;
let exiting = false;
// 开发时直接加载仓库内的 C02 静态渲染层（与打包后 resources/c02 同一份文件）；包内路径不变。
const page = app.isPackaged
    ? join(process.resourcesPath, "c02", "index.html")
    : join(app.getAppPath(), "apps", "desktop", "renderer", "c02", "index.html");
const windowIcon = join(app.getAppPath(), "apps", "desktop", "packaging", "icons", "app.ico");

/** 主窗口当前实例；答复窗口等主进程模块按真实窗口核对来源时使用。 */
export function mainWindow(): BrowserWindow | undefined {
  return window;
}

/** 主窗口页面路径；答复窗口打开入口按此核对包内 URL。 */
export function mainPagePath(): string {
  return page;
}

/** 按真实窗口、主框架与包内 URL 生成来源证据；页面自报的身份字段不参与判定。 */
function callerEvidence(event: IpcMainInvokeEvent): CallerEvidence {
  return callerEvidenceFor(window, page, event);
}

/** 决定本次目录选择结果：固定验证模式用受控目录替代人工对话框，其他情况走真实选择器。 */
async function resolveChoice(parent: BrowserWindow | undefined, request: unknown): Promise<DirectoryChoice> {
  return chooseDirectory(parent, request, isVerificationRun() ? verificationDirectory() : undefined);
}

/** 创建只加载包内诊断资源的沙箱窗口，拒绝外部导航、新窗口和网页权限。 */
export function createWindow(): BrowserWindow {
  window = new BrowserWindow({ width: 1440, height: 900, minWidth: 1180, minHeight: 720, title: "MyProjectTool C02 开发过程面板",
    icon: windowIcon,
    webPreferences: { preload: join(__dirname, "bridge.cjs"), nodeIntegration: false,
      contextIsolation: true, sandbox: true } });
  ipcMain.handle("c02:notify", /** 渲染层请求桌面通知：只接受本窗口主框架、包内 URL 的可信调用，只取标题与正文。 */ (event, payload: { title?: unknown; body?: unknown }) => {
    if (!isTrustedCaller(callerEvidence(event))) return false;
    if (!Notification.isSupported()) return false;
    new Notification({ title: String(payload?.title ?? "C02 面板"), body: String(payload?.body ?? "") }).show();
    return true;
  });
  window.webContents.on("will-navigate", /** 诊断窗口不跟随任何内容发起的导航。 */ (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(/** 包内诊断没有另开网页或窗口的权限。 */ () => ({ action: "deny" }));
  window.webContents.session.setPermissionRequestHandler(/** 诊断入口不申请摄像、定位等额外权限。 */ (_contents, _permission, callback) => callback(false));
  window.on("close", /** 普通关窗进入托盘，自身退出时才真正关闭。 */ (event) => {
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

/** 只登记受限调用入口；每次调用按真实来源生成证据，必要时先走可信原生目录选择。 */
export function installBridge(service: ServiceClient): void {
  ipcMain.handle("myprojecttool:request", /** 生成真实来源证据与目录选择结果后转交受限路由。 */ async (event, request: unknown) => {
    const evidence = callerEvidence(event);
    const choice = isTrustedCaller(evidence)
      ? await resolveChoice(window, request)
      : { applicable: false, path: null };
    return routeRequest(evidence, request, choice, service);
  });
}
