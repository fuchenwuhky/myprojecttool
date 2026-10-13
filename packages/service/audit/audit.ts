import { decodeCursor, encodeCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import type { AuditPage, AuditRecord } from "../../contracts/observation/audit.js";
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

/** 更改历史的读取条件：项目、可选对象编号、条数与游标；都由调用方先做范围核验。 */
export interface AuditQuery {
  readonly projectId: string;
  readonly objectId: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 读取某个项目的更改历史；按写入时间倒序、最多 limit 条，可按对象编号过滤并用不透明游标翻页。 */
export function listChanges(database: ServiceDatabase, query: AuditQuery): AuditPage {
  const keys = query.cursor === null ? null : decodeCursor(query.cursor, 2);
  if (query.cursor !== null && keys === null) fail("INVALID_INPUT");
  const filter = "WHERE project_id = ? AND (? IS NULL OR object_id = ?)";
  const rows = keys === null
    ? database.all<AuditRow>(`SELECT * FROM audit_record ${filter} ORDER BY created_at DESC, id DESC LIMIT ?`,
      [query.projectId, query.objectId, query.objectId, query.limit + 1])
    : database.all<AuditRow>(`SELECT * FROM audit_record ${filter} AND (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
      [query.projectId, query.objectId, query.objectId, keys[0], keys[1], query.limit + 1]);
  const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
  return { items: rows.slice(0, query.limit).map(toAuditRecord),
    nextCursor: last === undefined ? null : encodeCursor([last.created_at, String(last.id)]) };
}
