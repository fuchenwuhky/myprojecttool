/**
 * @file notify.ts
 * @description R4 消息：只从已落盘的交付、生效验收与问题状态增量派生五类消息，按来源键去重；
 *  重复事件、重开与历史导入都不制造阶段通过。已读只由用户标记写入，显示或点击不改变已读。
 *  待用户答复只留给还是待答复的问题；答复后旧消息退出当前待办并记收回时间，不靠标已读。
 */
import { randomUUID } from "node:crypto";
import { encodeBoundCursor, decodeBoundCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireEnum, requireText } from "../../contracts/common/validate.js";
import type { NotificationKind, NotificationPage, NotificationTarget, NotificationView,
  NoticeOrigin } from "../../contracts/notification/notification.js";
import { NOTIFICATION_KINDS } from "../../contracts/notification/notification.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 消息行；event_key 在项目内唯一，重复派生不会新增第二条。 */
export interface NoticeRow {
  readonly id: string;
  readonly project_id: string;
  readonly kind: string;
  readonly event_key: string;
  readonly origin_kind: string;
  readonly origin_id: string;
  readonly node_id: string | null;
  readonly question_id: string | null;
  readonly title: string;
  readonly body: string;
  readonly created_at: string;
  readonly read_at: string | null;
  readonly closed_at: string | null;
  readonly revision: number;
}

/** 待写入的一条消息；来源键决定是否重复。 */
interface NoticeDraft {
  readonly projectId: string;
  readonly kind: NotificationKind;
  readonly eventKey: string;
  readonly originKind: NoticeOrigin;
  readonly originId: string;
  readonly nodeId: string | null;
  readonly questionId: string | null;
  readonly title: string;
  readonly body: string;
  readonly createdAt: string;
}

/** 交付待验收：仍有未生效验收的交付版本；导入或重复投递都不生成通过。 */
function deliveryDrafts(database: ServiceDatabase, projectId: string): readonly NoticeDraft[] {
  const rows = database.all<{ id: string; delivery_version: string; created_at: string; node_id: string | null;
    declared_tool: string }>(`SELECT d.id, d.delivery_version, d.created_at, sr.node_id, sr.declared_tool
      FROM delivery d JOIN start_report sr ON sr.id = d.start_report_id
      WHERE d.project_id = ? AND NOT EXISTS (SELECT 1 FROM review r WHERE r.delivery_id = d.id AND r.effective = 1)`,
    [projectId]);
  return rows.map(/** 每条交付一条待验收消息，标题用节点或工具名。 */ (row) => ({
    projectId, kind: "pending-review", eventKey: `delivery:${row.id}:pending-review`, originKind: "delivery",
    originId: row.id, nodeId: row.node_id, questionId: null,
    title: `交付待验收：${row.node_id ?? row.declared_tool}`,
    body: `${row.delivery_version} 已交付，等待独立验收。`, createdAt: row.created_at }));
}

/** 生效验收：通过或退回分开；导入但未生效的验收不进入这里。 */
function reviewDrafts(database: ServiceDatabase, projectId: string): readonly NoticeDraft[] {
  const rows = database.all<{ id: string; delivery_id: string; conclusion: string; created_at: string;
    delivery_version: string; node_id: string | null }>(`SELECT r.id, r.delivery_id, r.conclusion, r.created_at,
      d.delivery_version, sr.node_id
      FROM review r JOIN delivery d ON d.id = r.delivery_id JOIN start_report sr ON sr.id = d.start_report_id
      WHERE r.project_id = ? AND r.effective = 1`, [projectId]);
  return rows.map(/** 通过和退回各用独立来源键，同一验收不会生成两条同类消息。 */ (row) => ({
    projectId, kind: row.conclusion === "passed" ? "passed" : "returned", eventKey: `review:${row.id}:${row.conclusion}`,
    originKind: "review", originId: row.id, nodeId: row.node_id, questionId: null,
    title: `${row.conclusion === "passed" ? "验收通过" : "验收退回"}：${row.node_id ?? row.delivery_version}`,
    body: `${row.delivery_version} 的独立验收结论是${row.conclusion === "passed" ? "通过" : "退回"}。`,
    createdAt: row.created_at }));
}

