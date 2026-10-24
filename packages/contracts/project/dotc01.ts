import { isRecord } from "../common/protocol.js";

/** `.c01` 三文件交换规范版本；写入一律为 2，旧版本只读检测后按显式迁移处理。 */
export const DOT_C01_SPEC_VERSION = 2;

/** 三文件名固定；不接受调用方改名或新增第四份。 */
export const DOT_C01_FILE_NAMES = ["project.json", "roles.json", "nodes.json"] as const;
export type DotC01FileName = typeof DOT_C01_FILE_NAMES[number];

/** 项目登记：只保留稳定标识、名称与创建时间，不复制目录、周期或旧身份。 */
export interface DotC01Project {
  readonly specVersion: number;
  readonly projectId: string;
  readonly name: string;
  readonly createdAt: string;
}

/** 任职登记：模型未知写 null，不沿用历史型号；结束时间 null 表示仍在职。 */
export interface DotC01Role {
  readonly id: string;
  readonly role: string;
  readonly agent: string;
  readonly model: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

/** 节点登记：status 只是来源声明，ownerRoleId 为 null 表示未归属，不得默认为当前角色。 */
export interface DotC01Node {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly ownerRoleId: string | null;
  readonly updatedAt: string;
}

/** 单文件读取状态；缺失、JSON 解析失败与已解析分开，避免把坏文件当成空数据。 */
export type DotC01FileState = "missing" | "invalid-json" | "present";

/** 一个文件的输入；value 只在 present 时有意义。 */
export interface DotC01FileInput {
  readonly state: DotC01FileState;
  readonly value?: unknown;
}

/** 三文件输入；由服务层读盘后传入，校验本身不读文件系统。 */
export interface DotC01Input {
  readonly project: DotC01FileInput;
  readonly roles: DotC01FileInput;
  readonly nodes: DotC01FileInput;
}

/** 稳定问题编号：迁移与页面按编号区分缺失、旧格式、未知版本与坏引用。 */
export type DotC01IssueCode = "MISSING_FILE" | "INVALID_JSON" | "INVALID_FIELD" | "LEGACY_SPEC_VERSION"
  | "UNKNOWN_SPEC_VERSION" | "SPEC_VERSION_MISMATCH" | "DUPLICATE_ID" | "UNKNOWN_OWNER";

/** 一条可读问题；file 指三文件之一，detail 不回传正文。 */
export interface DotC01Issue {
  readonly file: DotC01FileName;
  readonly code: DotC01IssueCode;
  readonly detail: string;
}

/** 读取结果：能显示的条目 + 问题 + 旧格式/未知版本标记（用于禁止静默改写）。 */
export interface DotC01Snapshot {
  readonly specVersion: number | null;
  readonly project: DotC01Project | null;
  readonly roles: readonly DotC01Role[];
  readonly nodes: readonly DotC01Node[];
  readonly issues: readonly DotC01Issue[];
  readonly legacy: boolean;
  readonly unknownVersion: boolean;
}

/** 单个文件的版本判定结果；missing 与 invalid-json 不参与版本比较。 */
interface VersionFact {
  readonly kind: "absent" | "legacy" | "current" | "unknown" | "invalid";
  readonly value: number | null;
}

/** 判断值是否为非空字符串；空串按缺失处理。 */
function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** 判断 ISO 时间字符串；只要求可解析，保留原文不改写。 */
function isIsoTime(value: unknown): value is string {
  return typeof value === "string" && value.length >= 10 && Number.isFinite(Date.parse(value));
}

/** 读取一个文件的 specVersion；缺字段视为旧格式，非 1/2 的整数视为未知版本。 */
function versionFact(input: DotC01FileInput): VersionFact {
  if (input.state !== "present") return { kind: "absent", value: null };
  if (!isRecord(input.value)) return { kind: "invalid", value: null };
  const raw = input.value.specVersion;
  if (raw === undefined || raw === null) return { kind: "legacy", value: 1 };
  if (!Number.isSafeInteger(raw)) return { kind: "invalid", value: null };
  if (raw === DOT_C01_SPEC_VERSION) return { kind: "current", value: raw };
  if (raw === 1) return { kind: "legacy", value: 1 };
  return { kind: "unknown", value: raw as number };
}

/** 读取项目标识：旧格式允许 id 别名；v2 必须显式 projectId。 */
function readProjectId(value: Record<string, unknown>, legacy: boolean): unknown {
  if (!legacy && !("projectId" in value)) return undefined;
  return legacy ? value.projectId ?? value.id : value.projectId;
}

/** 解析 project.json；旧格式允许 id 别名，但仍返回可显示的只读条目。 */
function parseProject(value: unknown, legacy: boolean): DotC01Project | null {
  if (!isRecord(value)) return null;
  const projectId = readProjectId(value, legacy);
  if (!isText(projectId) || !isText(value.name) || !isIsoTime(value.createdAt)) return null;
  return { specVersion: DOT_C01_SPEC_VERSION, projectId, name: value.name, createdAt: value.createdAt };
}

/** 读取模型值：旧格式缺省按 null；非法类型返回 undefined 由调用方判失败。 */
function readModel(value: unknown, legacy: boolean): string | null | undefined {
  if (value === undefined && legacy) return null;
  if (value === null || typeof value === "string") return value;
  return undefined;
}

/** 读取结束时间：缺省与 null 都表示仍在职，非法时间返回 undefined。 */
function readEndedAt(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return isIsoTime(value) ? value : undefined;
}

/** 解析单条任职；model 只接受字符串或 null，旧格式缺 model 按 null 读出。 */
function parseRole(value: unknown, legacy: boolean): DotC01Role | null {
  if (!isRecord(value)) return null;
  if (!legacy && !("model" in value && "endedAt" in value)) return null;
  const model = readModel(value.model, legacy);
  const endedAt = readEndedAt(value.endedAt);
  const baseOk = ["id", "role", "agent"].every(/** 逐字段要求非空文本。 */ (key) => isText(value[key]))
    && isIsoTime(value.startedAt);
  if (!baseOk || model === undefined || endedAt === undefined) return null;
  return { id: value.id as string, role: value.role as string, agent: value.agent as string, model,
    startedAt: value.startedAt as string, endedAt };
}
/** 读取归属：null 或非空文本合法；其他返回 undefined 由调用方判失败。 */
function readOwner(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return isText(value) ? value : undefined;
}

/** 解析单条节点；v2 必须显式给出 ownerRoleId（可为 null），旧格式才允许缺省。 */
function parseNode(value: unknown, legacy: boolean): DotC01Node | null {
  if (!isRecord(value)) return null;
  if (!legacy && !("ownerRoleId" in value)) return null;
  if (!["id", "name", "status"].every(/** 逐字段要求非空文本。 */ (key) => isText(value[key]))) return null;
  const owner = readOwner(value.ownerRoleId);
  if (owner === undefined) return null;
  if (!isIsoTime(value.updatedAt)) return null;
  return { id: value.id as string, name: value.name as string, status: value.status as string, ownerRoleId: owner,
    updatedAt: value.updatedAt as string };
}

/** 读取列表数组；不是数组返回 null，元素逐条交给解析函数，任一失败整文件记为不合规。 */
function parseList<T>(value: unknown, key: string, parse: (item: unknown) => T | null): readonly T[] | null {
  if (!isRecord(value)) return null;
  const list = value[key];
  if (!Array.isArray(list)) return null;
  const items: T[] = [];
  for (const item of list) {
    const parsed = parse(item);
    if (parsed === null) return null;
    items.push(parsed);
  }
  return items;
}

/** 检查编号重复；重复项逐条记问题，返回是否发现重复。 */
function checkDuplicates(ids: readonly string[], file: DotC01FileName, issues: DotC01Issue[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) issues.push({ file, code: "DUPLICATE_ID", detail: `编号重复：${id}` });
    seen.add(id);
  }
}

