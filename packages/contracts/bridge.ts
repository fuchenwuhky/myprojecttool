import type { OperationResult } from "./common/result.js";
import type { StatusResult } from "./common/status.js";
import type { AssignmentActivityList, AssignmentPage, AssignmentView, Role, RolePage } from "./identity/identity.js";
import type { Source, SourceReadResult } from "./identity/source.js";
import type { TaskPage } from "./project/project.js";
import type { AuditPage } from "./observation/audit.js";
import type { ObservationPage } from "./observation/observation.js";
import type { RunView } from "./observation/run.js";
import type { DirectoryGrant } from "./project/project.js";
import type { PlanRevision } from "./project/plan.js";
import type { ProjectCore, ProjectSnapshot, Task } from "./project/project.js";
import type { AnswerSurfaceOpened } from "./question/answer-surface.js";

/** 目录选择结果：取消是正常结果，既不显示为保存成功，也不显示为系统故障。 */
export interface DirectoryChoiceResult {
  readonly cancelled: boolean;
  readonly grant: DirectoryGrant | null;
}

/** 当前入口的可信能力清单；页面只能据此决定入口是否显示，不能自行增加能力。 */
export interface CapabilityReport {
  readonly entry: string;
  readonly capabilities: readonly string[];
}

/** 页面可见的受限入口；只包含已批准操作，参数、范围与身份都由主进程和业务进程重新校验。 */
export interface DiagnosticBridge {
  /** 请求主进程打开答复窗口；只做导航并携带项目与问题编号，不携带身份或能力。 */
  readonly openAnswerSurface: (params: { readonly projectId: string; readonly questionId?: string }) => Promise<AnswerSurfaceOpened>;
  /** 订阅主进程答复保存事件；只带问题编号，返回取消订阅函数。 */
  readonly onAnswerSaved: (listener: (payload: { readonly questionId: string }) => void) => () => void;
  /** 读取本应用实际运行与保存状态。 */
  readonly getStatus: () => Promise<StatusResult>;
  /** 读取当前入口的可信能力清单；只用于入口可见性，不构成授权。 */
  readonly getCapabilities: () => Promise<OperationResult<CapabilityReport>>;
  /** 通过可信原生目录选择器登记项目目录；取消返回 cancelled。 */
  readonly chooseProjectDirectory: (params: { readonly purpose: string }) => Promise<OperationResult<DirectoryChoiceResult>>;
  /** 用原请求编号查询已保存的操作结果。 */
  readonly getOperationResult: (params: { readonly requestId: string }) => Promise<OperationResult<unknown>>;
  /** 保存本工作空间唯一的项目与周期。 */
  readonly saveProject: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<ProjectCore>>;
  /** 读取项目、周期与任务的关系快照。 */
  readonly readProject: () => Promise<OperationResult<ProjectSnapshot>>;
  /** 列出项目并标出当前项目。 */
  readonly listProjects: () => Promise<OperationResult<unknown>>;
  /** 登记新项目与首个周期。 */
  readonly registerProject: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>;
  /** 切换当前项目。 */
  readonly setCurrentProject: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>;
  /** 扫描项目根内规范并返回问题与本次批次。 */
  readonly scanProject: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 按批次分页读取扫描账本。 */
  readonly scanList: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 列出采集根目录登记。 */
  readonly listAgentRoots: () => Promise<OperationResult<unknown>>;
  /** 登记或更新采集根目录。 */
  readonly setAgentRoot: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 移除采集根目录登记。 */
  readonly removeAgentRoot: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 扫描 Gemini brain 目录并增量入库。 */
  readonly scanGemini: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 扫描 Codex 日志目录并增量入库。 */
  readonly scanCodex: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 探测并接入最近使用的智能体。 */
  readonly autoConnectAgents: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 扫描 Qoder 日志目录并增量入库。 */
  readonly scanQoder: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 把待核对观察归属到阶段。 */
  readonly assignObservation: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 项目总览（任务/阶段/角色/记录/来源）。 */
  readonly projectOverview: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 创建并初始化项目。 */
  readonly createAndInitProject: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 移除空项目登记。 */
  readonly removeProject: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 对已登记项目补初始化。 */
  readonly initExistingProject: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 内置模板清单。 */
  readonly listTemplates: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 模板应用只读预演：给出创建/跳过/冲突，不写文件。 */
  readonly previewTemplate: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 应用模板到项目。 */
  readonly applyTemplate: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 项目角色与在职任职数。 */
  readonly projectRoles: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 仓库文档索引。 */
  readonly indexDocs: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 写入智能体签名。 */
  readonly createSignature: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 列出智能体签名。 */
  readonly listSignatures: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 请求桌面通知（主进程弹出系统通知）。 */
  readonly notifyDesktop: (payload: { readonly title: string; readonly body?: string }) => Promise<boolean>;
  /** 通知列表。 */
  readonly listNotifications: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 扫描完成事件生成通知。 */
  readonly syncNotifications: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 标记通知已读。 */
  readonly markNotificationsRead: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 问答列表：按项目、状态、来源与任务读取一页。 */
  readonly listQuestions: (params: { readonly projectId: string; readonly status?: string; readonly sourceId?: string; readonly taskId?: string; readonly limit?: number; readonly cursor?: string }) => Promise<OperationResult<unknown>>;
  /** 问答详情：问题、答复与全部回传。 */
  readonly readQuestion: (params: { readonly projectId: string; readonly questionId: string }) => Promise<OperationResult<unknown>>;
  /** 只读检查答复权限：调管理能力通道但不写入答复；无 manage 时返回稳定拒绝。 */
  readonly checkAnswerPermission: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 文档馆分类树。 */
  readonly docsTree: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 文档馆列表。 */
  readonly docsList: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 文档馆搜索。 */
  readonly docsSearch: (params: Record<string, unknown>) => Promise<OperationResult<unknown>>;
  /** 保存仓库文档正文；修订号必须由页面按已读版本报出，服务端不代填。 */
  readonly saveDoc: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>;
  /** 按备份引用恢复文档正文，生成新草稿；修订号同样由页面报出。 */
  readonly restoreDoc: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>;
  /** 读取仓库文档正文。 */
  readonly readDoc: (params: { readonly projectId: string; readonly path: string }) => Promise<OperationResult<unknown>>;
  /** 仓库内计划书清单。 */
  readonly listPlanDocs: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 仓库内交付产物清单。 */
  readonly listDeliveryFiles: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 读取仓库分支与提交；可按分支与游标翻页。 */
  readonly readGit: (params: { readonly projectId: string; readonly branch?: string;
    readonly limit?: number; readonly cursor?: string }) => Promise<OperationResult<unknown>>;
  /** 列出证据文件与 SHA-256。 */
  readonly listEvidence: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 从计划阶段生成节点。 */
  readonly seedNodes: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 读取节点树。 */
  readonly nodeTree: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 读取节点详情。 */
  readonly nodeDetail: (params: { readonly projectId: string; readonly nodeId: string }) => Promise<OperationResult<unknown>>;
  /** 工作台看板聚合。 */
  readonly workbenchSummary: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 保存任务及其依赖。 */
  readonly saveTask: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<Task>>;
  /** 读取项目下的任务列表。 */
  readonly listTasks: (params: { readonly projectId: string; readonly limit?: number; readonly cursor?: string }) => Promise<OperationResult<TaskPage>>;
  /** 追加不可覆盖的计划版本。 */
  readonly savePlanRevision: (params: Record<string, unknown>) => Promise<OperationResult<PlanRevision>>;
  /** 读取计划版本或最新版本。 */
  readonly readPlan: (params: { readonly taskId: string; readonly documentId?: string; readonly revisionId?: string }) => Promise<OperationResult<PlanRevision>>;
  /** 保存角色。 */
  readonly saveRole: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<Role>>;
  /** 读取项目下的角色列表。 */
  readonly listRoles: (params: { readonly projectId: string; readonly limit?: number; readonly cursor?: string }) => Promise<OperationResult<RolePage>>;
  /** 建立任职。 */
  readonly saveAssignment: (params: Record<string, unknown>) => Promise<OperationResult<AssignmentView>>;
  /** 结束任职。 */
  readonly endAssignment: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>;
  /** 读取项目下的任职列表。 */
  readonly listAssignments: (params: { readonly projectId: string; readonly taskId?: string; readonly limit?: number; readonly cursor?: string }) => Promise<OperationResult<AssignmentPage>>;
  /** 按任职读取四类记录的实际条数与最近时间；只读聚合。 */
  readonly assignmentActivity: (params: { readonly projectId: string }) => Promise<OperationResult<AssignmentActivityList>>;
  /** 登记来源。 */
  readonly registerSource: (params: Record<string, unknown>) => Promise<OperationResult<Source>>;
  /** 读取来源与本次发现状态；指定编号时读取单个来源及其候选会话。 */
  readonly readSources: (params: { readonly projectId: string; readonly sourceId?: string }) => Promise<OperationResult<SourceReadResult>>;
  /** 启用或停用来源。 */
  readonly setSourceEnabled: (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<Source>>;
  /** 建立运行与阶段绑定。 */
  readonly bindRun: (params: Record<string, unknown>) => Promise<OperationResult<RunView>>;
  /** 读取运行及其绑定区间。 */
  readonly readRun: (params: { readonly projectId: string; readonly runId: string }) => Promise<OperationResult<RunView>>;
  /** 按事件类型统计项目记录数量。 */
  readonly observationKinds: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 按会话统计记录数量。 */
  readonly observationSessions: (params: { readonly projectId: string }) => Promise<OperationResult<unknown>>;
  /** 读取观察摘要；本期为空列表。 */
  readonly listObservations: (params: { readonly projectId: string; readonly limit?: number }) => Promise<OperationResult<ObservationPage>>;
  /** 读取更改历史。 */
  readonly listAudit: (params: { readonly projectId: string; readonly objectId?: string; readonly limit?: number }) => Promise<OperationResult<AuditPage>>;
}
