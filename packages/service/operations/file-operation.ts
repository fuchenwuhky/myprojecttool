/**
 * @file file-operation.ts
 * @description 单文件写入的持久阶段与恢复：意图/主体/指纹先落库，再按「唯一备份 → 临时写 → 替换 → 磁盘核对
 *  → 结果/索引/审计同事务」推进；恢复以磁盘实际 hash 与意图判定，不按旧阶段猜未写、不用旧备份覆盖后来内容。
 *  所有路径由 safe-path 校验；未通过授权时查询与恢复都不产生文件或数据库副作用。
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { ErrorCode } from "../../contracts/common/errors.js";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { failure, OperationError, success, type OperationResult } from "../../contracts/common/result.js";
import type { FileOperationRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";
import { ensureDirectory, ensureParents, relativeSegments, resolveChecked } from "./safe-path.js";
import { hashRequest, insertResultRow, readResultByRequestId, readSavedResult, storeResult } from "./result.js";

/** 已落盘阶段；intent 由写入前的意图记录表示，failed 与 committed 由终态函数处理。 */
export type FileStage = "backed_up" | "staged" | "replaced" | "verified";

/** 本次写入要生成的文档版本；批准状态只由已登记版本决定，保存本身只生成草稿。 */
export interface VersionPlan {
  readonly id: string;
  readonly revision: number;
  readonly status: "draft" | "approved";
  readonly origin: string;
  readonly approvalRef: string | null;
  readonly previousVersionId: string | null;
}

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
  readonly version: VersionPlan | null;
}

/** 写入结果；备份引用与前后 hash 必须完整返回，恢复结果同形。 */
export interface FileWriteData {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly previousSha256: string | null;
  readonly backupRef: string | null;
  readonly operationState: "saved";
  readonly versionId: string | null;
  readonly revision: number | null;
  readonly versionStatus: "draft" | "approved" | null;
}


/** 故障注入点：测试在指定阶段模拟进程中断，不写失败结果，留下真实断点现场。 */
export interface FileWriteHooks {
  readonly afterStage?: (stage: FileStage) => void;
  /** 真实替换成功、但阶段尚未写入库的窗口；用于验证恢复按磁盘判定。 */
  readonly afterRename?: () => void;
}

/** 测试用的模拟崩溃；必须越过普通失败处理，才能验证重开后的真实状态。 */
export class SimulatedCrash extends Error {}

/** 一次文件写入调用；authorize 在替换前后与恢复前复核当前项目授权。 */
export interface FileOperationCall {
  readonly database: ServiceDatabase;
  readonly request: RequestEnvelope;
  readonly plan: FileWritePlan;
  readonly entry: string;
  readonly subject: string;
  readonly authorize?: (() => void) | undefined;
  readonly hooks?: FileWriteHooks;
}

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

/** 读取目标内容；文件不存在返回 null，存在但不是普通文件按边界冲突拒绝。 */
function readDisk(root: string, targetRelative: string): string | null {
  const target = resolveChecked(root, relativeSegments(targetRelative));
  if (!existsSync(target)) return null;
  return readFileSync(target, "utf8");
}

/** 要求当前内容与调用方基线一致；新稿不得覆盖已有文件。 */
function requireUnchanged(plan: FileWritePlan, current: string | null): void {
  if (plan.intent === "newDraft" && current !== null) throw new FileBoundaryError("CONFLICT_VERSION");
  if (plan.intent === "update" && (current === null || sha256Text(current) !== plan.expectedSha256)) {
    throw new FileBoundaryError("CONFLICT_VERSION");
  }
}

/** 该请求的唯一备份相对路径；按请求编号命名，不复用固定 `.bak`。 */
function backupRefOf(plan: FileWritePlan, requestId: string): string {
  return `${plan.backupDir}/${requestId}.bak`;
}

