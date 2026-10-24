import { app, BrowserWindow } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import type { ServiceClient } from "../service-client.js";
import type { ServiceContext } from "../bridge/service-call.js";
import { MAIN_CAPABILITIES } from "../../../../packages/contracts/identity/capabilities.js";
import type { StatusResult, SystemStatus } from "../../../../packages/contracts/common/status.js";
import { createRunDirectory, isVerificationRun, writeReport } from "./evidence.js";
import { runObjectFlow } from "./objects.js";
import { showWindow } from "../window.js";

declare const __BUILD_COMMIT__: string;
declare const __BUILD_DIRTY__: boolean;

/** 主进程自身发起的调用上下文；页面无法构造该入口，也不携带任何页面路径。 */
const internalContext: ServiceContext = { entry: "main-process", nativeDirectoryChoice: null, capabilities: MAIN_CAPABILITIES };

/** 页面应当且只能看到的已批准入口；数量与名称都必须与共同约定一致。 */
const bridgeMethods = ["bindRun", "chooseProjectDirectory", "endAssignment", "getOperationResult", "getStatus",
  "listAssignments", "listAudit", "listObservations", "listRoles", "listTasks", "readPlan", "readProject", "readRun",
  "readSources", "registerSource", "saveAssignment", "savePlanRevision", "saveProject", "saveRole", "saveTask",
  "setSourceEnabled"];

const knownCategories = new Set(["NOT_A_PACKAGED_APP", "INSTALLED_PAGE_OR_SERVICE_UNAVAILABLE", "BRIDGE_SURFACE_UNEXPECTED",
  "PAGE_NODE_CAPABILITY_PRESENT", "NAVIGATION_NOT_BLOCKED", "WINDOW_OPEN_NOT_DENIED", "SINGLE_INSTANCE_EXIT_NOT_CLEAN",
  "SINGLE_INSTANCE_PROBE_CHANGED", "CLOSE_TO_TRAY_FAILED", "HIDDEN_SERVICE_UNAVAILABLE", "WINDOW_REOPEN_FAILED",
  "OBJECT_FLOW_FAILED"]);

/** 有界等待，只用于本次固定内部验证的固定间隔；不发起其他操作。 */
async function delay(milliseconds: number): Promise<void> {
  await new Promise(/** 定时结束本次等待。 */ (resolve) => setTimeout(resolve, milliseconds));
}

/** 通过真实包内页面调用固定桥直到取得后台确认；十秒后仍失败即验证失败。 */
async function readFromPage(window: BrowserWindow): Promise<SystemStatus> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const result = await window.webContents.executeJavaScript("window.myprojecttool.getStatus()") as StatusResult;
      if (result.ok) return result.data;
    } catch {
      // 页面或预加载尚未就绪，不把等待写成成功。
    }
    await delay(250);
  }
  throw new Error("INSTALLED_PAGE_OR_SERVICE_UNAVAILABLE");
}

/** 读取自己的后台状态；未确认时按后台不可用中断，不伪造结果。 */
async function requireStatus(service: ServiceClient): Promise<SystemStatus> {
  const result = await service.getStatus(internalContext);
  if (!result.ok) throw new Error("HIDDEN_SERVICE_UNAVAILABLE");
  return result.data as SystemStatus;
}

/** 核对页面只拿到已批准入口，没有通用 IPC、命令或文件能力。 */
async function checkBridgeSurface(window: BrowserWindow): Promise<Record<string, unknown>> {
  const surface = await window.webContents.executeJavaScript("Object.keys(window.myprojecttool).sort()") as unknown;
  if (JSON.stringify(surface) !== JSON.stringify(bridgeMethods)) throw new Error("BRIDGE_SURFACE_UNEXPECTED");
  const globals = await window.webContents.executeJavaScript(
    "({ require: typeof window.require, process: typeof window.process, module: typeof window.module, Buffer: typeof window.Buffer })"
  ) as Record<string, string>;
  if (Object.values(globals).some(/** 任一 Node 能力出现在页面即判定失败。 */ (value) => value !== "undefined")) {
    throw new Error("PAGE_NODE_CAPABILITY_PRESENT");
  }
  return { surface, pageNodeGlobals: globals };
}

/** 从包内页面尝试跳转到包外本地文件；实际 URL 保持不变才说明导航被拒绝。 */
async function checkNavigationBlocked(window: BrowserWindow): Promise<string> {
  const before = window.webContents.getURL();
  if (!app.isPackaged || !before.startsWith("file:") || !before.includes("app.asar")) throw new Error("NAVIGATION_NOT_BLOCKED");
  await window.webContents.executeJavaScript('void (location.href = "file:///C:/Windows/win.ini")').catch(
    /** 被拒绝的导航可能直接抛错，此处只关心最终 URL。 */ () => undefined);
  await delay(500);
  if (window.webContents.getURL() !== before) throw new Error("NAVIGATION_NOT_BLOCKED");
  return before;
}

/** 从包内页面请求新窗口；真实返回 null 且窗口数不变才说明被拒绝。 */
async function checkWindowOpenDenied(window: BrowserWindow): Promise<string> {
  const result = await window.webContents.executeJavaScript('String(window.open("about:blank"))') as string;
  if (result !== "null" || BrowserWindow.getAllWindows().length !== 1) throw new Error("WINDOW_OPEN_NOT_DENIED");
  return result;
}

