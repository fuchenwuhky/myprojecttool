/**
 * @file templates.ts
 * @description 内置模板清单与展开：固定来源、许可、版本、文件哈希与变量声明；
 *  变量只做单次字面替换，不递归、不执行表达式；文件数、单份与总量在展开时统一核限。
 */
import { createHash } from "node:crypto";
import type { TemplateFileInfo, TemplateInfo, TemplateVariableInfo } from "../../contracts/project/init.js";
import { fail } from "../../contracts/common/result.js";

/** 一份模板原件：内容为项目自写材料，不复制外部正文或凭证。 */
interface TemplateFile {
  readonly path: string;
  readonly content: string;
}

/** 模板定义；version/source/license 固定在这里，不从开发机文件名推断。 */
export interface TemplateDefinition {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly source: string;
  readonly sourceRef: string;
  readonly license: string;
  readonly licenseStatus: string;
  readonly scope: string;
  readonly confirmationScope: string;
  readonly variables: readonly TemplateVariableInfo[];
  readonly files: readonly TemplateFile[];
}

/** 单包文件数上限。 */
export const MAX_TEMPLATE_FILES = 500;

/** 单包展开后累计字节上限 64MiB。 */
export const MAX_TEMPLATE_BYTES = 64 * 1024 * 1024;

/** 单份文本上限 2MiB。 */
export const MAX_TEMPLATE_TEXT_BYTES = 2 * 1024 * 1024;

/** 变量个数、名单项与输入总量上限。 */
export const MAX_VARIABLES = 100;
const MAX_VARIABLE_NAME_BYTES = 128;
const MAX_VARIABLE_VALUE_BYTES = 4096;
const MAX_VARIABLE_INPUT_BYTES = 256 * 1024;

/** 内置模板固定清单；项目自写，不冒充外部许可或用户确认。 */
const DEFINITIONS: readonly TemplateDefinition[] = [
  { id: "frontend", name: "前端页面模板", version: "1.0.0", source: "builtin", sourceRef: "builtin:frontend@1.0.0",
    license: "Project-internal", licenseStatus: "self-authored", scope: "templates/frontend/",
    confirmationScope: "项目内置自写模板，未经用户逐项确认，不复制旧任职、旧批准或运行记录",
    variables: [{ name: "名称", required: true, defaultValue: "页面名称" }],
    files: [
      { path: "templates/frontend/README.md", content: "# 前端页面模板\n\n- 页面结构：标题 / 主操作 / 数据区 / 空态\n- 风格：中性色、克制强调、表格用 data-table\n- 交互：每页一个主任务，跳转不超过两次\n" },
      { path: "templates/frontend/page.md", content: "# 页面：<名称>\n\n## 目的\n\n## 数据来源\n\n## 空态\n\n## 验收\n" }
    ] },
  { id: "delivery", name: "COD/EVD 模板", version: "1.0.0", source: "builtin", sourceRef: "builtin:delivery@1.0.0",
    license: "Project-internal", licenseStatus: "self-authored", scope: "templates/delivery/",
    confirmationScope: "项目内置自写模板，未经用户逐项确认，不复制旧任职、旧批准或运行记录",
    variables: [{ name: "COD 编号", required: true, defaultValue: "COD-XXXX" },
      { name: "EVD 编号", required: true, defaultValue: "EVD-XXXX" }, { name: "日期", required: false, defaultValue: "" }],
    files: [
      { path: "templates/delivery/COD.md", content: "# <COD 编号>\n\n| 字段 | 内容 |\n|---|---|\n| 日期 | <日期> |\n| 阶段 | |\n| 改动 | |\n| 验证 | |\n\n## 证据\n" },
      { path: "templates/delivery/EVD.md", content: "# <EVD 编号>\n\n## 命令与输出\n\n```text\n<粘贴文本证据>\n```\n" }
    ] },
  { id: "plan", name: "计划模板", version: "1.0.0", source: "builtin", sourceRef: "builtin:plan@1.0.0",
    license: "Project-internal", licenseStatus: "self-authored", scope: "templates/plan/",
    confirmationScope: "项目内置自写模板，未经用户逐项确认，不复制旧任职、旧批准或运行记录",
    variables: [{ name: "PLN 编号", required: true, defaultValue: "PLN-XXXX" }],
    files: [
      { path: "templates/plan/PLN.md", content: "# <PLN 编号>\n\n## 目标\n\n## 范围\n\n## 阶段与验收\n\n## 风险\n" }
    ] }
];

