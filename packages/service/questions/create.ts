/**
 * @file create.ts
 * @description R4 提问：授权来源只能以自己的任职与任务发起；同号同内容重发返回原问题，
 *  同号换内容按编号冲突拒绝；全库待办满 1000 或预留超 64MiB 时拒绝新问题且不挤掉已有答复。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText, requireTextList, requireTimestamp } from "../../contracts/common/validate.js";
import type { QuestionChannel, QuestionCreated } from "../../contracts/question/question.js";
import { QUESTION_CHANNELS, QUESTION_LIMITS, requireByteText, optionalByteText,
  utf8Bytes } from "../../contracts/question/question.js";
import { recordChange } from "../audit/audit.js";
import { deriveNotices } from "../notifications/notify.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import type { RunRow } from "../permissions/rows.js";
import { requireEffectiveAssignment, requireProject, requireSource, requireTask } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { ACTIVE_STATUS_SQL, toQuestion, type QuestionRow } from "./rows.js";

/** 来源与任务范围；每个编号都由服务重新核对，页面或来源自报不产生权限。 */
interface CreateScope {
  readonly projectId: string;
  readonly taskId: string;
  readonly nodeId: string | null;
  readonly assignmentId: string;
  readonly sourceId: string;
  readonly runId: string | null;
}

/** 已通过校验的创建输入；正文与引用都按字节限额核过。 */
interface CreateInput {
  readonly scope: CreateScope;
  readonly objectVersion: string;
  readonly action: string;
  readonly question: string;
  readonly impact: string;
  readonly suggestion: string | null;
  readonly contextRefs: readonly string[];
  readonly validUntil: string;
  readonly channel: QuestionChannel;
  readonly requestRef: string;
}

