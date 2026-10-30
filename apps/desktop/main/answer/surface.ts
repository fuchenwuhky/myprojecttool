/**
 * @file surface.ts
 * @description 主进程答复窗口：由主进程创建并加载包内页面，用户在主进程窗口里查看、输入与提交；
 *  调用上下文只由真实窗口、主框架、包内 URL 与固定的 main-process 能力形成，页面不能自报身份。
 */
import { app, BrowserWindow, ipcMain } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { isRecord } from "../../../../packages/contracts/common/protocol.js";
import { failure, success, type OperationResult } from "../../../../packages/contracts/common/result.js";
import { MAIN_CAPABILITIES } from "../../../../packages/contracts/identity/capabilities.js";
import { ANSWER_LIMITS, ANSWER_OPEN_CHANNEL, ANSWER_SAVED_CHANNEL, ANSWER_SURFACE_CHANNEL,
  type AnswerSurfaceContext, type AnswerSurfaceOpened } from "../../../../packages/contracts/question/answer-surface.js";
import { callerEvidenceFor } from "../bridge/caller-evidence.js";
import { isTrustedCaller } from "../bridge/router.js";
import type { ServiceInvoker } from "../bridge/service-call.js";
import { mainPagePath, mainWindow } from "../window.js";
import { readAnswerRequest, serviceCallOf } from "./request.js";

/** 主进程自身入口的固定上下文；页面无法构造或改写，能力清单不随窗口变化。 */
const MAIN_CONTEXT = { entry: "main-process", nativeDirectoryChoice: null, capabilities: MAIN_CAPABILITIES };

let surface: BrowserWindow | undefined;
let surfaceContext: AnswerSurfaceContext | null = null;

/** 答复窗口页面路径；开发时用仓库内同一份文件，打包后取随包资源。 */
function answerPage(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "answer", "index.html")
    : join(app.getAppPath(), "apps", "desktop", "renderer", "answer", "index.html");
}

/** 读取打开参数：项目编号必填，问题编号可选；其他字段不参与打开。 */
function readOpenParams(input: unknown): { projectId: string; questionId: string | null } | null {
  if (!isRecord(input)) return null;
  const projectId = input.projectId;
  if (typeof projectId !== "string" || projectId.length === 0 || projectId.length > 64) return null;
  const questionId = input.questionId;
  if (questionId === undefined || questionId === null) return { projectId, questionId: null };
  if (typeof questionId !== "string" || questionId.length === 0 || questionId.length > 64) return null;
  return { projectId, questionId };
}

/** 从可信服务读取项目名：只用于窗口标题与说明，读取失败不影响打开，也不伪造名称。 */
async function readProjectName(service: ServiceInvoker, projectId: string): Promise<string | null> {
  const result = await service.call({ requestId: randomUUID(), method: "project.list", params: {},
    expectedRevision: null, context: MAIN_CONTEXT });
  if (!result.ok || !isRecord(result.data) || !Array.isArray(result.data.items)) return null;
  const found = result.data.items.find(/** 按编号找项目。 */ (item) => isRecord(item) && item.id === projectId);
  return isRecord(found) && typeof found.name === "string" ? found.name : null;
}

/** 建立答复窗口：只加载包内页面，拒绝外部导航、新窗口与随意关闭外的额外行为。 */
function createSurface(): BrowserWindow {
  const created = new BrowserWindow({ width: 1040, height: 780, minWidth: 820, minHeight: 600,
    title: "答复业务问题", backgroundColor: "#f6f7f9",
    webPreferences: { preload: join(__dirname, "answer.cjs"), nodeIntegration: false,
      contextIsolation: true, sandbox: true } });
  created.webContents.on("will-navigate", /** 答复窗口不跟随内容发起的导航。 */ (event) => event.preventDefault());
  created.webContents.setWindowOpenHandler(/** 答复窗口不另开网页或窗口。 */ () => ({ action: "deny" }));
  created.on("closed", /** 关闭后清掉引用，窗口来源证据随之失效。 */ () => { surface = undefined; });
  void created.loadFile(answerPage());
  surface = created;
  return created;
}

/** 显示答复窗口：已打开就按新上下文重读，否则新建一个主进程窗口。 */
function showSurface(): boolean {
  if (surface !== undefined && !surface.isDestroyed()) {
    surface.webContents.reload();
    surface.show();
    surface.focus();
    return true;
  }
  return !createSurface().isDestroyed();
}

/** 打开答复窗口：先解析可信项目名，再建立上下文；失败如实返回未打开与原因。 */
export async function openAnswerSurface(service: ServiceInvoker, input: unknown): Promise<AnswerSurfaceOpened> {
  const params = readOpenParams(input);
  if (params === null) return { opened: false, reason: "缺少项目编号或参数不合法" };
  const projectName = await readProjectName(service, params.projectId);
  surfaceContext = { projectId: params.projectId, projectName, questionId: params.questionId, limits: ANSWER_LIMITS };
  if (!showSurface()) return { opened: false, reason: "答复窗口没有建立" };
  return { opened: true, reason: projectName === null ? "已打开答复窗口；项目名未能读取" : "已打开答复窗口" };
}

/** 答复成功后只通知主窗口按编号刷新；不携带答复正文，也不改写本次结果。 */
function notifySaved(questionId: unknown): void {
  const target = mainWindow();
  if (!target || target.isDestroyed() || typeof questionId !== "string") return;
  target.webContents.send(ANSWER_SAVED_CHANNEL, { questionId });
}

/** 处理答复窗口的一次请求：上下文直接返回，其余动作经白名单取用后交给可信服务。 */
function handleSurfaceRequest(service: ServiceInvoker, raw: unknown): Promise<OperationResult<unknown>> {
  const request = readAnswerRequest(raw);
  const current = surfaceContext;
  if (request === null) return Promise.resolve(failure("", "INVALID_INPUT"));
  if (current === null) return Promise.resolve(failure("", "SERVICE_UNAVAILABLE"));
  if (request.kind === "context") return Promise.resolve(success(randomUUID(), null, null, current));
  const outcome = serviceCallOf(request.kind, request.params ?? {}, current.projectId);
  if (!outcome.ok) return Promise.resolve(failure("", outcome.error));
  return service.call({ requestId: randomUUID(), method: outcome.call.method, params: outcome.call.params,
    expectedRevision: null, context: MAIN_CONTEXT })
    .then(/** 答复成功后通知主窗口刷新。 */ (result) => {
      if (result.ok && request.kind === "answer") notifySaved(outcome.call.params.questionId);
      return result;
    });
}

/** 登记打开入口与答复入口；两个入口各自按真实窗口、主框架与包内 URL 核对来源。 */
export function installAnswerSurface(service: ServiceInvoker): void {
  ipcMain.handle(ANSWER_OPEN_CHANNEL, /** 只接受主窗口主框架的打开请求，其他来源不建立窗口。 */ (event, input: unknown) => {
    if (!isTrustedCaller(callerEvidenceFor(mainWindow(), mainPagePath(), event))) {
      return { opened: false, reason: "调用来源不是本应用主窗口" } satisfies AnswerSurfaceOpened;
    }
    return openAnswerSurface(service, input);
  });
  ipcMain.handle(ANSWER_SURFACE_CHANNEL, /** 只接受答复窗口主框架的请求；来源不符按权限拒绝。 */ (event, raw: unknown) => {
    if (!isTrustedCaller(callerEvidenceFor(surface, answerPage(), event))) return failure("", "PERMISSION_DENIED");
    return handleSurfaceRequest(service, raw);
  });
}
