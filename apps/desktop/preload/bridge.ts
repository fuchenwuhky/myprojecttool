import { contextBridge, ipcRenderer } from "electron";
import type { DiagnosticBridge } from "../../../packages/contracts/bridge.js";
import type { OperationResult } from "../../../packages/contracts/common/result.js";
import { failure } from "../../../packages/contracts/common/result.js";
import { PROTOCOL_VERSION, type Method } from "../../../packages/contracts/common/protocol.js";
import { ANSWER_OPEN_CHANNEL, ANSWER_SAVED_CHANNEL } from "../../../packages/contracts/question/answer-surface.js";

/** 固定通道名；页面只能发到这里，其他通道与方法都由主进程拒绝。 */
const channel = "myprojecttool:request";

/** 只发送一次受限调用：自行生成请求编号，异常返回稳定失败，不把异常交给页面。 */
async function send(method: Method, params: Record<string, unknown>, expectedRevision?: number): Promise<OperationResult<unknown>> {
  const requestId = globalThis.crypto.randomUUID();
  const request = expectedRevision === undefined
    ? { protocolVersion: PROTOCOL_VERSION, requestId, method, params }
    : { protocolVersion: PROTOCOL_VERSION, requestId, method, params, expectedRevision };
  try {
    return await ipcRenderer.invoke(channel, request) as OperationResult<unknown>;
  } catch {
    return failure(requestId, "SERVICE_UNAVAILABLE");
  }
}

/** 把结果按调用方声明的类型返回；形状由主进程与业务进程校验，页面不做信任判断。 */
function typed<T>(result: Promise<OperationResult<unknown>>): Promise<OperationResult<T>> {
  return result as Promise<OperationResult<T>>;
}

