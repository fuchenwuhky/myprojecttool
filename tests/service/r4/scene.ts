/**
 * @file scene.ts
 * @description R4 隔离场景：在 R3 场景之上补第二个项目、提问/答复/回传与消息读取的薄封装；
 *  样本全部走真实派发入口，数据落在临时目录，不触碰真实库、真实宿主与前端预览。
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { OperationResult } from "../../../packages/contracts/common/result.js";
import type { NotificationPage } from "../../../packages/contracts/notification/notification.js";
import type { Project } from "../../../packages/contracts/project/project.js";
import type { QuestionChanged, QuestionCreated, QuestionDetail, QuestionPage, QuestionStatus }
  from "../../../packages/contracts/question/question.js";
import type { DeliveryView, StartReport } from "../../../packages/contracts/report/report.js";
import { call, callMain, expectSuccess, prepareAssignment, prepareRole, prepareTask } from "../harness.js";
import { WORKER, writeArtifact, type Scene } from "../report/scene.js";

/** 同一隔离库内的第二个项目；用于跨项目点击、读取与回传反例。 */
export interface SecondProject {
  readonly projectId: string;
  readonly taskId: string;
  readonly assignmentId: string;
  readonly root: string;
}

/** 消息行的最小只读视图；直接查库证明消息不依赖打开消息页。 */
export interface NoticeLiteRow {
  readonly kind: string;
  readonly event_key: string;
  readonly project_id: string;
  readonly read_at: string | null;
}

/** 场景内的开工记录编号与问题修订；答复与撤回都要带上。 */
export interface QuestionRef {
  readonly id: string;
  readonly revision: number;
  readonly objectVersion: string;
}

/** 在场景工作区内再登记一个项目及其任务与任职；目录在隔离工作区里新建。 */
export function addProject(scene: Scene, dirName: string): SecondProject {
  const root = join(scene.root, dirName, "工程");
  mkdirSync(root, { recursive: true });
  const registered = expectSuccess<{ project: Project }>(call(scene.harness.deps, "project.register",
    { name: `R4 ${dirName}`, rootPath: root }));
  const projectId = registered.project.id;
  const cycle = scene.harness.deps.database.get<{ id: string }>("SELECT id FROM cycle WHERE project_id = ?", [projectId]);
  if (cycle === undefined) throw new Error("R4_SCENE_CYCLE_MISSING");
  const taskId = prepareTask(scene.harness.deps, projectId, cycle.id, `R4 ${dirName} 任务`);
  const roleId = prepareRole(scene.harness.deps, projectId, `R4 ${dirName} 角色`);
  const assignmentId = prepareAssignment(scene.harness.deps, projectId,
    { taskId, roleId, displayName: `施工者-${dirName}` }).assignment.id;
  return { projectId, taskId, assignmentId, root };
}

/** 在另一个项目里记一次人工开工；不附来源，避免借用本场景来源。 */
export function startIn(scene: Scene, project: SecondProject, nodeId = "n2"): StartReport {
  return expectSuccess<StartReport>(call(scene.harness.deps, "report.start", { projectId: project.projectId,
    taskId: project.taskId, assignmentId: project.assignmentId, origin: "manual", nodeId, agent: WORKER.agent,
    tool: WORKER.tool, model: WORKER.model, modelStatus: WORKER.modelStatus, sourceRef: "R4 跨项目开工",
    scopeVersion: "R4-1" }));
}

/** 在另一个项目里交一次产物；产物写在那个项目的授权目录内。 */
export function deliverIn(scene: Scene, project: SecondProject, startReportId: string, name: string): DeliveryView {
  const file = writeArtifact(project.root, `${name}.md`, `R4 跨项目内容 ${name}`);
  return expectSuccess<DeliveryView>(call(scene.harness.deps, "report.deliver", { projectId: project.projectId,
    startReportId, deliveryVersion: name, agent: WORKER.agent, tool: WORKER.tool, model: WORKER.model,
    modelStatus: WORKER.modelStatus, artifacts: [{ path: file.path, sha256: file.sha256 }] }));
}

/** 直接查库读消息行；用于断言写入已产生消息，而不是打开消息页才产生。 */
export function noticeRows(scene: Scene): readonly NoticeLiteRow[] {
  return scene.harness.deps.database.all<NoticeLiteRow>(
    "SELECT kind, event_key, project_id, read_at FROM notice ORDER BY created_at, id");
}

/** 读取消息页；缺省读本项目全部消息。 */
export function noticesOf(scene: Scene, params: Record<string, unknown> = {}): NotificationPage {
  return expectSuccess<NotificationPage>(call(scene.harness.deps, "notifications.list",
    { projectId: scene.projectId, ...params }));
}

/** 提问选项；缺省用场景内的来源、任职、任务与请求号。 */
export interface AskOptions {
  readonly requestRef?: string;
  readonly taskId?: string;
  readonly assignmentId?: string;
  readonly sourceId?: string | null;
  readonly runId?: string | null;
  readonly objectVersion?: string;
  readonly action?: string;
  readonly question?: string;
  readonly impact?: string;
  readonly suggestion?: string | null;
  readonly contextRefs?: readonly string[];
  readonly validUntil?: string;
  readonly channel?: "manual" | "auto";
}

