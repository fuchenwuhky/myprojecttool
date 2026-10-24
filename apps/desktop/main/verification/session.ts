import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { MAIN_CAPABILITIES } from "../../../../packages/contracts/identity/capabilities.js";
import type { Method } from "../../../../packages/contracts/common/protocol.js";
import type { ServiceInvoker } from "../bridge/service-call.js";

/** 一次内部会话准备请求：登记新来源，或为既有来源重开一次发现窗口。 */
export interface SessionRequest {
  readonly kind: "source" | "window" | "bind";
  readonly value: string;
  readonly seconds: number;
}

/** 准备结果输出路径；只写来源编号、目录与窗口到期时间，不写任何身份材料。 */
export function sessionPrepPath(): string {
  return join(process.env.LOCALAPPDATA ?? homedir(), "myprojecttool", "C01", "session-prep.json");
}

/** 解析命令行中的内部准备请求；只认两个固定前缀，其他参数形式一律忽略。 */
export function sessionRequest(argv: readonly string[]): SessionRequest | null {
  const source = argv.find(/** 只认登记来源的前缀。 */ (item) => item.startsWith("--c01-session="));
  if (source !== undefined) return { kind: "source", value: source.slice("--c01-session=".length), seconds: 120 };
  const window = argv.find(/** 只认为既有来源开窗的前缀。 */ (item) => item.startsWith("--c01-window="));
  if (window !== undefined) return { kind: "window", value: window.slice("--c01-window=".length), seconds: 120 };
  const bind = argv.find(/** 只认把会话绑定到当前任职的前缀。 */ (item) => item.startsWith("--c01-bind="));
  if (bind !== undefined) return { kind: "bind", value: bind.slice("--c01-bind=".length), seconds: 0 };
  return null;
}

/** 调用一次业务操作并取出数据；失败抛出稳定分类，不把异常正文写入文件。 */
async function must(service: ServiceInvoker, method: Method, params: Record<string, unknown>,
  options: { readonly expectedRevision?: number; readonly directory?: string }): Promise<Record<string, unknown>> {
  const result = await service.call({ requestId: randomUUID(), method, params,
    expectedRevision: options.expectedRevision ?? null,
    context: { entry: "main-process", nativeDirectoryChoice: options.directory ?? null, capabilities: MAIN_CAPABILITIES } });
  if (!result.ok) throw new Error(`SESSION_PREP_FAILED:${method}:${result.error}`);
  return result.data as Record<string, unknown>;
}

/** 等待业务进程可用；刚启动时短暂不可用属正常，超时即按不可用处理。 */
async function waitForService(service: ServiceInvoker): Promise<void> {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const status = await service.call({ requestId: randomUUID(), method: "system.getStatus", params: {},
      expectedRevision: null, context: { entry: "main-process", nativeDirectoryChoice: null, capabilities: MAIN_CAPABILITIES } });
    if (status.ok) return;
    await new Promise(/** 短暂等待后重试，避免空转。 */ (resolve) => setTimeout(resolve, 500));
  }
  throw new Error("SESSION_PREP_FAILED:SERVICE_UNAVAILABLE");
}

/** 取得当前项目编号；没有项目时按专用目录建立一个，保证来源有归属。 */
async function ensureProject(service: ServiceInvoker, directory: string): Promise<string> {
  const existing = await service.call({ requestId: randomUUID(), method: "project.read", params: {},
    expectedRevision: null, context: { entry: "main-process", nativeDirectoryChoice: null, capabilities: MAIN_CAPABILITIES } });
  if (existing.ok) return (existing.data as { project: { id: string } }).project.id;
  const chosen = await must(service, "system.chooseProjectDirectory", { purpose: "project-directory" }, { directory });
  const saved = await must(service, "project.save", { name: "验证项目", remoteKind: "none", remoteUrl: null,
    directoryGrantId: (chosen.grant as { id: string }).id, cycleLabel: "第一周期" }, {});
  return (saved.project as { id: string }).id;
}

