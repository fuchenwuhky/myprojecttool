/**
 * @file overview.ts
 * @description 项目总览：把任务、阶段、角色、记录、来源、周期与最近活动汇总成一个只读对象，
 *  供工作台与项目选择页展示；数字全部来自数据库现算，不做缓存。
 */
import type { ServiceDatabase } from "../storage/database.js";

/** 角色及其在职任职数量。 */
export interface RoleSummary {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly description: string;
  readonly activeAssignments: number;
  readonly assignees: readonly { displayName: string; tool: string; model: string; startsAt: string }[];
}

/** 项目的角色清单：带“当前在职任职数”与在岗人员，供成员页显示。 */
export function projectRoles(database: ServiceDatabase, projectId: string): readonly RoleSummary[] {
  return database.all<{ id: string; name: string; enabled: number; description: string | null; active: number }>(
    "SELECT r.id, r.name, r.enabled, r.description,"
    + " (SELECT COUNT(*) FROM assignment a WHERE a.role_id = r.id AND a.ends_at IS NULL) AS active"
    + " FROM role r WHERE r.project_id = ? ORDER BY r.created_at",
    [projectId]).map(/** 转成只读结果，并补齐在岗人员。 */ (row) => ({
    id: row.id, name: row.name, enabled: row.enabled === 1,
    description: row.description ?? '', activeAssignments: row.active,
    assignees: database.all<{ displayName: string; tool: string; model: string; startsAt: string }>(
      "SELECT ac.display_name AS displayName, ac.tool, ac.model, a.starts_at AS startsAt"
      + " FROM assignment a JOIN actor ac ON ac.id = a.actor_id"
      + " WHERE a.role_id = ? AND a.ends_at IS NULL ORDER BY a.starts_at",
      [row.id])
  }));
}

/** 总览结果。 */
export interface ProjectOverview {
  readonly projectId: string;
  readonly name: string;
  readonly cycles: number;
  readonly tasks: number;
  readonly stages: number;
  readonly roles: number;
  readonly assignments: number;
  readonly records: number;
  readonly pending: number;
  readonly sources: number;
  readonly sourcesEnabled: number;
  readonly todayRecords: number;
  readonly lastRecordAt: string | null;
  readonly lastTaskAt: string | null;
}

/** 读一个标量计数。 */
function count(database: ServiceDatabase, sql: string, params: readonly unknown[]): number {
  const row = database.get<{ c: number }>(sql, params);
  return row ? row.c : 0;
}

/** 读一个可能为空的时间。 */
function lastAt(database: ServiceDatabase, sql: string, params: readonly unknown[]): string | null {
  const row = database.get<{ t: string | null }>(sql, params);
  return row && row.t ? row.t : null;
}

/** 汇总指定项目；项目不存在返回 null。 */
export function projectOverview(database: ServiceDatabase, projectId: string): ProjectOverview | null {
  const project = database.get<{ id: string; name: string }>("SELECT id, name FROM project WHERE id = ?", [projectId]);
  if (!project) return null;
  const stages = count(database,
    "SELECT COUNT(*) AS c FROM plan_stage ps JOIN plan_revision pr ON pr.id = ps.plan_revision_id"
    + " JOIN task t ON t.id = pr.task_id WHERE t.project_id = ?", [projectId]);
  return {
    projectId: project.id,
    name: project.name,
    cycles: count(database, "SELECT COUNT(*) AS c FROM cycle WHERE project_id = ?", [projectId]),
    tasks: count(database, "SELECT COUNT(*) AS c FROM task WHERE project_id = ?", [projectId]),
    stages,
    roles: count(database, "SELECT COUNT(*) AS c FROM role WHERE project_id = ?", [projectId]),
    assignments: count(database,
      "SELECT COUNT(*) AS c FROM assignment a JOIN role r ON r.id = a.role_id WHERE r.project_id = ?", [projectId]),
    records: count(database, "SELECT COUNT(*) AS c FROM observation WHERE project_id = ?", [projectId]),
    pending: count(database, "SELECT COUNT(*) AS c FROM observation WHERE project_id = ? AND pending_review = 1", [projectId]),
    sources: count(database, "SELECT COUNT(*) AS c FROM source WHERE project_id = ?", [projectId]),
    sourcesEnabled: count(database, "SELECT COUNT(*) AS c FROM source WHERE project_id = ? AND enabled = 1", [projectId]),
    todayRecords: count(database,
      "SELECT COUNT(*) AS c FROM observation WHERE project_id = ? AND substr(occurred_at, 1, 10) = date('now', 'localtime')",
      [projectId]),
    lastRecordAt: lastAt(database, "SELECT MAX(occurred_at) AS t FROM observation WHERE project_id = ?", [projectId]),
    lastTaskAt: lastAt(database, "SELECT MAX(created_at) AS t FROM task WHERE project_id = ?", [projectId])
  };
}
