/**
 * C02 R5 核对与演练的服务运行面：在隔离目录打开真实数据库、装配真实派发入口，
 * 并按 preload 的同一份方法表建立页面桥接；数据目录必须由调用方传入，不读取真实库。
 */

import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { PROTOCOL_VERSION } from "../../../build/tests/packages/contracts/common/protocol.js";
import { DIAGNOSTIC_CAPABILITIES } from "../../../build/tests/packages/contracts/identity/capabilities.js";
import { prepareConfigRoot } from "../../../build/tests/packages/collectors/windows/config-store.js";
import { setActiveCollector } from "../../../build/tests/packages/service/runtime/collector-context.js";
import { openDatabase } from "../../../build/tests/packages/service/storage/database.js";
import { dispatch } from "../../../build/tests/packages/service/runtime/dispatch.js";

/** 页面窗口的可信上下文；与主进程附带的一致，不含页面自报身份。 */
export const pageContext = { entry: "diagnostic-window", nativeDirectoryChoice: null, capabilities: DIAGNOSTIC_CAPABILITIES };

/** 桥接方法名到派发方法名；与 apps/desktop/preload/bridge.ts 的映射逐条对应。 */
const METHODS = {
  getStatus: "system.getStatus", getCapabilities: "system.capabilities",
  chooseProjectDirectory: "system.chooseProjectDirectory",
  getOperationResult: "operation.getResult", saveProject: "project.save", readProject: "project.read",
  listProjects: "project.list", registerProject: "project.register", setCurrentProject: "project.setCurrent",
  scanProject: "project.scan", scanList: "scan.list", assignObservation: "observation.assign",
  projectOverview: "project.overview", createAndInitProject: "project.createAndInit",
  removeProject: "project.remove", initExistingProject: "project.initExisting", listTemplates: "templates.list",
  previewTemplate: "templates.preview",
  applyTemplate: "templates.apply", projectRoles: "project.roles", indexDocs: "docs.index",
  createSignature: "signature.create", listSignatures: "signature.list", listNotifications: "notifications.list",
  syncNotifications: "notifications.sync", markNotificationsRead: "notifications.read",
  listQuestions: "question.list", readQuestion: "question.read", docsTree: "docs.tree", docsList: "docs.list",
  docsSearch: "docs.search", readDoc: "docs.read", saveDoc: "docs.save", restoreDoc: "docs.restore",
  listPlanDocs: "docs.plans",
  listDeliveryFiles: "docs.deliveries", readGit: "git.read", listEvidence: "evidence.list",
  seedNodes: "node.seed", nodeTree: "node.tree", nodeDetail: "node.detail", workbenchSummary: "workbench.summary",
  listAgentRoots: "agent.listRoots", setAgentRoot: "agent.setRoot", removeAgentRoot: "agent.removeRoot",
  scanGemini: "agent.scanGemini", scanCodex: "agent.scanCodex", autoConnectAgents: "agent.autoConnect",
  scanQoder: "agent.scanQoder", saveTask: "task.save", listTasks: "task.list", savePlanRevision: "plan.saveRevision",
  readPlan: "plan.read", saveRole: "role.save", listRoles: "role.list", saveAssignment: "assignment.save",
  endAssignment: "assignment.end", listAssignments: "assignment.list",
  assignmentActivity: "assignment.activity", registerSource: "source.register",
  readSources: "source.read", setSourceEnabled: "source.setEnabled", bindRun: "run.bind", readRun: "run.read",
  observationKinds: "observation.kinds", observationSessions: "observation.sessions",
  listObservations: "observation.list", listAudit: "audit.list"
};

/** 构造一条请求信封；请求编号逐条生成，与页面调用同一入口。 */
export function envelope(method, params, expectedRevision) {
  return expectedRevision === undefined
    ? { protocolVersion: PROTOCOL_VERSION, requestId: randomUUID(), method, params }
    : { protocolVersion: PROTOCOL_VERSION, requestId: randomUUID(), method, params, expectedRevision };
}

/** 以页面窗口上下文调用真实派发入口；返回原始 OperationResult，由调用方决定解包。 */
export function call(deps, method, params, context = pageContext) {
  return dispatch(deps, envelope(method, params), context);
}

/** 调用并取出数据；失败抛出稳定编号，避免把失败当成空数据。 */
export function must(deps, method, params, context = pageContext) {
  const result = call(deps, method, params, context);
  if (!result.ok) throw new Error(`${method}:${result.error}:${result.message ?? ""}`);
  return result.data;
}

/** 带修订号的调用；来源启停等写入需要先报出当前修订，与页面调用同一入口。 */
export function callAt(deps, method, params, options = {}) {
  return dispatch(deps, envelope(method, params, options.expectedRevision), options.context ?? pageContext);
}

/** 带修订号调用并取出数据；失败抛出稳定编号。 */
export function mustAt(deps, method, params, options = {}) {
  const result = callAt(deps, method, params, options);
  if (!result.ok) throw new Error(`${method}:${result.error}:${result.message ?? ""}`);
  return result.data;
}

/** 建立与 preload 同形的桥接对象；每个方法都返回 OperationResult，不做页面侧推断。 */
export function createBridge(deps, context = pageContext) {
  const bridge = {};
  for (const [name, method] of Object.entries(METHODS)) {
    bridge[name] = /** 转交一次真实派发调用；修订号与预加载层一样写进请求信封。 */ function invoke(params, expectedRevision) {
      return Promise.resolve(callAt(deps, method, params ?? {}, { expectedRevision, context }));
    };
  }
  bridge.checkAnswerPermission = /** 与预加载一致：只读检查，检查编号固定不存在，任何情况下都不写答复。 */ function checked(params) {
    return Promise.resolve(callAt(deps, "question.answer",
      { projectId: params?.projectId, questionId: "permission-check" }, { expectedRevision: 0, context }));
  };
  bridge.notifyDesktop = /** 桌面通知不进入业务数据面，核对时按未接入处理。 */ function notified() {
    return Promise.resolve({ ok: true, data: { delivered: false } });
  };
  return bridge;
}

/** 在指定隔离目录打开真实数据库并登记采集上下文；返回运行依赖、数据目录与上下文。 */
export function openService(dataDirectory, workspace, nativeDirectoryChoice = null) {
  const helperScript = join(process.cwd(), "packages", "collectors", "windows", "protect.ps1");
  const collector = { ingressPort: 0, helperScript,
    roots: prepareConfigRoot(helperScript, join(workspace, "collector-config")) };
  setActiveCollector(collector);
  const database = openDatabase(dataDirectory);
  const deps = { database, collector, dataDirectory,
    runtime: { servicePid: process.pid, nodeVersion: process.version, electronVersion: "未启动 Electron" } };
  const context = { ...pageContext, nativeDirectoryChoice };
  return { deps, context, bridge: createBridge(deps, context) };
}

/** 关闭数据库连接；重复关闭不报错，隔离目录由调用方清理。 */
export function closeService(service) {
  try {
    service.deps.database.close();
  } catch {
    // 已关闭的连接不再重复关闭。
  }
}