/** 默认答复期限：一小时后；足够本次用例内不被派生为过期。 */
export function futureTime(offsetMs = 3600_000): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

/** 提问正文与建议：未填时给出可读默认文案，样本只覆盖正在验证的那一项。 */
function askContent(options: AskOptions): Record<string, unknown> {
  return { action: options.action ?? "确认是否继续", question: options.question ?? "是否按原计划继续？",
    impact: options.impact ?? "继续则推进下一阶段", suggestion: options.suggestion ?? null };
}

/** 预算与通路：期限、引用上限与手动通路各有独立默认值。 */
function askLimits(options: AskOptions): Record<string, unknown> {
  return { contextRefs: options.contextRefs ?? [], validUntil: options.validUntil ?? futureTime(),
    channel: options.channel ?? "manual" };
}

/** 组装提问参数；不填来源时按人工通路不带来源，避免借用别的来源。 */
export function askParams(scene: Scene, options: AskOptions = {}): Record<string, unknown> {
  const params: Record<string, unknown> = { projectId: scene.projectId,
    taskId: options.taskId ?? scene.taskId, assignmentId: options.assignmentId ?? scene.assignmentId,
    nodeId: scene.nodeId, requestId: options.requestRef ?? "RQ-1", objectVersion: options.objectVersion ?? "OBJ-1",
    ...askContent(options), ...askLimits(options) };
  const sourceId = options.sourceId === undefined ? scene.sourceId : options.sourceId;
  if (sourceId !== null) params.sourceId = sourceId;
  const runId = options.runId === undefined ? scene.runId : options.runId;
  if (runId !== null) params.runId = runId;
  return params;
}

/** 直接调用提问入口并返回原始结果；失败样本据此断言稳定编号。 */
export function askRaw(scene: Scene, options: AskOptions = {}): OperationResult<unknown> {
  return call(scene.harness.deps, "question.create", askParams(scene, options));
}

/** 提问成功；返回问题与是否去重。 */
export function ask(scene: Scene, options: AskOptions = {}): QuestionCreated {
  return expectSuccess<QuestionCreated>(askRaw(scene, options));
}

/** 可信用户答复；修订与对象版本取自当前问题。 */
export function answerOf(scene: Scene, ref: QuestionRef, extra: Record<string, unknown> = {}): QuestionChanged {
  return expectSuccess<QuestionChanged>(callMain(scene.harness.deps, "question.answer",
    { projectId: scene.projectId, questionId: ref.id, revision: ref.revision, objectVersion: ref.objectVersion,
      content: "按原计划继续，遇到阻碍先停下来报告。", scope: "仅本次提问范围", action: "继续", deadline: null,
      basis: "DEC-20261024-003", ...extra }));
}

/** 可信用户撤回；只对未终态问题可用。 */
export function revokeOf(scene: Scene, ref: QuestionRef, reason = "现场情况变化"): QuestionChanged {
  return expectSuccess<QuestionChanged>(callMain(scene.harness.deps, "question.revoke",
    { projectId: scene.projectId, questionId: ref.id, revision: ref.revision, objectVersion: ref.objectVersion, reason }));
}

/** 回传参数：默认用场景内的任职与来源，反例可单独覆盖一项。 */
export function relayParams(scene: Scene, questionId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { projectId: scene.projectId, questionId, assignmentId: scene.assignmentId, sourceId: scene.sourceId, ...extra };
}

/** 来源接收问题。 */
export function receiveOf(scene: Scene, questionId: string): QuestionChanged {
  return expectSuccess<QuestionChanged>(call(scene.harness.deps, "question.receive", relayParams(scene, questionId)));
}

/** 来源确认收到；接收回执编号必须来自本问题的接收。 */
export function ackOf(scene: Scene, questionId: string, receiptId: string): QuestionChanged {
  return expectSuccess<QuestionChanged>(call(scene.harness.deps, "question.ack",
    relayParams(scene, questionId, { receiptId })));
}

/** 结果声明；摘要必填，引用可选。 */
export interface ResultInput {
  readonly outcome: "in-progress" | "succeeded" | "failed" | "unknown";
  readonly summary: string;
  readonly evidenceRefs?: readonly string[];
}

/** 来源回传结果；未经独立验收，只作声明。 */
export function resultOf(scene: Scene, questionId: string, input: ResultInput): QuestionChanged {
  return expectSuccess<QuestionChanged>(call(scene.harness.deps, "question.result", relayParams(scene, questionId,
    { outcome: input.outcome, summary: input.summary, evidenceRefs: input.evidenceRefs ?? [] })));
}

/** 读取问题详情；问题、答复与全部回传同源给出。 */
export function detailOf(scene: Scene, questionId: string): QuestionDetail {
  return expectSuccess<QuestionDetail>(call(scene.harness.deps, "question.read",
    { projectId: scene.projectId, questionId }));
}

/** 读取问题列表；缺省读本项目全部状态。 */
export function questionsOf(scene: Scene, params: Record<string, unknown> = {}): QuestionPage {
  return expectSuccess<QuestionPage>(call(scene.harness.deps, "question.list",
    { projectId: scene.projectId, ...params }));
}

/** 按状态取本项目问题条数；用于断言过期派生与终态分布。 */
export function countByStatus(scene: Scene, status: QuestionStatus): number {
  return questionsOf(scene, { status }).items.length;
}
