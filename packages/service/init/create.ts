/**
 * @file create.ts
 * @description 项目创建与初始化执行：预演哈希与磁盘状态重核后逐文件创建或跳过，冲突不覆盖；
 *  每次执行先落 `init_run` 账本，创建、跳过、冲突、失败都可追溯，`.c01` 身份文件存在即拒绝重建。
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail, type OperationResult } from "../../contracts/common/result.js";
import { optionalText, requireBoolean, requireText } from "../../contracts/common/validate.js";
import type { InitExecuteData, InitPreviewData, InitWarning } from "../../contracts/project/init.js";
import type { ServiceDatabase } from "../storage/database.js";
import { executeOperation, hashRequest, persistFailureResult, readSavedResult } from "../operations/result.js";
import { ensureParents, relativeSegments, resolveChecked } from "../operations/safe-path.js";
import { registerProject } from "../projects/register.js";
import { requireProject, requireProjectGrant } from "../permissions/scope.js";
import { buildInitPreview, buildTemplatePlan, checkWritablePath, decideAction,
  type PlannedFile } from "./preview.js";
import { finishRun, startRun, updateRunProgress } from "./runs.js";
import { readTemplateIds, readVariables } from "./templates.js";

/** 初始化目录必须来自已登记且未撤销的原生目录选择。 */
export function requireGrantedRoot(database: ServiceDatabase, rootDir: string): void {
  const row = database.get<{ id: string }>(
    "SELECT id FROM directory_grant WHERE revoked_at IS NULL AND lower(normalized_path) = lower(?)", [rootDir]);
  if (!row) fail("SCOPE_DENIED");
}

/** 预演哈希必须由调用方带回；缺失或格式不符都拒绝执行。 */
function readPreviewHash(params: Readonly<Record<string, unknown>>): string {
  const value = requireText(params.previewHash, 64);
  if (!/^[0-9a-f]{64}$/i.test(value)) fail("INVALID_INPUT");
  return value;
}

/** 预演时间必须原样带回，保证 `.c01` 与约定副本字节可复现。 */
function readPreparedAt(params: Readonly<Record<string, unknown>>): string {
  const value = requireText(params.preparedAt, 40);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) fail("INVALID_INPUT");
  return value;
}

/** 候选项目编号必须是 UUID，避免调用方注入任意标识。 */
function readProjectId(params: Readonly<Record<string, unknown>>): string {
  const value = requireText(params.projectId, 64);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) fail("INVALID_INPUT");
  return value;
}

/** 协作约定开关：缺省为是，显式布尔才接受，避免字符串 "false" 被当成真。 */
function readAgreement(params: Readonly<Record<string, unknown>>): boolean {
  return params.agreement === undefined || params.agreement === null ? true : requireBoolean(params.agreement);
}

/** 写入单个文件；同内容跳过、异内容冲突，真正新建才落盘。 */
function writeOneFile(root: string, file: PlannedFile): "created" | "skip" | "conflict" {
  checkWritablePath(file.path);
  ensureParents(root, relativeSegments(file.path));
  const decision = decideAction(root, file.path, file.sha256);
  if (decision.action !== "create") return decision.action;
  try {
    writeFileSync(resolveChecked(root, relativeSegments(file.path)), file.content, { encoding: "utf8", flag: "wx" });
    return "created";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return "conflict";
    fail("STORAGE_UNAVAILABLE");
  }
}

/** 逐文件执行并推进账本；失败留下失败路径与稳定编号。 */
function executeFiles(database: ServiceDatabase, runId: string, root: string,
  files: readonly PlannedFile[]): { created: string[]; skipped: string[]; conflicts: string[] } {
  const created: string[] = [];
  const skipped: string[] = [];
  const conflicts: string[] = [];
  for (const file of files) {
    let result: "created" | "skip" | "conflict";
    try {
      result = writeOneFile(root, file);
    } catch (error) {
      finishRun(database, runId, "failed", { failurePath: file.path, errorCode: "STORAGE_UNAVAILABLE" });
      throw error;
    }
    if (result === "created") created.push(file.path);
    else if (result === "skip") skipped.push(file.path);
    else conflicts.push(file.path);
    updateRunProgress(database, runId, { created, skipped, conflicts });
  }
  return { created, skipped, conflicts };
}

/** 执行已核对的预演：先落 running 账本，再写文件，最后在同一事务内完成登记与结果。 */
function executePlan(input: { readonly database: ServiceDatabase; readonly request: RequestEnvelope;
  readonly entry: string; readonly root: string; readonly projectId: string; readonly kind: string;
  readonly name: string; readonly files: readonly PlannedFile[]; readonly warnings: readonly InitWarning[];
  readonly previewHash: string }, action: (data: InitExecuteData) => { readonly objectId: string | null;
  readonly revision: number | null; readonly data: InitExecuteData }): OperationResult<InitExecuteData> {
  const { database, request, root, projectId, kind, name } = input;
  const runId = startRun(database, { projectId, rootPath: root, kind, name, paramsHash: hashRequest(request),
    previewHash: input.previewHash, warnings: input.warnings }, new Date().toISOString());
  let files: { created: string[]; skipped: string[]; conflicts: string[] };
  try {
    files = executeFiles(database, runId, root, input.files);
  } catch (error) {
    return persistFailureResult<InitExecuteData>(database, request, input.entry, error);
  }
  const data: InitExecuteData = { runId, projectId, kind, created: files.created, skipped: files.skipped,
    conflicts: files.conflicts, warnings: input.warnings, operationState: "succeeded" };
  const result = executeOperation(database, request, input.entry, /** 登记/账本与结果同事务。 */ () => {
    finishRun(database, runId, "succeeded", { resultJson: JSON.stringify(data) });
    return action(data);
  });
  if (!result.ok) finishRun(database, runId, "failed", { errorCode: result.error });
  return result;
}

