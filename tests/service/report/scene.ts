/**
 * @file scene.ts
 * @description R3 隔离场景：真实数据库与真实派发入口上建立项目、任务、计划、任职、来源与运行，
 *  并提供开工、交付、批准、验收、签名与状态读取的薄封装；所有数据落在临时目录，不触碰真实库。
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Approval } from "../../../packages/contracts/report/approval.js";
import type { DeliveryView, StartReport } from "../../../packages/contracts/report/report.js";
import type { Review } from "../../../packages/contracts/report/review.js";
import type { CompletionStatus } from "../../../packages/contracts/report/status.js";
import { DOT_C01_SPEC_VERSION } from "../../../packages/contracts/project/dotc01.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import { acceptCandidate } from "../../../packages/service/observations/discovery.js";
import { writeDotC01 } from "../../../packages/service/dotc01/spec.js";
import type { ServiceDatabase } from "../../../packages/service/storage/database.js";
import type { TreeNodeStatus, NodeDetailStatus } from "../../../packages/service/nodes/status.js";
import type { SignatureView } from "../../../packages/service/signature/sign.js";
import { call, callMain, closeHarness, expectSuccess, openHarness, prepareAssignment, preparePlan,
  prepareProject, prepareRole, prepareSource, prepareTask, type Harness } from "../harness.js";

/** 本次场景声明的身份；模型核不到时写未知，不沿用历史型号。 */
export interface IdentityClaim {
  readonly agent: string;
  readonly tool: string;
  readonly model: string;
  readonly modelStatus: "declared" | "unknown";
}

/** 场景默认执行者；姓名、工具与模型只用于本次隔离数据。 */
export const WORKER: IdentityClaim = { agent: "施工者甲", tool: "DeepSeek Harness", model: "deepseekv4.1flash",
  modelStatus: "declared" };

/** 一次场景的固定编号；所有入口都按这些编号调用真实派发。 */
export interface Scene {
  readonly harness: Harness;
  readonly projectId: string;
  readonly taskId: string;
  readonly roleId: string;
  readonly planRevisionId: string;
  readonly stageId: string;
  readonly assignmentId: string;
  readonly sourceId: string | null;
  readonly runId: string | null;
  readonly nodeId: string;
  readonly scopeVersion: string;
  readonly root: string;
}

/** 场景选项；默认带来源与运行，人工代录用例可关掉来源。 */
export interface SceneOptions {
  readonly withSource?: boolean;
}

/** 计算一段文本的 sha256；产物与批准内容都用同一口径。 */
export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 在项目根内写一个产物文件，返回绝对路径与服务端应算出的哈希。 */
export function writeArtifact(root: string, name: string, text: string): { path: string; sha256: string } {
  const directory = join(root, "artifacts");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, name);
  writeFileSync(path, text, "utf8");
  return { path, sha256: sha256Text(text) };
}

/** 在项目根写一份最小 `.c01`（项目、空任职、一个节点），供树与详情读取。 */
function seedNode(root: string, projectId: string, nodeId: string): void {
  const now = new Date().toISOString();
  const result = writeDotC01(root, {
    project: { specVersion: DOT_C01_SPEC_VERSION, projectId, name: "R3 验证项目", createdAt: now },
    roles: [],
    nodes: [{ id: nodeId, name: "验证节点", status: "进行中", ownerRoleId: null, updatedAt: now }]
  });
  if (!result.ok) throw new Error(result.error);
}

/** 读取项目授权目录的规范化路径，供候选会话登记使用。 */
function normalizedRoot(database: ServiceDatabase, projectId: string): string {
  const row = database.get<{ normalized_path: string }>(
    `SELECT g.normalized_path FROM project p JOIN directory_grant g ON g.id = p.directory_grant_id WHERE p.id = ?`,
    [projectId]);
  if (row === undefined) throw new Error("SCENE_GRANT_MISSING");
  return row.normalized_path;
}

