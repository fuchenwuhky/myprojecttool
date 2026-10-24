/**
 * @file file-operation.ts
 * @description 单文件写入的持久阶段：先落库意图与预期结果，再按「唯一备份 → 临时写 → 替换 → 磁盘核对 → 结果提交」
 *  推进；每步单独提交，断点后按真实磁盘 hash 与阶段判定未写、已写待补记、已完成或需人工核对。
 *  本模块不解析业务路径；调用方必须先完成项目范围、权限与链接边界校验，并传入项目根内相对路径。
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import type { ErrorCode } from "../../contracts/common/errors.js";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { failure, OperationError, success, type OperationResult } from "../../contracts/common/result.js";
import type { FileOperationRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";
import { hashRequest, insertResultRow, persistFailureResult, readResultByRequestId, readSavedResult, storeResult } from "./result.js";

/** 已落盘阶段；intent 由写入前的意图记录表示，failed 与 committed 由终态函数处理。 */
export type FileStage = "backed_up" | "staged" | "replaced" | "verified";

/** 一次文件写入的输入；root 与相对路径已由调用方核过范围。 */
export interface FileWritePlan {
  readonly projectId: string;
  readonly kind: string;
  readonly root: string;
  readonly targetRelative: string;
  readonly backupDir: string;
  readonly intent: "update" | "newDraft";
  readonly content: string;
  readonly expectedSha256: string | null;
}

/** 写入结果；只在磁盘 hash 与预期一致并已保存结果时返回。 */
export interface FileWriteData {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly previousSha256: string | null;
  readonly backupRef: string | null;
  readonly operationState: "saved";
}

/** 故障注入点：测试在指定阶段模拟进程中断，不写失败结果，留下真实断点现场。 */
export interface FileWriteHooks {
  readonly afterStage?: (stage: FileStage) => void;
}

/** 测试用的模拟崩溃；必须越过普通失败处理，才能验证重开后的真实状态。 */
export class SimulatedCrash extends Error {}

/** 文件边界错误：调用方按稳定编号返回失败，不把底层异常交给页面。 */
class FileBoundaryError extends Error {
  readonly code: ErrorCode;

