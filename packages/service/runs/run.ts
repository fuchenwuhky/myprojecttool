import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { requireText } from "../../contracts/common/validate.js";
import type { Run, RunBinding, RunView } from "../../contracts/observation/run.js";
import { recordChange } from "../audit/audit.js";
import type { RunBindingRow, RunRow } from "../permissions/rows.js";
import { requireEffectiveAssignment, requirePlanRevision, requireProject, requireSource, requireStage,
  requireTask } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { OperationOutcome } from "../operations/result.js";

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

/** 建立或切换绑定：核验来源、任务、计划版本、阶段与有效任职，旧区间只关闭不回写。 */
export function bindRun(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<RunView> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const taskId = requireText(request.params.taskId, 64);
  requireTask(database, projectId, taskId);
  const sourceId = requireText(request.params.sourceId, 64);
  const source = requireSource(database, projectId, sourceId);
  if (source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
  const sessionRef = requireText(request.params.sessionRef, 200);
  const planRevisionId = requireText(request.params.planRevisionId, 64);
  const revision = requirePlanRevision(database, taskId, planRevisionId);
  const stageId = requireText(request.params.stageId, 64);
  requireStage(database, revision.id, stageId);
  const assignmentId = requireText(request.params.assignmentId, 64);
  const now = new Date().toISOString();
  requireEffectiveAssignment(database, assignmentId, taskId, now);
  const existing = database.get<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_ref = ?", [sourceId, sessionRef]);
  const runId = existing?.id ?? randomUUID();
  if (!existing) {
    database.run(`INSERT INTO run (id, project_id, task_id, source_id, session_ref, session_check, created_at, revision)
      VALUES (?, ?, ?, ?, ?, 'declared', ?, 1)`, [runId, projectId, taskId, sourceId, sessionRef, now]);
  }
  database.run("UPDATE run_binding SET effective_to = ? WHERE run_id = ? AND effective_to IS NULL", [now, runId]);
  database.run(`INSERT INTO run_binding
    (id, run_id, plan_revision_id, stage_id, assignment_id, origin, effective_from, effective_to, bound_at, revision)
    VALUES (?, ?, ?, ?, ?, 'manual', ?, NULL, ?, 1)`,
    [randomUUID(), runId, planRevisionId, stageId, assignmentId, now, now]);
  recordChange(database, { projectId, entry, action: "run.bind", objectType: "run", objectId: runId,
    fromRevision: existing?.revision ?? null, toRevision: existing?.revision ?? 1, result: "succeeded", reason: null });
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
