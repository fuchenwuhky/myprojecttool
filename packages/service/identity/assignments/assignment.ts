import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../../contracts/common/protocol.js";
import { fail } from "../../../contracts/common/result.js";
import { optionalText, optionalTimestamp, readLimit, requireText, requireTimestamp } from "../../../contracts/common/validate.js";
import type { Assignment, AssignmentPage, AssignmentView } from "../../../contracts/identity/identity.js";
import { recordChange } from "../../audit/audit.js";
import type { ActorRow, AssignmentRow } from "../../permissions/rows.js";
import { requireProject, requireRole, requireTask } from "../../permissions/scope.js";
import type { ServiceDatabase } from "../../storage/database.js";
import { readKeyedPage } from "../../storage/paging.js";
import type { OperationOutcome } from "../../operations/result.js";
import { readActorInput, resolveActor, toActor } from "../actors/actor.js";
import { toRole } from "../roles/role.js";

/** 把存储行映射成共用任职类型；结束原因与前任引用按实际存储值返回。 */
export function toAssignment(row: AssignmentRow): Assignment {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, roleId: row.role_id, actorId: row.actor_id,
    scope: row.scope, grantedBasis: row.granted_basis, startsAt: row.starts_at, endsAt: row.ends_at, endedAt: row.ended_at,
    endReason: row.end_reason, predecessorId: row.predecessor_id, createdAt: row.created_at, revision: row.revision };
}

/** 一个待登记的任职区间；用于与现有任职比较是否重叠。 */
interface AssignmentInterval {
  readonly taskId: string;
  readonly roleId: string;
  readonly startsAt: string;
  readonly endsAt: string | null;
}

/** 判断新任职是否与既有任职重叠；结束时间为空表示仍然有效。 */
function overlaps(interval: AssignmentInterval, other: AssignmentRow): boolean {
  const otherEnd = other.ended_at ?? other.ends_at;
  if (otherEnd !== null && otherEnd <= interval.startsAt) return false;
  if (interval.endsAt !== null && interval.endsAt <= other.starts_at) return false;
  return true;
}

/** 拒绝与同一任务同一角色的现有任职重叠的新任职，避免静默接管。 */
function assertNoOverlap(database: ServiceDatabase, interval: AssignmentInterval): void {
  const rows = database.all<AssignmentRow>("SELECT * FROM assignment WHERE task_id = ? AND role_id = ?",
    [interval.taskId, interval.roleId]);
  for (const row of rows) {
    if (overlaps(interval, row)) fail("SCOPE_DENIED");
  }
}

/** 核验前任任职属于同一任务；跨任务按范围拒绝。 */
function assertPredecessor(database: ServiceDatabase, predecessorId: string, taskId: string): void {
  const row = database.get<AssignmentRow>("SELECT * FROM assignment WHERE id = ?", [predecessorId]);
  if (!row) fail("NOT_FOUND");
  if (row.task_id !== taskId) fail("SCOPE_DENIED");
}

/** 组装带角色与执行者资料的任职视图；任一关联缺失都按保存不可用处理。 */
function toView(database: ServiceDatabase, row: AssignmentRow): AssignmentView {
  const role = requireRole(database, row.project_id, row.role_id);
  const actor = database.get<ActorRow>("SELECT * FROM actor WHERE id = ?", [row.actor_id]);
  if (!actor) fail("STORAGE_UNAVAILABLE");
  return { assignment: toAssignment(row), role: toRole(role), actor: toActor(actor) };
}

/** 保存任职：核验任务与角色范围，停用角色不能建立新任职，重叠区间一律拒绝。 */
export function saveAssignment(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<AssignmentView> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const taskId = requireText(request.params.taskId, 64);
  requireTask(database, projectId, taskId);
  const roleId = requireText(request.params.roleId, 64);
  const role = requireRole(database, projectId, roleId);
  if (role.enabled !== 1) fail("PERMISSION_DENIED");
  const actor = resolveActor(database, projectId, readActorInput(request.params.actor), entry);
  const scope = requireText(request.params.scope, 300);
  const grantedBasis = requireText(request.params.grantedBasis, 300);
  const startsAt = requireTimestamp(request.params.startsAt);
  const endsAt = optionalTimestamp(request.params.endsAt);
  if (endsAt !== null && endsAt <= startsAt) fail("INVALID_INPUT");
  const predecessorId = optionalText(request.params.predecessorId, 64);
  if (predecessorId !== null) assertPredecessor(database, predecessorId, taskId);
  assertNoOverlap(database, { taskId, roleId, startsAt, endsAt });
  const id = randomUUID();
  database.run(`INSERT INTO assignment
    (id, project_id, task_id, role_id, actor_id, scope, granted_basis, starts_at, ends_at, end_reason, predecessor_id, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 1)`,
    [id, projectId, taskId, roleId, actor.id, scope, grantedBasis, startsAt, endsAt, predecessorId, new Date().toISOString()]);
  recordChange(database, { projectId, entry, action: "assignment.save", objectType: "assignment", objectId: id,
    fromRevision: null, toRevision: 1, result: "succeeded", reason: null });
  const saved = database.get<AssignmentRow>("SELECT * FROM assignment WHERE id = ?", [id]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: 1, data: toView(database, saved) };
}

/** 结束任职：必须明确办理并留原因，已结束的任职不能重复结束。 */
export function endAssignment(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<Assignment> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const assignmentId = requireText(request.params.assignmentId, 64);
  const row = database.get<AssignmentRow>("SELECT * FROM assignment WHERE id = ?", [assignmentId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  // 计划到期时间（ends_at）不等于已经办理的结束（end_reason）；只有后者才拒绝重复结束。
  if (row.end_reason !== null) fail("CONFLICT_VERSION");
  if ((request.expectedRevision ?? 0) !== row.revision) fail("CONFLICT_VERSION");
  const endedAt = requireTimestamp(request.params.endedAt);
  if (endedAt < row.starts_at) fail("INVALID_INPUT");
  if (row.ends_at !== null && endedAt > row.ends_at) fail("INVALID_INPUT");
  const reason = requireText(request.params.reason, 300);
  const revision = row.revision + 1;
  database.run("UPDATE assignment SET ended_at = ?, end_reason = ?, revision = ? WHERE id = ?",
    [endedAt, reason, revision, assignmentId]);
  recordChange(database, { projectId, entry, action: "assignment.end", objectType: "assignment", objectId: assignmentId,
    fromRevision: row.revision, toRevision: revision, result: "succeeded", reason });
  const saved = database.get<AssignmentRow>("SELECT * FROM assignment WHERE id = ?", [assignmentId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: assignmentId, revision, data: toAssignment(saved) };
}

/** 列出项目的任职，可限定任务；每条附带角色与执行者资料。 */
export function listAssignments(database: ServiceDatabase, request: RequestEnvelope): AssignmentPage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const taskId = optionalText(request.params.taskId, 64);
  const page = readKeyedPage<AssignmentRow>(database, {
    table: "assignment",
    where: taskId === null ? "project_id = ?" : "project_id = ? AND task_id = ?",
    params: taskId === null ? [projectId] : [projectId, taskId],
    limit: readLimit(request.params.limit), cursor: optionalText(request.params.cursor, 512), order: "asc", timeColumn: "created_at" });
  return { items: page.items.map(/** 逐条组装角色与执行者资料。 */ (row) => toView(database, row)),
    nextCursor: page.nextCursor };
}
