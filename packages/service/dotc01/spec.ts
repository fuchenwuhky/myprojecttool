/**
 * @file spec.ts
 * @description `.c01` 目录三文件（project.json / roles.json / nodes.json）的读取、字段校验与受控写入。
 *  只读写项目根内 `.c01`，不接受任意路径；字段白名单之外的内容不落盘。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** 规范版本；写入新文件时固定写入。 */
export const DOT_C01_VERSION = 1;

/** 三文件名固定，不接受调用方改名。 */
const fileNames = { project: "project.json", roles: "roles.json", nodes: "nodes.json" } as const;

/** 任职登记条目：谁、什么角色、哪个智能体与模型、起止时间。 */
export interface RoleEntry {
  readonly id: string;
  readonly role: string;
  readonly agent: string;
  readonly model: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

/** 节点登记条目：节点标识、名称、状态、归属任职与更新时间。 */
export interface NodeEntry {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly ownerRoleId: string | null;
  readonly updatedAt: string;
}

/** 项目登记条目。 */
export interface ProjectEntry {
  readonly specVersion: number;
  readonly projectId: string;
  readonly name: string;
  readonly createdAt: string;
}

/** 读取结果：三文件内容（缺失为 null）与逐文件问题。 */
export interface DotC01Snapshot {
  readonly project: ProjectEntry | null;
  readonly roles: readonly RoleEntry[];
  readonly nodes: readonly NodeEntry[];
  readonly issues: readonly string[];
}

/** 一次写入结果；失败只给稳定分类，不回传文件内容。 */
export type WriteResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** 判断给定项目根下的 `.c01` 路径；只允许写入 project/roles/nodes 三个文件。 */
function filePath(root: string, name: keyof typeof fileNames): string {
  return join(root, ".c01", fileNames[name]);
}

/** 读取 JSON 文件；不存在返回 undefined，解析失败抛错由调用方归类。 */
function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, "utf8"));
}

/** 校验 ISO 时间字符串；不合格返回 false。 */
function isIsoTime(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 10) return false;
  const time = Date.parse(value);
  return Number.isFinite(time);
}

/** 校验 project.json：必需字段与类型，多余字段忽略。 */
function parseProject(value: unknown): ProjectEntry | null {
  const item = value as Record<string, unknown> | null;
  if (item === null || typeof item !== "object") return null;
  if (typeof item.projectId !== "string" || item.projectId.length === 0) return null;
  if (typeof item.name !== "string" || item.name.length === 0) return null;
  if (!isIsoTime(item.createdAt)) return null;
  const specVersion = typeof item.specVersion === "number" ? item.specVersion : DOT_C01_VERSION;
  return { specVersion, projectId: item.projectId, name: item.name, createdAt: item.createdAt as string };
}

/** 校验单条任职记录；字段缺失或类型不符返回 null。 */
/** 判断值是否为普通对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 判断给定字段是否都是非空字符串。 */
function hasTextFields(row: Record<string, unknown>, fields: readonly string[]): boolean {
  return fields.every(/** 逐字段检查类型。 */ (field) => typeof row[field] === "string");
}

/** 把 ISO 时间字符串转成字符串或 null。 */
function isoOrNull(value: unknown): string | null {
  return isIsoTime(value) ? (value as string) : null;
}

/** 校验单条任职记录；字段缺失或类型不符返回 null。 */
function toRoleEntry(item: unknown): RoleEntry | null {
  if (!isRecord(item)) return null;
  if (!hasTextFields(item, ["id", "role", "agent", "model"])) return null;
  const startedAt = isoOrNull(item.startedAt);
  if (startedAt === null) return null;
  const rawEnd = item.endedAt;
  const endedAt = rawEnd === null || rawEnd === undefined ? null : isoOrNull(rawEnd);
  if (endedAt === null && rawEnd !== null && rawEnd !== undefined) return null;
  return { id: item.id as string, role: item.role as string, agent: item.agent as string,
    model: item.model as string, startedAt, endedAt };
}

