import type { BrowserWindow } from "electron";
import type { DirectoryChoiceResult } from "../../../../packages/contracts/bridge.js";
import type { OperationResult } from "../../../../packages/contracts/common/result.js";
import type { AssignmentView, Role } from "../../../../packages/contracts/identity/identity.js";
import type { Source, SourceReadResult } from "../../../../packages/contracts/identity/source.js";
import type { AuditPage } from "../../../../packages/contracts/observation/audit.js";
import type { RunView } from "../../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../../packages/contracts/project/plan.js";
import type { ProjectCore, ProjectSnapshot, Task } from "../../../../packages/contracts/project/project.js";

/** 固定内部验证使用的会话引用与计划身份；都是非秘密测试取值，不含真实会话内容。 */
const sessionRef = "C01-内部验证会话";
const documentId = "PLN-C01-VERIFY";

/** 固定内部验证计划的三阶段；只含项目专用测试文字。 */
const stages = [
  { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "验证计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
  { name: "检查留存结果", sourceLocation: "验证计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

/** 对象流程进度：记录当前步骤名，失败时据此说明实际停在哪一步。 */
interface StepProgress {
  step: string;
}

/** 绑定所需的已确认编号；全部来自真实服务返回，不使用猜测值。 */
interface FlowTargets {
  readonly projectId: string;
  readonly taskId: string;
  readonly planRevisionId: string;
  readonly stageId: string;
  readonly assignmentId: string;
  readonly sourceId: string;
}

/** 汇总关系摘要的输入；只含真实读回的对象与计数。 */
interface ReadBack {
  readonly snapshot: ProjectSnapshot;
  readonly tasks: readonly Task[];
  readonly roles: readonly Role[];
  readonly assignments: readonly AssignmentView[];
  readonly sources: readonly Source[];
  readonly plan: PlanRevision;
  readonly run: RunView;
  readonly observationCount: number;
  readonly auditCount: number;
}

/** 用真实页面入口发起一次受限调用；未确认成功即中断，不继续下一步。 */
async function invokePage<T>(window: BrowserWindow, call: string, params: Record<string, unknown>, expectedRevision?: number): Promise<T> {
  const args = expectedRevision === undefined ? JSON.stringify(params) : `${JSON.stringify(params)}, ${expectedRevision}`;
  const result = await window.webContents.executeJavaScript(`window.myprojecttool.${call}(${args})`) as OperationResult<T>;
  if (!result.ok) throw new Error(`PAGE_CALL_${result.error}`);
  return result.data;
}

/** 汇总关系摘要：只含非秘密编号、计数与状态，不含会话或凭证内容。 */
function summarize(back: ReadBack): Record<string, unknown> {
  return { projectId: back.snapshot.project.id, projectName: back.snapshot.project.name,
    enterpriseState: back.snapshot.project.enterpriseState, cycleCount: back.snapshot.cycles.length,
    taskCount: back.tasks.length, dependencyCount: back.tasks.reduce(/** 统计已登记依赖总数。 */ (total, task) => total + task.dependsOnTaskIds.length, 0),
    roleCount: back.roles.length, assignmentCount: back.assignments.length, sourceCount: back.sources.length,
    sourceState: back.sources[0]?.connectionState ?? "none", sourceEnabled: back.sources[0]?.enabled ?? false,
    planRevisionNumber: back.plan.revisionNumber, planStageCount: back.plan.stages.length, planContentHash: back.plan.contentHash,
    runId: back.run.run.id, bindingCount: back.run.bindings.length, sessionCheck: back.run.run.sessionCheck,
    observationCount: back.observationCount, auditCount: back.auditCount };
}

/** 按同一会话绑定运行，然后读回全部对象并汇总关系摘要。 */
async function bindAndSummarize(window: BrowserWindow, targets: FlowTargets, progress: StepProgress): Promise<Record<string, unknown>> {
  progress.step = "run.bind";
  const run = await invokePage<RunView>(window, "bindRun", { projectId: targets.projectId, taskId: targets.taskId,
    sourceId: targets.sourceId, sessionRef, planRevisionId: targets.planRevisionId, stageId: targets.stageId,
    assignmentId: targets.assignmentId });
  progress.step = "project.read";
  const snapshot = await invokePage<ProjectSnapshot>(window, "readProject", {});
  progress.step = "task.list";
  const tasks = await invokePage<Task[]>(window, "listTasks", { projectId: targets.projectId });
  progress.step = "plan.read";
  const plan = await invokePage<PlanRevision>(window, "readPlan", { taskId: targets.taskId, documentId });
  progress.step = "role.list";
  const roles = await invokePage<Role[]>(window, "listRoles", { projectId: targets.projectId });
  progress.step = "assignment.list";
  const assignments = await invokePage<AssignmentView[]>(window, "listAssignments", { projectId: targets.projectId });
  progress.step = "source.read";
  const sourceRead = await invokePage<SourceReadResult>(window, "readSources", { projectId: targets.projectId });
  const sources = sourceRead.sources;
  progress.step = "observation.list";
  const observations = await invokePage<{ items: readonly unknown[] }>(window, "listObservations", { projectId: targets.projectId });
  progress.step = "audit.list";
  const audit = await invokePage<AuditPage>(window, "listAudit", { projectId: targets.projectId });
  return summarize({ snapshot, tasks, roles, assignments, sources, plan, run,
    observationCount: observations.items.length, auditCount: audit.items.length });
}

/** 建立最小合法对象：目录授权、项目、任务、计划、角色、任职、来源，然后绑定并汇总。 */
async function createObjects(window: BrowserWindow, progress: StepProgress): Promise<Record<string, unknown>> {
  progress.step = "chooseProjectDirectory";
  const grant = await invokePage<DirectoryChoiceResult>(window, "chooseProjectDirectory", { purpose: "project-directory" });
  if (grant.cancelled || grant.grant === null) throw new Error("OBJECT_FLOW_FAILED");
  progress.step = "project.save";
  const project = await invokePage<ProjectCore>(window, "saveProject", { name: "C01 内部验证项目", remoteKind: "none",
    remoteUrl: null, directoryGrantId: grant.grant.id, cycleLabel: "第一周期" });
  const cycleId = project.cycles[0]?.id ?? "";
  progress.step = "task.save";
  const first = await invokePage<Task>(window, "saveTask", { projectId: project.project.id, cycleId, name: "任务甲",
    taskType: "feature", scope: "本机后端验证范围", dependsOnTaskIds: [] });
  await invokePage<Task>(window, "saveTask", { projectId: project.project.id, cycleId, name: "任务乙",
    taskType: "research", scope: "调研范围", dependsOnTaskIds: [first.id] });
  progress.step = "plan.saveRevision";
  const plan = await invokePage<PlanRevision>(window, "savePlanRevision", { taskId: first.id, documentId,
    versionLabel: "v0.1", content: "C01 内部验证计划核对文本，只含项目专用测试文字。",
    originNote: "固定内部验证手工核对录入", parentRevisionId: null, stages });
  progress.step = "role.save";
  const role = await invokePage<Role>(window, "saveRole", { projectId: project.project.id, name: "后端施工",
    description: "固定内部验证用角色", enabled: true });
  progress.step = "assignment.save";
  const assignment = await invokePage<AssignmentView>(window, "saveAssignment", { projectId: project.project.id,
    taskId: first.id, roleId: role.id, actor: { displayName: "执行者甲", tool: "DeepSeek Harness",
      model: "deepseekv4.1flash", environment: "Windows 本机" }, scope: "本任务后端范围",
    grantedBasis: "DEC-20261012-003 已批准路线", startsAt: "2000-01-01T00:00:00.000Z", endsAt: null, predecessorId: null });
  progress.step = "source.register";
  const source = await invokePage<Source>(window, "registerSource", { projectId: project.project.id,
    toolName: "DeepSeek Harness", toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: null });
  progress.step = "source.setEnabled";
  const enabled = await invokePage<Source>(window, "setSourceEnabled", { projectId: project.project.id,
    sourceId: source.id, enabled: true }, 1);
  return bindAndSummarize(window, { projectId: project.project.id, taskId: first.id, planRevisionId: plan.id,
    stageId: plan.stages[0]?.id ?? "", assignmentId: assignment.assignment.id, sourceId: enabled.id }, progress);
}

/** 读回已建立对象的编号并解析绑定目标；缺任一必要对象即中断，不猜编号。 */
async function resolveTargets(window: BrowserWindow, projectId: string, progress: StepProgress): Promise<FlowTargets> {
  progress.step = "task.list";
  const tasks = await invokePage<Task[]>(window, "listTasks", { projectId });
  progress.step = "plan.read";
  const plan = await invokePage<PlanRevision>(window, "readPlan", { taskId: tasks[0]?.id ?? "", documentId });
  progress.step = "assignment.list";
  const assignments = await invokePage<AssignmentView[]>(window, "listAssignments", { projectId });
  progress.step = "source.read";
  const sourceRead = await invokePage<SourceReadResult>(window, "readSources", { projectId });
  const sources = sourceRead.sources;
  return { projectId, taskId: tasks[0]?.id ?? "", planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "",
    assignmentId: assignments[0]?.assignment.id ?? "", sourceId: sources[0]?.id ?? "" };
}

/** 按固定验证模式建立或读回最小合法对象；失败时记录实际停在哪一步。 */
export async function runObjectFlow(window: BrowserWindow): Promise<Record<string, unknown>> {
  const progress: StepProgress = { step: "project.read" };
  try {
    const existing = await window.webContents.executeJavaScript("window.myprojecttool.readProject()") as OperationResult<ProjectSnapshot>;
    if (existing.ok) {
      const targets = await resolveTargets(window, existing.data.project.id, progress);
      return { mode: "reused", failedStep: null, ...(await bindAndSummarize(window, targets, progress)) };
    }
    if (existing.error !== "NOT_FOUND") throw new Error("OBJECT_FLOW_FAILED");
    return { mode: "created", failedStep: null, ...(await createObjects(window, progress)) };
  } catch {
    return { mode: "failed", failedStep: progress.step };
  }
}
