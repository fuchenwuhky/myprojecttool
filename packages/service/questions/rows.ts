/**
 * @file rows.ts
 * @description R4 问答行映射：状态派生、过期清理与合同类型转换都集中在这里，
 *  读接口按期限派生过期，写接口先把到期未终态落成过期并留下不含正文的审计。
 */
import { fail } from "../../contracts/common/result.js";
import type { QuestionChannel, QuestionDeclaredResult, QuestionDecisionView, QuestionReceiptView,
  QuestionResult, QuestionStatus, QuestionView } from "../../contracts/question/question.js";
import { QUESTION_ACTIVE_STATUSES } from "../../contracts/question/question.js";
import { recordChange } from "../audit/audit.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 未终态状态列表；SQL 片段由同一份合同生成，不另写一套字符串。 */
const ACTIVE_LIST = QUESTION_ACTIVE_STATUSES.map(/** 逐项加引号，来源唯一。 */ (status) => `'${status}'`).join(",");

/** 未终态条件片段；拼在 status 列后使用。 */
export const ACTIVE_STATUS_SQL = `IN (${ACTIVE_LIST})`;

/** 问题行。 */
export interface QuestionRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly node_id: string | null;
  readonly assignment_id: string;
  readonly source_id: string;
  readonly run_id: string | null;
  readonly request_id: string;
  readonly attempt_number: number;
  readonly retry_of: string | null;
  readonly object_version: string;
  readonly action: string;
  readonly body: string;
  readonly impact: string;
  readonly suggestion: string | null;
  readonly context_refs_json: string;
  readonly valid_until: string;
  readonly channel: string;
  readonly status: string;
  readonly revision: number;
  readonly reserved_bytes: number;
  readonly result_outcome: string | null;
  readonly result_summary: string | null;
  readonly result_refs_json: string;
  readonly result_recorded_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly revoked_at: string | null;
  readonly revoke_reason: string | null;
}

/** 用户答复行；问题修订与对象版本绑定在答复当时。 */
export interface DecisionRow {
  readonly id: string;
  readonly question_id: string;
  readonly project_id: string;
  readonly question_revision: number;
  readonly object_version: string;
  readonly content: string;
  readonly scope: string;
  readonly action: string;
  readonly deadline: string | null;
  readonly basis: string;
  readonly decided_by: string;
  readonly created_at: string;
}

/** 来源回传行；接收、ACK、结果与回传失败分开存。 */
export interface QuestionReceiptRow {
  readonly id: string;
  readonly question_id: string;
  readonly decision_id: string | null;
  readonly project_id: string;
  readonly assignment_id: string;
  readonly source_id: string;
  readonly kind: string;
  readonly receipt_ref: string | null;
  readonly outcome: string | null;
  readonly summary: string | null;
  readonly evidence_refs_json: string;
  readonly reason: string | null;
  readonly occurred_at: string;
  readonly recorded_at: string;
}

/** 判断状态是否未终态；用于容量与过期判断。 */
export function isActive(status: string): boolean {
  return (QUESTION_ACTIVE_STATUSES as readonly string[]).includes(status);
}

/** 派生当前状态：未终态但已过期限的按过期呈现，不靠用户刷新才看到。 */
export function derivedStatus(row: QuestionRow, now: string): QuestionStatus {
  if (isActive(row.status) && row.valid_until <= now) return "expired";
  return row.status as QuestionStatus;
}

/** 解析正文引用；存储损坏时按不可用拒绝，不静默当成空。 */
function parseRefs(json: string): string[] {
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed) || !parsed.every(/** 每项都必须是非空文本。 */ (item) => typeof item === "string" && item.length > 0)) {
    fail("STORAGE_UNAVAILABLE");
  }
  return parsed as string[];
}

/** 声明的执行结果；verified 恒为 false，来源声明不是独立验收。 */
function resultOf(row: QuestionRow): QuestionDeclaredResult | null {
  if (row.result_outcome === null || row.result_summary === null || row.result_recorded_at === null) return null;
  return { outcome: row.result_outcome as QuestionResult, summary: row.result_summary,
    evidenceRefs: parseRefs(row.result_refs_json), recordedAt: row.result_recorded_at, verified: false };
}