/** 校验 roles.json 的 roles 数组；任一条目不合法即返回 null。 */
function parseRoles(value: unknown): readonly RoleEntry[] | null {
  const list = isRecord(value) ? value.roles : undefined;
  if (!Array.isArray(list)) return null;
  const entries: RoleEntry[] = [];
  for (const item of list) {
    const entry = toRoleEntry(item);
    if (entry === null) return null;
    entries.push(entry);
  }
  return entries;
}

/** 校验单条节点记录；字段缺失或类型不符返回 null。 */
function toNodeEntry(item: unknown): NodeEntry | null {
  if (!isRecord(item)) return null;
  if (!hasTextFields(item, ["id", "name", "status"])) return null;
  const updatedAt = isoOrNull(item.updatedAt);
  if (updatedAt === null) return null;
  const ownerRoleId = typeof item.ownerRoleId === "string" ? item.ownerRoleId : null;
  return { id: item.id as string, name: item.name as string, status: item.status as string, ownerRoleId, updatedAt };
}

/** 校验 nodes.json 的 nodes 数组；任一条目不合法即返回 null。 */
function parseNodes(value: unknown): readonly NodeEntry[] | null {
  const list = isRecord(value) ? value.nodes : undefined;
  if (!Array.isArray(list)) return null;
  const entries: NodeEntry[] = [];
  for (const item of list) {
    const entry = toNodeEntry(item);
    if (entry === null) return null;
    entries.push(entry);
  }
  return entries;
}


/** 读取单个文件；缺失返回 undefined，解析失败记问题并返回 null。 */
function readRaw(path: string, issues: string[], label: string): unknown {
  try {
    return readJson(path);
  } catch {
    issues.push(`${label} 不是合法 JSON`);
    return null;
  }
}

/** 解析已读取的内容；缺失不算问题，解析失败记一条问题。 */
function readParsed<T>(raw: unknown, parse: (value: unknown) => T | null, label: string, issues: string[]): T | null {
  if (raw === undefined || raw === null) return null;
  const parsed = parse(raw);
  if (parsed === null) issues.push(`${label} 字段不合规`);
  return parsed;
}

/** 读取并校验项目根下 .c01 三文件；问题逐条给出可读原因。 */
export function readDotC01(root: string): DotC01Snapshot {
  const issues: string[] = [];
  const project = readParsed(readRaw(filePath(root, "project"), issues, "project.json"), parseProject, "project.json", issues);
  const roles = readParsed(readRaw(filePath(root, "roles"), issues, "roles.json"), parseRoles, "roles.json", issues);
  const nodes = readParsed(readRaw(filePath(root, "nodes"), issues, "nodes.json"), parseNodes, "nodes.json", issues);
  return { project, roles: roles ?? [], nodes: nodes ?? [], issues };
}


/** 原子写 JSON：先写临时文件再改名，保持无半写文件。 */
function writeJson(path: string, value: unknown): void {
  const directory = dirname(path);
  if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
  if (existsSync(path) && statSync(path).isSymbolicLink()) throw new Error("UNSAFE_LINK");
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  renameSync(temporary, path);
}

/** 写 roles.json（白名单字段）；只允许在项目根内写。 */
export function writeRoles(root: string, roles: readonly RoleEntry[]): WriteResult {
  try {
    writeJson(filePath(root, "roles"), { roles });
    return { ok: true };
  } catch {
    return { ok: false, error: "WRITE_FAILED" };
  }
}

/** 写 nodes.json（白名单字段）；只允许在项目根内写。 */
export function writeNodes(root: string, nodes: readonly NodeEntry[]): WriteResult {
  try {
    writeJson(filePath(root, "nodes"), { nodes });
    return { ok: true };
  } catch {
    return { ok: false, error: "WRITE_FAILED" };
  }
}