/** 核运行引用：运行必须属于本项目本任务本来源，当前绑定任职与请求一致；不填运行则不推断。 */
function checkRun(database: ServiceDatabase, scope: CreateScope): void {
  if (scope.runId === null) return;
  const run = database.get<RunRow>("SELECT * FROM run WHERE id = ?", [scope.runId]);
  if (!run) fail("NOT_FOUND");
  if (run.project_id !== scope.projectId || run.task_id !== scope.taskId || run.source_id !== scope.sourceId) {
    fail("SCOPE_DENIED");
  }
  const binding = database.get<{ assignment_id: string }>(
    "SELECT assignment_id FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [scope.runId]);
  if (!binding || binding.assignment_id !== scope.assignmentId) fail("SCOPE_DENIED");
}

/** 读取来源范围：项目、任务、来源、有效任职与可选运行逐项核对。 */
function readScope(database: ServiceDatabase, params: Record<string, unknown>): CreateScope {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const taskId = requireText(params.taskId, 64);
  requireTask(database, projectId, taskId);
  const sourceId = requireText(params.sourceId, 64);
  const source = requireSource(database, projectId, sourceId);
  if (source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
  const assignmentId = requireText(params.assignmentId, 64);
  requireEffectiveAssignment(database, assignmentId, taskId, new Date().toISOString());
  const scope: CreateScope = { projectId, taskId, nodeId: optionalText(params.nodeId, 64), assignmentId, sourceId,
    runId: optionalText(params.runId, 64) };
  checkRun(database, { ...scope });
  return scope;
}

/** 读取引用列表：条数与单项字节都按合同限制，超限整次拒绝。 */
function readRefs(value: unknown): string[] {
  const refs = requireTextList(value ?? [], QUESTION_LIMITS.contextRefs, 512);
  if (refs.some(/** 单项仍按 UTF-8 字节复核。 */ (ref) => utf8Bytes(ref) > QUESTION_LIMITS.contextRefBytes)) fail("TOO_LARGE");
  return refs;
}

/** 读取并校验正文；先核项目、任务、来源与任职，再判通路与正文；请求包超 64KiB 在写入前拒绝。 */
function readInput(database: ServiceDatabase, params: Record<string, unknown>): CreateInput {
  if (utf8Bytes(JSON.stringify(params)) > QUESTION_LIMITS.packetBytes) fail("TOO_LARGE");
  const validUntil = requireTimestamp(params.validUntil);
  if (validUntil <= new Date().toISOString()) fail("INVALID_INPUT");
  const scope = readScope(database, params);
  const channel = requireEnum(params.channel, QUESTION_CHANNELS);
  if (channel === "auto") fail("SOURCE_UNVERIFIED");
  return { scope, objectVersion: requireText(params.objectVersion, 100),
    action: requireText(params.action, 100), question: requireByteText(params.question, QUESTION_LIMITS.questionBytes),
    impact: requireByteText(params.impact, QUESTION_LIMITS.impactBytes),
    suggestion: optionalByteText(params.suggestion, QUESTION_LIMITS.suggestionBytes),
    contextRefs: readRefs(params.contextRefs), validUntil, channel, requestRef: requireText(params.requestId, 128) };
}

/** 同号未终态问题：同内容返回原问题；换内容按编号冲突拒绝。 */
function reuseExisting(database: ServiceDatabase, input: CreateInput, now: string): QuestionCreated | null {
  const existing = database.get<QuestionRow>(`SELECT * FROM question WHERE project_id = ? AND source_id = ?
    AND request_id = ? AND status ${ACTIVE_STATUS_SQL} ORDER BY attempt_number DESC LIMIT 1`,
    [input.scope.projectId, input.scope.sourceId, input.requestRef]);
  if (!existing) return null;
  if (!sameContent(existing, input)) fail("CONFLICT_REQUEST");
  return { question: toQuestion(existing, now), deduplicated: true };
}

/** 比较内容是否同一：期限与通路可随重发更新，其余字段必须一致。 */
function sameContent(row: QuestionRow, input: CreateInput): boolean {
  return row.task_id === input.scope.taskId && (row.node_id ?? null) === input.scope.nodeId
    && row.object_version === input.objectVersion && row.action === input.action && row.body === input.question
    && row.impact === input.impact && (row.suggestion ?? null) === input.suggestion
    && row.context_refs_json === JSON.stringify(input.contextRefs);
}

/** 原子核对容量：满 1000 个未终态或预留超 64MiB 时拒绝；原因由入口在事务外补记。 */
function requireCapacity(database: ServiceDatabase): void {
  const now = new Date().toISOString();
  const row = database.get<{ n: number; reserved: number | null }>(`SELECT COUNT(*) AS n,
    COALESCE(SUM(reserved_bytes), 0) AS reserved FROM question
    WHERE status ${ACTIVE_STATUS_SQL} AND valid_until > ?`, [now]);
  const count = row?.n ?? 0;
  const reserved = row?.reserved ?? 0;
  if (count >= QUESTION_LIMITS.openQuestions
    || reserved + QUESTION_LIMITS.reservedBytesPerQuestion > QUESTION_LIMITS.totalReservedBytes) {
    fail("RESOURCE_LIMIT");
  }
}

/** 容量拒绝的原因补记：业务事务已回滚，这里另起事务只记原因，不含正文。 */
export function recordCapacityRejection(database: ServiceDatabase, params: Record<string, unknown>,
  entry: string): number {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  database.transact(/** 只记拒绝事实，不写问题行。 */ () => {
    recordChange(database, { projectId, entry, action: "question.create", objectType: "question",
      objectId: "rejected", fromRevision: null, toRevision: null, result: "failed",
      reason: "待办容量已满，新问题未登记（不含正文）" });
  });
  return 1;
}

/** 同一来源同一请求号的下一尝试与重试对象；同号重试不新建编号，也不改写旧尝试。 */
function attemptOf(database: ServiceDatabase, input: CreateInput): { attempt: number; retryOf: string | null } {
  const row = database.get<{ attempt: number; id: string }>(`SELECT attempt_number AS attempt, id FROM question
    WHERE project_id = ? AND source_id = ? AND request_id = ? ORDER BY attempt_number DESC LIMIT 1`,
    [input.scope.projectId, input.scope.sourceId, input.requestRef]);
  return row === undefined ? { attempt: 1, retryOf: null } : { attempt: row.attempt + 1, retryOf: row.id };
}

/** 写入问题行；预留字节随行保存，终态后由容量查询自然释放。 */
function insertQuestion(database: ServiceDatabase, input: CreateInput, entry: { attempt: number; retryOf: string | null;
  id: string; now: string }): void {
  database.run(`INSERT INTO question (id, project_id, task_id, node_id, assignment_id, source_id, run_id, request_id,
    attempt_number, retry_of, object_version, action, body, impact, suggestion, context_refs_json, valid_until, channel,
    status, revision, reserved_bytes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, ?, ?)`,
    [entry.id, input.scope.projectId, input.scope.taskId, input.scope.nodeId, input.scope.assignmentId,
      input.scope.sourceId, input.scope.runId, input.requestRef, entry.attempt, entry.retryOf, input.objectVersion,
      input.action, input.question, input.impact, input.suggestion, JSON.stringify(input.contextRefs), input.validUntil,
      input.channel, QUESTION_LIMITS.reservedBytesPerQuestion, entry.now, entry.now]);
}

/** 创建问题：先核范围与限额，再写一行并在同一事务内留下审计与消息。 */
export function createQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionCreated> {
  const now = new Date().toISOString();
  const input = readInput(database, request.params);
  const reused = reuseExisting(database, input, now);
  if (reused !== null) return { objectId: reused.question.id, revision: reused.question.revision, data: reused };
  requireCapacity(database);
  const { attempt, retryOf } = attemptOf(database, input);
  const id = randomUUID();
  insertQuestion(database, input, { attempt, retryOf, id, now });
  recordChange(database, { projectId: input.scope.projectId, entry: context.entry, action: "question.create",
    objectType: "question", objectId: id, fromRevision: null, toRevision: 1, result: "succeeded",
    reason: `来源提问第 ${attempt} 次（不含正文）` });
  deriveNotices(database, input.scope.projectId);
  const row = database.get<QuestionRow>("SELECT * FROM question WHERE id = ?", [id]);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: 1, data: { question: toQuestion(row, now), deduplicated: false } };
}
