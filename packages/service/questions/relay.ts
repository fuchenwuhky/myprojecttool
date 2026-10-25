/**
 * @file relay.ts
 * @description R4 回传：来源只能按原任职接收、确认与回传结果；每次动作前重核任职有效期、撤回、
 *  过期、版本变化与来源状态。ACK 只表示收到，来源声明的执行结果不是独立验收。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { requireEnum, requireText, requireTextList } from "../../contracts/common/validate.js";
import type { QuestionChanged, QuestionResult } from "../../contracts/question/question.js";
import { QUESTION_LIMITS, QUESTION_RESULTS, requireByteText } from "../../contracts/question/question.js";
import { recordChange } from "../audit/audit.js";
import { deriveNotices } from "../notifications/notify.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import { requireEffectiveAssignment, requireSource } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { decisionOf, expireDue, findDecision, reloadQuestion, requireQuestion, toQuestion, toReceipt,
  type DecisionRow, type QuestionReceiptRow, type QuestionRow } from "./rows.js";

/** 一条待写入的回传；接收、ACK、结果与回传失败共用同一写入形状。 */
interface RelayInput {
  readonly kind: "receive" | "ack" | "result" | "delivery-failed";
  readonly receiptRef: string | null;
  readonly outcome: QuestionResult | null;
  readonly summary: string | null;
  readonly evidenceRefs: readonly string[];
  readonly reason: string | null;
}

/** 已核验的回传目标：问题与答复都存在且版本一致，来源与任职属于原范围。 */
interface RelayTarget {
  readonly row: QuestionRow;
  readonly decision: DecisionRow;
}

/** 读取来源自报的引用；缺任一项都按非法输入拒绝，不从问题行补猜。 */
function readRefs(params: Record<string, unknown>): { questionId: string; assignmentId: string; sourceId: string } {
  return { questionId: requireText(params.questionId, 64), assignmentId: requireText(params.assignmentId, 64),
    sourceId: requireText(params.sourceId, 64) };
}

/** 核来源范围：来源、任职、版本与答复必须与问题原范围一致，任职在本次动作时仍有效。 */
function readTarget(database: ServiceDatabase, params: Record<string, unknown>): RelayTarget {
  const projectId = requireText(params.projectId, 64);
  const refs = readRefs(params);
  expireDue(database, projectId, new Date().toISOString());
  const row = requireQuestion(database, projectId, refs.questionId);
  if (row.assignment_id !== refs.assignmentId || row.source_id !== refs.sourceId) fail("SCOPE_DENIED");
  requireEffectiveAssignment(database, row.assignment_id, row.task_id, new Date().toISOString());
  const decision = findDecision(database, row.id);
  if (!decision) fail("NOT_FOUND");
  if (decision.object_version !== row.object_version) fail("CONFLICT_VERSION");
  return { row, decision };
}