const bridge: DiagnosticBridge = {
  getStatus: /** 读取实际运行与保存状态。 */ () => typed(send("system.getStatus", {})),
  getCapabilities: /** 读取当前入口的能力清单，只用于入口可见性。 */ () => typed(send("system.capabilities", {})),
  chooseProjectDirectory: /** 请求可信原生目录选择器登记目录。 */ (params) => typed(send("system.chooseProjectDirectory", { purpose: params.purpose })),
  getOperationResult: /** 用原请求编号查询已保存结果。 */ (params) => typed(send("operation.getResult", { requestId: params.requestId })),
  saveProject: /** 保存唯一项目与周期。 */ (params, expectedRevision) => typed(send("project.save", params, expectedRevision)),
  readProject: /** 读取项目关系快照。 */ () => typed(send("project.read", {})),
  /** 列出项目并标出当前项目。 */
  listProjects: /** 列出项目与当前标记。 */ () => send("project.list", {}),
  /** 登记新项目。 */
  registerProject: /** 登记新项目。 */ (params, expectedRevision) => send("project.register", params, expectedRevision),
  /** 切换当前项目。 */
  setCurrentProject: /** 切换当前项目。 */ (params, expectedRevision) => send("project.setCurrent", params, expectedRevision),
  /** 扫描项目根规范。 */
  scanProject: /** 扫描项目根规范。 */ (params) => send("project.scan", params),
  /** 按批次读取扫描账本。 */
  scanList: /** 按批次读取扫描账本。 */ (params) => send("scan.list", params),
  /** 工作台看板聚合。 */
  assignObservation: /** 归属待核对记录。 */ (params) => send("observation.assign", params),
  projectOverview: /** 项目总览。 */ (params) => send("project.overview", params),
  createAndInitProject: /** 创建并初始化项目。 */ (params) => send("project.createAndInit", params),
  removeProject: /** 移除空项目登记。 */ (params) => send("project.remove", params),
  initExistingProject: /** 补初始化。 */ (params) => send("project.initExisting", params),
  listTemplates: /** 内置模板清单。 */ (params) => send("templates.list", params),
  previewTemplate: /** 模板应用只读预演。 */ (params) => send("templates.preview", params),
  applyTemplate: /** 应用模板。 */ (params) => send("templates.apply", params),
  projectRoles: /** 项目角色与在职任职数。 */ (params) => send("project.roles", params),
  indexDocs: /** 仓库文档索引。 */ (params) => send("docs.index", params),
  createSignature: /** 写入智能体签名。 */ (params) => send("signature.create", params),
  listSignatures: /** 列出智能体签名。 */ (params) => send("signature.list", params),
  notifyDesktop: /** 系统通知。 */ (payload) => ipcRenderer.invoke("c02:notify", payload),
  openAnswerSurface: /** 请求主进程打开答复窗口；页面只提供项目与问题编号，不提供身份。 */ (params) =>
    ipcRenderer.invoke(ANSWER_OPEN_CHANNEL, { projectId: params.projectId, questionId: params.questionId })
      .catch(/** 主进程不可达时如实报告没有打开。 */ () => ({ opened: false, reason: "主进程没有响应" })),
  onAnswerSaved: /** 订阅答复保存事件；只接收问题编号，返回取消订阅函数。 */ (listener) => {
    const handler = /** 把主进程事件转给页面订阅者。 */ (_event: unknown, payload: { questionId: string }) => listener(payload);
    ipcRenderer.on(ANSWER_SAVED_CHANNEL, handler);
    return /** 取消本次订阅，避免窗口重绘后重复刷新。 */ () => { ipcRenderer.removeListener(ANSWER_SAVED_CHANNEL, handler); };
  },
  listNotifications: /** 通知列表。 */ (params) => send("notifications.list", params),
  syncNotifications: /** 扫描完成事件。 */ (params) => send("notifications.sync", params),
  markNotificationsRead: /** 标记已读。 */ (params) => send("notifications.read", params),
  listQuestions: /** 问答列表。 */ (params) => send("question.list", params),
  readQuestion: /** 问答详情。 */ (params) => send("question.read", params),
  checkAnswerPermission: /** 只读检查答复权限；检查编号不存在，任何情况下都不写入答复。 */ (params) =>
    typed(send("question.answer", { projectId: params.projectId, questionId: "permission-check" }, 0)),
  docsTree: /** 文档馆分类树。 */ (params) => send("docs.tree", params),
  docsList: /** 文档馆列表。 */ (params) => send("docs.list", params),
  docsSearch: /** 文档馆搜索。 */ (params) => send("docs.search", params),
  readDoc: /** 读取仓库文档正文。 */ (params) => send("docs.read", params),
  saveDoc: /** 保存仓库文档正文；修订号随信封，缺失时服务端拒绝。 */ (params, expectedRevision) =>
    send("docs.save", params, expectedRevision),
  restoreDoc: /** 按备份引用恢复文档正文。 */ (params, expectedRevision) =>
    send("docs.restore", params, expectedRevision),
  listPlanDocs: /** 计划书清单。 */ (params) => send("docs.plans", params),
  listDeliveryFiles: /** 交付产物清单。 */ (params) => send("docs.deliveries", params),
  readGit: /** 读取仓库分支与提交。 */ (params) => send("git.read", params),
  listEvidence: /** 列出证据文件与哈希。 */ (params) => send("evidence.list", params),
  seedNodes: /** 从计划生成节点。 */ (params) => send("node.seed", params),
  nodeTree: /** 读取节点树。 */ (params) => send("node.tree", params),
  nodeDetail: /** 读取节点详情。 */ (params) => send("node.detail", params),
  workbenchSummary: /** 读取工作台聚合。 */ (params) => send("workbench.summary", params),
  listAgentRoots: /** 列出采集根目录。 */ () => send("agent.listRoots", {}),
  setAgentRoot: /** 登记采集根目录。 */ (params) => send("agent.setRoot", params),
  removeAgentRoot: /** 移除采集根目录。 */ (params) => send("agent.removeRoot", params),
  scanGemini: /** 扫描 Gemini brain 目录并入库。 */ (params) => send("agent.scanGemini", params),
  scanCodex: /** 扫描 Codex 日志并入库。 */ (params) => send("agent.scanCodex", params),
  autoConnectAgents: /** 接入最近使用的智能体。 */ (params) => send("agent.autoConnect", params),
  scanQoder: /** 扫描 Qoder 日志并入库。 */ (params) => send("agent.scanQoder", params),
  saveTask: /** 保存任务及其依赖。 */ (params, expectedRevision) => typed(send("task.save", params, expectedRevision)),
  listTasks: /** 读取任务列表。 */ (params) => typed(send("task.list", { ...params })),
  savePlanRevision: /** 追加计划版本。 */ (params) => typed(send("plan.saveRevision", params)),
  readPlan: /** 读取计划版本或最新版本。 */ (params) => typed(send("plan.read", { ...params })),
  saveRole: /** 保存角色。 */ (params, expectedRevision) => typed(send("role.save", params, expectedRevision)),
  listRoles: /** 读取角色列表。 */ (params) => typed(send("role.list", { ...params })),
  saveAssignment: /** 建立任职。 */ (params) => typed(send("assignment.save", params)),
  endAssignment: /** 结束任职。 */ (params, expectedRevision) => typed(send("assignment.end", params, expectedRevision)),
  listAssignments: /** 读取任职列表。 */ (params) => typed(send("assignment.list", { ...params })),
  assignmentActivity: /** 按任职读取四类记录条数。 */ (params) => typed(send("assignment.activity", { ...params })),
  registerSource: /** 登记来源。 */ (params) => typed(send("source.register", params)),
  readSources: /** 读取来源。 */ (params) => typed(send("source.read", { ...params })),
  setSourceEnabled: /** 启用或停用来源。 */ (params, expectedRevision) => typed(send("source.setEnabled", params, expectedRevision)),
  bindRun: /** 建立运行与阶段绑定。 */ (params) => typed(send("run.bind", params)),
  readRun: /** 读取运行与绑定区间。 */ (params) => typed(send("run.read", { ...params })),
  observationKinds: /** 按类型统计记录。 */ (params) => send("observation.kinds", params),
  observationSessions: /** 按会话统计记录。 */ (params) => send("observation.sessions", params),
  listObservations: /** 读取观察摘要。 */ (params) => typed(send("observation.list", { ...params })),
  listAudit: /** 读取更改历史。 */ (params) => typed(send("audit.list", { ...params }))
};

contextBridge.exposeInMainWorld("myprojecttool", Object.freeze(bridge));
