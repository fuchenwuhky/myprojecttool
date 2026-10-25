import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROTOCOL_VERSION, type Method, type RequestEnvelope } from "../../packages/contracts/common/protocol.js";
import type { OperationResult } from "../../packages/contracts/common/result.js";
import type { AssignmentView } from "../../packages/contracts/identity/identity.js";
import type { Source } from "../../packages/contracts/identity/source.js";
import type { PlanRevision } from "../../packages/contracts/project/plan.js";
import type { ProjectSnapshot, Task } from "../../packages/contracts/project/project.js";
import { DIAGNOSTIC_CAPABILITIES, MAIN_CAPABILITIES } from "../../packages/contracts/identity/capabilities.js";
import type { TrustedContext } from "../../packages/service/permissions/context.js";
import { prepareConfigRoot } from "../../packages/collectors/windows/config-store.js";
import type { CollectorContext } from "../../packages/service/observations/config.js";
import { setActiveCollector } from "../../packages/service/runtime/collector-context.js";
import { dispatch, type ServiceDeps } from "../../packages/service/runtime/dispatch.js";
import { openDatabase } from "../../packages/service/storage/database.js";

/** 测试用可信上下文；形状与真实主进程附带的一致，不含页面自报身份。 */
export const context: TrustedContext = { entry: "diagnostic-window", nativeDirectoryChoice: null, capabilities: DIAGNOSTIC_CAPABILITIES };

/** 只读入口上下文：用于验证编辑/初始化/来源等写入被能力位拒绝，而不是靠页面禁用。 */
export const readOnlyContext: TrustedContext = { entry: "diagnostic-window", nativeDirectoryChoice: null, capabilities: ["read"] };

/** 主进程可信上下文：批准与验收只接受这一入口，页面入口不具备 manage 能力。 */
export const mainContext: TrustedContext = { entry: "main-process", nativeDirectoryChoice: null, capabilities: MAIN_CAPABILITIES };

/** 一次隔离测试的运行环境：真实数据库、隔离工作区与数据目录。 */
export interface Harness {
  readonly deps: ServiceDeps;
  readonly workspace: string;
  readonly dataDirectory: string;
}

/** 受审阅的固定保护助手路径；测试从仓库根运行，因此用工作目录定位，不依赖编译产物位置。 */
export function helperScriptPath(): string {
  return join(process.cwd(), "packages", "collectors", "windows", "protect.ps1");
}

/** 建立测试用采集上下文：真实助手与本次运行的配置根；端口默认 0，只有接收入口测试才启动真实监听。 */
export function openCollectorContext(workspace: string, ingressPort = 0): CollectorContext {
  const helperScript = helperScriptPath();
  return { ingressPort, helperScript, roots: prepareConfigRoot(helperScript, join(workspace, "collector-config")) };
}

/** 建立隔离工作区与真实数据库，供测试直接调用真实派发入口。
 *  同时登记本次运行的采集上下文：接收入口撤销来源时要用它写不可用配置，与真实业务进程一致。 */
export function openHarness(): Harness {
  const workspace = mkdtempSync(join(tmpdir(), "c01-s04-"));
  const dataDirectory = join(workspace, "隔离 数据");
  const database = openDatabase(dataDirectory);
  const collector = openCollectorContext(workspace);
  setActiveCollector(collector);
  const deps: ServiceDeps = { database, collector, dataDirectory,
    runtime: { servicePid: process.pid, nodeVersion: process.version, electronVersion: "test" } };
  return { deps, workspace, dataDirectory };
}

/** 关闭数据库并清理隔离工作区；重复关闭不报错，测试数据不残留。 */
export function closeHarness(harness: Harness): void {
  try {
    harness.deps.database.close();
  } catch {
    // 已经关闭的连接不再重复关闭。
  }
  rmSync(harness.workspace, { recursive: true, force: true });
}

/** 构造请求信封；缺省生成新请求编号，便于单独测试重复编号与内容冲突。 */
export function envelope(method: Method, params: Record<string, unknown>, options: { requestId?: string; expectedRevision?: number } = {}): RequestEnvelope {
  const requestId = options.requestId ?? randomUUID();
  if (options.expectedRevision === undefined) return { protocolVersion: PROTOCOL_VERSION, requestId, method, params };
  return { protocolVersion: PROTOCOL_VERSION, requestId, method, params, expectedRevision: options.expectedRevision };
}

/** 调用真实派发入口；测试与产品走同一条校验、事务与留痕路径。 */
export function call(deps: ServiceDeps, method: Method, params: Record<string, unknown>, options: { requestId?: string; expectedRevision?: number } = {}): OperationResult<unknown> {
  return dispatch(deps, envelope(method, params, options), context);
}

/** 以主进程入口调用；批准与验收必须走这里，页面入口即使带 manage 也不冒充用户。 */
export function callMain(deps: ServiceDeps, method: Method, params: Record<string, unknown>,
  options: { requestId?: string; expectedRevision?: number } = {}): OperationResult<unknown> {
  return dispatch(deps, envelope(method, params, options), mainContext);
}