/** 登记候选会话并建立运行绑定；来源自报需要一条真实运行，不靠页面自报。 */
function bindRunOf(deps: Harness["deps"], input: { projectId: string; taskId: string; sourceId: string;
  planRevisionId: string; stageId: string; assignmentId: string }): string {
  const at = new Date();
  acceptCandidate(deps.database, { sourceId: input.sourceId, sessionRef: "R3 会话 1",
    normalizedCwd: normalizedRoot(deps.database, input.projectId), createdAt: at.toISOString(), origin: "created" }, at);
  const view = expectSuccess<RunView>(call(deps, "run.bind", { projectId: input.projectId, taskId: input.taskId,
    sourceId: input.sourceId, sessionRef: "R3 会话 1", planRevisionId: input.planRevisionId,
    stageId: input.stageId, assignmentId: input.assignmentId }));
  return view.run.id;
}

/** 建立完整隔离场景；返回项目、任务、计划、任职、来源、运行与节点编号。 */
export function openScene(options: SceneOptions = {}): Scene {
  const harness = openHarness();
  const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
  const taskId = prepareTask(harness.deps, projectId, cycleId, "R3 验证任务");
  const roleId = prepareRole(harness.deps, projectId, "施工角色");
  const plan = preparePlan(harness.deps, taskId);
  const stageId = plan.stageIds[0];
  if (stageId === undefined) throw new Error("SCENE_PLAN_STAGE_MISSING");
  const assignmentId = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: WORKER.agent }).assignment.id;
  const sourceId = options.withSource === false ? null : prepareSource(harness.deps, projectId, 120);
  const runId = sourceId === null ? null : bindRunOf(harness.deps, { projectId, taskId, sourceId,
    planRevisionId: plan.revisionId, stageId, assignmentId });
  const nodeId = "n1";
  seedNode(harness.workspace, projectId, nodeId);
  return { harness, projectId, taskId, roleId, planRevisionId: plan.revisionId, stageId, assignmentId,
    sourceId, runId, nodeId, scopeVersion: "R3-1", root: harness.workspace };
}

/** 关闭场景并清理隔离目录。 */
export function closeScene(scene: Scene): void {
  closeHarness(scene.harness);
}

/** 开工选项；来源路由自动带上场景内的来源与运行。 */
export interface StartOptions {
  readonly origin?: "manual" | "source";
  readonly assignmentId?: string;
  readonly nodeId?: string;
  readonly declared?: IdentityClaim;
  readonly scopeVersion?: string;
  readonly sourceRef?: string;
}

/** 记录一次开工；人工代录不带来源字段，来源上报必须与本场景运行一致。 */
export function startOf(scene: Scene, options: StartOptions = {}): StartReport {
  const origin = options.origin ?? "manual";
  const declared = options.declared ?? WORKER;
  const params: Record<string, unknown> = { projectId: scene.projectId, taskId: scene.taskId,
    assignmentId: options.assignmentId ?? scene.assignmentId, origin, nodeId: options.nodeId ?? scene.nodeId,
    agent: declared.agent, tool: declared.tool, model: declared.model, modelStatus: declared.modelStatus,
    sourceRef: options.sourceRef ?? "开工登记 第 1 条", scopeVersion: options.scopeVersion ?? scene.scopeVersion };
  if (origin === "source") {
    params.sourceId = scene.sourceId;
    params.runId = scene.runId;
  }
  return expectSuccess<StartReport>(call(scene.harness.deps, "report.start", params));
}

/** 产物声明；path 为绝对路径，sha256 为调用方声明值或 null。 */
export interface ArtifactClaim {
  readonly path: string;
  readonly sha256: string | null;
}

/** 交付选项；声明身份缺省与开工一致。 */
export interface DeliverOptions {
  readonly declared?: IdentityClaim;
  readonly deliveryVersion?: string;
}

/** 记录一次交付并返回交付视图；字节与哈希由服务端按授权路径实读。 */
export function deliverOf(scene: Scene, startReportId: string, claims: readonly ArtifactClaim[],
  options: DeliverOptions = {}): DeliveryView {
  const declared = options.declared ?? WORKER;
  return expectSuccess<DeliveryView>(call(scene.harness.deps, "report.deliver", { projectId: scene.projectId,
    startReportId, deliveryVersion: options.deliveryVersion ?? "R3-交付-1", agent: declared.agent,
    tool: declared.tool, model: declared.model, modelStatus: declared.modelStatus, artifacts: claims }));
}

/** 批准选项；缺省记录计划批准，内容哈希按对象版本生成。 */
export interface ApprovalOptions {
  readonly kind?: "plan" | "route";
  readonly objectId?: string;
  readonly objectVersion?: string;
  readonly contentSha256?: string;
  readonly decision?: "approved" | "rejected";
  readonly origin?: "user" | "imported";
}