/** 写入一条回传；接收与结果的依据分开保存，ACK 只引用接收回执。 */
function insertReceipt(database: ServiceDatabase, target: RelayTarget, input: RelayInput): QuestionReceiptRow {
  const id = randomUUID();
  const now = new Date().toISOString();
  database.run(`INSERT INTO question_receipt (id, question_id, decision_id, project_id, assignment_id, source_id,
    kind, receipt_ref, outcome, summary, evidence_refs_json, reason, occurred_at, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, target.row.id, target.decision.id, target.row.project_id, target.row.assignment_id, target.row.source_id,
      input.kind, input.receiptRef, input.outcome, input.summary, JSON.stringify(input.evidenceRefs), input.reason, now, now]);
  const row = database.get<QuestionReceiptRow>("SELECT * FROM question_receipt WHERE id = ?", [id]);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return row;
}

/** 来源停用时补记失败回执：业务事务已回滚，这里用独立事务落账，状态仍保持待答复。 */
export function recordBlockedDelivery(database: ServiceDatabase, params: Record<string, unknown>,
  context: TrustedContext): number {
  const projectId = requireText(params.projectId, 64);
  const questionId = requireText(params.questionId, 64);
  const row = database.get<QuestionRow>("SELECT * FROM question WHERE id = ? AND project_id = ?", [questionId, projectId]);
  if (row === undefined) return 0;
  if (row.assignment_id !== params.assignmentId || row.source_id !== params.sourceId) return 0;
  const source = database.get<{ enabled: number }>("SELECT enabled FROM source WHERE id = ?", [row.source_id]);
  const decision = findDecision(database, row.id);
  if (source === undefined || source.enabled === 1 || decision === undefined) return 0;
  database.transact(/** 失败回执与审计一起提交，问题状态与答复都不改。 */ () => {
    insertReceipt(database, { row, decision }, { kind: "delivery-failed", receiptRef: null, outcome: null,
      summary: null, evidenceRefs: [], reason: "SOURCE_UNAVAILABLE" });
    recordChange(database, { projectId, entry: context.entry, action: "question.relay", objectType: "question",
      objectId: row.id, fromRevision: row.revision, toRevision: null, result: "failed",
      reason: "来源已停用，回传未送达，待办保留（不含正文）" });
    deriveNotices(database, projectId);
  });
  return 1;
}

/** 回传前复核来源仍启用；停用来源不能借旧回执继续推动问题，失败回执由入口补记。 */
function requireEnabled(database: ServiceDatabase, target: RelayTarget): void {
  const source = requireSource(database, target.row.project_id, target.row.source_id);
  if (source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
}

/** 推进问题状态并留下审计；状态与修订一次写入，旧修订不覆盖新状态。 */
function advance(database: ServiceDatabase, target: RelayTarget, next: { state: string; reason: string },
  context: TrustedContext): QuestionRow {
  database.run("UPDATE question SET status = ?, revision = revision + 1, updated_at = ? WHERE id = ?",
    [next.state, new Date().toISOString(), target.row.id]);
  recordChange(database, { projectId: target.row.project_id, entry: context.entry, action: "question.relay",
    objectType: "question", objectId: target.row.id, fromRevision: target.row.revision,
    toRevision: target.row.revision + 1, result: "succeeded", reason: next.reason });
  deriveNotices(database, target.row.project_id);
  return reloadQuestion(database, target.row.id);
}

/** 接收问题：只有已答复的问题可被原任职接收；重复接收按版本冲突拒绝，不重复执行。 */
export function receiveQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionChanged> {
  const target = readTarget(database, request.params);
  requireEnabled(database, target);
  if (target.row.status !== "answered") fail("CONFLICT_VERSION");
  const receipt = insertReceipt(database, target, { kind: "receive", receiptRef: null, outcome: null, summary: null,
    evidenceRefs: [], reason: null });
  const updated = advance(database, target, { state: "received", reason: "来源接收，尚未执行（不含正文）" }, context);
  return { objectId: target.row.id, revision: updated.revision, data: changed(database, updated, receipt) };
}

/** 结果摘要与引用：摘要必填且按字节核，引用逐项核长度。 */
function readResult(params: Record<string, unknown>): { outcome: QuestionResult; summary: string; refs: string[] } {
  return { outcome: requireEnum(params.outcome, QUESTION_RESULTS),
    summary: requireByteText(params.summary, QUESTION_LIMITS.resultBytes),
    refs: requireTextList(params.evidenceRefs ?? [], 32, 300) };
}

/** 确认收到：只认本问题的接收回执；ACK 不是执行，也不改变执行结果的独立性。 */
export function ackQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionChanged> {
  const target = readTarget(database, request.params);
  requireEnabled(database, target);
  const receiptId = requireText(request.params.receiptId, 64);
  const received = database.get<QuestionReceiptRow>(
    "SELECT * FROM question_receipt WHERE id = ? AND question_id = ? AND kind = 'receive'", [receiptId, target.row.id]);
  if (!received) fail("NOT_FOUND");
  if (target.row.status !== "received") fail("CONFLICT_VERSION");
  const receipt = insertReceipt(database, target, { kind: "ack", receiptRef: receiptId, outcome: null, summary: null,
    evidenceRefs: [], reason: null });
  const updated = advance(database, target, { state: "acknowledged", reason: "来源确认收到，未声称已执行（不含正文）" }, context);
  return { objectId: target.row.id, revision: updated.revision, data: changed(database, updated, receipt) };
}

/** 回传结果：进行中不是终态；成功、失败与未知都只是来源声明，终态释放待办槽位。 */
export function resultQuestion(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<QuestionChanged> {
  const target = readTarget(database, request.params);
  requireEnabled(database, target);
  if (!["received", "acknowledged", "in-progress"].includes(target.row.status)) fail("CONFLICT_VERSION");
  const input = readResult(request.params);
  const receipt = insertReceipt(database, target, { kind: "result", receiptRef: null, outcome: input.outcome,
    summary: input.summary, evidenceRefs: input.refs, reason: null });
  database.run(`UPDATE question SET result_outcome = ?, result_summary = ?, result_refs_json = ?, result_recorded_at = ?
    WHERE id = ?`, [input.outcome, input.summary, JSON.stringify(input.refs), new Date().toISOString(), target.row.id]);
  const state = input.outcome === "in-progress" ? "in-progress" : `result-${input.outcome}`;
  const updated = advance(database, target, { state, reason: "来源声明执行结果，未经独立验收（不含正文）" }, context);
  return { objectId: target.row.id, revision: updated.revision, data: changed(database, updated, receipt) };
}

/** 写入后的统一返回：问题、答复与本次回执分开给，读接口再按需展开。 */
function changed(database: ServiceDatabase, row: QuestionRow, receipt: QuestionReceiptRow): QuestionChanged {
  const now = new Date().toISOString();
  return { question: toQuestion(row, now), decision: decisionOf(database, row, now), receipt: toReceipt(receipt) };
}