/** 断言结果是成功并取出数据；失败时抛出稳定编号，便于定位实际原因。 */
export function expectSuccess<T>(result: OperationResult<unknown>): T {
  if (!result.ok) throw new Error(`预期成功，实际失败：${result.error}`);
  return result.data as T;
}

/** 断言结果是失败且编号符合预期；成功或编号不符都直接失败。 */
export function expectFailure(result: OperationResult<unknown>, code: string): void {
  if (result.ok) throw new Error(`预期失败 ${code}，实际成功`);
  if (result.error !== code) throw new Error(`预期失败 ${code}，实际 ${result.error}`);
}

/** 通过真实入口登记目录授权并保存唯一项目，返回项目与周期编号。 */
export function prepareProject(deps: ServiceDeps, workspace: string): { projectId: string; cycleId: string } {
  const chosen = dispatch(deps, envelope("system.chooseProjectDirectory", { purpose: "project-directory" }),
    { entry: "diagnostic-window", nativeDirectoryChoice: workspace, capabilities: DIAGNOSTIC_CAPABILITIES });
  const grant = expectSuccess<{ cancelled: boolean; grant: { id: string } }>(chosen);
  const snapshot = expectSuccess<ProjectSnapshot>(call(deps, "project.save", { name: "验证项目", remoteKind: "none",
    remoteUrl: null, directoryGrantId: grant.grant.id, cycleLabel: "第一周期" }));
  return { projectId: snapshot.project.id, cycleId: snapshot.cycles[0]?.id ?? "" };
}

/** 通过真实入口保存一个任务，返回任务编号。 */
export function prepareTask(deps: ServiceDeps, projectId: string, cycleId: string, name: string): string {
  return expectSuccess<Task>(call(deps, "task.save", { projectId, cycleId, name, taskType: "feature",
    scope: "后端验证范围", dependsOnTaskIds: [] })).id;
}

/** 通过真实入口保存一个启用角色，返回角色编号。 */
export function prepareRole(deps: ServiceDeps, projectId: string, name: string): string {
  return expectSuccess<{ id: string }>(call(deps, "role.save", { projectId, name, description: "验证用角色", enabled: true })).id;
}

/** 通过真实入口登记并启用一个来源，返回来源编号；启用后仍是待验证。
 *  走真实原生目录选择登记项目目录授权，来源目录设在项目目录内（G01 后授权外的目录不能登记）；
 *  discoverySeconds 有值时同时打开发现窗口，便于真实候选登记。 */
export function prepareSource(deps: ServiceDeps, projectId: string, discoverySeconds: number | null = null): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: grant.normalized_path,
    ...(discoverySeconds === null ? {} : { discoverySeconds }) }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
  return source.id;
}

/** 通过真实入口保存一份含三个阶段的计划版本，返回计划版本与阶段编号。 */
export function preparePlan(deps: ServiceDeps, taskId: string): { revisionId: string; stageIds: string[] } {
  const stages = [
    { name: "读取样例", sourceLocation: "计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
    { name: "核对阶段归属", sourceLocation: "计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
    { name: "检查留存结果", sourceLocation: "计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
  ];
  const revision = expectSuccess<PlanRevision>(call(deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
    versionLabel: "v0.1", content: "验证用计划核对文本，只含项目专用测试文字。", originNote: "本会话手工核对录入",
    parentRevisionId: null, stages }));
  return { revisionId: revision.id, stageIds: revision.stages.map(/** 按顺序取出阶段编号。 */ (stage) => stage.id) };
}

/** 通过真实入口建立一条生效任职，返回任职视图；执行者资料按本次登记新建。 */
export function prepareAssignment(deps: ServiceDeps, projectId: string, target: { taskId: string; roleId: string; displayName: string }): AssignmentView {
  return expectSuccess<AssignmentView>(call(deps, "assignment.save", { projectId, taskId: target.taskId, roleId: target.roleId,
    actor: { displayName: target.displayName, tool: "DeepSeek Harness", model: "deepseekv4.1flash", environment: "Windows 本机" },
    scope: "本任务后端范围", grantedBasis: "DEC-20261012-003 已批准路线", startsAt: "2000-01-01T00:00:00.000Z",
    endsAt: null, predecessorId: null }));
}
/** 关闭并重新打开同一数据目录，返回新的运行环境；原对象关闭后不再使用，隔离工作区保持不变。 */
export function reopenHarness(harness: Harness): Harness {
  try {
    harness.deps.database.close();
  } catch {
    // 连接已经关闭时继续重开，便于验证关闭后再写入的失败路径。
  }
  const database = openDatabase(harness.dataDirectory);
  return { deps: { database, collector: harness.deps.collector, dataDirectory: process.cwd(), runtime: harness.deps.runtime },
    workspace: harness.workspace, dataDirectory: harness.dataDirectory };
}