/** 检查节点归属是否指向已登记任职；无法核对（任职文件不可用）时不猜归属。 */
function checkOwners(nodes: readonly DotC01Node[], roles: readonly DotC01Role[], issues: DotC01Issue[]): void {
  const known = new Set(roles.map(/** 取任职编号。 */ (role) => role.id));
  for (const node of nodes) {
    if (node.ownerRoleId !== null && !known.has(node.ownerRoleId)) {
      issues.push({ file: "nodes.json", code: "UNKNOWN_OWNER", detail: `节点 ${node.id} 的任职 ${node.ownerRoleId} 未登记` });
    }
  }
}

/** 记录单文件状态问题；缺失与坏 JSON 分别给稳定编号，不把坏文件当空数据。 */
function recordState(input: DotC01FileInput, file: DotC01FileName, issues: DotC01Issue[]): void {
  if (input.state === "missing") issues.push({ file, code: "MISSING_FILE", detail: `${file} 不存在` });
  if (input.state === "invalid-json") issues.push({ file, code: "INVALID_JSON", detail: `${file} 不是合法 JSON` });
}

/** 记录版本问题；旧格式与未知版本给出不同编号，供迁移拒绝或演练。 */
function recordVersion(facts: Record<DotC01FileName, VersionFact>, issues: DotC01Issue[]): void {
  for (const file of DOT_C01_FILE_NAMES) {
    const fact = facts[file];
    if (fact.kind === "legacy") issues.push({ file, code: "LEGACY_SPEC_VERSION", detail: `${file} 未声明 specVersion:2` });
    if (fact.kind === "unknown") issues.push({ file, code: "UNKNOWN_SPEC_VERSION", detail: `${file} 的 specVersion 不受支持` });
    if (fact.kind === "invalid") issues.push({ file, code: "INVALID_FIELD", detail: `${file} 的 specVersion 不是整数` });
  }
  const values = DOT_C01_FILE_NAMES.map(/** 取该文件版本。 */ (file) => facts[file])
    .filter(/** 只比较已声明版本。 */ (fact) => fact.kind === "current" || fact.kind === "legacy" || fact.kind === "unknown")
    .map(/** 取版本值。 */ (fact) => fact.value);
  if (new Set(values).size > 1) issues.push({ file: "project.json", code: "SPEC_VERSION_MISMATCH", detail: "三文件 specVersion 不一致" });
}

