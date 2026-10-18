import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { requireText } from "../../contracts/common/validate.js";
import type { Run, RunBinding, RunView } from "../../contracts/observation/run.js";
import { recordChange } from "../audit/audit.js";
import { confirmCandidate } from "../observations/discovery.js";
import { refreshSourceConfig } from "../observations/config.js";
import type { CollectorContext } from "../observations/config.js";
import type { RunBindingRow, RunRow } from "../permissions/rows.js";
import { requireEffectiveAssignment, requirePlanRevision, requireProject, requireSource, requireStage,
  requireTask } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { OperationOutcome } from "../operations/result.js";

/** 已核验的绑定目标；每个编号都经服务重新核对，页面自报的编号不产生权限。 */
interface BindingTarget {
  readonly projectId: string;
  readonly taskId: string;
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly planRevisionId: string;
  readonly stageId: string;
  readonly assignmentId: string;
}

/** 把存储行映射成共用运行类型；会话核对性质按实际存储值返回。 */
function toRun(row: RunRow): Run {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, sourceId: row.source_id,
    sessionRef: row.session_ref, sessionCheck: row.session_check as Run["sessionCheck"], createdAt: row.created_at,
    revision: row.revision };
}

/** 把存储行映射成共用绑定区间。 */
function toBinding(row: RunBindingRow): RunBinding {
  return { id: row.id, runId: row.run_id, planRevisionId: row.plan_revision_id, stageId: row.stage_id,
    assignmentId: row.assignment_id, origin: row.origin as RunBinding["origin"], effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to, boundAt: row.bound_at, revision: row.revision };
}

/** 读取运行及其全部绑定区间，按生效时间返回。 */
export function toRunView(database: ServiceDatabase, row: RunRow): RunView {
  const bindings = database.all<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? ORDER BY effective_from", [row.id]);
  return { run: toRun(row), bindings: bindings.map(toBinding) };
}

/** 读取并核验绑定目标：来源必须启用，任务、计划版本、阶段与任职都必须属于同一任务且有效。 */
function readBindingTarget(database: ServiceDatabase, request: RequestEnvelope): BindingTarget {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const taskId = requireText(request.params.taskId, 64);
  requireTask(database, projectId, taskId);
  const sourceId = requireText(request.params.sourceId, 64);
  const source = requireSource(database, projectId, sourceId);
  if (source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
  const planRevisionId = requireText(request.params.planRevisionId, 64);
  const revision = requirePlanRevision(database, taskId, planRevisionId);
  const stageId = requireText(request.params.stageId, 64);
  requireStage(database, revision.id, stageId);
  const assignmentId = requireText(request.params.assignmentId, 64);
  requireEffectiveAssignment(database, assignmentId, taskId, new Date().toISOString());
  return { projectId, taskId, sourceId, sessionRef: requireText(request.params.sessionRef, 200),
    planRevisionId, stageId, assignmentId };
}

/** 读取指定运行当前仍生效的绑定区间；没有区间时返回 undefined。 */
function currentBinding(database: ServiceDatabase, run: RunRow): RunBindingRow | undefined {
  return database.get<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [run.id]);
}

/** 判断当前绑定是否已经是同一计划版本、阶段与任职；没有绑定时不视为相同。 */
function isSameBinding(binding: RunBindingRow | undefined, target: BindingTarget): boolean {
  if (binding === undefined) return false;
  return binding.plan_revision_id === target.planRevisionId && binding.stage_id === target.stageId
    && binding.assignment_id === target.assignmentId;
}

/** 建立或复用运行。确认事实是**持久记录**：新建时按候选确认结果记一次；
 *  已存在的运行只在真正的人工确认成立时由 declared 升为 verified，绝不因阶段/任职/计划切换降级（F05）。 */
function ensureRun(database: ServiceDatabase, target: BindingTarget, existing: RunRow | undefined, at: Date): string {
  const runId = existing === undefined ? randomUUID() : existing.id;
  if (existing === undefined) {
    const sessionCheck = confirmCandidate(database, target.sourceId, target.sessionRef, at) ? "verified" : "declared";
    database.run(`INSERT INTO run (id, project_id, task_id, source_id, session_ref, session_check, created_at, revision)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [runId, target.projectId, target.taskId, target.sourceId, target.sessionRef, sessionCheck, at.toISOString()]);
    return runId;
  }
  if (existing.session_check !== "verified" && confirmCandidate(database, target.sourceId, target.sessionRef, at)) {
    database.run("UPDATE run SET session_check = 'verified' WHERE id = ?", [runId]);
  }
  return runId;
}

/** 建立或切换绑定：核验来源、任务、计划版本、阶段与有效任职，旧区间只关闭不回写。 */
/** 校验同会话复用的合法性与所见修订：跨任务复用与过期修订一律拒绝，不静默接管。 */
function requireReusableRun(existing: RunRow | undefined, target: BindingTarget, expectedRevision: number | null): void {
  if (existing === undefined) return;
  if (existing.project_id !== target.projectId || existing.task_id !== target.taskId) fail("SCOPE_DENIED");
  if ((expectedRevision ?? 0) !== existing.revision) fail("CONFLICT_VERSION");
}

/** 建立或切换绑定：先校验同会话复用合法性与所见修订，旧区间只关闭不回写，修订原子递增。 */
export function bindRun(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  collector: CollectorContext | null): OperationOutcome<RunView> {
  const target = readBindingTarget(database, request);
  const existing = database.get<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_ref = ?",
    [target.sourceId, target.sessionRef]);
  requireReusableRun(existing, target, request.expectedRevision ?? null);
  const open = existing === undefined ? undefined : currentBinding(database, existing);
  if (existing !== undefined && isSameBinding(open, target)) {
    return { objectId: existing.id, revision: existing.revision, data: toRunView(database, existing) };
  }
  const now = new Date();
  const runId = ensureRun(database, target, existing, now);
  database.run("UPDATE run_binding SET effective_to = ? WHERE run_id = ? AND effective_to IS NULL", [now.toISOString(), runId]);
  database.run(`INSERT INTO run_binding
    (id, run_id, plan_revision_id, stage_id, assignment_id, origin, effective_from, effective_to, bound_at, revision)
    VALUES (?, ?, ?, ?, ?, 'manual', ?, NULL, ?, 1)`,
    [randomUUID(), runId, target.planRevisionId, target.stageId, target.assignmentId, now.toISOString(), now.toISOString()]);
  const nextRevision = existing === undefined ? 1 : existing.revision + 1;
  database.run("UPDATE run SET revision = ? WHERE id = ?", [nextRevision, runId]);
  if (collector !== null) refreshSourceConfig(collector, database, target.sourceId);
  recordChange(database, { projectId: target.projectId, entry, action: "run.bind", objectType: "run", objectId: runId,
    fromRevision: existing === undefined ? null : existing.revision,
    toRevision: nextRevision, result: "succeeded", reason: null });
  const saved = database.get<RunRow>("SELECT * FROM run WHERE id = ?", [runId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: runId, revision: saved.revision, data: toRunView(database, saved) };
}

/** 读取运行及其绑定区间；跨项目按范围拒绝，不猜当前运行。 */
export function readRun(database: ServiceDatabase, request: RequestEnvelope): RunView {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const runId = requireText(request.params.runId, 64);
  const row = database.get<RunRow>("SELECT * FROM run WHERE id = ?", [runId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return toRunView(database, row);
}
