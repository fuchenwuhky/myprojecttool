/**
 * @file preview.ts
 * @description 初始化预演：只读计算将创建、跳过与冲突的文件，给出固定来源与变量清单，
 *  预演哈希覆盖输入与写入内容的哈希；执行时用同一输入重算，输入或磁盘状态一变即失效。
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import type { InitFileAction, InitFileItem, InitPreviewData, InitWarning } from "../../contracts/project/init.js";
import { fail } from "../../contracts/common/result.js";
import { DOT_C01_SPEC_VERSION } from "../../contracts/project/dotc01.js";
import { readDotC01 } from "../dotc01/spec.js";
import type { ServiceDatabase } from "../storage/database.js";
import { latestRunForRoot } from "./runs.js";
import { renderTemplates, requireTemplate, resolveVariables, type RenderedTemplateFile,
  type TemplateDefinition } from "./templates.js";
import { relativeSegments } from "../operations/safe-path.js";

/** 预演输入；preparedAt 由服务端给出，执行时必须原样带回。 */
export interface InitPreviewInput {
  readonly kind: "project-init" | "project-existing";
  readonly rootDir: string;
  readonly projectId: string | null;
  readonly name: string;
  readonly templateIds: readonly string[];
  readonly variables: Readonly<Record<string, string>>;
  readonly agreement: boolean;
  readonly preparedAt: string;
}

/** 计划中的一份文件；action 为 create/skip/conflict，冲突不覆盖。 */
export interface PlannedFile {
  readonly path: string;
  readonly content: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly action: InitFileAction;
  readonly reason: string | null;
}

/** 完整预演计划；执行与预演共用同一构建函数，保证四步一致。 */
export interface InitPlan {
  readonly preview: InitPreviewData;
  readonly files: readonly PlannedFile[];
}

