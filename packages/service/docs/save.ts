/**
 * @file save.ts
 * @description 保存与恢复仓库内文本文档：只接受项目根内 `docs/` 与 `templates/` 的相对路径，
 *  校验类型、规模、当前内容基线、固定修订与链接边界后交给持久文件阶段；
 *  `update` 必带当前 hash 与修订，`newDraft` 只写新路径、不覆盖已有文件；批准版只能另存新稿。
 */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail, type OperationResult } from "../../contracts/common/result.js";
import { requireCount } from "../../contracts/common/validate.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { FileWriteData, FileWriteHooks, FileWritePlan, VersionPlan } from "../operations/file-operation.js";
import { saveFile, sha256Text } from "../operations/file-operation.js";
import { readSavedResult } from "../operations/result.js";
import { relativeSegments, resolveChecked } from "../operations/safe-path.js";
import { planDraftVersion, planRestoreVersion, planUpdateVersion } from "./version.js";

/** 允许编辑的扩展名；其他类型明确不支持，不做隐式转换。 */
const ALLOWED = /\.(md|json|txt|log)$/i;

/** 允许写入的目录前缀（相对项目根）。 */
const ALLOWED_DIRS = ["docs/", "templates/"];

/** 文本内容上限 2MiB；超限明确拒绝，不截断保存。 */
const MAX_BYTES = 2 * 1024 * 1024;

/** 唯一备份目录；放在项目根 `.c02` 下，不混入文档索引。 */
const BACKUP_DIR = ".c02/file-backup";

/** 备份引用格式：本次写入请求编号命名，不接受任意目录或固定 `.bak`。 */
const BACKUP_REF = /^\.c02\/file-backup\/[0-9a-f-]{36}\.bak$/i;

/** 保存结果；备份与前后 hash 供审计和恢复使用。 */
export type DocSaveData = FileWriteData;

/** 写入意图：改现有文件或另存新稿。 */
export type DocSaveIntent = "update" | "newDraft";

/** 调用方输入；字段由服务端重新校验，不信任页面默认值。 */
export interface DocSaveInput {
  readonly path: string;
  readonly content: string;
  readonly intent: DocSaveIntent;
  readonly newPath: string | null;
  readonly baseSha256: string | null;
}

/** 恢复输入：只按同一路径的历史备份恢复，不扩展成任意库恢复界面。 */
export interface DocRestoreInput {
  readonly path: string;
  readonly baseSha256: string;
  readonly backupRef: string;
}

/** 校验内容类型与规模；超限明确拒绝，不截断保存。 */
function checkContent(value: unknown): string {
  if (typeof value !== "string") fail("INVALID_INPUT");
  if (Buffer.byteLength(value, "utf8") > MAX_BYTES) fail("TOO_LARGE");
  return value;
}

/** 规范化并校验相对路径：拒绝绝对路径、盘符、空段、`..`、`.c02` 与不支持类型。 */
export function normalizeSavePath(value: string): string {
  const normalized = value.replace(/\\/g, "/");
  if (isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) fail("INVALID_INPUT");
  const segments = normalized.split("/");
  if (segments.some(/** 拒绝空段与上级跳转。 */ (segment) => segment === "" || segment === "." || segment === "..")) fail("INVALID_INPUT");
  if (normalized.startsWith(".c02/") || normalized === ".c02") fail("SCOPE_DENIED");
  if (!ALLOWED.test(normalized)) fail("UNSUPPORTED_TYPE");
  if (!ALLOWED_DIRS.some(/** 只允许 docs 与 templates。 */ (dir) => normalized.startsWith(dir))) fail("SCOPE_DENIED");
  return normalized;
}

/** 按意图选择目标相对路径；新稿必须给 newPath，更新沿用原路径。 */
function targetRelativeOf(input: DocSaveInput): string {
  if (input.intent === "newDraft" && (input.newPath === null || input.newPath.length === 0)) fail("INVALID_INPUT");
  return input.intent === "newDraft" ? normalizeSavePath(input.newPath ?? "") : normalizeSavePath(input.path);
}

