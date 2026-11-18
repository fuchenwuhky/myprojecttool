import { PROTOCOL_VERSION, type Method, type RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail, failure, OperationError, success, type OperationResult } from "../../contracts/common/result.js";
import type { SystemStatus } from "../../contracts/common/status.js";
import { optionalText, readLimit, requireText } from "../../contracts/common/validate.js";
import type { AuditPage } from "../../contracts/observation/audit.js";
import type { ProjectSnapshot, TaskPage } from "../../contracts/project/project.js";
import { listChanges, recordChange } from "../audit/audit.js";
import { endAssignment, listAssignments, saveAssignment } from "../identity/assignments/assignment.js";
import { assignmentActivity } from "../identity/assignments/activity.js";
import { readRoles, saveRole } from "../identity/roles/role.js";
import { listObservations, observationKinds, observationSessions } from "../observations/observation.js";
import type { CollectorContext } from "../observations/config.js";
import { executeOperation, readOperationResult, type OperationOutcome } from "../operations/result.js";
import { readJournal, recoverFileOperation } from "../operations/file-operation.js";
import { readDotC01 } from "../dotc01/spec.js";
import type { Capability } from "../../contracts/identity/capabilities.js";
import type { TrustedContext } from "../permissions/context.js";
import { hasCapability } from "../permissions/context.js";
import { requireProject, requireProjectGrant } from "../permissions/scope.js";
import { readPlan, savePlanRevision } from "../projects/plans/plan.js";
import { registerDirectoryGrant, saveProject } from "../projects/project.js";
import { listProjects, registerProject, setCurrentProject } from "../projects/register.js";
import { scanProjectWithLedger } from "../scan/project.js";
import { recordAgentScan } from "../scan/agent.js";
import { listScanLedger } from "../scan/read.js";
import { workbenchSummary } from "../workbench/summary.js";
import { detailWithStatus, treeWithStatus } from "../nodes/status.js";
import { seedNodesFromPlan } from "../nodes/seed.js";
import { listEvidence } from "../evidence/list.js";
import { docsList, docsSearch, docsTree, invalidateDocsIndex, listDeliveryFiles, listPlanDocs, rebuildDocsIndex } from "../docs/list.js";
import { saveDocOperation, restoreDocOperation } from "../docs/save.js";
import { attachVersionLinks, readDocument } from "../docs/version.js";
import { projectOverview, projectRoles } from "../overview/aggregate.js";
import { applyTemplate, createAndInit, initExisting, previewInit } from "../init/create.js";
import { listTemplates, readVariables } from "../init/templates.js";
import { buildTemplatePreview } from "../init/preview.js";
import { removeProject } from "../projects/remove.js";
import { deriveNotices, markRead, notificationsFromRequest } from "../notifications/notify.js";
import { recordReceipt } from "../notifications/receipt.js";
import { createQuestion } from "../questions/create.js";
import { questionWrite } from "./question-entry.js";
import { answerQuestion, revokeQuestion } from "../questions/decide.js";
import { ackQuestion, receiveQuestion, resultQuestion } from "../questions/relay.js";
import { questionDetailFromRequest, questionPageFromRequest } from "../questions/read.js";
import { createSignatureFromParams } from "../signature/sign.js";
import { signaturePageFromRequest } from "../signature/page.js";
import { startReport } from "../report/start.js";
import { deliverReport } from "../report/deliver.js";
import { recordApproval } from "../approval/record.js";
import { recordReview } from "../review/record.js";
import { readGitLog } from "../git/log.js";
import { assignObservation } from "../attribution/assign.js";
import { scanQoderRoot } from "../../collectors/adapters/qoder/scan.js";
import { scanCodexRoot } from "../../collectors/adapters/codex/scan.js";
import { scanGeminiRoot } from "../../collectors/adapters/gemini/scan.js";
import { readAgentRoots } from "../agents/autoscan.js";
import { AGENT_KINDS, codexRootConflict, removeAgentRoot, upsertAgentRoot, type AgentKind } from "../agents/roots.js";
import { autoConnectAgents } from "../agents/autoconnect.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { readProjectSnapshot } from "../projects/snapshot.js";
import { listTasks, saveTask } from "../projects/tasks/task.js";
import { bindRun, readRun } from "../runs/run.js";
import { readSources, registerSource, setSourceEnabled } from "../sources/source.js";
import { revokeSourcesWithoutGrant } from "../sources/revocation.js";
import type { ServiceDatabase } from "../storage/database.js";
import { readProbeSummary } from "../storage/probe.js";

