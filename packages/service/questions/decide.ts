/**
 * @file decide.ts
 * @description R4 用户决定：只有可信用户入口能答复或撤回；修订或对象版本不符一律拒绝，
 *  来源不能替自己答复；答复绑定当时的问题修订与对象版本，撤回后原边界恢复。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalTimestamp, requireCount, requireText } from "../../contracts/common/validate.js";
import type { QuestionChanged } from "../../contracts/question/question.js";
import { QUESTION_LIMITS, requireByteText } from "../../contracts/question/question.js";
import { recordChange } from "../audit/audit.js";
import { deriveNotices } from "../notifications/notify.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import type { ServiceDatabase } from "../storage/database.js";
import { decisionOf, expireDue, findDecision, isActive, reloadQuestion, requireQuestion, toQuestion,
  type DecisionRow, type QuestionRow } from "./rows.js";
/** 用户答复输入；期限是可选的服务边界，不是无限授权。 */
interface AnswerInput {
  readonly content: string;
  readonly scope: string;
  readonly action: string;
  readonly deadline: string | null;
  readonly basis: string;
}

/** 只允许主进程可信用户入口；能力位由派发入口先核，这里再核入口种类。 */
function requireUser(context: TrustedContext): void {
  if (context.entry !== "main-process") fail("PERMISSION_DENIED");
}

/** 读取问题并核对修订与对象版本；先把到期未终态落成过期，再判断是否还能答复或撤回。 */
function readTarget(database: ServiceDatabase, params: Record<string, unknown>, now: string): QuestionRow {
  const projectId = requireText(params.projectId, 64);
  expireDue(database, projectId, now);
  const row = requireQuestion(database, projectId, requireText(params.questionId, 64));
  if (requireCount(params.revision) !== row.revision) fail("CONFLICT_VERSION");
  if (requireText(params.objectVersion, 100) !== row.object_version) fail("CONFLICT_VERSION");
  return row;
}

/** 读取答复正文；各段按各自字节上限校验，超限整次拒绝。 */
function readAnswer(params: Record<string, unknown>): AnswerInput {
  const deadline = optionalTimestamp(params.deadline);
  if (deadline !== null && deadline <= new Date().toISOString()) fail("INVALID_INPUT");
  return { content: requireByteText(params.content, QUESTION_LIMITS.answerBytes), scope: requireText(params.scope, 300),
    action: requireText(params.action, 100), deadline, basis: requireText(params.basis, 2000) };
}

/** 写入答复行；问题修订与对象版本原样保存，后续来源回传据此重核。 */
function insertDecision(database: ServiceDatabase, row: QuestionRow, input: AnswerInput, decidedBy: string): DecisionRow {
  const id = randomUUID();
  database.run(`INSERT INTO question_decision
    (id, question_id, project_id, question_revision, object_version, content, scope, action, deadline, basis, decided_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, row.id, row.project_id, row.revision, row.object_version, input.content, input.scope, input.action,
      input.deadline, input.basis, decidedBy, new Date().toISOString()]);
  const stored = findDecision(database, row.id);
  if (!stored) fail("STORAGE_UNAVAILABLE");
  return stored;
}

/** 答复问题：仅待答复可答；同号不同修订不覆盖，答复后来源按原任职回传。 */
export function answerQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionChanged> {
  requireUser(context);
  const now = new Date().toISOString();
  const row = readTarget(database, request.params, now);
  if (row.status !== "open") fail("CONFLICT_VERSION");
  const input = readAnswer(request.params);
  const decision = insertDecision(database, row, input, context.entry);
  database.run("UPDATE question SET status = 'answered', revision = revision + 1, updated_at = ? WHERE id = ?",
    [now, row.id]);
  recordChange(database, { projectId: row.project_id, entry: context.entry, action: "question.answer",
    objectType: "question", objectId: row.id, fromRevision: row.revision, toRevision: row.revision + 1,
    result: "succeeded", reason: "可信用户答复（不含正文）" });
  deriveNotices(database, row.project_id);
  const updated = reloadQuestion(database, row.id);
  return { objectId: row.id, revision: updated.revision,
    data: { question: toQuestion(updated, now), decision: decisionOf(database, updated, now), receipt: null } };
}

/** 撤回答复：未终态才能撤回；已终态的历史不改写，撤回原因只记文本。 */
export function revokeQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionChanged> {
  requireUser(context);
  const now = new Date().toISOString();
  const row = readTarget(database, request.params, now);
  if (!isActive(row.status)) fail("CONFLICT_VERSION");
  const reason = requireText(request.params.reason, 300);
  database.run(`UPDATE question SET status = 'revoked', revoked_at = ?, revoke_reason = ?,
    revision = revision + 1, updated_at = ? WHERE id = ?`, [now, reason, now, row.id]);
  recordChange(database, { projectId: row.project_id, entry: context.entry, action: "question.revoke",
    objectType: "question", objectId: row.id, fromRevision: row.revision, toRevision: row.revision + 1,
    result: "succeeded", reason: "用户撤回，原边界恢复（不含正文）" });
  const updated = reloadQuestion(database, row.id);
  return { objectId: row.id, revision: updated.revision,
    data: { question: toQuestion(updated, now), decision: decisionOf(database, updated, now), receipt: null } };
}