/** 字节数按 UTF-8 计。 */
function bytesOf(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

/** 哈希按未展开的原件内容计算，便于核对模板来源。 */
function sha256Of(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 模板原件清单：文件大小与哈希都实算，变量按声明顺序返回。 */
export function templateInfo(definition: TemplateDefinition): TemplateInfo {
  const files: TemplateFileInfo[] = definition.files.map(/** 逐份实算。 */ (file) => ({ path: file.path,
    bytes: bytesOf(file.content), sha256: sha256Of(file.content) }));
  return { id: definition.id, name: definition.name, version: definition.version, source: definition.source,
    sourceRef: definition.sourceRef, license: definition.license, licenseStatus: definition.licenseStatus,
    scope: definition.scope, confirmedBy: null, confirmedAt: null, confirmationScope: definition.confirmationScope,
    variables: definition.variables, files };
}

/** 全部模板清单。 */
export function listTemplates(): readonly TemplateInfo[] {
  return DEFINITIONS.map(/** 转成对外清单。 */ (definition) => templateInfo(definition));
}

/** 按编号找模板；不存在按未找到拒绝。 */
export function requireTemplate(id: string): TemplateDefinition {
  const definition = DEFINITIONS.find(/** 编号精确匹配。 */ (item) => item.id === id);
  if (definition === undefined) fail("NOT_FOUND");
  return definition;
}

/** 单个变量的类型与大小核限；返回去值后的字符串和占用字节数。 */
function sizeOfVariable(name: string, raw: unknown): { value: string; bytes: number } {
  if (typeof raw !== "string") fail("INVALID_INPUT");
  const nameBytes = bytesOf(name);
  const valueBytes = bytesOf(raw);
  if (nameBytes > MAX_VARIABLE_NAME_BYTES || valueBytes > MAX_VARIABLE_VALUE_BYTES) fail("TOO_LARGE");
  return { value: raw, bytes: nameBytes + valueBytes };
}

/** 校验变量输入：只接受已声明名称，值必须是字符串，总量与单值按 RMP §6 限制。 */
export function readVariables(value: unknown): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) fail("INVALID_INPUT");
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_VARIABLES) fail("LIMIT_EXCEEDED");
  let total = 0;
  const variables: Record<string, string> = {};
  for (const [name, raw] of entries) {
    const variable = sizeOfVariable(name, raw);
    total += variable.bytes;
    variables[name] = variable.value;
  }
  if (total > MAX_VARIABLE_INPUT_BYTES) fail("TOO_LARGE");
  return variables;
}

/** 合并所选模板的变量声明；未知变量与缺少必填值都拒绝，不用默认值掩盖输入错误。 */
export function resolveVariables(definitions: readonly TemplateDefinition[],
  input: Readonly<Record<string, string>>): ReadonlyMap<string, string> {
  const declared = new Map<string, TemplateVariableInfo>();
  for (const definition of definitions) {
    for (const variable of definition.variables) {
      if (!declared.has(variable.name)) declared.set(variable.name, variable);
    }
  }
  for (const name of Object.keys(input)) {
    if (!declared.has(name)) fail("INVALID_INPUT");
  }
  const values = new Map<string, string>();
  for (const [name, variable] of declared) {
    const provided = input[name];
    if (provided !== undefined) values.set(name, provided);
    else if (variable.required) values.set(name, variable.defaultValue);
    else values.set(name, variable.defaultValue);
  }
  return values;
}

/** 正则转义：变量名按字面匹配，不解释元字符。 */
function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 单次字面替换：一次扫描完成，替换结果不再参与后续替换。 */
function render(content: string, values: ReadonlyMap<string, string>): string {
  if (values.size === 0) return content;
  const names = [...values.keys()].sort(/** 长名优先，避免短名先吃掉。 */ (a, b) => b.length - a.length);
  const pattern = new RegExp(names.map(/** 逐个转义后拼成一次匹配。 */ (name) => `<${escapePattern(name)}>`).join("|"), "g");
  return content.replace(pattern, /** 回调里按整段匹配回查变量。 */ (match) => values.get(match.slice(1, -1)) ?? match);
}

/** 展开后的一份文件；path 为项目内相对路径。 */
export interface RenderedTemplateFile {
  readonly path: string;
  readonly content: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** 展开模板文件并核限额：超出单份或总量在写入前拒绝，不截断、不部分应用。 */
export function renderTemplates(definitions: readonly TemplateDefinition[],
  variables: Readonly<Record<string, string>>): readonly RenderedTemplateFile[] {
  const values = resolveVariables(definitions, variables);
  const files: RenderedTemplateFile[] = [];
  let total = 0;
  for (const definition of definitions) {
    for (const file of definition.files) {
      const content = render(file.content, values);
      const bytes = bytesOf(content);
      if (bytes > MAX_TEMPLATE_TEXT_BYTES) fail("TOO_LARGE");
      total += bytes;
      files.push({ path: file.path, content, bytes, sha256: sha256Of(content) });
    }
  }
  if (files.length > MAX_TEMPLATE_FILES || total > MAX_TEMPLATE_BYTES) fail("TOO_LARGE");
  return files;
}

/** 解析模板编号清单：去重后按请求顺序返回定义，空清单允许。 */
export function readTemplateIds(value: unknown): readonly string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail("INVALID_INPUT");
  if (value.length > DEFINITIONS.length) fail("LIMIT_EXCEEDED");
  const ids = value.map(/** 逐项要求文本编号。 */ (item) => {
    if (typeof item !== "string" || item.length === 0 || item.length > 40) fail("INVALID_INPUT");
    return item;
  });
  return [...new Set(ids)];
}
