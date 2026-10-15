import { existsSync, lstatSync, realpathSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fail } from "../../contracts/common/result.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { ActorRow, AssignmentRow, DirectoryGrantRow, PlanRevisionRow, PlanStageRow, ProjectRow, RoleRow,
  SourceRow, TaskRow } from "./rows.js";

/** 规范化并核验待授权目录：必须是已存在的真实目录，自身不是链接，且没有被重定向。 */
export function normalizeGrantPath(path: string): string {
  if (typeof path !== "string" || path.length === 0 || path.length > 512 || !isAbsolute(path)) fail("INVALID_INPUT");
  if (!existsSync(path)) fail("NOT_FOUND");
  const attributes = lstatSync(path);
  if (attributes.isSymbolicLink() || !attributes.isDirectory()) fail("SCOPE_DENIED");
  const resolved = realpathSync(path);
  if (resolved.toLowerCase() !== resolve(path).toLowerCase()) fail("SCOPE_DENIED");
  return resolved;
}

/** 读取项目；不存在时按未找到拒绝，不猜“当前项目”。 */
export function requireProject(database: ServiceDatabase, projectId: string): ProjectRow {
  const row = database.get<ProjectRow>("SELECT * FROM project WHERE id = ?", [projectId]);
  if (!row) fail("NOT_FOUND");
  return row;
}

/** 按编号读取任务；只用于以任务为范围的操作，调用方随后以任务所属项目作为范围。 */
export function readTaskById(database: ServiceDatabase, taskId: string): TaskRow {
  const row = database.get<TaskRow>("SELECT * FROM task WHERE id = ?", [taskId]);
  if (!row) fail("NOT_FOUND");
  return row;
}

/** 读取属于指定项目的任务；跨项目与不存在都按范围拒绝。 */
export function requireTask(database: ServiceDatabase, projectId: string, taskId: string): TaskRow {
  const row = database.get<TaskRow>("SELECT * FROM task WHERE id = ?", [taskId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定项目的角色。 */
export function requireRole(database: ServiceDatabase, projectId: string, roleId: string): RoleRow {
  const row = database.get<RoleRow>("SELECT * FROM role WHERE id = ?", [roleId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定项目的执行者。 */
export function requireActor(database: ServiceDatabase, projectId: string, actorId: string): ActorRow {
  const row = database.get<ActorRow>("SELECT * FROM actor WHERE id = ?", [actorId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定项目的来源。 */
export function requireSource(database: ServiceDatabase, projectId: string, sourceId: string): SourceRow {
  const row = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定任务的计划版本；跨任务按范围拒绝。 */
export function requirePlanRevision(database: ServiceDatabase, taskId: string, revisionId: string): PlanRevisionRow {
  const row = database.get<PlanRevisionRow>("SELECT * FROM plan_revision WHERE id = ?", [revisionId]);
  if (!row) fail("NOT_FOUND");
  if (row.task_id !== taskId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定计划版本的阶段；跨版本按范围拒绝，不按名称匹配。 */
export function requireStage(database: ServiceDatabase, planRevisionId: string, stageId: string): PlanStageRow {
  const row = database.get<PlanStageRow>("SELECT * FROM plan_stage WHERE id = ?", [stageId]);
  if (!row) fail("NOT_FOUND");
  if (row.plan_revision_id !== planRevisionId) fail("SCOPE_DENIED");
  return row;
}

/** 读取任职并核验它属于该任务且在该时刻有效；结束或未开始一律按过期绑定拒绝。 */
export function requireEffectiveAssignment(database: ServiceDatabase, assignmentId: string, taskId: string, at: string): AssignmentRow {
  const row = database.get<AssignmentRow>("SELECT * FROM assignment WHERE id = ?", [assignmentId]);
  if (!row) fail("NOT_FOUND");
  if (row.task_id !== taskId) fail("SCOPE_DENIED");
  if (row.starts_at > at) fail("STALE_BINDING");
  const effectiveEnd = row.ended_at ?? row.ends_at;
  if (effectiveEnd !== null && effectiveEnd <= at) fail("STALE_BINDING");
  return row;
}

/** 读取目录授权引用；已撤销的引用不再产生任何目录范围。 */
export function requireGrant(database: ServiceDatabase, grantId: string): DirectoryGrantRow {
  const row = database.get<DirectoryGrantRow>("SELECT * FROM directory_grant WHERE id = ?", [grantId]);
  if (!row) fail("NOT_FOUND");
  if (row.revoked_at !== null) fail("SCOPE_DENIED");
  return row;
}