/** 服务依赖：真实数据库、采集侧上下文与运行环境信息，由业务进程入口提供。 */
export interface ServiceDeps {
  readonly database: ServiceDatabase;
  /** 数据目录：当前项目指针与运行状态落在这里。 */
  readonly dataDirectory: string;
  readonly collector: CollectorContext | null;
  readonly runtime: { readonly servicePid: number; readonly nodeVersion: string; readonly electronVersion: string };
}

export type Handler = (deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext) => OperationResult<unknown>;
export type WriteAction = (deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext) => OperationOutcome<unknown>;

/** 把写入动作包装成统一入口：先核本次入口的能力位，再请求去重、事务内保存结果、失败另记稳定编号。 */
function write(action: WriteAction, capability: Capability = "edit"): Handler {
  return /** 执行一次写入动作并返回已保存的结果。 */ (deps, request, context) => {
    if (!hasCapability(context, capability)) return failure(request.requestId, "PERMISSION_DENIED");
    return executeOperation(deps.database, request, context.entry, /** 调用实际写入动作。 */ () => action(deps, request, context));
  };
}

/** 只读操作直接返回已取得的数据；读取不产生对象，也不写操作结果表。 */
function readOnly(request: RequestEnvelope, data: unknown): OperationResult<unknown> {
  return success(request.requestId, null, null, data);
}

/** 读取项目、周期与任务的关系快照。 */
function projectRead(deps: ServiceDeps): ProjectSnapshot {
  return readProjectSnapshot(deps.database);
}

/** 读取项目下的任务列表，条数按列表上限校验。 */
function taskList(deps: ServiceDeps, request: RequestEnvelope): TaskPage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(deps.database, projectId);
  return listTasks(deps.database, projectId, readLimit(request.params.limit), optionalText(request.params.cursor, 512));
}

/** 读取更改历史；未提供对象编号时返回项目全部记录。 */
function auditList(deps: ServiceDeps, request: RequestEnvelope): AuditPage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(deps.database, projectId);
  const objectId = optionalText(request.params.objectId, 64);
  return listChanges(deps.database, { projectId, objectId, limit: readLimit(request.params.limit), cursor: optionalText(request.params.cursor, 512) });
}

/** 读取已保存的操作结果；只登记了文件阶段时按磁盘实况补记，未找到不触发写入。 */
function operationRead(deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext): OperationResult<unknown> {
  const requestId = requireText(request.params.requestId, 64);
  const saved = readOperationResult(deps.database, requestId);
  if (saved.ok || saved.error !== "NOT_FOUND") return saved;
  const row = readJournal(deps.database, requestId);
  if (row === null) return saved;
  let authorize: (() => void) | undefined;
  try {
    const project = requireProject(deps.database, row.project_id);
    requireProjectGrant(deps.database, project);
    authorize = /** 恢复前复核当前授权。 */ () => { requireProjectGrant(deps.database, requireProject(deps.database, row.project_id)); };
  } catch {
    return failure(requestId, "RESULT_UNKNOWN");
  }
  const recovered = recoverFileOperation(deps.database, requestId, context.entry, { subject: context.entry, authorize });
  return recovered ?? saved;
}

