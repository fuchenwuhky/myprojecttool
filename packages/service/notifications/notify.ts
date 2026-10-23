/**
 * @file notify.ts
 * @description 完成通知：扫描会话最后一条事件，判断是否“完成类”（task_complete/turn_completed/session_end），
 *  写入 notification 表（event_key 唯一去重），并提供列表与已读标记。
 */
import { randomUUID } from "node:crypto";
import type { ServiceDatabase } from "../storage/database.js";

/** 完成类关键词。 */
const DONE_WORDS = ["task_complete", "turn_completed", "session_end", "task_completed"];

/** 通知条目。 */
export interface NotificationItem {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly createdAt: string;
  readonly readAt: string | null;
}

/** 找每个会话最后一条观察；返回 source/session/seq/summary/time。 */
function latestPerSession(database: ServiceDatabase, projectId: string) {
  return database.all<{ source_id: string; session_ref: string; event_sequence: number; summary: string; occurred_at: string }>(
    "SELECT o.source_id, o.session_ref, o.event_sequence, o.summary, o.occurred_at FROM observation o"
    + " JOIN (SELECT source_id, session_ref, MAX(event_sequence) AS seq FROM observation WHERE project_id = ?"
    + " GROUP BY source_id, session_ref) last ON last.source_id = o.source_id"
    + " AND last.session_ref = o.session_ref AND last.seq = o.event_sequence WHERE o.project_id = ?", [projectId, projectId]);
}

/** 扫描并写入完成通知；返回新增条数。 */
export function syncCompletions(database: ServiceDatabase, projectId: string): number {
  let created = 0;
  for (const row of latestPerSession(database, projectId)) {
    if (!DONE_WORDS.some(/** 命中完成词。 */ (word) => row.summary.includes(word))) continue;
    const eventKey = `${row.source_id}:${row.session_ref}:${row.event_sequence}`;
    const exists = database.get<{ id: string }>("SELECT id FROM notification WHERE event_key = ?", [eventKey]);
    if (exists) continue;
    database.run("INSERT INTO notification (id, project_id, kind, source_id, session_ref, event_key, title, body, target_page, created_at, read_at)"
      + " VALUES (?, ?, 'session_complete', ?, ?, ?, ?, ?, 'raw-records', ?, NULL)",
      [randomUUID(), projectId, row.source_id, row.session_ref, eventKey,
        `会话完成：${row.session_ref.slice(0, 40)}`, row.summary.slice(0, 200), row.occurred_at ?? new Date().toISOString()]);
    created += 1;
  }
  return created;
}

/** 列出通知；未读优先，最新在前。 */
export function listNotifications(database: ServiceDatabase, projectId: string, unreadOnly: boolean): readonly NotificationItem[] {
  const sql = "SELECT id, title, body, created_at, read_at FROM notification WHERE project_id = ?"
    + (unreadOnly ? " AND read_at IS NULL" : "") + " ORDER BY created_at DESC LIMIT 100";
  return database.all<{ id: string; title: string; body: string; created_at: string; read_at: string | null }>(sql, [projectId])
    .map(/** 转成结果。 */ (row) => ({ id: row.id, title: row.title, body: row.body, createdAt: row.created_at, readAt: row.read_at }));
}

/** 标记已读：id 为空表示全部。 */
export function markRead(database: ServiceDatabase, projectId: string, id: string | null): number {
  const now = new Date().toISOString();
  const before = database.get<{ c: number }>("SELECT COUNT(*) AS c FROM notification WHERE project_id = ? AND read_at IS NULL", [projectId]);
  if (id === null) {
    database.run("UPDATE notification SET read_at = ? WHERE project_id = ? AND read_at IS NULL", [now, projectId]);
  } else {
    database.run("UPDATE notification SET read_at = ? WHERE project_id = ? AND id = ? AND read_at IS NULL", [now, projectId, id]);
  }
  const after = database.get<{ c: number }>("SELECT COUNT(*) AS c FROM notification WHERE project_id = ? AND read_at IS NULL", [projectId]);
  return (before?.c ?? 0) - (after?.c ?? 0);
}