/** 待用户答复：只留给还没答复、也没过期的待答复问题；答复后不再生成。 */
function pendingDrafts(database: ServiceDatabase, projectId: string, now: string): readonly NoticeDraft[] {
  const rows = database.all<{ id: string; node_id: string | null; action: string; source_id: string;
    created_at: string }>(`SELECT id, node_id, action, source_id, created_at FROM question
      WHERE project_id = ? AND status = 'open' AND valid_until > ?`, [projectId, now]);
  return rows.map(/** 每个问题一条待用户消息，重复派生按来源键忽略。 */ (row) => ({
    projectId, kind: "pending-user", eventKey: `question:${row.id}:pending-user`, originKind: "question",
    originId: row.id, nodeId: row.node_id, questionId: row.id,
    title: `待你答复：${row.action}`, body: `来源 ${row.source_id} 的提问等待答复。`, createdAt: row.created_at }));
}

/** 回传受阻：已有失败回执且仍等待答复的问题；原因在回执里，消息不重复猜原因。 */
function blockedDrafts(database: ServiceDatabase, projectId: string, now: string): readonly NoticeDraft[] {
  const rows = database.all<{ id: string; node_id: string | null; action: string; created_at: string }>(
    `SELECT q.id, q.node_id, q.action, q.created_at FROM question q
      WHERE q.project_id = ? AND q.status = 'answered' AND q.valid_until > ?
        AND EXISTS (SELECT 1 FROM question_receipt qr WHERE qr.question_id = q.id AND qr.kind = 'delivery-failed')`,
    [projectId, now]);
  return rows.map(/** 受阻只提示结果，不把失败写成已完成或已放弃。 */ (row) => ({
    projectId, kind: "blocked", eventKey: `question:${row.id}:blocked`, originKind: "question",
    originId: row.id, nodeId: row.node_id, questionId: row.id,
    title: `回传受阻：${row.action}`, body: "答复尚未送到来源，失败原因已登记，待办仍保留。", createdAt: row.created_at }));
}

/** 收回不再成立的待答复：问题已答复、已收到、执行中、终态或过期就记收回时间；
 *  行保留可查，已读仍只由用户写入，不把收回写成已读。 */
function retirePending(database: ServiceDatabase, projectId: string, now: string): void {
  database.run(`UPDATE notice SET closed_at = ?
    WHERE project_id = ? AND kind = 'pending-user' AND closed_at IS NULL
      AND EXISTS (SELECT 1 FROM question q WHERE q.id = notice.question_id
        AND (q.status <> 'open' OR q.valid_until <= ?))`, [now, projectId, now]);
}

/** 写入一条消息；来源键重复时由唯一约束忽略，返回实际新增条数。 */
function insertDraft(database: ServiceDatabase, draft: NoticeDraft): number {
  return database.run(`INSERT OR IGNORE INTO notice
    (id, project_id, kind, event_key, origin_kind, origin_id, node_id, question_id, title, body, created_at, read_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1)`,
    [randomUUID(), draft.projectId, draft.kind, draft.eventKey, draft.originKind, draft.originId, draft.nodeId,
      draft.questionId, draft.title, draft.body, draft.createdAt]);
}

/** 从已落盘状态派生消息；可在任意写入后或后台扫描中重复调用，不依赖打开消息页。 */
export function deriveNotices(database: ServiceDatabase, projectId: string): number {
  const now = new Date().toISOString();
  const drafts = [...deliveryDrafts(database, projectId), ...reviewDrafts(database, projectId),
    ...pendingDrafts(database, projectId, now), ...blockedDrafts(database, projectId, now)];
  let created = 0;
  for (const draft of drafts) created += insertDraft(database, draft);
  retirePending(database, projectId, now);
  return created;
}

/** 点击目标：只给页面种类与编号，跨项目点击由调用方先切换 projectId 上下文。 */
export function noticeTarget(row: NoticeRow): NotificationTarget {
  return { projectId: row.project_id, page: row.origin_kind === "question" ? "questions" : "raw-records",
    nodeId: row.node_id, questionId: row.question_id };
}

