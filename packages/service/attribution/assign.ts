/**
 * @file assign.ts
 * @description 单条观察的归属确认：把待核对记录绑定到指定计划版本的阶段与任职，
 *  写入 binding 与任务，清掉待核对标记并记审计；不改发生时间与重复计数。
 */
import { requireText } from "../../contracts/common/validate.js";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import type { ServiceDatabase } from "../storage/database.js";
import { fail } from "../../contracts/common/result.js";
import { recordChange } from "../audit/audit.js";

/** 归属结果。 */
export interface AssignResult {
  readonly observationId: string;
  readonly bindingId: string;
  readonly pendingReview: false;
}

/** 读取观察所属项目；不存在按未找到拒绝。 */
function observationProject(database: ServiceDatabase, observationId: string): string {
  const row = database.get<{ project_id: string }>("SELECT project_id FROM observation WHERE id = ?", [observationId]);
  if (!row) fail("NOT_FOUND");
  return row.project_id;
}

/** 读取计划版本所属任务；不存在按未找到拒绝。 */
function revisionTask(database: ServiceDatabase, planRevisionId: string): string {
  const row = database.get<{ task_id: string }>("SELECT task_id FROM plan_revision WHERE id = ?", [planRevisionId]);
  if (!row) fail("NOT_FOUND");
  return row.task_id;
}

/** 校验阶段属于该计划版本。 */
function requireStage(database: ServiceDatabase, planRevisionId: string, stageId: string): void {
  const row = database.get<{ plan_revision_id: string }>("SELECT plan_revision_id FROM plan_stage WHERE id = ?", [stageId]);
  if (!row || row.plan_revision_id !== planRevisionId) fail("INVALID_INPUT");
}

/** 校验任职属于该项目与任务。 */
function requireAssignment(database: ServiceDatabase, projectId: string, taskId: string, assignmentId: string): void {
  const row = database.get<{ task_id: string; project_id: string }>(
    "SELECT task_id, project_id FROM assignment WHERE id = ?", [assignmentId]);
  if (!row || row.project_id !== projectId || row.task_id !== taskId) fail("INVALID_INPUT");
}

/** 找到该阶段在该任务下的最新绑定；没有绑定说明该阶段尚未开工，按未找到拒绝。 */
function latestBinding(database: ServiceDatabase, taskId: string, stageId: string): { id: string; runId: string } {
  const row = database.get<{ id: string; run_id: string }>(
    "SELECT rb.id, rb.run_id FROM run_binding rb JOIN run r ON r.id = rb.run_id"
    + " WHERE r.task_id = ? AND rb.stage_id = ? ORDER BY rb.bound_at DESC LIMIT 1", [taskId, stageId]);
  if (!row) fail("NOT_FOUND");
  return { id: row.id, runId: row.run_id };
}

/** 执行归属：更新观察的任务与绑定、清待核对，并写审计。 */
export function assignObservation(database: ServiceDatabase, projectId: string, request: RequestEnvelope,
  entry: string): AssignResult {
  const observationId = requireText(request.params.observationId, 64);
  const planRevisionId = requireText(request.params.planRevisionId, 64);
  const stageId = requireText(request.params.stageId, 64);
  const assignmentId = requireText(request.params.assignmentId, 64);
  const owner = observationProject(database, observationId);
  if (owner !== projectId) fail("SCOPE_DENIED");
  const taskId = revisionTask(database, planRevisionId);
  requireStage(database, planRevisionId, stageId);
  requireAssignment(database, projectId, taskId, assignmentId);
  const binding = latestBinding(database, taskId, stageId);
  database.run("UPDATE observation SET task_id = ?, run_id = ?, binding_id = ?, pending_review = 0 WHERE id = ?",
    [taskId, binding.runId, binding.id, observationId]);
  recordChange(database, { projectId, entry, action: "observation.assign", objectType: "observation",
    objectId: observationId, fromRevision: null, toRevision: null, result: "succeeded", reason: null });
  return { observationId, bindingId: binding.id, pendingReview: false };
}