/** 核对内容基线：更新必须与当前 hash 一致；新稿不得覆盖已有文件。 */
function requireBaseline(input: DocSaveInput, current: string | null): void {
  if (input.intent === "newDraft") {
    if (current !== null) fail("CONFLICT_VERSION");
    return;
  }
  if (current === null) fail("NOT_FOUND");
  if (input.baseSha256 === null || sha256Text(current) !== input.baseSha256) fail("CONFLICT_VERSION");
}

/** 读取当前内容；路径/祖先链接由 safe-path 拒绝，存在但不可读按保存不可用处理。 */
function readCurrent(root: string, targetRelative: string): string | null {
  const target = resolveChecked(root, relativeSegments(targetRelative));
  if (!existsSync(target)) return null;
  try {
    return readFileSync(target, "utf8");
  } catch {
    fail("STORAGE_UNAVAILABLE");
  }
}

/** 校验输入并生成写入计划；只读校验，不创建目录、不改文件。 */
export function planDocSave(root: string, input: DocSaveInput, projectId: string, version: VersionPlan): FileWritePlan {
  const content = checkContent(input.content);
  const targetRelative = targetRelativeOf(input);
  requireBaseline(input, readCurrent(root, targetRelative));
  return { projectId, kind: "docs.save", root, targetRelative, backupDir: BACKUP_DIR,
    intent: input.intent, content, expectedSha256: input.baseSha256, version };
}

/** 读取必填文本参数；缺失、空串、错误类型与超长都按非法输入拒绝。 */
function readTextParam(params: Readonly<Record<string, unknown>>, key: string, maxLength: number): string {
  const value = params[key];
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) fail("INVALID_INPUT");
  return value;
}

/** 读取可选文本参数；缺失返回 null，错误类型或超长按非法输入拒绝。 */
function readOptionalParam(params: Readonly<Record<string, unknown>>, key: string, maxLength: number): string | null {
  const value = params[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) fail("INVALID_INPUT");
  return value;
}

/** 读取写入意图；只接受 update 与 newDraft。 */
function readIntent(value: unknown): DocSaveIntent {
  if (value !== "update" && value !== "newDraft") fail("INVALID_INPUT");
  return value;
}

/** 读取内容基线：更新必填 64 位十六进制；其他情况可以为 null。 */
function readBaseSha(intent: DocSaveIntent, value: string | null): string | null {
  if (value === null) {
    if (intent === "update") fail("INVALID_INPUT");
    return null;
  }
  if (!/^[0-9a-f]{64}$/i.test(value)) fail("INVALID_INPUT");
  return value;
}

/** 读取并校验保存参数；失败使用稳定编号，不回显原文。 */
export function readDocSaveInput(params: Readonly<Record<string, unknown>>): DocSaveInput {
  const intent = readIntent(params.intent);
  const content = checkContent(params.content);
  const path = readTextParam(params, "path", 512);
  const newPath = readOptionalParam(params, "newPath", 512);
  if (intent === "newDraft" && newPath === null) fail("INVALID_INPUT");
  const baseSha256 = readBaseSha(intent, readOptionalParam(params, "baseSha256", 64));
  return { path, content, intent, newPath, baseSha256 };
}

/** 读取并校验恢复参数；备份引用必须是本次写入的唯一备份路径。 */
export function readDocRestoreInput(params: Readonly<Record<string, unknown>>): DocRestoreInput {
  const path = readTextParam(params, "path", 512);
  const backupRef = readTextParam(params, "backupRef", 512).replace(/\\/g, "/");
  if (!BACKUP_REF.test(backupRef)) fail("INVALID_INPUT");
  const baseSha256 = readTextParam(params, "baseSha256", 64);
  if (!/^[0-9a-f]{64}$/i.test(baseSha256)) fail("INVALID_INPUT");
  return { path, baseSha256, backupRef };
}

