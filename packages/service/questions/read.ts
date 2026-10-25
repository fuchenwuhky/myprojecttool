/**
 * @file read.ts
 * @description R4 问答读取：列表按项目、状态、来源与任务筛选并用绑定游标分页；
 *  详情给出问题、答复与全部回传。过期按期限派生，读操作不改写数据。
 */
import { encodeBoundCursor, decodeBoundCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireEnum, requireText } from "../../contracts/common/validate.js";
import type { QuestionDetail, QuestionPage, QuestionStatus } from "../../contracts/question/question.js";
import { QUESTION_STATUSES } from "../../contracts/question/question.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { ACTIVE_STATUS_SQL, decisionOf, requireQuestion, toQuestion, toReceipt,
  type QuestionReceiptRow, type QuestionRow } from "./rows.js";

/** 问题列表条件；游标绑定项目与三项筛选。 */
export interface QuestionQuery {
  readonly projectId: string;
  readonly status: QuestionStatus | null;
  readonly sourceId: string | null;
  readonly taskId: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 读取游标之后的一页；按写入时间与编号升序，状态筛选按到期后派生的状态比较。 */
function queryRows(database: ServiceDatabase, query: QuestionQuery, after: string | null): QuestionRow[] {
  const params: unknown[] = [query.projectId];
  let sql = "SELECT * FROM question WHERE project_id = ?";
  if (query.status !== null) {
    sql += ` AND (CASE WHEN status ${ACTIVE_STATUS_SQL} AND valid_until <= ? THEN 'expired' ELSE status END) = ?`;
    params.push(new Date().toISOString(), query.status);
  }
  if (query.sourceId !== null) { sql += " AND source_id = ?"; params.push(query.sourceId); }
  if (query.taskId !== null) { sql += " AND task_id = ?"; params.push(query.taskId); }
  if (after !== null) {
    const [createdAt, id] = after.split("\u0001");
    sql += " AND (created_at > ? OR (created_at = ? AND id > ?))";
    params.push(createdAt, createdAt, id);
  }
  sql += " ORDER BY created_at, id LIMIT ?";
  params.push(query.limit + 1);
  return database.all<QuestionRow>(sql, params);
}

/** 解出绑定游标里的排序键；格式或作用域不符按非法输入拒绝。 */
function readAfter(cursor: string | null, scope: string): string | null {
  const after = decodeBoundCursor(cursor, scope);
  if (after === undefined) fail("INVALID_INPUT");
  if (after !== null && !/^[^\u0001]+\u0001[^\u0001]+$/.test(after)) fail("INVALID_INPUT");
  return after;
}

/** 读取问题页；换筛选后旧游标失效，不跨项目或跨状态串用。 */
export function listQuestions(database: ServiceDatabase, query: QuestionQuery): QuestionPage {
  const scope = `question.list|${query.projectId}|${query.status ?? "*"}|${query.sourceId ?? "*"}|${query.taskId ?? "*"}`;
  const rows = queryRows(database, query, readAfter(query.cursor, scope));
  const now = new Date().toISOString();
  const items = rows.slice(0, query.limit);
  const last = items[items.length - 1];
  const more = rows.length > query.limit;
  return { items: items.map(/** 逐条按同一时点派生状态。 */ (row) => toQuestion(row, now)),
    nextCursor: more && last !== undefined ? encodeBoundCursor(scope, `${last.created_at}\u0001${last.id}`) : null };
}

/** 从请求读取列表：项目必须已登记，状态与筛选字段都按白名单校验。 */
export function questionPageFromRequest(database: ServiceDatabase, params: Record<string, unknown>): QuestionPage {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const rawStatus = params.status;
  return listQuestions(database, { projectId,
    status: rawStatus === undefined || rawStatus === null ? null : requireEnum(rawStatus, QUESTION_STATUSES),
    sourceId: optionalText(params.sourceId, 64), taskId: optionalText(params.taskId, 64),
    limit: readLimit(params.limit), cursor: optionalText(params.cursor, 512) });
}

/** 读取单条详情：问题、答复与回传同源给出；跨项目编号按未找到拒绝。 */
export function questionDetailFromRequest(database: ServiceDatabase,
  params: Record<string, unknown>): QuestionDetail {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const row = requireQuestion(database, projectId, requireText(params.questionId, 64));
  const now = new Date().toISOString();
  const receipts = database.all<QuestionReceiptRow>(
    "SELECT * FROM question_receipt WHERE question_id = ? ORDER BY recorded_at, id", [row.id]);
  return { question: toQuestion(row, now), decision: decisionOf(database, row, now),
    receipts: receipts.map(toReceipt) };
}
