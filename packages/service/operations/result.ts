import { createHash } from "node:crypto";
import { isRecord, type RequestEnvelope } from "../../contracts/common/protocol.js";
import { isErrorCode, type ErrorCode } from "../../contracts/common/errors.js";
import { failure, OperationError, success, type OperationResult } from "../../contracts/common/result.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { OperationResultRow } from "../permissions/rows.js";

/** 一次业务动作的实际产出：对象编号、修订与结果数据。 */
export interface OperationOutcome<T> {
  readonly objectId: string | null;
  readonly revision: number | null;
  readonly data: T;
}

/** 一条待保存的操作结果；成功保存结果内容，失败只保存稳定编号。 */
interface StoredResult {
  readonly entry: string;
  readonly paramsHash: string;
  readonly state: "succeeded" | "failed";
  readonly resultJson: string | null;
  readonly errorCode: string | null;
  readonly objectId: string | null;
  readonly revision: number | null;
}

/** 请求内容指纹的来源字段；只保留判定重复所需的最小信息。 */
interface RequestIdentity {
  readonly entry: string;
  readonly paramsHash: string;
}

/** 递归规范化输入：对象按键排序，数组保序；同一内容必然得到同一指纹。 */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(/** 数组保持原顺序。 */ (item) => canonical(item)).join(",")}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map(/** 对象按键排序，避免键序影响指纹。 */ (key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null) ?? "null";
}

/** 请求内容指纹：方法、参数与预期修订共同参与，同一编号换内容必然不同。 */
export function hashRequest(request: RequestEnvelope): string {
  const content = { method: request.method, params: request.params, expectedRevision: request.expectedRevision ?? null };
  return createHash("sha256").update(canonical(content)).digest("hex");
}

/** 写入一条操作结果记录；成功与失败共用同一张表，不保存原始异常。 */
function storeResult(database: ServiceDatabase, request: RequestEnvelope, stored: StoredResult): void {
  const now = new Date().toISOString();
  database.run(`INSERT INTO operation_result
    (request_id, method, params_hash, entry, state, result_json, error_code, object_id, revision, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [request.requestId, request.method, stored.paramsHash, stored.entry, stored.state, stored.resultJson,
      stored.errorCode, stored.objectId, stored.revision, now, now]);
}

/** 已有请求编号时返回原结果：内容不同按编号冲突拒绝，成功结果不重新执行写入。 */
function replay<T>(row: OperationResultRow, requestId: string, paramsHash: string, method: string): OperationResult<T> {
  if (row.method !== method || row.params_hash !== paramsHash) return failure(requestId, "CONFLICT_REQUEST");
  if (row.state !== "succeeded" || row.result_json === null) {
    return failure(requestId, isErrorCode(row.error_code) ? row.error_code : "STORAGE_UNAVAILABLE");
  }
  const parsed = JSON.parse(row.result_json) as OperationOutcome<T>;
  return { ok: true, requestId, objectId: row.object_id, revision: row.revision, confirmedAt: row.updated_at, data: parsed.data };
}

/** 业务失败已经回滚，另起一笔事务保存稳定编号；保存不了也不改写本次结论。 */
function persistFailure<T>(database: ServiceDatabase, request: RequestEnvelope, identity: RequestIdentity, error: unknown): OperationResult<T> {
  const code: ErrorCode = error instanceof OperationError ? error.code : "STORAGE_UNAVAILABLE";
  try {
    database.transact(/** 只保存失败编号与入口，不保存原始异常或输入。 */ () => {
      storeResult(database, request, { entry: identity.entry, paramsHash: identity.paramsHash, state: "failed",
        resultJson: null, errorCode: code, objectId: null, revision: null });
    });
  } catch {
    // 失败结果无法持久化时仍返回同一稳定编号；查询会得到未找到，不能据此认定操作未执行。
  }
  return failure(request.requestId, code);
}

/** 执行一次写入操作：新编号在业务事务内一并保存结果，重复编号直接返回已有结果。 */
export function executeOperation<T>(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  action: () => OperationOutcome<T>): OperationResult<T> {
  const paramsHash = hashRequest(request);
  const existing = database.get<OperationResultRow>("SELECT * FROM operation_result WHERE request_id = ?", [request.requestId]);
  if (existing) return replay<T>(existing, request.requestId, paramsHash, request.method);
  try {
    const outcome = database.transact(/** 业务写入与请求结果在同一事务内提交。 */ () => {
      const produced = action();
      storeResult(database, request, { entry, paramsHash, state: "succeeded", resultJson: JSON.stringify(produced),
        errorCode: null, objectId: produced.objectId, revision: produced.revision });
      return produced;
    });
    return success(request.requestId, outcome.objectId, outcome.revision, outcome.data);
  } catch (error) {
    return persistFailure<T>(database, request, { entry, paramsHash }, error);
  }
}

/** 查询已保存的操作结果；未找到只说明没有可核对记录，不重新执行任何写入。 */
export function readOperationResult(database: ServiceDatabase, requestId: string): OperationResult<unknown> {
  const row = database.get<OperationResultRow>("SELECT * FROM operation_result WHERE request_id = ?", [requestId]);
  if (!row) return failure(requestId, "NOT_FOUND");
  return replay<unknown>(row, requestId, row.params_hash, row.method);
}