/** 写入意图记录（含主体、指纹与版本意图）；同一请求已存在时返回 false 由调用方比较指纹。 */
function writeIntent(database: ServiceDatabase, input: { request: RequestEnvelope; plan: FileWritePlan; data: FileWriteData;
  subject: string }): boolean {
  const { request, plan, data, subject } = input;
  try {
    database.run(`INSERT INTO file_operation
      (id, request_id, project_id, kind, method, params_hash, subject, target_path, intent, stage, expected_sha256,
       written_sha256, backup_ref, backup_sha256, temp_ref, result_json, version_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'intent', ?, ?, ?, NULL, NULL, ?, ?, ?, ?)`,
      [request.requestId, request.requestId, plan.projectId, plan.kind, request.method, hashRequest(request), subject,
        plan.targetRelative, plan.intent, plan.expectedSha256, data.sha256, data.backupRef,
        JSON.stringify({ objectId: data.path, revision: null, data }), JSON.stringify(plan.version), now(), now()]);
    return true;
  } catch {
    return false;
  }
}

/** 写入一条文档版本；与结果/审计同事务，修订重复说明索引不一致，整体不提交。 */
function insertDocumentVersion(database: ServiceDatabase, input: { projectId: string; path: string;
  version: VersionPlan | null; sha256: string; bytes: number; content: string }): void {
  const { version } = input;
  if (version === null) return;
  database.run(`INSERT INTO doc_version
    (id, project_id, path, revision, sha256, bytes, content, status, origin, approval_ref, previous_version_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [version.id, input.projectId, input.path, version.revision, input.sha256, input.bytes, input.content,
      version.status, version.origin, version.approvalRef, version.previousVersionId, now()]);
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

/** 读取该请求的持久阶段记录；不存在返回 null。 */
export function readJournal(database: ServiceDatabase, requestId: string): FileOperationRow | null {
  return database.get<FileOperationRow>("SELECT * FROM file_operation WHERE request_id = ?", [requestId]) ?? null;
}

/** 保存前版到唯一备份文件；已存在同名备份不覆盖，按冲突拒绝。 */
function writeBackup(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan, previous: string): string {
  ensureDirectory(plan.root, plan.backupDir);
  const ref = backupRefOf(plan, request.requestId);
  const path = resolveChecked(plan.root, relativeSegments(ref));
  if (existsSync(path)) throw new FileBoundaryError("CONFLICT_REQUEST");
  writeFileSync(path, previous, { encoding: "utf8", flag: "wx" });
  const backupSha = sha256Text(readFileSync(path, "utf8"));
  if (backupSha !== sha256Text(previous)) throw new FileBoundaryError("STORAGE_UNAVAILABLE");
  updateStage(database, request.requestId, "backed_up", { backup_sha256: backupSha });
  return ref;
}

/** 写临时文件；先创建/核对父目录，再以 wx 写入唯一临时名。 */
function writeTemporary(database: ServiceDatabase, request: RequestEnvelope, plan: FileWritePlan): string {
  const target = ensureParents(plan.root, relativeSegments(plan.targetRelative));
  const temporary = `${target}.${request.requestId}.tmp`;
  if (existsSync(temporary)) throw new FileBoundaryError("CONFLICT_REQUEST");
  writeFileSync(temporary, plan.content, { encoding: "utf8", flag: "wx" });
  updateStage(database, request.requestId, "staged", { temp_ref: relative(plan.root, temporary) });
  return temporary;
}

/** 替换前复核：授权、链接/祖先、目标仍然是本操作的前版内容。 */
function recheckBeforeReplace(call: FileOperationCall, previous: string | null): void {
  call.authorize?.();
  const current = readDisk(call.plan.root, call.plan.targetRelative);
  const currentSha = current === null ? null : sha256Text(current);
  const previousSha = previous === null ? null : sha256Text(previous);
  if (currentSha !== previousSha) throw new FileBoundaryError("CONFLICT_VERSION");
}

/** 审计行与操作结果同事务写入；重放不再执行 audit，避免重复副作用。 */
function writeAudit(database: ServiceDatabase, input: { readonly plan: FileWritePlan; readonly entry: string;
  readonly previousSha: string | null; readonly toRevision: number | null }): void {
  const { plan, entry, previousSha, toRevision } = input;
  database.run(`INSERT INTO audit_record
    (project_id, entry, action, object_type, object_id, from_revision, to_revision, result, reason, created_at)
    VALUES (?, ?, ?, 'doc', ?, NULL, ?, 'succeeded', ?, ?)`,
    [plan.projectId, entry, plan.kind, plan.targetRelative, toRevision, previousSha, now()]);
}

/** 结果行、版本、阶段与审计在同一事务提交；任一失败整体回滚，不返回成功。 */
function commitSuccess(database: ServiceDatabase, input: { request: RequestEnvelope; plan: FileWritePlan; entry: string;
  data: FileWriteData }): OperationResult<FileWriteData> {
  const { request, plan, entry, data } = input;
  return database.transact(/** 结果/版本/审计同事务。 */ () => {
    storeResult(database, request, { entry, paramsHash: hashRequest(request), state: "succeeded",
      resultJson: JSON.stringify({ objectId: data.path, revision: data.revision, data }), errorCode: null,
      objectId: data.path, revision: data.revision });
    updateStage(database, request.requestId, "committed");
    insertDocumentVersion(database, { projectId: plan.projectId, path: plan.targetRelative, version: plan.version,
      sha256: data.sha256, bytes: data.bytes, content: plan.content });
    writeAudit(database, { plan, entry, previousSha: data.previousSha256, toRevision: data.revision });
    return success(request.requestId, data.path, data.revision, data);
  });
}

/** 标记失败并保存稳定编号；已有阶段时更新阶段，未落盘前失败也保存可重放的失败结果。 */
export function markFailed(database: ServiceDatabase, request: RequestEnvelope, entry: string, code: ErrorCode): void {
  try {
    const row = readJournal(database, request.requestId);
    const identity = { requestId: request.requestId, method: row?.method ?? request.method,
      paramsHash: row?.params_hash ?? hashRequest(request) };
    database.transact(/** 失败结果与阶段同事务提交。 */ () => {
      if (row !== null) updateStage(database, request.requestId, "failed", { detail: code });
      insertResultRow(database, { ...identity, entry, state: "failed", resultJson: null, errorCode: code,
        objectId: null, revision: null });
    });
  } catch {
    // 失败结果保存不了时保留现场；调用方已收到稳定编号。
  }
}

/** 已替换后核对不符：磁盘仍是前版→未写；其他内容→保留并以结果未知结束，绝不回滚覆盖。 */
function classifyMismatch(call: FileOperationCall, previous: string | null): OperationResult<FileWriteData> {
  const { database, request, plan, entry } = call;
  const current = readDisk(plan.root, plan.targetRelative);
  const currentSha = current === null ? null : sha256Text(current);
  const previousSha = previous === null ? null : sha256Text(previous);
  if (currentSha === previousSha) {
    markFailed(database, request, entry, "STORAGE_UNAVAILABLE");
    return failure(request.requestId, "STORAGE_UNAVAILABLE");
  }
  markFailed(database, request, entry, "RESULT_UNKNOWN");
  return failure(request.requestId, "RESULT_UNKNOWN");
}

/** 从意图开始执行一次写入；每个文件副作用前都复核路径与授权。 */
function startWrite(call: FileOperationCall): OperationResult<FileWriteData> {
  const { database, request, plan, entry, subject, hooks = {} } = call;
  const current = readDisk(plan.root, plan.targetRelative);
  requireUnchanged(plan, current);
  const data: FileWriteData = { path: plan.targetRelative, bytes: Buffer.byteLength(plan.content, "utf8"),
    sha256: sha256Text(plan.content), previousSha256: current === null ? null : sha256Text(current),
    backupRef: current === null ? null : backupRefOf(plan, request.requestId), operationState: "saved",
    versionId: plan.version?.id ?? null, revision: plan.version?.revision ?? null,
    versionStatus: plan.version?.status ?? null };
  if (!writeIntent(database, { request, plan, data, subject })) return handleDuplicate(call);
  if (current !== null) {
    writeBackup(database, request, plan, current);
    hooks.afterStage?.("backed_up");
  }
  const temporary = writeTemporary(database, request, plan);
  hooks.afterStage?.("staged");
  recheckBeforeReplace(call, current);
  const target = resolveChecked(plan.root, relativeSegments(plan.targetRelative));
  renameSync(temporary, target);
  hooks.afterRename?.();
  updateStage(database, request.requestId, "replaced");
  hooks.afterStage?.("replaced");
  const written = readDisk(plan.root, plan.targetRelative);
  if (written === null || sha256Text(written) !== data.sha256) return classifyMismatch(call, current);
  updateStage(database, request.requestId, "verified");
  hooks.afterStage?.("verified");
  return commitSuccess(database, { request, plan, entry, data });
}

/** 同一编号已有意图：指纹或主体不同只报冲突，不结算原操作；相同则进入恢复。 */
function handleDuplicate(call: FileOperationCall): OperationResult<FileWriteData> {
  const { database, request } = call;
  const row = readJournal(database, request.requestId);
  if (row === null) return failure(request.requestId, "STORAGE_UNAVAILABLE");
  if (row.params_hash !== hashRequest(request) || row.subject !== call.subject) {
    return failure(request.requestId, "CONFLICT_REQUEST");
  }
  const recovered = recoverFileOperation(database, request.requestId, call.entry, {
    root: call.plan.root, subject: call.subject, authorize: call.authorize });
  return recovered === null ? failure(request.requestId, "RESULT_UNKNOWN") : recovered as OperationResult<FileWriteData>;
}

/** 执行一次文件写入：同一请求重放返回原结果，新请求按持久阶段推进。 */
export function saveFile(call: FileOperationCall): OperationResult<FileWriteData> {
  const saved = readSavedResult<FileWriteData>(call.database, call.request);
  if (saved) return saved;
  const existing = readJournal(call.database, call.request.requestId);
  if (existing !== null) return handleDuplicate(call);
  try {
    return startWrite(call);
  } catch (error) {
    if (error instanceof SimulatedCrash) throw error;
    const code: ErrorCode = error instanceof FileBoundaryError || error instanceof OperationError ? error.code : "STORAGE_UNAVAILABLE";
    if (readJournal(call.database, call.request.requestId) === null) return persistEarlyFailure(call, code);
    markFailed(call.database, call.request, call.entry, code);
    return failure(call.request.requestId, code);
  }
}

/** 尚未写意图就失败：只保存失败结果，没有任何文件副作用。 */
function persistEarlyFailure(call: FileOperationCall, code: ErrorCode): OperationResult<FileWriteData> {
  const { database, request, entry } = call;
  database.transact(/** 失败结果单独提交。 */ () => {
    insertResultRow(database, { requestId: request.requestId, method: request.method, paramsHash: hashRequest(request),
      entry, state: "failed", resultJson: null, errorCode: code, objectId: null, revision: null });
  });
  return failure(request.requestId, code);
}

/** 恢复选项：项目根、当前主体与授权复核；未授权时不产生任何副作用。 */
export interface RecoverOptions {
  readonly root?: string;
  readonly subject: string;
  readonly authorize?: (() => void) | undefined;
}

/** 按项目登记的授权目录解析请求所属根；找不到返回 null。 */
function resolveRoot(database: ServiceDatabase, projectId: string): string | null {
  const row = database.get<{ normalized_path: string }>(
    `SELECT g.normalized_path FROM project p JOIN directory_grant g ON g.id = p.directory_grant_id WHERE p.id = ?`,
    [projectId]);
  return row?.normalized_path ?? null;
}

/** 恢复一个已有请求：先核主体/授权，再以磁盘实际 hash 判定已完成、未写或未知。 */
export function recoverFileOperation(database: ServiceDatabase, requestId: string, entry: string,
  options: RecoverOptions): OperationResult<unknown> | null {
  const row = readJournal(database, requestId);
  if (row === null) return null;
  const saved = readResultByRequestId(database, requestId);
  if (saved) return saved;
  if (row.subject !== options.subject) return failure(requestId, "PERMISSION_DENIED");
  try {
    options.authorize?.();
  } catch {
    return failure(requestId, "RESULT_UNKNOWN");
  }
  const root = options.root ?? resolveRoot(database, row.project_id);
  if (root === null) return failure(requestId, "RESULT_UNKNOWN");
  return settleFromDisk(database, row, entry, root);
}

/** 以真实磁盘内容对比意图 hash：已写→补记成功；仍是前版→失败；其他→结果未知。 */
function settleFromDisk(database: ServiceDatabase, row: FileOperationRow, entry: string,
  root: string): OperationResult<unknown> {
  let disk: string | null;
  try {
    disk = readDisk(root, row.target_path);
  } catch {
    return failure(row.request_id, "RESULT_UNKNOWN");
  }
  const diskSha = disk === null ? null : sha256Text(disk);
  if (diskSha === row.written_sha256) return completeFromJournal(database, row, entry, root);
  const unchanged = row.expected_sha256 === null ? diskSha === null : diskSha === row.expected_sha256;
  if (unchanged) {
    markFailedById(database, row, entry, "STORAGE_UNAVAILABLE");
    return failure(row.request_id, "STORAGE_UNAVAILABLE");
  }
  markFailedById(database, row, entry, "RESULT_UNKNOWN");
  return failure(row.request_id, "RESULT_UNKNOWN");
}

/** 磁盘已写：结果、版本、阶段与审计同事务补记，返回完整数据（含真实备份引用）。 */
function completeFromJournal(database: ServiceDatabase, row: FileOperationRow, entry: string,
  root: string): OperationResult<unknown> {
  try {
    const parsed = JSON.parse(row.result_json) as { data: FileWriteData };
    const version = row.version_json === null ? null : JSON.parse(row.version_json) as VersionPlan | null;
    const content = readDisk(root, row.target_path) ?? "";
    database.transact(/** 补记结果与阶段、版本、审计同事务。 */ () => {
      insertResultRow(database, { requestId: row.request_id, method: row.method, paramsHash: row.params_hash, entry,
        state: "succeeded", resultJson: row.result_json, errorCode: null, objectId: row.target_path,
        revision: version?.revision ?? null });
      updateStage(database, row.request_id, "committed");
      const plan: FileWritePlan = { projectId: row.project_id, kind: row.kind, root, targetRelative: row.target_path,
        backupDir: ".c02/file-backup", intent: row.intent === "newDraft" ? "newDraft" : "update", content: "",
        expectedSha256: row.expected_sha256, version };
      insertDocumentVersion(database, { projectId: row.project_id, path: row.target_path, version,
        sha256: row.written_sha256 ?? sha256Text(content), bytes: Buffer.byteLength(content, "utf8"), content });
      writeAudit(database, { plan, entry, previousSha: parsed.data.previousSha256, toRevision: version?.revision ?? null });
    });
    return success(row.request_id, row.target_path, version?.revision ?? null, parsed.data);
  } catch {
    return failure(row.request_id, "RESULT_UNKNOWN");
  }
}

/** 按已有阶段行标记失败；保存失败编号，供原号查询。 */
function markFailedById(database: ServiceDatabase, row: FileOperationRow, entry: string, code: ErrorCode): void {
  try {
    database.transact(/** 失败结果与阶段同事务。 */ () => {
      updateStage(database, row.request_id, "failed", { detail: code });
      insertResultRow(database, { requestId: row.request_id, method: row.method, paramsHash: row.params_hash,
        entry, state: "failed", resultJson: null, errorCode: code, objectId: null, revision: null });
    });
  } catch {
    // 保存不了失败结果时保留现场，调用方已收到稳定编号。
  }
}
