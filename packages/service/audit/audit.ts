import type { AuditRecord } from "../../contracts/observation/audit.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { AuditRow } from "../permissions/rows.js";

/** 一条待追加的更改记录；只含入口、动作、对象与修订，不含敏感前后值。 */
export interface ChangeInput {
  readonly projectId: string | null;
  readonly entry: string;
  readonly action: string;
  readonly objectType: string;
  readonly objectId: string;
  readonly fromRevision: number | null;
  readonly toRevision: number | null;
  readonly result: string;
  readonly reason: string | null;
}

/** 把存储行映射成共同类型；时间与修订保持原值，不做推断。 */
function toAuditRecord(row: AuditRow): AuditRecord {
  return { id: row.id, entry: row.entry, action: row.action, objectType: row.object_type, objectId: row.object_id,
    fromRevision: row.from_revision, toRevision: row.to_revision, result: row.result, reason: row.reason,
    createdAt: row.created_at };
}

/** 追加一条更改记录；与业务写入在同一事务内，失败一起回滚。 */
export function recordChange(database: ServiceDatabase, change: ChangeInput): void {
  database.run(`INSERT INTO audit_record
    (project_id, entry, action, object_type, object_id, from_revision, to_revision, result, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [change.projectId, change.entry, change.action, change.objectType, change.objectId, change.fromRevision,
      change.toRevision, change.result, change.reason, new Date().toISOString()]);
}

/** 读取某个项目的更改历史；按写入顺序倒序、最多 limit 条，可按对象编号过滤。 */
export function listChanges(database: ServiceDatabase, projectId: string, objectId: string | null, limit: number): AuditRecord[] {
  const rows = objectId === null
    ? database.all<AuditRow>("SELECT * FROM audit_record WHERE project_id = ? ORDER BY id DESC LIMIT ?", [projectId, limit])
    : database.all<AuditRow>("SELECT * FROM audit_record WHERE project_id = ? AND object_id = ? ORDER BY id DESC LIMIT ?",
      [projectId, objectId, limit]);
  return rows.map(toAuditRecord);
}
