/**
 * @file request.ts
 * @description 答复窗口请求的取用规则：只认四种动作，参数按动作白名单逐项取用；
 *  项目编号永远来自主进程窗口上下文，页面自报的 projectId、entry 或能力一律丢弃。
 */
import type { ErrorCode } from "../../../../packages/contracts/common/errors.js";
import { isRecord, type Method } from "../../../../packages/contracts/common/protocol.js";
import { ANSWER_LIMITS, type AnswerSurfaceRequest } from "../../../../packages/contracts/question/answer-surface.js";

/** 一次答复窗口请求对应的服务调用；项目已由主进程填入，不来自页面。 */
export interface AnswerServiceCall {
  readonly method: Method;
  readonly params: Record<string, unknown>;
}

/** 取用结果：要么得到可转发调用，要么得到稳定错误编号。 */
export type AnswerCallOutcome =
  | { readonly ok: true; readonly call: AnswerServiceCall }
  | { readonly ok: false; readonly error: ErrorCode };

/** 允许的动作名；其他动作不建立任何调用。 */
const KINDS = ["context", "list", "read", "answer"] as const;

/** 读取必填字符串并限长；类型不符、为空或超长都返回 null。 */
function text(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) return null;
  return value;
}

/** 读取可选字符串并限长；缺失为 null，类型不符或超长返回 undefined。 */
function optional(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) return undefined;
  return value;
}

/** 读取待答列表的条数；缺失取 50，越界或非整数按非法输入拒绝。 */
function readLimit(value: unknown): number | null {
  if (value === undefined || value === null) return 50;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 50) return null;
  return value as number;
}

/** 校验来自窗口的请求外形；不是对象、动作未登记或参数不是对象都返回 null。 */
export function readAnswerRequest(raw: unknown): AnswerSurfaceRequest | null {
  if (!isRecord(raw)) return null;
  const kind = raw.kind;
  if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) return null;
  if (raw.params !== undefined && !isRecord(raw.params)) return null;
  return { kind: kind as AnswerSurfaceRequest["kind"], params: isRecord(raw.params) ? raw.params : {} };
}

/** 取用待答列表参数：状态固定为待答复，项目由主进程填入。 */
function listCall(params: Record<string, unknown>, projectId: string): AnswerCallOutcome {
  const limit = readLimit(params.limit);
  const cursor = optional(params.cursor, 512);
  if (limit === null || cursor === undefined) return { ok: false, error: "INVALID_INPUT" };
  const query: Record<string, unknown> = { projectId, status: "open", limit };
  if (cursor !== null) query.cursor = cursor;
  return { ok: true, call: { method: "question.list", params: query } };
}

/** 取用单条详情参数：只认问题编号，项目由主进程填入。 */
function readCall(params: Record<string, unknown>, projectId: string): AnswerCallOutcome {
  const questionId = text(params.questionId, 64);
  if (questionId === null) return { ok: false, error: "INVALID_INPUT" };
  return { ok: true, call: { method: "question.read", params: { projectId, questionId } } };
}

/** 取用答复参数：修订、对象版本与四段正文必填，期限可选；多余字段不转发。 */
function answerCall(params: Record<string, unknown>, projectId: string): AnswerCallOutcome {
  const questionId = text(params.questionId, 64);
  const revision = params.revision;
  const objectVersion = text(params.objectVersion, 100);
  const content = text(params.content, ANSWER_LIMITS.contentBytes);
  const scope = text(params.scope, ANSWER_LIMITS.scope);
  const action = text(params.action, ANSWER_LIMITS.action);
  const basis = text(params.basis, ANSWER_LIMITS.basis);
  const deadline = optional(params.deadline, 40);
  if (questionId === null || objectVersion === null || content === null || scope === null
    || action === null || basis === null || deadline === undefined) return { ok: false, error: "INVALID_INPUT" };
  if (!Number.isInteger(revision) || (revision as number) < 1) return { ok: false, error: "INVALID_INPUT" };
  return { ok: true, call: { method: "question.answer",
    params: { projectId, questionId, revision, objectVersion, content, scope, action, basis, deadline } } };
}

/** 按动作取用参数并给出服务调用；`context` 不是服务调用，其余动作逐个白名单取用。 */
export function serviceCallOf(kind: AnswerSurfaceRequest["kind"], params: Readonly<Record<string, unknown>>,
  projectId: string): AnswerCallOutcome {
  const values = { ...params };
  if (kind === "list") return listCall(values, projectId);
  if (kind === "read") return readCall(values, projectId);
  if (kind === "answer") return answerCall(values, projectId);
  return { ok: false, error: "INVALID_INPUT" };
}