/** 读取固定状态：真实引擎、结构版本与探针统计。 */
function getStatus(deps: ServiceDeps, request: RequestEnvelope): OperationResult<unknown> {
  const probe = readProbeSummary(deps.database);
  const status: SystemStatus = { protocolVersion: PROTOCOL_VERSION, servicePid: deps.runtime.servicePid,
    nodeVersion: deps.runtime.nodeVersion, electronVersion: deps.runtime.electronVersion,
    sqliteVersion: probe.sqliteVersion, schemaVersion: probe.schemaVersion, savedProbeCount: probe.savedProbeCount,
    oldestProbeTime: probe.oldestProbeTime, receivedAt: new Date().toISOString() };
  return success(request.requestId, null, null, status);
}

/** 采集类写入在进入业务事务之前先复核目录授权（G01／V02）：撤销在独立事务内提交，
 *  随后的业务动作无论成功还是失败都不会回滚本次停用与身份撤销。
 *  配置失效写入失败时不隐藏：以 SERVICE_UNAVAILABLE 结束本次请求，数据库状态保持不变，下次复核会重试。 */
function reconcileBeforeWrite(deps: ServiceDeps): void {
  const report = revokeSourcesWithoutGrant(deps.database, deps.collector, "写入前核对目录授权");
  if (report.configFailures > 0) fail("SERVICE_UNAVAILABLE");
}

/** 目录选择：只有主进程原生选择器给出路径时才登记授权引用，取消返回明确结果。 */
function chooseDirectory(deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext): OperationOutcome<unknown> {
  const purpose = optionalText(request.params.purpose, 50) ?? "project-directory";
  if (context.nativeDirectoryChoice === null) {
    return { objectId: null, revision: null, data: { cancelled: true, grant: null } };
  }
  const grant = registerDirectoryGrant(deps.database, purpose, context.nativeDirectoryChoice, context.entry);
  return { objectId: grant.id, revision: null, data: { cancelled: false, grant } };
}
/** 按项目 id 取根路径并扫描；项目不存在按未找到拒绝。 */
function projectScan(deps: ServiceDeps, request: RequestEnvelope): unknown {
  const projectId = requireText(request.params.projectId, 64);
  const item = listProjects(deps.database, deps.dataDirectory)
    .find(/** 定位目标项目。 */ (entry) => entry.id === projectId);
  if (item === undefined) fail("NOT_FOUND");
  return scanProjectWithLedger(deps.database, projectId, item.rootPath);
}