  /** 只保存稳定编号，不携带路径或异常正文。 */
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

/** 计算文本内容哈希；只用于完整性核对，不证明作者或质量。 */
export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 当前 ISO 时间；阶段时间用于重开核对，不用它推断业务发生时间。 */
function now(): string {
  return new Date().toISOString();
}

/** 当前目标文件内容；不存在返回 null，存在但不是普通文件按边界问题拒绝。 */
function readTarget(plan: FileWritePlan): string | null {
  const target = join(plan.root, plan.targetRelative);
  if (!existsSync(target)) return null;
  if (!lstatSync(target).isFile()) throw new FileBoundaryError("SCOPE_DENIED");
  return readFileSync(target, "utf8");
}

/** 判断 target 是否仍在项目根内；根与父目录都用真实路径比较，不接受字符串前缀。 */
function insideRoot(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length > 0 && !rel.startsWith("..") && !rel.startsWith("/") && !rel.includes(":\\");
}

/** 替换前后核对父目录没有越界或变成链接；不跟随未经核准的链接。 */
function recheckBoundary(plan: FileWritePlan): void {
  const root = realpathSync(plan.root);
  const parent = realpathSync(dirname(join(plan.root, plan.targetRelative)));
  if (!insideRoot(root, parent) && parent !== root) throw new FileBoundaryError("SCOPE_DENIED");
  const target = join(plan.root, plan.targetRelative);
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new FileBoundaryError("SCOPE_DENIED");
}

/** 写入意图记录并提交；同一请求编号已存在时返回 false，由调用方按恢复路径处理。 */
function writeIntent(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan, data: FileWriteData): boolean {
  try {
    database.run(`INSERT INTO file_operation
      (id, request_id, project_id, kind, method, params_hash, target_path, intent, stage, expected_sha256,
       written_sha256, backup_ref, backup_sha256, temp_ref, result_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'intent', ?, ?, NULL, NULL, NULL, ?, ?, ?)`,
      [request.requestId, request.requestId, plan.projectId, plan.kind, request.method, hashRequest(request),
        plan.targetRelative, plan.intent, plan.expectedSha256, data.sha256, JSON.stringify(data), now(), now()]);
    return true;
  } catch {
    return false;
  }
}

/** 更新阶段与附加字段；只更新存在的请求，不新建记录。 */
export function updateStage(database: ServiceDatabase, requestId: string, stage: string, extra: Readonly<Record<string, unknown>> = {}): void {
  const sets = ["stage = ?", "updated_at = ?"];
  const values: unknown[] = [stage, now()];
  for (const [column, value] of Object.entries(extra)) {
    sets.push(`${column} = ?`);
    values.push(value);
  }
  values.push(requestId);
  database.run(`UPDATE file_operation SET ${sets.join(", ")} WHERE request_id = ?`, values);
}

/** 保存前版到本请求唯一备份文件；同名备份已存在时不覆盖，按冲突拒绝。 */
function backupPrevious(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan, previous: string): string {
  mkdirSync(join(plan.root, plan.backupDir), { recursive: true });
  const ref = `${plan.backupDir}/${request.requestId}.bak`;
  const path = join(plan.root, ref);
  if (existsSync(path)) throw new FileBoundaryError("CONFLICT_REQUEST");
  writeFileSync(path, previous, "utf8");
  updateStage(database, request.requestId, "backed_up", { backup_ref: ref, backup_sha256: sha256Text(readFileSync(path, "utf8")) });
  return ref;
}

/** 写临时文件；临时名带请求编号，避免并发覆盖。 */
function stageContent(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan): string {
  const temporary = `${join(plan.root, plan.targetRelative)}.${request.requestId}.tmp`;
  writeFileSync(temporary, plan.content, "utf8");
  updateStage(database, request.requestId, "staged", { temp_ref: relative(plan.root, temporary) });
  return temporary;
}

/** 替换前再核基线：当前文件 hash 与调用方看到的一致才允许覆盖；新稿不得覆盖已有文件。 */
function requireUnchanged(plan: FileWritePlan, current: string | null): void {
  if (plan.intent === "newDraft" && current !== null) throw new FileBoundaryError("CONFLICT_VERSION");
  if (plan.intent === "update" && (current === null || sha256Text(current) !== plan.expectedSha256)) {
    throw new FileBoundaryError("CONFLICT_VERSION");
  }
}

/** 把临时文件替换为目标文件；重命名在同一目录内完成。 */
function replaceTarget(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan, temporary: string): void {
  recheckBoundary(plan);
  renameSync(temporary, join(plan.root, plan.targetRelative));
  updateStage(database, request.requestId, "replaced");
}

/** 替换后核对磁盘实际内容；不一致返回 false，由调用方按备份恢复或结果未知处理。 */
function verifyWritten(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan): boolean {
  const actual = readFileSync(join(plan.root, plan.targetRelative), "utf8");
  if (sha256Text(actual) !== sha256Text(plan.content)) return false;
  updateStage(database, request.requestId, "verified");
  return true;
}

/** 用备份恢复原内容；备份不存在或 hash 不符时返回 false，不猜测原内容。 */
export function restoreFromBackup(root: string, row: FileOperationRow): boolean {
  if (row.backup_ref === null) return false;
  try {
    const content = readFileSync(join(root, row.backup_ref), "utf8");
    if (sha256Text(content) !== row.backup_sha256) return false;
    writeFileSync(join(root, row.target_path), content, "utf8");
    return true;
  } catch {
    return false;
  }
}

/** 在最终事务内保存结果并把阶段标为已提交；事务失败时磁盘结论保持待核对。 */
function commitResult(database: ServiceDatabase, request: RequestEnvelope, entry: string, data: FileWriteData): OperationResult<FileWriteData> {
  return database.transact(/** 结果行与阶段同事务提交，避免结果存在而阶段仍是旧值。 */ () => {
    storeResult(database, request, { entry, paramsHash: hashRequest(request), state: "succeeded",
      resultJson: JSON.stringify({ objectId: data.path, revision: null, data }),
      errorCode: null, objectId: data.path, revision: null });
    updateStage(database, request.requestId, "committed");
    return success(request.requestId, data.path, null, data);
  });
}

/** 标记失败并保存稳定编号；找不到记录时不新建，避免掩盖断点现场。 */
export function markFailed(database: ServiceDatabase, requestId: string, entry: string, code: ErrorCode): void {
  try {
    const row = readJournal(database, requestId);
    if (row === null) return;
    database.transact(/** 失败结果与阶段同事务提交。 */ () => {
      updateStage(database, requestId, "failed", { detail: code });
      insertResultRow(database, { requestId, method: row.method, paramsHash: row.params_hash, entry,
        state: "failed", resultJson: null, errorCode: code, objectId: null, revision: null });
    });
  } catch {
    // 失败结果保存不了时保留现场；调用方已收到稳定编号。
  }
}

/** 读取该请求的持久阶段记录；不存在返回 null。 */
export function readJournal(database: ServiceDatabase, requestId: string): FileOperationRow | null {
  return database.get<FileOperationRow>("SELECT * FROM file_operation WHERE request_id = ?", [requestId]) ?? null;
}

/** 按项目登记的授权目录解析请求所属根；找不到返回 null。 */
function resolveRoot(database: ServiceDatabase, projectId: string): string | null {
  const row = database.get<{ normalized_path: string }>(
    `SELECT g.normalized_path FROM project p JOIN directory_grant g ON g.id = p.directory_grant_id WHERE p.id = ?`,
    [projectId]);
  return row?.normalized_path ?? null;
}

/** 从持久结果或磁盘实况补全一个已有请求；已完成为成功、未写为失败、无法判定为结果未知。 */
export function recoverFileOperation(database: ServiceDatabase, requestId: string, entry: string,
  root?: string): OperationResult<unknown> | null {
  const row = readJournal(database, requestId);
  if (row === null) return null;
  const saved = readResultByRequestId(database, requestId);
  if (saved) return saved;
  const projectRoot = root ?? resolveRoot(database, row.project_id);
  if (projectRoot === null) return failure(requestId, "RESULT_UNKNOWN");
  if (row.stage === "committed") return settled(database, row, entry);
  if (row.stage === "replaced" || row.stage === "verified") return settleWritten(database, row, entry, projectRoot);
  return abandon(database, row, entry, projectRoot);
}

/** 已提交但结果行缺失时按持久数据补写结果；数据不一致则按结果未知处理。 */
function settled(database: ServiceDatabase, row: FileOperationRow, entry: string): OperationResult<unknown> {
  try {
    const parsed = JSON.parse(row.result_json) as { data: FileWriteData };
    insertResultRow(database, { requestId: row.request_id, method: row.method, paramsHash: row.params_hash, entry,
      state: "succeeded", resultJson: row.result_json, errorCode: null, objectId: row.target_path, revision: null });
    return success(row.request_id, row.target_path, null, parsed.data);
  } catch {
    return failure(row.request_id, "RESULT_UNKNOWN");
  }
}

/** 替换后断点：磁盘等于预期内容补记为成功；等于前版记为未写；其余保留待核对。 */
function settleWritten(database: ServiceDatabase, row: FileOperationRow, entry: string, root: string): OperationResult<unknown> {
  const target = join(root, row.target_path);
  try {
    const actual = sha256Text(readFileSync(target, "utf8"));
    if (actual === row.written_sha256) {
      const parsed = JSON.parse(row.result_json) as { data: FileWriteData };
      database.transact(/** 磁盘已写与结果补记同事务提交。 */ () => {
        insertResultRow(database, { requestId: row.request_id, method: row.method, paramsHash: row.params_hash, entry,
          state: "succeeded", resultJson: row.result_json, errorCode: null, objectId: row.target_path, revision: null });
        updateStage(database, row.request_id, "committed");
      });
      return success(row.request_id, row.target_path, null, parsed.data);
    }
    if (row.expected_sha256 !== null && actual === row.expected_sha256) {
      markFailed(database, row.request_id, entry, "STORAGE_UNAVAILABLE");
      return failure(row.request_id, "STORAGE_UNAVAILABLE");
    }
  } catch {
    // 目标不可读时保持现场，按结果未知返回。
  }
  markFailed(database, row.request_id, entry, "RESULT_UNKNOWN");
  return failure(row.request_id, "RESULT_UNKNOWN");
}

/** 替换前断点：清理临时文件并记为未写；前版仍在或目标尚未创建时用户可以安全重试。 */
function abandon(database: ServiceDatabase, row: FileOperationRow, entry: string, root: string): OperationResult<unknown> {
  if (row.temp_ref !== null) {
    try {
      rmSync(join(root, row.temp_ref), { force: true });
    } catch {
      // 临时文件清理失败不影响结论；下次恢复继续尝试。
    }
  }
  markFailed(database, row.request_id, entry, "STORAGE_UNAVAILABLE");
  return failure(row.request_id, "STORAGE_UNAVAILABLE");
}

/** 一次文件写入调用：依赖、请求、已核范围的计划、可信入口与可选故障注入点。 */
export interface FileOperationCall {
  readonly database: ServiceDatabase;
  readonly request: RequestEnvelope;
  readonly plan: FileWritePlan;
  readonly entry: string;
  readonly hooks?: FileWriteHooks;
}

/** 逐阶段推进：意图已落库后按备份、临时写、替换、核对、提交顺序执行。 */
function runStages(call: FileOperationCall): OperationResult<FileWriteData> {
  const { database, request, plan, entry, hooks = {} } = call;
  const current = readTarget(plan);
  requireUnchanged(plan, current);
  const data: FileWriteData = { path: plan.targetRelative, bytes: Buffer.byteLength(plan.content, "utf8"),
    sha256: sha256Text(plan.content), previousSha256: current === null ? null : sha256Text(current),
    backupRef: null, operationState: "saved" };
  if (!writeIntent(database, request, plan, data)) return recoverOrUnknown(database, request, entry, plan.root);
  const withBackup = current === null ? data : { ...data, backupRef: backupPrevious(database, request, plan, current) };
  if (current !== null) hooks.afterStage?.("backed_up");
  const temporary = stageContent(database, request, plan);
  hooks.afterStage?.("staged");
  replaceTarget(database, request, plan, temporary);
  hooks.afterStage?.("replaced");
  if (!verifyWritten(database, request, plan)) return revertWritten(database, request, plan, entry);
  hooks.afterStage?.("verified");
  return commitResult(database, request, entry, withBackup);
}

/** 替换后核对不符：能用备份恢复就恢复并报失败，恢复不了保留待核对。 */
function revertWritten(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan,
  entry: string): OperationResult<FileWriteData> {
  const row = readJournal(database, request.requestId);
  const restored = row !== null && restoreFromBackup(plan.root, row);
  markFailed(database, request.requestId, entry, restored ? "STORAGE_UNAVAILABLE" : "RESULT_UNKNOWN");
  return failure(request.requestId, restored ? "STORAGE_UNAVAILABLE" : "RESULT_UNKNOWN");
}

/** 执行一次文件写入：同一请求重放返回原结果，新请求按持久阶段推进；异常不越过进程边界。 */
export function saveFile(call: FileOperationCall): OperationResult<FileWriteData> {
  const { database, request, plan, entry, hooks = {} } = call;
  const saved = readSavedResult<FileWriteData>(database, request);
  if (saved) return saved;
  try {
    return runStages(call);
  } catch (error) {
    if (error instanceof SimulatedCrash) throw error;
    const code: ErrorCode = error instanceof FileBoundaryError ? error.code : "STORAGE_UNAVAILABLE";
    if (readJournal(database, request.requestId) === null) {
      return persistFailureResult<FileWriteData>(database, request, entry, new OperationError(code));
    }
    markFailed(database, request.requestId, entry, code);
    return failure(request.requestId, code);
  }
}

/** 同一编号已有记录时按恢复路径处理：已完成返回原结果，未完成不得重复写入。 */
function recoverOrUnknown(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  root: string): OperationResult<FileWriteData> {
  const recovered = recoverFileOperation(database, request.requestId, entry, root);
  if (recovered !== null) return recovered as OperationResult<FileWriteData>;
  return failure(request.requestId, "RESULT_UNKNOWN");
}