/** 解析三文件的可显示条目；缺失文件返回空集合，坏文件返回 null 由调用方记问题。 */
interface ParsedEntries {
  readonly project: DotC01Project | null;
  readonly roles: readonly DotC01Role[] | null;
  readonly nodes: readonly DotC01Node[] | null;
}

/** 按文件状态解析条目；只在 present 时解析，缺失按空集合处理。 */
function parseEntries(input: DotC01Input): ParsedEntries {
  const projectLegacy = versionFact(input.project).kind === "legacy";
  const rolesLegacy = versionFact(input.roles).kind === "legacy";
  const nodesLegacy = versionFact(input.nodes).kind === "legacy";
  const project = input.project.state === "present" ? parseProject(input.project.value, projectLegacy) : null;
  const roles = input.roles.state === "present"
    ? parseList(input.roles.value, "roles", /** 逐条解析任职。 */ (item) => parseRole(item, rolesLegacy)) : [];
  const nodes = input.nodes.state === "present"
    ? parseList(input.nodes.value, "nodes", /** 逐条解析节点。 */ (item) => parseNode(item, nodesLegacy)) : [];
  return { project, roles, nodes };
}

/** 记录字段不合规；缺失文件已有 MISSING_FILE，不重复报 INVALID_FIELD。 */
function recordInvalid(input: DotC01Input, parsed: ParsedEntries, issues: DotC01Issue[]): void {
  if (input.project.state === "present" && parsed.project === null) {
    issues.push({ file: "project.json", code: "INVALID_FIELD", detail: "project.json 字段不合规" });
  }
  if (parsed.roles === null) issues.push({ file: "roles.json", code: "INVALID_FIELD", detail: "roles.json 字段不合规" });
  if (parsed.nodes === null) issues.push({ file: "nodes.json", code: "INVALID_FIELD", detail: "nodes.json 字段不合规" });
}

/** 检查编号重复与归属引用；任职文件不可用时跳过归属核对，不猜归属。 */
function recordReferences(parsed: ParsedEntries, issues: DotC01Issue[]): void {
  const roles = parsed.roles ?? [];
  const nodes = parsed.nodes ?? [];
  checkDuplicates(roles.map(/** 取任职编号。 */ (role) => role.id), "roles.json", issues);
  checkDuplicates(nodes.map(/** 取节点编号。 */ (node) => node.id), "nodes.json", issues);
  if (parsed.roles !== null) checkOwners(nodes, roles, issues);
}

/** 取存在文件的共同版本；三文件不一致时以第一条为准，问题已由 recordVersion 记下。 */
function readSpecVersion(input: DotC01Input, facts: Record<DotC01FileName, VersionFact>): number | null {
  const present = DOT_C01_FILE_NAMES.filter(/** 只统计存在的文件。 */ (file) => input[fileKey(file)].state === "present");
  const versions = present.map(/** 取存在文件的版本值。 */ (file) => facts[file].value)
    .filter(/** 去掉未取得值。 */ (value) => value !== null);
  return versions.length > 0 ? versions[0] ?? null : null;
}

/** 校验三文件并给出可显示条目与问题；不读盘、不写盘，旧格式只读不静默升级。 */
export function inspectDotC01(input: DotC01Input): DotC01Snapshot {
  const issues: DotC01Issue[] = [];
  const facts: Record<DotC01FileName, VersionFact> = {
    "project.json": versionFact(input.project), "roles.json": versionFact(input.roles), "nodes.json": versionFact(input.nodes)
  };
  recordState(input.project, "project.json", issues);
  recordState(input.roles, "roles.json", issues);
  recordState(input.nodes, "nodes.json", issues);
  recordVersion(facts, issues);
  const values = Object.values(facts);
  const legacy = values.some(/** 任一文件为旧格式即整体按旧格式只读。 */ (fact) => fact.kind === "legacy");
  const unknownVersion = values.some(/** 任一文件版本未知即禁止改写。 */ (fact) => fact.kind === "unknown" || fact.kind === "invalid");
  const parsed = parseEntries(input);
  recordInvalid(input, parsed, issues);
  recordReferences(parsed, issues);
  return { specVersion: readSpecVersion(input, facts), project: parsed.project, roles: parsed.roles ?? [],
    nodes: parsed.nodes ?? [], issues, legacy, unknownVersion };
}
/** 文件名到输入字段的映射，供版本统计复用。 */
function fileKey(file: DotC01FileName): "project" | "roles" | "nodes" {
  if (file === "project.json") return "project";
  if (file === "roles.json") return "roles";
  return "nodes";
}