/** 修订号固定来自请求信封；缺失或非法都拒绝，不用服务端当前值替调用方决定。 */
export function readPinnedRevision(request: RequestEnvelope): number {
  if (request.expectedRevision === undefined) fail("INVALID_INPUT");
  return requireCount(request.expectedRevision);
}

/** 一次保存调用：依赖、请求、项目根、可信入口/主体、授权复核与可选故障注入点。 */
export interface DocSaveCall {
  readonly database: ServiceDatabase;
  readonly request: RequestEnvelope;
  readonly root: string;
  readonly entry: string;
  readonly subject: string;
  readonly authorize?: (() => void) | undefined;
  readonly hooks?: FileWriteHooks;
}

/** 读取请求里的项目编号；范围由调用方在取根之前核对。 */
function readProjectId(request: RequestEnvelope): string {
  const value = request.params.projectId;
  return typeof value === "string" ? value : "";
}

/** 保存文档：同一请求重放返回原结果；磁盘与记录不一致时不返回成功。 */
export function saveDocOperation(call: DocSaveCall): OperationResult<DocSaveData> {
  const { database, request, root, entry, subject, authorize, hooks } = call;
  const saved = readSavedResult<DocSaveData>(database, request);
  if (saved) return saved;
  const input = readDocSaveInput(request.params);
  const projectId = readProjectId(request);
  const expected = readPinnedRevision(request);
  const version = input.intent === "update"
    ? planUpdateVersion(database, projectId, normalizeSavePath(input.path), expected)
    : planDraftVersion(database, projectId,
      { sourcePath: normalizeSavePath(input.path), targetPath: targetRelativeOf(input) }, expected);
  const plan = planDocSave(root, input, projectId, version);
  const base = { database, request, plan, entry, subject, authorize };
  return hooks === undefined ? saveFile(base) : saveFile({ ...base, hooks });
}

/** 读取指定路径的有效备份；记录必须同项目同路径且哈希一致，否则拒绝恢复。 */
function readBackup(root: string, database: ServiceDatabase,
  scope: { readonly projectId: string; readonly targetRelative: string; readonly backupRef: string }): string {
  const row = database.get<{ backup_sha256: string }>(
    "SELECT backup_sha256 FROM file_operation WHERE project_id = ? AND target_path = ? AND backup_ref = ? AND backup_sha256 IS NOT NULL ORDER BY created_at DESC LIMIT 1",
    [scope.projectId, scope.targetRelative, scope.backupRef]);
  if (row === undefined) fail("NOT_FOUND");
  let content: string;
  try {
    content = readFileSync(resolveChecked(root, relativeSegments(scope.backupRef)), "utf8");
  } catch {
    fail("NOT_FOUND");
  }
  if (sha256Text(content) !== row.backup_sha256) fail("CONFLICT_VERSION");
  if (Buffer.byteLength(content, "utf8") > MAX_BYTES) fail("TOO_LARGE");
  return content;
}

/** 恢复调用沿用保存调用的依赖形状；root 为项目根。 */
export function restoreDocOperation(call: DocSaveCall): OperationResult<DocSaveData> {
  const { database, request, root, entry, subject, authorize, hooks } = call;
  const saved = readSavedResult<DocSaveData>(database, request);
  if (saved) return saved;
  const input = readDocRestoreInput(request.params);
  const projectId = readProjectId(request);
  const target = normalizeSavePath(input.path);
  const expected = readPinnedRevision(request);
  const version = planRestoreVersion(database, projectId, target, expected);
  const content = readBackup(root, database, { projectId, targetRelative: target, backupRef: input.backupRef });
  const plan: FileWritePlan = { projectId, kind: "docs.restore", root, targetRelative: target,
    backupDir: BACKUP_DIR, intent: "update", content, expectedSha256: input.baseSha256, version };
  const base = { database, request, plan, entry, subject, authorize };
  return hooks === undefined ? saveFile(base) : saveFile({ ...base, hooks });
}
