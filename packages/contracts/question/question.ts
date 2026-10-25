/**
 * @file question.ts
 * @description R4 集中问答合同：授权来源提问、可信用户答复、按原任职回传；
 *  ACK 只表示收到，结果声明与独立验收分开；正文与请求包按 UTF-8 字节限额。
 */
import { fail } from "../common/result.js";

/** 问题状态；终态释放待办预算但保留历史与去重关系。 */
export const QUESTION_STATUSES = ["open", "answered", "received", "acknowledged", "in-progress",
  "result-succeeded", "result-failed", "result-unknown", "expired", "revoked"] as const;
export type QuestionStatus = typeof QUESTION_STATUSES[number];

/** 未终态：占用待办槽位，满 1000 个后拒绝新问题。 */
export const QUESTION_ACTIVE_STATUSES = ["open", "answered", "received", "acknowledged", "in-progress"] as const;
export type QuestionActiveStatus = typeof QUESTION_ACTIVE_STATUSES[number];

/** 终态：收到结果声明、过期或撤回；槽位可释放，历史不删。 */
export const QUESTION_TERMINAL_STATUSES = ["result-succeeded", "result-failed", "result-unknown", "expired",
  "revoked"] as const;
export type QuestionTerminalStatus = typeof QUESTION_TERMINAL_STATUSES[number];

/** 通路：人工承接可核对；自动回传在工具通路验证前不允许声明。 */
export const QUESTION_CHANNELS = ["manual", "auto"] as const;
export type QuestionChannel = typeof QUESTION_CHANNELS[number];

/** 来源声明结果；in-progress 不是结果，succeeded 也只是声明不是独立验收。 */
export const QUESTION_RESULTS = ["in-progress", "succeeded", "failed", "unknown"] as const;
export type QuestionResult = typeof QUESTION_RESULTS[number];

/** 正文与容量限额；全部按 UTF-8 字节计，未用完的额度不结转。 */
export const QUESTION_LIMITS = {
  questionBytes: 8 * 1024,
  impactBytes: 4 * 1024,
  suggestionBytes: 4 * 1024,
  answerBytes: 16 * 1024,
  resultBytes: 8 * 1024,
  packetBytes: 64 * 1024,
  contextRefs: 128,
  contextRefBytes: 512,
  openQuestions: 1000,
  reservedBytesPerQuestion: 64 * 1024,
  totalReservedBytes: 64 * 1024 * 1024
} as const;

/** 来源声明结果摘要；verified 恒为 false，来源执行声明不构成独立验收。 */
export interface QuestionDeclaredResult {
  readonly outcome: QuestionResult;
  readonly summary: string;
  readonly evidenceRefs: readonly string[];
  readonly recordedAt: string;
  readonly verified: false;
}

/** 一条问题；项目、任务、对象版本、期限、范围与请求号全链一致。 */
export interface QuestionView {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly nodeId: string | null;
  readonly assignmentId: string;
  readonly sourceId: string;
  readonly runId: string | null;
  readonly requestId: string;
  readonly attemptNumber: number;
  readonly retryOf: string | null;
  readonly objectVersion: string;
  readonly action: string;
  readonly question: string;
  readonly impact: string;
  readonly suggestion: string | null;
  readonly contextRefs: readonly string[];
  readonly validUntil: string;
  readonly channel: QuestionChannel;
  readonly status: QuestionStatus;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly revokedAt: string | null;
  readonly revokeReason: string | null;
  readonly result: QuestionDeclaredResult | null;
}

/** 可信用户答复；effective 由期限、撤回与问题状态计算，不改写原始决定。 */
export interface QuestionDecisionView {
  readonly id: string;
  readonly questionId: string;
  readonly questionRevision: number;
  readonly objectVersion: string;
  readonly content: string;
  readonly scope: string;
  readonly action: string;
  readonly deadline: string | null;
  readonly basis: string;
  readonly decidedBy: string;
  readonly createdAt: string;
  readonly effective: boolean;
}

/** 来源侧回传记录：接收、ACK、结果或回传失败分开存。 */
export interface QuestionReceiptView {
  readonly id: string;
  readonly kind: "receive" | "ack" | "result" | "delivery-failed";
  readonly receiptRef: string | null;
  readonly outcome: QuestionResult | null;
  readonly summary: string | null;
  readonly evidenceRefs: readonly string[];
  readonly reason: string | null;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

/** 单条问题详情：问题、答复与全部回传；答复不存在时为 null。 */
export interface QuestionDetail {
  readonly question: QuestionView;
  readonly decision: QuestionDecisionView | null;
  readonly receipts: readonly QuestionReceiptView[];
}

/** 问题分页：游标绑定项目与状态筛选。 */
export interface QuestionPage {
  readonly items: readonly QuestionView[];
  readonly nextCursor: string | null;
}

/** 创建结果：同号且内容相同的重发返回原问题，并标明没有新建。 */
export interface QuestionCreated {
  readonly question: QuestionView;
  readonly deduplicated: boolean;
}

/** 一次问答写入后的当前状态：答复与回传各自可为 null，不互相顶替。 */
export interface QuestionChanged {
  readonly question: QuestionView;
  readonly decision: QuestionDecisionView | null;
  readonly receipt: QuestionReceiptView | null;
}

/** 按 UTF-8 字节计的长度；与字符数分开，中文不会被低估成半个。 */
export function utf8Bytes(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

/** 读取必填正文并按字节上限校验；超限整次拒绝，不截断成成功。 */
export function requireByteText(value: unknown, maxBytes: number): string {
  if (typeof value !== "string" || value.length === 0) fail("INVALID_INPUT");
  if (utf8Bytes(value) > maxBytes) fail("TOO_LARGE");
  return value;
}

/** 读取可选正文并按字节上限校验；缺失为 null，超限整次拒绝。 */
export function optionalByteText(value: unknown, maxBytes: number): string | null {
  if (value === undefined || value === null) return null;
  return requireByteText(value, maxBytes);
}