/** 把行映射成消息；目标与消息本体分开构造，回执返回复用同一映射。 */
export function toNoticeView(row: NoticeRow): NotificationView {
  return { id: row.id, projectId: row.project_id, kind: row.kind as NotificationKind, title: row.title,
    body: row.body, originKind: row.origin_kind as NoticeOrigin, originId: row.origin_id, target: noticeTarget(row),
    createdAt: row.created_at, readAt: row.read_at };
}

/** 消息查询条件；游标绑定项目、类别与未读筛选。 */
export interface NoticeQuery {
  readonly projectId: string;
  readonly kind: NotificationKind | null;
  readonly unreadOnly: boolean;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 读取游标之后的一页；按写入时间与编号升序，键相同才继续往后取。
 *  已收回的消息不再进当前待办；待答复另按问题当前状态把关，答复、撤回、过期都不再算待答复。 */
function queryNotices(database: ServiceDatabase, query: NoticeQuery, after: string | null): NoticeRow[] {
  const params: unknown[] = [query.projectId];
  let sql = "SELECT * FROM notice WHERE project_id = ? AND closed_at IS NULL";
  if (query.kind !== null) { sql += " AND kind = ?"; params.push(query.kind); }
  if (query.unreadOnly) sql += " AND read_at IS NULL";
  if (after !== null) {
    const [createdAt, id] = after.split("\u0001");
    sql += " AND (created_at > ? OR (created_at = ? AND id > ?))";
    params.push(createdAt, createdAt, id);
  }
  sql += ` AND (kind <> 'pending-user' OR EXISTS (SELECT 1 FROM question q
    WHERE q.id = notice.question_id AND q.status = 'open' AND q.valid_until > ?))`;
  params.push(new Date().toISOString());
  sql += " ORDER BY created_at, id LIMIT ?";
  params.push(query.limit + 1);
  return database.all<NoticeRow>(sql, params);
}

/** 把游标内的排序键拆成时间与编号；格式不符按非法输入拒绝。 */
function readAfter(cursor: string | null, scope: string): string | null {
  const after = decodeBoundCursor(cursor, scope);
  if (after === undefined) fail("INVALID_INPUT");
  if (after !== null && !/^[^\u0001]+\u0001[^\u0001]+$/.test(after)) fail("INVALID_INPUT");
  return after;
}

/** 读取消息页；换筛选后旧游标失效，不跨项目串用。 */
export function listNotifications(database: ServiceDatabase, query: NoticeQuery): NotificationPage {
  const scope = `notifications.list|${query.projectId}|${query.kind ?? "*"}|${query.unreadOnly ? "unread" : "all"}`;
  const after = readAfter(query.cursor, scope);
  const rows = queryNotices(database, query, after);
  const items = rows.slice(0, query.limit);
  const last = items[items.length - 1];
  const more = rows.length > query.limit;
  return { items: items.map(toNoticeView),
    nextCursor: more && last !== undefined ? encodeBoundCursor(scope, `${last.created_at}\u0001${last.id}`) : null };
}

/** 从请求读取消息页：项目必须已登记，类别按白名单校验。 */
export function notificationsFromRequest(database: ServiceDatabase, params: Record<string, unknown>): NotificationPage {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const rawKind = params.kind;
  const kind = rawKind === undefined || rawKind === null ? null : requireEnum(rawKind, NOTIFICATION_KINDS);
  return listNotifications(database, { projectId, kind, unreadOnly: params.unreadOnly === true,
    limit: readLimit(params.limit), cursor: optionalText(params.cursor, 512) });
}

/** 标记已读：只由用户入口调用；显示与点击回执不写这里，跨项目编号按未找到拒绝。 */
export function markRead(database: ServiceDatabase, projectId: string, id: string | null): number {
  const now = new Date().toISOString();
  if (id === null) {
    return database.run("UPDATE notice SET read_at = ? WHERE project_id = ? AND read_at IS NULL", [now, projectId]);
  }
  const row = database.get<{ id: string }>("SELECT id FROM notice WHERE id = ? AND project_id = ?", [id, projectId]);
  if (!row) fail("NOT_FOUND");
  return database.run("UPDATE notice SET read_at = ? WHERE id = ? AND project_id = ? AND read_at IS NULL", [now, id, projectId]);
}
