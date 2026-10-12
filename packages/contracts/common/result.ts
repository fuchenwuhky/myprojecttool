import { ERROR_FACTS, type ErrorCode } from "./errors.js";

/** 已确认成功的操作结果：含权威对象编号、修订和后端确认时间。 */
export interface OperationSuccess<T> {
  readonly ok: true;
  readonly requestId: string;
  readonly objectId: string | null;
  readonly revision: number | null;
  readonly confirmedAt: string;
  readonly data: T;
}

/** 失败结果：只给稳定编号与直白说明，不回显原始输入、堆栈或 SQL。 */
export interface OperationFailure {
  readonly ok: false;
  readonly requestId: string;
  readonly error: ErrorCode;
  readonly message: string;
  readonly impact: string;
  readonly retryable: boolean;
  readonly nextStep: string;
  readonly confirmedAt: string;
}

export type OperationResult<T> = OperationSuccess<T> | OperationFailure;

/** 以稳定错误编号中断当前操作；调用方只会看到编号与已登记的说明。 */
export class OperationError extends Error {
  readonly code: ErrorCode;

  /** 只保存稳定编号；不携带原始输入、SQL 或异常正文。 */
  constructor(code: ErrorCode) {
    super(code);
    this.name = "OperationError";
    this.code = code;
  }
}

/** 以稳定错误编号中断流程，供校验与业务规则共用。 */
export function fail(code: ErrorCode): never {
  throw new OperationError(code);
}

/** 构造成功结果；未产生新对象时对象编号与修订明确为 null。 */
export function success<T>(requestId: string, objectId: string | null, revision: number | null, data: T): OperationSuccess<T> {
  return { ok: true, requestId, objectId, revision, confirmedAt: new Date().toISOString(), data };
}

/** 按稳定错误编号构造失败结果，说明影响与下一步。 */
export function failure(requestId: string, error: ErrorCode): OperationFailure {
  const facts = ERROR_FACTS[error];
  return { ok: false, requestId, error, message: facts.message, impact: facts.impact,
    retryable: facts.retryable, nextStep: facts.nextStep, confirmedAt: new Date().toISOString() };
}