/** 读文件并算哈希；失败返回 null，按冲突处理而不是覆盖。 */
function shaOf(path: string): string | null {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

/** 目标是否位于链接祖先之后；预演只读，不创建任何目录。 */
function targetIsLinked(root: string, path: string): boolean {
  let current = root;
  const segments = path.split("/");
  for (let index = 0; index < segments.length; index += 1) {
    current = join(current, segments[index] as string);
    try {
      if (lstatSync(current).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** 按磁盘实况决定动作；同内容跳过、异内容冲突，链接一律冲突。 */
export function decideAction(root: string, path: string, sha256: string): { action: InitFileAction; reason: string | null } {
  const target = join(root, path);
  if (!existsSync(target)) return { action: "create", reason: null };
  if (targetIsLinked(root, path)) return { action: "conflict", reason: "LINKED_TARGET" };
  const actual = shaOf(target);
  if (actual === null) return { action: "conflict", reason: "UNREADABLE_TARGET" };
  return actual === sha256 ? { action: "skip", reason: "IDENTICAL_EXISTS" } : { action: "conflict", reason: "EXISTS_DIFFERENT" };
}

/** 把渲染文件转成计划项，动作按当前磁盘判定。 */
function planFiles(root: string, files: readonly RenderedTemplateFile[]): PlannedFile[] {
  return files.map(/** 逐份判定。 */ (file) => {
    const decision = decideAction(root, file.path, file.sha256);
    return { ...file, action: decision.action, reason: decision.reason };
  });
}

/** `.c01` 三文件的确定性内容；hash 与写入字节一致。 */
function dotC01Files(projectId: string, name: string, createdAt: string): readonly RenderedTemplateFile[] {
  const bodies = [
    { path: ".c01/project.json", value: { specVersion: DOT_C01_SPEC_VERSION, projectId, name, createdAt } },
    { path: ".c01/roles.json", value: { specVersion: DOT_C01_SPEC_VERSION, roles: [] } },
    { path: ".c01/nodes.json", value: { specVersion: DOT_C01_SPEC_VERSION, nodes: [] } }
  ];
  return bodies.map(/** 生成与写盘相同格式的 JSON。 */ (body) => {
    const content = `${JSON.stringify(body.value, null, 2)}\n`;
    return { path: body.path, content, bytes: Buffer.byteLength(content, "utf8"),
      sha256: createHash("sha256").update(content, "utf8").digest("hex") };
  });
}

/** README 内容固定，引用项目名与三类目录。 */
function readmeFile(name: string): RenderedTemplateFile {
  const content = `# ${name}\n\n- 协作约定：docs/collaboration/\n- 模板：templates/\n- 项目定义：.c01/\n`;
  return { path: "README.md", content, bytes: Buffer.byteLength(content, "utf8"),
    sha256: createHash("sha256").update(content, "utf8").digest("hex") };
}

/** 协作约定副本：只认显式 `C02_GOV_FILE`，不按开发机文件名猜最新版。 */
export function agreementFile(preparedAt: string): { file: RenderedTemplateFile | null; warning: InitWarning | null } {
  const source = process.env.C02_GOV_FILE;
  if (source === undefined || source.length === 0) {
    return { file: null, warning: { code: "AGREEMENT_SOURCE_NOT_CONFIGURED",
      detail: "未设置 C02_GOV_FILE，本次不复制协作约定副本。" } };
  }
  let body: string;
  try {
    body = readFileSync(source, "utf8");
  } catch {
    return { file: null, warning: { code: "AGREEMENT_SOURCE_UNREADABLE", detail: "C02_GOV_FILE 指向的文件不可读。" } };
  }
  const name = basename(source);
  if (!/^GOV-[A-Za-z0-9._-]+\.md$/.test(name)) {
    return { file: null, warning: { code: "AGREEMENT_SOURCE_INVALID", detail: "C02_GOV_FILE 文件名不是约定的 GOV-*.md。" } };
  }
  const content = `<!-- source: ${name}; syncedAt: ${preparedAt} -->\n${body}`;
  return { file: { path: `docs/collaboration/${name}`, content, bytes: Buffer.byteLength(content, "utf8"),
    sha256: createHash("sha256").update(content, "utf8").digest("hex") }, warning: null };
}

/** 计划哈希：覆盖输入与文件 hash/动作，不含 preparedAt 与查询时间。 */
function previewHashOf(input: InitPreviewInput, files: readonly PlannedFile[]): string {
  const payload = JSON.stringify({ kind: input.kind, projectId: input.projectId, rootPath: input.rootDir,
    name: input.name, agreement: input.agreement,
    files: files.map(/** 只取稳定字段。 */ (file) => ({ path: file.path, sha256: file.sha256, action: file.action })) });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/** `.c01` 定义文件：新项目直接写；已有项目只在缺 `.c01` 时补，存在则先核合法性后不重复写。 */
function c01Part(input: InitPreviewInput): readonly PlannedFile[] {
  const exists = existsSync(join(input.rootDir, ".c01"));
  if (input.kind === "project-init" && exists) fail("CONFLICT_VERSION");
  if (input.kind === "project-init" || !exists) {
    return planFiles(input.rootDir, dotC01Files(input.projectId ?? "", input.name, input.preparedAt));
  }
  const snapshot = readDotC01(input.rootDir);
  if (snapshot.issues.length > 0 || snapshot.legacy || snapshot.unknownVersion) fail("CONFLICT_VERSION");
  return [];
}

/** 协作约定副本：未启用或来源不可用时只记警告，不阻断其余文件。 */
function agreementPart(input: InitPreviewInput): { files: readonly PlannedFile[]; warnings: readonly InitWarning[] } {
  if (!input.agreement) return { files: [], warnings: [] };
  const agreement = agreementFile(input.preparedAt);
  const warnings = agreement.warning === null ? [] : [agreement.warning];
  const files = agreement.file === null ? [] : planFiles(input.rootDir, [agreement.file]);
  return { files, warnings };
}

/** 构建预演：`project-init` 要求 `.c01` 不存在；`project-existing` 已有合法 `.c01` 时不重复写。 */
export function buildInitPreview(database: ServiceDatabase, input: InitPreviewInput): InitPlan {
  const definitions = input.templateIds.map(/** 逐项取固定定义。 */ (id) => requireTemplate(id));
  const agreement = agreementPart(input);
  const files = [...c01Part(input), ...planFiles(input.rootDir, [readmeFile(input.name)]),
    ...agreement.files, ...planFiles(input.rootDir, renderTemplates(definitions, input.variables))];
  const preview = composePreview(database, input, definitions, { files, warnings: agreement.warnings });
  return { preview, files };
}

/** 组装对外预演数据；总数只统计本计划内的文件。 */
function composePreview(database: ServiceDatabase, input: InitPreviewInput, definitions: readonly TemplateDefinition[],
  plan: { readonly files: readonly PlannedFile[]; readonly warnings: readonly InitWarning[] }): InitPreviewData {
  const { files, warnings } = plan;
  const totals = { files: files.length, bytes: files.reduce(/** 累计写入字节。 */ (sum, file) => sum + file.bytes, 0),
    create: files.filter(/** 将新建。 */ (file) => file.action === "create").length,
    skip: files.filter(/** 已存在且相同。 */ (file) => file.action === "skip").length,
    conflict: files.filter(/** 已存在且不同。 */ (file) => file.action === "conflict").length };
  const versions: Record<string, string> = {};
  for (const definition of definitions) versions[definition.id] = definition.version;
  const lastRun = latestRunForRoot(database, input.rootDir);
  return { kind: input.kind, projectId: input.projectId ?? "", projectName: input.name, rootPath: input.rootDir,
    preparedAt: input.preparedAt, templateIds: definitions.map(/** 取编号。 */ (definition) => definition.id),
    templateVersions: versions, variableNames: [...resolveVariables(definitions, input.variables).keys()],
    agreement: input.agreement, files: files.map(/** 对外只给路径、大小、hash 与动作。 */ (file) => ({
      path: file.path, bytes: file.bytes, sha256: file.sha256, action: file.action, reason: file.reason })),
    warnings, totals, previewHash: previewHashOf(input, files), lastRun };
}

/** 模板应用计划；files 带内容用于写入，previewHash 只覆盖路径、hash 与动作。 */
export interface TemplatePlan {
  readonly templateId: string;
  readonly version: string;
  readonly preparedAt: string;
  readonly files: readonly PlannedFile[];
  readonly warnings: readonly InitWarning[];
  readonly previewHash: string;
}

/** 模板应用预演：只算模板文件，不写 README、`.c01` 或协作约定副本。 */
export function buildTemplatePlan(templateId: string, rootDir: string, variables: Readonly<Record<string, string>>,
  preparedAt: string): TemplatePlan {
  const definition = requireTemplate(templateId);
  const planned = planFiles(rootDir, renderTemplates([definition], variables));
  const payload = JSON.stringify({ templateId, files: planned.map(/** 只取稳定字段。 */ (file) =>
    ({ path: file.path, sha256: file.sha256, action: file.action })) });
  return { templateId, version: definition.version, preparedAt, files: planned, warnings: [],
    previewHash: createHash("sha256").update(payload, "utf8").digest("hex") };
}

/** 对外模板预演：只给文件清单与哈希，不回传模板正文。 */
export function buildTemplatePreview(templateId: string, rootDir: string,
  variables: Readonly<Record<string, string>>, preparedAt: string): { readonly templateId: string;
  readonly version: string; readonly preparedAt: string; readonly files: readonly InitFileItem[];
  readonly warnings: readonly InitWarning[]; readonly previewHash: string } {
  const plan = buildTemplatePlan(templateId, rootDir, variables, preparedAt);
  return { templateId: plan.templateId, version: plan.version, preparedAt: plan.preparedAt,
    files: plan.files.map(/** 对外清单。 */ (file) => ({ path: file.path, bytes: file.bytes, sha256: file.sha256,
      action: file.action, reason: file.reason })), warnings: plan.warnings, previewHash: plan.previewHash };
}

/** 校验相对路径用于安全写；只接受项目内普通段。 */
export function checkWritablePath(path: string): readonly string[] {
  return relativeSegments(path);
}

/** 预演路径必须仍在项目根内；返回相对路径用于展示。 */
export function relativeToRoot(root: string, path: string): string {
  return relative(root, path).replace(/\\/g, "/");
}