/** 行转问题视图；状态按当前时间派生。 */
export function toQuestion(row: QuestionRow, now: string): QuestionView {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, nodeId: row.node_id,
    assignmentId: row.assignment_id, sourceId: row.source_id, runId: row.run_id, requestId: row.request_id,
    attemptNumber: row.attempt_number, retryOf: row.retry_of, objectVersion: row.object_version,
    action: row.action, question: row.body, impact: row.impact, suggestion: row.suggestion,
    contextRefs: parseRefs(row.context_refs_json), validUntil: row.valid_until,
    channel: row.channel as QuestionChannel, status: derivedStatus(row, now), revision: row.revision,
    createdAt: row.created_at, updatedAt: row.updated_at, revokedAt: row.revoked_at,
    revokeReason: row.revoke_reason, result: resultOf(row) };
}

/** 行转答复视图；期限到期、撤回或终态后答复不再生效，原边界自动恢复。 */
export function toDecision(row: DecisionRow, status: QuestionStatus, now: string): QuestionDecisionView {
  const withinDeadline = row.deadline === null || row.deadline > now;
  return { id: row.id, questionId: row.question_id, questionRevision: row.question_revision,
    objectVersion: row.object_version, content: row.content, scope: row.scope, action: row.action,
    deadline: row.deadline, basis: row.basis, decidedBy: row.decided_by, createdAt: row.created_at,
    effective: isActive(status) && withinDeadline };
}

/** 行转回传记录；回传失败没有结果值，保持 null。 */
export function toReceipt(row: QuestionReceiptRow): QuestionReceiptView {
  return { id: row.id, kind: row.kind as QuestionReceiptView["kind"], receiptRef: row.receipt_ref,
    outcome: row.outcome as QuestionResult | null, summary: row.summary, evidenceRefs: parseRefs(row.evidence_refs_json),
    reason: row.reason, occurredAt: row.occurred_at, recordedAt: row.recorded_at };
}

/** 读取本项目的问题；跨项目编号按未找到拒绝。 */
export function requireQuestion(database: ServiceDatabase, projectId: string, questionId: string): QuestionRow {
  const row = database.get<QuestionRow>("SELECT * FROM question WHERE id = ? AND project_id = ?", [questionId, projectId]);
  if (!row) fail("NOT_FOUND");
  return row;
}

/** 写入后重新读取问题；避免用旧对象冒充新修订，取不到按存储不可用拒绝。 */
export function reloadQuestion(database: ServiceDatabase, id: string): QuestionRow {
  const row = database.get<QuestionRow>("SELECT * FROM question WHERE id = ?", [id]);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return row;
}

/** 读取问题的答复；没有答复时为 undefined。 */
export function findDecision(database: ServiceDatabase, questionId: string): DecisionRow | undefined {
  return database.get<DecisionRow>("SELECT * FROM question_decision WHERE question_id = ?", [questionId]);
}

/** 答复视图；没有答复时为 null，生效与否按当前状态与期限计算。 */
export function decisionOf(database: ServiceDatabase, row: QuestionRow, now: string): QuestionDecisionView | null {
  const decision = findDecision(database, row.id);
  return decision === undefined ? null : toDecision(decision, toQuestion(row, now).status, now);
}

/** 把到期未终态的问题落成过期；同事务写审计，只记原因不含正文。 */
export function expireDue(database: ServiceDatabase, projectId: string, now: string): number {
  const rows = database.all<QuestionRow>(`SELECT * FROM question WHERE project_id = ? AND status ${ACTIVE_STATUS_SQL}
    AND valid_until <= ?`, [projectId, now]);
  for (const row of rows) {
    database.run("UPDATE question SET status = 'expired', revision = revision + 1, updated_at = ? WHERE id = ?",
      [now, row.id]);
    recordChange(database, { projectId, entry: "service", action: "question.expire", objectType: "question",
      objectId: row.id, fromRevision: row.revision, toRevision: row.revision + 1, result: "succeeded",
      reason: "答复期限已到，例外失效并恢复原边界（不含正文）" });
  }
  return rows.length;
}