/** 取已登记项目的根目录；不存在按未找到拒绝。 */
function projectRootOf(deps: ServiceDeps, projectId: string): string {
  const item = listProjects(deps.database, deps.dataDirectory)
    .find(/** 定位目标项目。 */ (entry) => entry.id === projectId);
  if (item === undefined) fail("NOT_FOUND");
  return item.rootPath;
}
const handlers: Readonly<Record<Method, Handler>> = {
  "system.getStatus": getStatus,
  "system.capabilities": /** 当前入口的可信能力清单；页面只据此决定入口可见性，不写任何记录。 */ (deps, request, context) =>
    readOnly(request, { entry: context.entry, capabilities: [...context.capabilities] }),
  "system.chooseProjectDirectory": write(chooseDirectory),
  "operation.getResult": operationRead,
  "project.save": write(/** 保存唯一项目与周期；属于初始化权限。 */ (deps, request, context) => saveProject(deps.database, request, context.entry), "init"),
  "project.read": /** 转交项目关系快照读取。 */ (deps, request) => readOnly(request, projectRead(deps)),
  "project.list": /** 列出项目并标出当前项目。 */ (deps, request) => readOnly(request, { items: listProjects(deps.database, deps.dataDirectory) }),
  "project.register": write(/** 登记新项目与首个周期；属于初始化权限。 */ (deps, request, context) => ({ objectId: null, revision: 1, data: registerProject(deps.database, deps.dataDirectory, request, { entry: context.entry }) }), "init"),
  "agent.autoConnect": write(/** 探测并接入最近使用的智能体。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const sourceId = requireText(request.params.sourceId, 64);
    const source = deps.database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
    if (!source || source.project_id !== projectId) fail("SCOPE_DENIED");
    const data = autoConnectAgents(deps.database, deps.dataDirectory, sourceId);
    return { objectId: sourceId, revision: null, data };
  }, "source"),
  "agent.listRoots": /** 列出已登记的采集根目录。 */ (deps, request) => readOnly(request, { roots: readAgentRoots(deps.dataDirectory) }),
  "agent.setRoot": write(/** 登记或更新采集根目录。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const sourceId = requireText(request.params.sourceId, 64);
    const agent = requireText(request.params.agent, 16);
    if (!(AGENT_KINDS as readonly string[]).includes(agent)) fail("INVALID_INPUT");
    const rootDir = requireText(request.params.rootDir, 512);
    const source = deps.database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
    if (!source || source.project_id !== projectId) fail("SCOPE_DENIED");
    const root = { sourceId, agent: agent as AgentKind, rootDir };
    const roots = upsertAgentRoot(deps.dataDirectory, root);
    if (roots === null) fail(codexRootConflict(deps.dataDirectory, root) ? "ROOT_CONFLICT" : "INVALID_INPUT");
    return { objectId: sourceId, revision: null, data: { roots } };
  }, "source"),
  "agent.removeRoot": write(/** 移除采集根目录登记。 */ (deps, request) => {
    const sourceId = requireText(request.params.sourceId, 64);
    const agent = requireText(request.params.agent, 16);
    const roots = removeAgentRoot(deps.dataDirectory, sourceId, agent);
    if (roots === null) fail("STORAGE_UNAVAILABLE");
    return { objectId: sourceId, revision: null, data: { roots } };
  }, "source"),
  "agent.scanGemini": write(/** 扫描 Gemini brain 目录并增量入库。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const sourceId = requireText(request.params.sourceId, 64);
    const rootDir = requireText(request.params.rootDir, 512);
    const source = deps.database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
    if (!source || source.project_id !== projectId) fail("SCOPE_DENIED");
    const data = recordAgentScan(deps.database, { projectId, sourceId, agent: "gemini", rootDir },
      /** 扫描并记账。 */ () => scanGeminiRoot(deps.database, { sourceId, rootDir }));
    return { objectId: sourceId, revision: null, data };
  }, "source"),
  "agent.scanCodex": write(/** 扫描目录内 Codex 日志并增量入库。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const sourceId = requireText(request.params.sourceId, 64);
    const rootDir = requireText(request.params.rootDir, 512);
    const source = deps.database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
    if (!source || source.project_id !== projectId) fail("SCOPE_DENIED");
    const data = recordAgentScan(deps.database, { projectId, sourceId, agent: "codex", rootDir },
      /** 扫描并记账。 */ () => scanCodexRoot(deps.database, { sourceId, rootDir,
        offsetDir: join(deps.dataDirectory, "codex-offsets", sourceId) }));
    return { objectId: sourceId, revision: null, data };
  }, "source"),
  "agent.scanQoder": write(/** 扫描目录内 Qoder 日志并增量入库。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const sourceId = requireText(request.params.sourceId, 64);
    const rootDir = requireText(request.params.rootDir, 512);
    const source = deps.database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
    if (!source || source.project_id !== projectId) fail("SCOPE_DENIED");
    const data = recordAgentScan(deps.database, { projectId, sourceId, agent: "qoder", rootDir },
      /** 扫描并记账。 */ () => scanQoderRoot(deps.database, { sourceId, rootDir,
        offsetDir: join(deps.dataDirectory, "qoder-offsets", sourceId) }));
    return { objectId: sourceId, revision: null, data };
  }, "source"),
  "observation.kinds": /** 按事件类型统计数量，供筛选下拉。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, { items: observationKinds(deps.database, projectId) });
  },
  "observation.sessions": /** 按会话统计记录数量。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, { items: observationSessions(deps.database, projectId) });
  },
  "observation.assign": write(/** 把待核对观察归属到指定阶段与任职。 */ (deps, request, context) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    const data = assignObservation(deps.database, projectId, request, context.entry);
    return { objectId: data.observationId, revision: null, data };
  }, "attribute"),
  "git.read": /** 只读仓库分支与提交；分页游标绑定项目与分支，不做任何写或 diff。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, readGitLog(projectRootOf(deps, projectId),
      optionalText(request.params.branch, 120) ?? null, readLimit(request.params.limit),
      { cursor: optionalText(request.params.cursor, 512), scope: `git.read|${projectId}` }));
  },
  "project.overview": /** 项目总览：任务/阶段/角色/记录/来源/最近活动。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const data = projectOverview(deps.database, projectId);
    if (data === null) fail("NOT_FOUND");
    return readOnly(request, data);
  },
  "project.createAndInit": /** 创建并初始化项目：核目录授权与预演哈希后写文件并登记。 */ (deps, request, context) => {
    if (!hasCapability(context, "init")) return failure(request.requestId, "PERMISSION_DENIED");
    return createAndInit(deps.database, deps.dataDirectory, request, context.entry);
  },
  "project.previewInit": /** 初始化只读预演：新项目给候选编号，已有项目读库内名称与授权目录。 */ (deps, request) =>
    readOnly(request, previewInit(deps.database, request)),
  "project.remove": write(/** 移除空项目登记。 */ (deps, request, context) => {
    const projectId = requireText(request.params.projectId, 64);
    const data = removeProject(deps.database, deps.dataDirectory, projectId, context.entry);
    return { objectId: projectId, revision: null, data };
  }, "init"),
  "project.initExisting": /** 对已登记项目补初始化；先核当前授权，已有但半初始化/旧格式/未知版本不覆盖。 */ (deps, request, context) => {
    if (!hasCapability(context, "init")) return failure(request.requestId, "PERMISSION_DENIED");
    const projectId = requireText(request.params.projectId, 64);
    const project = requireProject(deps.database, projectId);
    requireProjectGrant(deps.database, project);
    const root = projectRootOf(deps, projectId);
    if (existsSync(join(root, ".c01"))) {
      const spec = readDotC01(root);
      if (spec.legacy || spec.unknownVersion || spec.issues.length > 0) fail("CONFLICT_VERSION");
    }
    return initExisting(deps.database, request, context.entry, { root, projectId, name: project.name });
  },
  "templates.list": /** 内置模板固定清单：来源、许可、版本、哈希与变量。 */ (deps, request) =>
    readOnly(request, { items: listTemplates() }),
  "templates.preview": /** 模板应用只读预演：按当前磁盘给出创建/跳过/冲突。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProjectGrant(deps.database, requireProject(deps.database, projectId));
    return readOnly(request, buildTemplatePreview(requireText(request.params.templateId, 40),
      projectRootOf(deps, projectId), readVariables(request.params.variables),
      optionalText(request.params.preparedAt, 40) ?? new Date().toISOString()));
  },
  "templates.apply": /** 应用模板到项目：核预演哈希与目录授权后逐文件创建或跳过。 */ (deps, request, context) => {
    if (!hasCapability(context, "init")) return failure(request.requestId, "PERMISSION_DENIED");
    const projectId = requireText(request.params.projectId, 64);
    requireProjectGrant(deps.database, requireProject(deps.database, projectId));
    return applyTemplate(deps.database, request, context.entry,
      { root: projectRootOf(deps, projectId), projectId });
  },
  "notifications.list": /** 消息列表：五类分开展示，可按未读筛选并用绑定游标翻页。 */ (deps, request) =>
    readOnly(request, notificationsFromRequest(deps.database, request.params)),
  "notifications.sync": write(/** 从已落盘事件重新派生消息；重复调用不新增重复条目。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return { objectId: projectId, revision: null, data: { created: deriveNotices(deps.database, projectId) } };
  }),
  "notifications.read": write(/** 用户标记已读；显示与点击回执不写这里。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    const id = optionalText(request.params.id, 64) ?? null;
    return { objectId: id ?? projectId, revision: null, data: { read: markRead(deps.database, projectId, id) } };
  }),
  "notifications.receipt": write(/** 主进程登记显示、失败与点击；平台回执不等于用户已读。 */ (deps, request, context) => {
    const data = recordReceipt(deps.database, request.params, context);
    return { objectId: data.receipt.id, revision: null, data };
  }, "read"),
  "question.create": questionWrite(/** 授权来源以自己的任职与任务提问。 */ (deps, request, context) =>
    createQuestion(deps.database, request, context), "source"),
  "question.list": /** 问答列表：按状态、来源与任务筛选，游标绑定项目。 */ (deps, request) =>
    readOnly(request, questionPageFromRequest(deps.database, request.params)),
  "question.read": /** 问答详情：问题、答复与全部回传同源给出。 */ (deps, request) =>
    readOnly(request, questionDetailFromRequest(deps.database, request.params)),
  "question.answer": questionWrite(/** 可信用户答复；修订或版本不符拒绝，来源不能自答。 */ (deps, request, context) =>
    answerQuestion(deps.database, request, context), "manage"),
  "question.revoke": questionWrite(/** 可信用户撤回；未终态才可撤回，原边界恢复。 */ (deps, request, context) =>
    revokeQuestion(deps.database, request, context), "manage"),
  "question.receive": questionWrite(/** 来源按原任职接收，ACK 前不声称已执行。 */ (deps, request, context) =>
    receiveQuestion(deps.database, request, context), "source"),
  "question.ack": questionWrite(/** 来源确认收到；ACK 不是执行结果。 */ (deps, request, context) =>
    ackQuestion(deps.database, request, context), "source"),
  "question.result": questionWrite(/** 来源回传声明结果；未经独立验收。 */ (deps, request, context) =>
    resultQuestion(deps.database, request, context), "source"),
  "signature.create": write(/** 写入签名；必须挂在本项目开工记录上，认证状态固定为声明。 */ (deps, request) =>
    createSignatureFromParams(deps.database, request.params)),
  "signature.list": /** 签名页：开工、交付、观察与身份核对同源分页。 */ (deps, request) =>
    readOnly(request, signaturePageFromRequest(deps.database, request.params)),
  "project.roles": /** 项目角色与在职任职数。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, { items: projectRoles(deps.database, projectId) });
  },
  "docs.index": /** 仓库文档索引（全部分类与数量，不按类截断）；显式重建，附真实保存版本。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const root = projectRootOf(deps, projectId);
    const index = rebuildDocsIndex(root);
    return readOnly(request, { items: attachVersionLinks(deps.database, projectId, root, index.items),
      totals: index.totals });
  },
  "docs.read": /** 读取文档正文或指定版本；越界/类型/超限按稳定编号拒绝。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, readDocument(deps.database, projectRootOf(deps, projectId), projectId,
      { path: requireText(request.params.path, 512), versionId: optionalText(request.params.versionId, 64) }));
  },
  "docs.restore": /** 按同一路径的历史备份恢复；批准版拒绝，只生成新草稿。 */ (deps, request, context) => {
    if (!hasCapability(context, "edit")) return failure(request.requestId, "PERMISSION_DENIED");
    const projectId = requireText(request.params.projectId, 64);
    const project = requireProject(deps.database, projectId);
    requireProjectGrant(deps.database, project);
    const authorize = /** 替换前复核当前授权。 */ () => { requireProjectGrant(deps.database, requireProject(deps.database, projectId)); };
    const root = projectRootOf(deps, projectId);
    const result = restoreDocOperation({ database: deps.database, request, root,
      entry: context.entry, subject: context.entry, authorize });
    if (result.ok) invalidateDocsIndex(root);
    return result;
  },
  "docs.tree": /** 文档馆分类树。 */ (deps, request) => readOnly(request, { items: docsTree(projectRootOf(deps, requireText(request.params.projectId, 64))) }),
  "docs.list": /** 文档馆列表：分类/关键词过滤后按游标分页。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, docsList(projectRootOf(deps, projectId), { category: optionalText(request.params.category, 40),
      query: optionalText(request.params.query, 200), limit: readLimit(request.params.limit),
      cursor: optionalText(request.params.cursor, 512) }));
  },
  "docs.search": /** 文档全文检索：文件名、标题与正文命中，按游标分页。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, docsSearch(projectRootOf(deps, projectId), { category: optionalText(request.params.category, 40),
      query: requireText(request.params.query, 200), limit: readLimit(request.params.limit),
      cursor: optionalText(request.params.cursor, 512) }));
  },
  "docs.save": /** 保存文档：核编辑能力、项目范围、基线哈希与固定修订后持久写入。 */ (deps, request, context) => {
    if (!hasCapability(context, "edit")) return failure(request.requestId, "PERMISSION_DENIED");
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    const authorize = /** 替换前与恢复前复核当前授权。 */ () => { requireProjectGrant(deps.database, requireProject(deps.database, projectId)); };
    authorize();
    const root = projectRootOf(deps, projectId);
    const result = saveDocOperation({ database: deps.database, request, root,
      entry: context.entry, subject: context.entry, authorize });
    if (result.ok) invalidateDocsIndex(root);
    return result;
  },
  "docs.plans": /** 仓库内计划书清单，附真实保存版本。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    const root = projectRootOf(deps, projectId);
    return readOnly(request, { items: attachVersionLinks(deps.database, projectId, root, listPlanDocs(root)) });
  },
  "docs.deliveries": /** 仓库内交付产物清单，附真实保存版本。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    const root = projectRootOf(deps, projectId);
    return readOnly(request, { items: attachVersionLinks(deps.database, projectId, root, listDeliveryFiles(root)) });
  },
  "evidence.list": /** 证据清单：实算 SHA-256，按内容关联版本，游标分页。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProject(deps.database, projectId);
    return readOnly(request, listEvidence(deps.database, projectRootOf(deps, projectId), { projectId,
      limit: readLimit(request.params.limit), cursor: optionalText(request.params.cursor, 512) }));
  },
  "node.seed": write(/** 从计划阶段生成 .c01 节点；先核当前授权，未知版本不覆盖。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    requireProjectGrant(deps.database, requireProject(deps.database, projectId));
    const data = seedNodesFromPlan(deps.database, projectId, projectRootOf(deps, projectId));
    return { objectId: projectId, revision: null, data };
  }),
  "node.tree": /** 读取节点树并附同源状态。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    return readOnly(request, treeWithStatus(deps.database, projectId, projectRootOf(deps, projectId)));
  },
  "node.detail": /** 读取单节点详情并附同源状态。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    const detail = detailWithStatus(deps.database, projectId, projectRootOf(deps, projectId),
      requireText(request.params.nodeId, 64));
    if (detail === null) fail("NOT_FOUND");
    return readOnly(request, detail);
  },
  "workbench.summary": /** 工作台看板聚合与同源状态。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    return readOnly(request, workbenchSummary(deps.database, projectId, { root: projectRootOf(deps, projectId) }));
  },
  "project.scan": write(/** 扫描项目根内 .c01 与证据目录，结果按批次入账。 */ (deps, request) => {
    const projectId = requireText(request.params.projectId, 64);
    return { objectId: projectId, revision: null, data: projectScan(deps, request) };
  }, "read"),
  "scan.list": /** 读取扫描批次或单批次逐项结果。 */ (deps, request) => readOnly(request, listScanLedger(deps.database, request)),
  "project.setCurrent": write(/** 切换当前项目。 */ (deps, request, context) => { setCurrentProject(deps.database, deps.dataDirectory, requireText(request.params.projectId, 64), context.entry); return { objectId: request.params.projectId as string, revision: null, data: { isCurrent: true } }; }, "init"),
  "task.save": write(/** 保存任务及其依赖。 */ (deps, request, context) => saveTask(deps.database, request, context.entry)),
  "task.list": /** 转交任务列表读取。 */ (deps, request) => readOnly(request, taskList(deps, request)),
  "plan.saveRevision": write(/** 追加计划新版本。 */ (deps, request, context) => savePlanRevision(deps.database, request, context.entry)),
  "plan.read": /** 转交计划版本读取。 */ (deps, request) => readOnly(request, readPlan(deps.database, request)),
  "role.save": write(/** 保存角色。 */ (deps, request, context) => saveRole(deps.database, request, context.entry)),
  "role.list": /** 转交角色列表读取。 */ (deps, request) => readOnly(request, readRoles(deps.database, request)),
  "assignment.save": write(/** 建立任职。 */ (deps, request, context) => saveAssignment(deps.database, request, context.entry)),
  "assignment.end": write(/** 结束任职。 */ (deps, request, context) => endAssignment(deps.database, request, context.entry)),
  "assignment.list": /** 转交任职列表读取。 */ (deps, request) => readOnly(request, listAssignments(deps.database, request)),
  "assignment.activity": /** 按任职统计四类已落库记录与最近时间；只读聚合，不写任何记录。 */ (deps, request) =>
    readOnly(request, assignmentActivity(deps.database, requireText(request.params.projectId, 64))),
  "source.register": write(/** 登记来源；撤销复核已在业务事务之前完成。 */ (deps, request, context) =>
    registerSource(deps.database, request, context.entry), "source"),
  "source.read": /** 转交来源读取。 */ (deps, request) => readOnly(request, readSources(deps.database, request)),
  "source.setEnabled": write(/** 启停来源；启用前由业务入口自身核对有效授权。 */ (deps, request, context) =>
    setSourceEnabled(deps.database, request, context.entry, deps.collector), "source"),
  "run.bind": write(/** 绑定运行与阶段。 */ (deps, request, context) =>
    bindRun(deps.database, request, context.entry, deps.collector), "source"),
  "run.read": /** 转交运行与绑定区间读取。 */ (deps, request) => readOnly(request, readRun(deps.database, request)),
  "observation.list": /** 转交观察摘要读取。 */ (deps, request) => readOnly(request, listObservations(deps.database, request)),
  "audit.list": /** 转交更改历史读取。 */ (deps, request) => readOnly(request, auditList(deps, request)),
  "report.start": write(/** 记录开工；来源自报与页面人工代录分开。 */ (deps, request, context) =>
    startReport(deps.database, request, context)),
  "report.deliver": write(/** 记录交付；产物由服务端按授权路径实读。 */ (deps, request, context) =>
    deliverReport(deps.database, request, context)),
  "approval.record": write(/** 记录计划或路线批准；仅可信用户入口。 */ (deps, request, context) =>
    recordApproval(deps.database, request, context), "manage"),
  "review.record": write(/** 记录独立验收；仅可信用户入口。 */ (deps, request, context) =>
    recordReview(deps.database, request, context), "manage")
};

/** 会改变采集许可的写入方法；调用前先独立完成撤销复核，避免业务失败把撤销一并回滚。 */
const grantGuardedMethods: ReadonlySet<Method> = new Set<Method>(["source.register", "source.setEnabled", "run.bind"]);

/** 把已批准方法转交对应处理函数；任何稳定错误都转成失败结果，不让异常越过进程边界。 */
export function dispatch(deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext): OperationResult<unknown> {
  if (request.protocolVersion !== PROTOCOL_VERSION) return failure(request.requestId, "UNSUPPORTED_VERSION");
  if (!hasCapability(context, "read")) return failure(request.requestId, "PERMISSION_DENIED");
  const handler: Handler | undefined = handlers[request.method];
  if (!handler) return failure(request.requestId, "UNSUPPORTED_VERSION");
  try {
    if (grantGuardedMethods.has(request.method)) reconcileBeforeWrite(deps);
    return handler(deps, request, context);
  } catch (error) {
    return failure(request.requestId, error instanceof OperationError ? error.code : "STORAGE_UNAVAILABLE");
  }
}
