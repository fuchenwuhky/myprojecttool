/**
 * @file save.ts
 * @description 保存仓库内文本文档：只接受项目根内 `docs/` 与 `templates/` 的相对路径，
 *  校验类型、规模、目标/父目录链接与内容基线后，交给持久文件阶段写入；
 *  `update` 必带当前内容 hash 作基线，`newDraft` 只写新路径、不覆盖已有文件；不自动提交 Git。
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail, type OperationResult } from "../../contracts/common/result.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { FileWriteData, FileWriteHooks, FileWritePlan } from "../operations/file-operation.js";
import { sha256Text, saveFile } from "../operations/file-operation.js";
import { readSavedResult } from "../operations/result.js";

/** 允许编辑的扩展名；其他类型明确不支持，不做隐式转换。 */
const ALLOWED = /\.(md|json|txt|log)$/i;

/** 允许写入的目录前缀（相对项目根）。 */
const ALLOWED_DIRS = ["docs/", "templates/"];

/** 文本内容上限 2MiB；超限明确拒绝，不截断保存。 */
const MAX_BYTES = 2 * 1024 * 1024;

/** 唯一备份目录；放在项目根 `.c02` 下，不混入文档索引。 */
const BACKUP_DIR = ".c02/file-backup";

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

/** 规范化相对路径：拒绝绝对路径、盘符、空段与 `..`，只允许受支持目录与文本类型。 */
function normalizePath(value: string): string {
  const normalized = value.replace(/\\/g, "/");
  if (isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) fail("INVALID_INPUT");
  const segments = normalized.split("/");
  if (segments.some(/** 拒绝空段与上级跳转。 */ (segment) => segment === "" || segment === "." || segment === "..")) fail("INVALID_INPUT");
  if (normalized.startsWith(".c02/") || normalized === ".c02") fail("SCOPE_DENIED");
  if (!ALLOWED.test(normalized)) fail("UNSUPPORTED_TYPE");
  if (!ALLOWED_DIRS.some(/** 只允许 docs 与 templates。 */ (dir) => normalized.startsWith(dir))) fail("SCOPE_DENIED");
  return normalized;
}

/** 从目标父目录向上找到最近的已存在目录；任一已存在段落是链接即拒绝。 */
function nearestExistingParent(root: string, target: string): string {
  let current = dirname(target);
  while (!existsSync(current)) {
    const next = dirname(current);
    if (next === current) fail("SCOPE_DENIED");
    current = next;
  }
  return current;
}

/** 核对真实根与目标父目录边界；不接受字符串前缀或未经核准的链接。 */
function checkBoundary(root: string, target: string): void {
  const realRoot = realpathSync(root);
  const existing = nearestExistingParent(root, target);
  if (lstatSync(existing).isSymbolicLink()) fail("SCOPE_DENIED");
  const realExisting = realpathSync(existing);
  const rel = relative(realRoot, realExisting);
  if (rel.startsWith("..") || isAbsolute(rel)) fail("SCOPE_DENIED");
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) fail("SCOPE_DENIED");
}

/** 读取当前文本内容；不存在返回 null，存在但不可读按保存不可用处理。 */
function readCurrent(target: string): string | null {
  if (!existsSync(target)) return null;
  try {
    return readFileSync(target, "utf8");
  } catch {
    fail("STORAGE_UNAVAILABLE");
  }
}

/** 校验内容类型与规模；超限明确拒绝，不截断保存。 */
function checkContent(value: unknown): string {
  if (typeof value !== "string") fail("INVALID_INPUT");
  if (Buffer.byteLength(value, "utf8") > MAX_BYTES) fail("TOO_LARGE");
  return value;
}

/** 按意图选择目标相对路径；新稿必须给 newPath，更新沿用原路径。 */
function targetRelativeOf(input: DocSaveInput): string {
  if (input.intent === "newDraft" && (input.newPath === null || input.newPath.length === 0)) fail("INVALID_INPUT");
  return input.intent === "newDraft" ? normalizePath(input.newPath ?? "") : normalizePath(input.path);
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

/** 校验输入并生成写入计划；先完成全部校验再建必要目录，不改目标文件。 */
export function planDocSave(root: string, input: DocSaveInput): FileWritePlan {
  const content = checkContent(input.content);
  const targetRelative = targetRelativeOf(input);
  const target = join(root, targetRelative);
  checkBoundary(root, target);
  requireBaseline(input, readCurrent(target));
  mkdirSync(dirname(target), { recursive: true });
  checkBoundary(root, target);
  return { projectId: "", kind: "docs.save", root, targetRelative, backupDir: BACKUP_DIR,
    intent: input.intent, content, expectedSha256: input.baseSha256 };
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

/** 一次保存调用：依赖、请求、项目根、可信入口与可选故障注入点。 */
export interface DocSaveCall {
  readonly database: ServiceDatabase;
  readonly request: RequestEnvelope;
  readonly root: string;
  readonly entry: string;
  readonly hooks?: FileWriteHooks;
}

/** 保存文档：同一请求重放返回原结果；磁盘与记录不一致时不返回成功。 */
export function saveDocOperation(call: DocSaveCall): OperationResult<DocSaveData> {
  const { database, request, root, entry, hooks } = call;
  const saved = readSavedResult<DocSaveData>(database, request);
  if (saved) return saved;
  const plan = { ...planDocSave(root, readDocSaveInput(request.params)), projectId: readProjectId(request) };
  return hooks === undefined ? saveFile({ database, request, plan, entry })
    : saveFile({ database, request, plan, entry, hooks });
}

/** 读取请求里的项目编号；范围由调用方在取根之前核对。 */
function readProjectId(request: RequestEnvelope): string {
  const value = request.params.projectId;
  return typeof value === "string" ? value : "";
}