/**
 * @file remove.ts
 * @description 移除项目登记：只允许删除“没有采集记录、没有任务、不是当前项目”的空登记，
 *  防止误删真实数据；删除项目、周期与目录授信，并写审计。
 */
import type { ServiceDatabase } from "../storage/database.js";
import { fail } from "../../contracts/common/result.js";
import { recordChange } from "../audit/audit.js";
import { currentProjectFile, readCurrentProjectId } from "./current.js";

/** 计数查询。 */
function count(database: ServiceDatabase, sql: string, params: readonly unknown[]): number {
  const row = database.get<{ c: number }>(sql, params);
  return row ? row.c : 0;
}

/** 移除空项目登记；不满足条件时给稳定错误码。 */
export function removeProject(database: ServiceDatabase, dataDirectory: string, projectId: string, entry: string): { removed: boolean } {
  const project = database.get<{ id: string; directory_grant_id: string | null }>(
    "SELECT id, directory_grant_id FROM project WHERE id = ?", [projectId]);
  if (!project) fail("NOT_FOUND");
  if (count(database, "SELECT COUNT(*) AS c FROM observation WHERE project_id = ?", [projectId]) > 0) fail("CONFLICT_VERSION");
  if (count(database, "SELECT COUNT(*) AS c FROM task WHERE project_id = ?", [projectId]) > 0) fail("CONFLICT_VERSION");
  const pointer = readCurrentProjectId(currentProjectFile(dataDirectory));
  if (pointer === projectId) fail("SCOPE_DENIED");
  database.run("DELETE FROM cycle WHERE project_id = ?", [projectId]);
  database.run("DELETE FROM project WHERE id = ?", [projectId]);
  if (project.directory_grant_id) database.run("DELETE FROM directory_grant WHERE id = ?", [project.directory_grant_id]);
  recordChange(database, { projectId, entry, action: "project.remove", objectType: "project",
    objectId: projectId, fromRevision: null, toRevision: null, result: "succeeded", reason: null });
  return { removed: true };
}