/** 写出准备结果；只含来源编号、目录与窗口到期时间，失败不写入半份文件。 */
function writePrep(payload: Record<string, unknown>): void {
  const file = sessionPrepPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

/** 为既有来源重开一次发现窗口：重新启用即轮换身份并重写配置，同时登记新窗口。 */
async function openWindow(service: ServiceInvoker, request: SessionRequest): Promise<void> {
  const project = await must(service, "project.read", {}, {});
  const projectId = (project.project as { id: string }).id;
  const read = await must(service, "source.read", { projectId, sourceId: request.value }, {});
  const revision = (read.sources as readonly { revision: number }[])[0]?.revision ?? 1;
  // 重复启用已启用的来源是空操作，因此先停用（撤销旧身份）再启用（签发新身份并登记新窗口）。
  const disabled = await must(service, "source.setEnabled", { projectId, sourceId: request.value, enabled: false },
    { expectedRevision: revision });
  const enabled = await must(service, "source.setEnabled", { projectId, sourceId: request.value, enabled: true,
    discoverySeconds: request.seconds }, { expectedRevision: (disabled.revision as number) ?? revision + 1 });
  writePrep({ projectId, sourceId: request.value, windowExpiresAt: enabled.discoveryExpiresAt ?? null,
    createdAt: new Date().toISOString() });
}

/** 解析「会话编号#阶段序号」形式；没有序号时用首阶段，序号越界时回落到首阶段。 */
function splitStage(value: string): { readonly sessionRef: string; readonly stageIndex: number } {
  const parts = value.split("#");
  const index = Number.parseInt(parts[1] ?? "0", 10);
  return { sessionRef: parts[0] ?? value, stageIndex: Number.isSafeInteger(index) && index >= 0 ? index : 0 };
}

/** 把指定会话绑定到当前项目下第一个任务的指定阶段与有效任职，并写出绑定结果。 */
async function bindSession(service: ServiceInvoker, request: SessionRequest): Promise<void> {
  const target = splitStage(request.value);
  const project = await must(service, "project.read", {}, {});
  const projectId = (project.project as { id: string }).id;
  const tasks = await must(service, "task.list", { projectId, limit: 1 }, {});
  const taskId = (tasks.items as readonly { id: string }[])[0]?.id ?? "";
  const plan = await must(service, "plan.read", { taskId }, {});
  const stages = plan.stages as readonly { id: string }[];
  const stageId = (stages[target.stageIndex] ?? stages[0])?.id ?? "";
  const assignments = await must(service, "assignment.list", { projectId, taskId }, {});
  const assignmentId = (assignments.items as readonly { assignment: { id: string } }[])[0]?.assignment.id ?? "";
  const sources = await must(service, "source.read", { projectId }, {});
  const sourceId = (sources.sources as readonly { id: string; allowedRoot: string | null }[])
    .find(/** 取登记了专用目录的来源。 */ (item) => item.allowedRoot !== null)?.id ?? "";
  const bound = await must(service, "run.bind", { projectId, taskId, sourceId, sessionRef: target.sessionRef,
    planRevisionId: (plan as { id: string }).id, stageId, assignmentId }, {});
  writePrep({ ok: true, projectId, taskId, sourceId, sessionRef: target.sessionRef, stageId,
    runId: (bound.run as { id: string }).id, createdAt: new Date().toISOString() });
}

/** 登记并启用一个带专用目录与发现窗口的来源，写出来源编号与窗口到期时间。 */
export async function prepareSession(service: ServiceInvoker, request: SessionRequest): Promise<void> {
  await waitForService(service);
  if (request.kind === "bind") return bindSession(service, request);
  if (request.kind === "window") return openWindow(service, request);
  const projectId = await ensureProject(service, request.value);
  const source = await must(service, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: request.value,
    discoverySeconds: request.seconds }, {});
  const sourceId = source.id as string;
  const enabled = await must(service, "source.setEnabled", { projectId, sourceId, enabled: true }, { expectedRevision: 1 });
  writePrep({ projectId, sourceId, allowedRoot: request.value, windowExpiresAt: enabled.discoveryExpiresAt ?? null,
    createdAt: new Date().toISOString() });
}
/** 把准备失败写成稳定分类；不回显异常正文，便于安装现场直接定位。 */
export function writePrepFailure(category: string): void {
  const file = sessionPrepPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ok: false, category }, null, 2)}\n`, "utf8");
}
