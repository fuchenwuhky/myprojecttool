/**
 * @file activity.ts
 * @description 按任职统计四类已落库记录（开工、交付、观察、身份核对）的条数与最近时间；
 *  只读聚合，不做归属推断，任职结束后历史条数照原样统计。
 */
import type { AssignmentActivity, AssignmentActivityList } from "../../../contracts/identity/identity.js";
import type { ServiceDatabase } from "../../storage/database.js";
import { requireProject } from "../../permissions/scope.js";

/** 一条统计行：某任职在某类记录下的条数与最近时间。 */
interface CountRow {
  readonly assignment_id: string;
  readonly kind: string;
  readonly total: number;
  readonly last_at: string | null;
}

/** 四类记录各按任职分组；观察经绑定表归属，未绑定归属的观察不计入任何任职。 */
const COUNT_SQL = `SELECT assignment_id, kind, total, last_at FROM (
    SELECT assignment_id, 'start' AS kind, COUNT(*) AS total, MAX(created_at) AS last_at
      FROM start_report WHERE project_id = ? GROUP BY assignment_id
    UNION ALL
    SELECT assignment_id, 'delivery', COUNT(*), MAX(created_at)
      FROM delivery WHERE project_id = ? GROUP BY assignment_id
    UNION ALL
    SELECT assignment_id, 'identity', COUNT(*), MAX(created_at)
      FROM identity_check WHERE project_id = ? GROUP BY assignment_id
    UNION ALL
    SELECT rb.assignment_id, 'observation', COUNT(*), MAX(o.received_at)
      FROM observation o JOIN run_binding rb ON rb.id = o.binding_id
      WHERE o.project_id = ? AND rb.assignment_id IS NOT NULL GROUP BY rb.assignment_id
  )`;

/** 统计累加器；只在本次读取内使用。 */
interface Tally {
  startReports: number;
  deliveries: number;
  identityChecks: number;
  observations: number;
  lastActivityAt: string | null;
}

/** 把一行统计并入对应任职：条数按类别累加，最近时间取最大值。 */
function applyRow(tally: Tally, row: CountRow): void {
  if (row.kind === "start") tally.startReports += row.total;
  else if (row.kind === "delivery") tally.deliveries += row.total;
  else if (row.kind === "identity") tally.identityChecks += row.total;
  else tally.observations += row.total;
  if (row.last_at === null) return;
  if (tally.lastActivityAt === null || row.last_at > tally.lastActivityAt) tally.lastActivityAt = row.last_at;
}

/** 读取一个项目的任职活动统计；项目不存在按未找到拒绝。 */
export function assignmentActivity(database: ServiceDatabase, projectId: string): AssignmentActivityList {
  requireProject(database, projectId);
  const tallies = new Map<string, Tally>();
  for (const row of database.all<CountRow>(COUNT_SQL, [projectId, projectId, projectId, projectId])) {
    const tally = tallies.get(row.assignment_id) ?? { startReports: 0, deliveries: 0, identityChecks: 0,
      observations: 0, lastActivityAt: null };
    applyRow(tally, row);
    tallies.set(row.assignment_id, tally);
  }
  const ids = database.all<{ id: string }>("SELECT id FROM assignment WHERE project_id = ? ORDER BY created_at, id", [projectId]);
  const items: AssignmentActivity[] = ids.map(/** 没有记录的任职也给 0，页面不把缺行当无此任职。 */ (row) => {
    const tally = tallies.get(row.id);
    return { assignmentId: row.id, startReports: tally?.startReports ?? 0, deliveries: tally?.deliveries ?? 0,
      identityChecks: tally?.identityChecks ?? 0, observations: tally?.observations ?? 0,
      lastActivityAt: tally?.lastActivityAt ?? null };
  });
  return { items };
}