/** 以主进程入口记录一条批准；返回落库视图。 */
export function approvalOf(scene: Scene, options: ApprovalOptions = {}): Approval {
  const objectVersion = options.objectVersion ?? scene.scopeVersion;
  const kind = options.kind ?? "plan";
  return expectSuccess<Approval>(callMain(scene.harness.deps, "approval.record", { projectId: scene.projectId,
    kind, objectId: options.objectId ?? `PLN-${kind}`, objectVersion,
    contentSha256: options.contentSha256 ?? sha256Text(`${kind} 内容 ${objectVersion}`),
    decision: options.decision ?? "approved", scope: "本次隔离验证范围", limits: null,
    basisRef: "STA-20261025-001", sourceRef: "本会话测试输入", origin: options.origin ?? "user" }));
}

/** 验收选项；内容哈希缺省取交付实算哈希，复核者缺省与被验方不同。 */
export interface ReviewOptions {
  readonly conclusion?: "passed" | "returned";
  readonly contentSha256?: string;
  readonly reviewer?: string;
  readonly reviewerAssignmentId?: string | null;
  readonly reviewerSourceId?: string | null;
  readonly origin?: "user" | "imported";
}

/** 读取交付的实算集合哈希；用于缺省核对，不证明验收已经发生。 */
function deliveryHash(scene: Scene, deliveryId: string): string {
  const row = scene.harness.deps.database.get<{ artifacts_hash: string }>(
    "SELECT artifacts_hash FROM delivery WHERE id = ?", [deliveryId]);
  if (row === undefined) throw new Error("SCENE_DELIVERY_MISSING");
  return row.artifacts_hash;
}

/** 以主进程入口记录一条验收；复核者必须独立于被验交付。 */
export function reviewOf(scene: Scene, deliveryId: string, options: ReviewOptions = {}): Review {
  return expectSuccess<Review>(callMain(scene.harness.deps, "review.record", { projectId: scene.projectId,
    deliveryId, contentSha256: options.contentSha256 ?? deliveryHash(scene, deliveryId),
    conclusion: options.conclusion ?? "passed", scope: "本次隔离验证范围", limits: null,
    basisRefs: ["STA-20261025-001 §1"], reviewer: options.reviewer ?? "复核者乙",
    reviewerAssignmentId: options.reviewerAssignmentId ?? null,
    reviewerSourceId: options.reviewerSourceId ?? null, origin: options.origin ?? "user" }));
}

/** 签名选项；认证状态不由调用方决定，交付可空。 */
export interface SignatureOptions {
  readonly deliveryId?: string | null;
  readonly declared?: IdentityClaim;
  readonly extra?: Record<string, unknown>;
}

/** 记录一条智能体签名；认证状态固定由服务端写为声明。 */
export function signatureOf(scene: Scene, startReportId: string, options: SignatureOptions = {}): SignatureView {
  const declared = options.declared ?? WORKER;
  return expectSuccess<SignatureView>(call(scene.harness.deps, "signature.create", { projectId: scene.projectId,
    startReportId, deliveryId: options.deliveryId ?? null, sessionRef: "R3 会话 1", agent: declared.agent,
    tool: declared.tool, model: declared.model, startedAt: "2026-10-25T01:00:00.000Z",
    finishedAt: "2026-10-25T02:00:00.000Z", artifacts: [], ...options.extra }));
}

/** 读取工作台同源状态；首页、树与详情都应取到同一套计数。 */
export function statusOf(scene: Scene): CompletionStatus {
  const summary = expectSuccess<{ status: CompletionStatus }>(
    call(scene.harness.deps, "workbench.summary", { projectId: scene.projectId }));
  return summary.status;
}

/** 读取工序树与各节点状态。 */
export function treeOf(scene: Scene): { nodes: readonly TreeNodeStatus[]; issues: readonly string[] } {
  return expectSuccess(call(scene.harness.deps, "node.tree", { projectId: scene.projectId }));
}

/** 读取单节点详情与状态。 */
export function detailOf(scene: Scene, nodeId: string): NodeDetailStatus {
  return expectSuccess<NodeDetailStatus>(call(scene.harness.deps, "node.detail", { projectId: scene.projectId, nodeId }));
}
