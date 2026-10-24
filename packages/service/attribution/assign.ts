/**
 * @file assign.ts
 * @description 单条观察的归属复核：只追加归属账本与审计，不改写原观察行；
 *  任务、阶段与任职必须在同一项目同一任务内，阶段名取计划中的合法名称。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireText } from "../../contracts/common/validate.js";
import { recordChange } from "../audit/audit.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 归属复核结果；原观察行不变，只多一条账本记录。 */
export interface AssignResult {
  readonly observationId: string;
  readonly attributionId: string;
  readonly taskId: string;
  readonly stageId: string;
  readonly stageName: string;
  readonly assignmentId: string;
  readonly pendingReview: boolean;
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

/** 取阶段名称并校验阶段属于该计划版本；名称为空按未知处理，不拿编号顶替。 */
function stageNameOf(database: ServiceDatabase, planRevisionId: string, stageId: string): string | null {
  const row = database.get<{ plan_revision_id: string; name: string }>(
    "SELECT plan_revision_id, name FROM plan_stage WHERE id = ?", [stageId]);
  if (!row || row.plan_revision_id !== planRevisionId) fail("INVALID_INPUT");
  return row.name.trim().length > 0 ? row.name.trim() : null;
}

/** 校验任职属于该项目与任务。 */
function requireAssignment(database: ServiceDatabase, projectId: string, taskId: string, assignmentId: string): void {
  const row = database.get<{ task_id: string; project_id: string }>(
    "SELECT task_id, project_id FROM assignment WHERE id = ?", [assignmentId]);
  if (!row || row.project_id !== projectId || row.task_id !== taskId) fail("INVALID_INPUT");
}

/** 执行归属复核：追加账本与审计，原观察行的时间、摘要与重复计数都不变。 */
export function assignObservation(database: ServiceDatabase, projectId: string, request: RequestEnvelope,
  entry: string): AssignResult {
  const observationId = requireText(request.params.observationId, 64);
  const planRevisionId = requireText(request.params.planRevisionId, 64);
  const stageId = requireText(request.params.stageId, 64);
  const assignmentId = requireText(request.params.assignmentId, 64);
  const reason = optionalText(request.params.reason, 200) ?? "manual";
  if (observationProject(database, observationId) !== projectId) fail("SCOPE_DENIED");
  const taskId = revisionTask(database, planRevisionId);
  const stageName = stageNameOf(database, planRevisionId, stageId);
  if (stageName === null) fail("INVALID_INPUT");
  requireAssignment(database, projectId, taskId, assignmentId);
  const attributionId = randomUUID();
  database.run(`INSERT INTO observation_attribution
    (id, observation_id, project_id, task_id, stage_id, stage_name, node_id, assignment_id, reason, entry, created_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    [attributionId, observationId, projectId, taskId, stageId, stageName, assignmentId, reason, entry,
      new Date().toISOString()]);
  recordChange(database, { projectId, entry, action: "observation.assign", objectType: "observation",
    objectId: observationId, fromRevision: null, toRevision: null, result: "succeeded", reason: null });
  return { observationId, attributionId, taskId, stageId, stageName, assignmentId, pendingReview: false };
}