/** 预演：新项目生成候选编号，已登记项目用库内名称与授权目录，不采用页面自报路径。 */
export function previewInit(database: ServiceDatabase, request: RequestEnvelope): InitPreviewData {
  const requestedId = optionalText(request.params.projectId, 64);
  if (requestedId !== null) {
    const project = requireProject(database, requestedId);
    const grant = requireProjectGrant(database, project);
    return buildInitPreview(database, { kind: "project-existing", rootDir: grant.normalized_path, projectId: project.id,
      name: project.name, templateIds: readTemplateIds(request.params.templateIds),
      variables: readVariables(request.params.variables), agreement: readAgreement(request.params),
      preparedAt: new Date().toISOString() }).preview;
  }
  const rootDir = optionalText(request.params.rootDir, 512);
  if (rootDir === null) fail("INVALID_INPUT");
  requireGrantedRoot(database, rootDir);
  return buildInitPreview(database, { kind: "project-init", rootDir, projectId: randomUUID(),
    name: requireText(request.params.name, 200), templateIds: readTemplateIds(request.params.templateIds),
    variables: readVariables(request.params.variables), agreement: readAgreement(request.params),
    preparedAt: new Date().toISOString() }).preview;
}

/** 创建并初始化：要求目录授权、预演哈希与候选编号一致；`.c01` 已存在即拒绝重建。 */
export function createAndInit(database: ServiceDatabase, dataDirectory: string, request: RequestEnvelope,
  entry: string): OperationResult<InitExecuteData> {
  const saved = readSavedResult<InitExecuteData>(database, request);
  if (saved !== null) return saved;
  const rootDir = optionalText(request.params.rootDir, 512);
  if (rootDir === null) fail("INVALID_INPUT");
  requireGrantedRoot(database, rootDir);
  if (existsSync(`${rootDir}/.c01`)) fail("CONFLICT_VERSION");
  const projectId = readProjectId(request.params);
  const name = requireText(request.params.name, 200);
  const preparedAt = readPreparedAt(request.params);
  const plan = buildInitPreview(database, { kind: "project-init", rootDir, projectId, name,
    templateIds: readTemplateIds(request.params.templateIds), variables: readVariables(request.params.variables),
    agreement: readAgreement(request.params), preparedAt });
  const previewHash = readPreviewHash(request.params);
  if (plan.preview.previewHash !== previewHash) fail("CONFLICT_VERSION");
  mkdirSync(rootDir, { recursive: true });
  return executePlan({ database, request, entry, root: rootDir, projectId, kind: "project-init", name,
    files: plan.files, warnings: plan.preview.warnings, previewHash },
    /** 文件写完后登记项目并返回执行结果。 */ (data) => {
    const registered = registerProject(database, dataDirectory,
      { ...request, params: { ...request.params, rootPath: rootDir } }, { entry, projectId });
    return { objectId: registered.project.id, revision: registered.project.revision ?? 1, data };
  });
}

/** 已有项目的初始化上下文：根、编号与名称都来自库内登记。 */
export interface ExistingInit {
  readonly root: string;
  readonly projectId: string;
  readonly name: string;
}

/** 补初始化：已有合法 `.c01` 不重建，只补缺失文件；冲突逐项报告，不覆盖。 */
export function initExisting(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  existing: ExistingInit): OperationResult<InitExecuteData> {
  const saved = readSavedResult<InitExecuteData>(database, request);
  if (saved !== null) return saved;
  const preparedAt = readPreparedAt(request.params);
  const plan = buildInitPreview(database, { kind: "project-existing", rootDir: existing.root,
    projectId: existing.projectId, name: existing.name,
    templateIds: readTemplateIds(request.params.templateIds), variables: readVariables(request.params.variables),
    agreement: readAgreement(request.params), preparedAt });
  const previewHash = readPreviewHash(request.params);
  if (plan.preview.previewHash !== previewHash) fail("CONFLICT_VERSION");
  return executePlan({ database, request, entry, root: existing.root, projectId: existing.projectId,
    kind: "project-existing", name: existing.name, files: plan.files, warnings: plan.preview.warnings, previewHash },
    /** 补初始化不新建项目，只返回执行结果。 */ (data) => ({ objectId: existing.projectId, revision: null, data }));
}

/** 模板应用上下文：项目根与编号由调用方从库内登记取得。 */
export interface TemplateApply {
  readonly root: string;
  readonly projectId: string;
}

/** 应用模板：按同一模板与变量重算预演后逐文件创建或跳过，不覆盖已有文件。 */
export function applyTemplate(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  target: TemplateApply): OperationResult<InitExecuteData> {
  const saved = readSavedResult<InitExecuteData>(database, request);
  if (saved !== null) return saved;
  const templateId = requireText(request.params.templateId, 40);
  const preparedAt = readPreparedAt(request.params);
  const plan = buildTemplatePlan(templateId, target.root, readVariables(request.params.variables), preparedAt);
  const previewHash = readPreviewHash(request.params);
  if (plan.previewHash !== previewHash) fail("CONFLICT_VERSION");
  return executePlan({ database, request, entry, root: target.root, projectId: target.projectId,
    kind: "templates.apply", name: `templates.apply:${templateId}`, files: plan.files, warnings: plan.warnings,
    previewHash },
    /** 模板应用不改项目登记，只返回执行结果。 */ (data) => ({ objectId: target.projectId, revision: null, data }));
}