/** 有界等待子进程退出；超时先结束本次自测子进程并返回空结果，不判为通过。 */
function waitForExit(child: ChildProcess, timeout: number): Promise<number | null> {
  return new Promise(/** 保存子进程真实退出码或超时事实。 */ (resolve) => {
    const timer = setTimeout(/** 超时先终止本次自测子进程。 */ () => { child.kill(); resolve(null); }, timeout);
    child.once("exit", /** 正常取得真实退出码。 */ (code) => { clearTimeout(timer); resolve(code); });
    child.once("error", /** 无法启动时按未取得结果处理。 */ () => { clearTimeout(timer); resolve(null); });
  });
}

/** 真实启动第二个自身实例，核对它让位退出且没有新增探针记录或第二个业务进程。 */
async function checkSingleInstance(service: ServiceClient): Promise<Record<string, unknown>> {
  const before = await requireStatus(service);
  const child = spawn(process.execPath, [], { stdio: "ignore", windowsHide: true });
  const exitCode = await waitForExit(child, 15000);
  const after = await requireStatus(service);
  if (exitCode !== 0) throw new Error("SINGLE_INSTANCE_EXIT_NOT_CLEAN");
  if (after.savedProbeCount !== before.savedProbeCount) throw new Error("SINGLE_INSTANCE_PROBE_CHANGED");
  return { secondInstanceExitCode: exitCode, probeCountBefore: before.savedProbeCount, probeCountAfter: after.savedProbeCount };
}

/** 真实关闭并恢复本应用窗口，核对隐藏期间自己的后台仍可读；不是操作系统托盘点击证明。 */
async function checkCloseToTray(window: BrowserWindow, service: ServiceClient): Promise<Record<string, unknown>> {
  window.close();
  await delay(400);
  if (window.isDestroyed() || window.isVisible()) throw new Error("CLOSE_TO_TRAY_FAILED");
  const hidden = await requireStatus(service);
  showWindow();
  await delay(400);
  if (!window.isVisible()) throw new Error("WINDOW_REOPEN_FAILED");
  return { hiddenServiceReadable: true, hiddenProbeCount: hidden.savedProbeCount,
    note: "真实窗口 API 关闭与恢复并读取真实后台；未测试操作系统托盘菜单点击" };
}

/** 逐项执行真实安装产物检查；任一项不成立即抛出，不把未确认项写成通过。 */
async function runChecks(window: BrowserWindow, service: ServiceClient, status: SystemStatus): Promise<Record<string, unknown>> {
  if (!app.isPackaged) throw new Error("NOT_A_PACKAGED_APP");
  const bridge = await checkBridgeSurface(window);
  const pageUrl = await checkNavigationBlocked(window);
  const windowOpen = await checkWindowOpenDenied(window);
  const singleInstance = await checkSingleInstance(service);
  const tray = await checkCloseToTray(window, service);
  const objectFlow = await runObjectFlow(window);
  if (objectFlow.mode === "failed") throw new Error("OBJECT_FLOW_FAILED");
  return { packaged: app.isPackaged, appVersion: app.getVersion(), codeCommit: __BUILD_COMMIT__,
    sourceWasDirtyAtBuild: __BUILD_DIRTY__, trigger: "--c01-verify", installPath: process.execPath, appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath, pageUrl, mainPid: process.pid, servicePid: status.servicePid,
    electronVersion: status.electronVersion, chromeVersion: process.versions.chrome, serviceNodeVersion: status.nodeVersion,
    mainNodeVersion: process.versions.node, sqliteVersion: status.sqliteVersion, schemaVersion: status.schemaVersion,
    savedProbeCount: status.savedProbeCount, oldestProbeTime: status.oldestProbeTime, receivedAt: status.receivedAt,
    windowsVersion: process.getSystemVersion(), bridgeSurface: bridge.surface, pageNodeGlobals: bridge.pageNodeGlobals,
    windowOpenResult: windowOpen, singleInstance, trayAndReopen: tray, objectFlow, timestamp: new Date().toISOString() };
}

/** 在应用自己的数据目录保存脱敏证明；失败也留证，不覆盖既有记录。 */
async function save(window: BrowserWindow, report: Record<string, unknown>): Promise<void> {
  const directory = createRunDirectory(app.getPath("userData"));
  const image = await window.webContents.capturePage();
  writeReport(directory, report, image.toPNG());
}

/** 文档公开的 --c01-verify 固定内部验证模式；不接受目录、SQL、命令或故障注入参数。 */
export async function verifyInstalled(window: BrowserWindow, service: ServiceClient): Promise<boolean> {
  if (!isVerificationRun()) return false;
  try {
    const status = await readFromPage(window);
    await save(window, { mode: "C01 固定内部验证", passed: true, ...(await runChecks(window, service, status)) });
  } catch (error) {
    const category = error instanceof Error && knownCategories.has(error.message) ? error.message : "INSTALLED_VERIFICATION_FAILED";
    await save(window, { mode: "C01 固定内部验证", passed: false, packaged: app.isPackaged, codeCommit: __BUILD_COMMIT__,
      sourceWasDirtyAtBuild: __BUILD_DIRTY__, category, timestamp: new Date().toISOString() });
  }
  return true;
}
