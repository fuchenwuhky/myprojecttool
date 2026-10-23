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

/** 校验 roles.json 的 roles 数组；任一条目不合法即返回 null。 */
function parseRoles(value: unknown): readonly RoleEntry[] | null {
  const list = (value as { roles?: unknown } | null)?.roles;
  if (!Array.isArray(list)) return null;
  const entries: RoleEntry[] = [];
  for (const item of list) {
    const row = item as Record<string, unknown> | null;
    if (row === null || typeof row !== "object") return null;
    if (typeof row.id !== "string" || typeof row.role !== "string") return null;
    if (typeof row.agent !== "string" || typeof row.model !== "string") return null;
    if (!isIsoTime(row.startedAt)) return null;
    const endedAt = row.endedAt === null || row.endedAt === undefined ? null : (row.endedAt as string);
    if (endedAt !== null && !isIsoTime(endedAt)) return null;
    entries.push({ id: row.id, role: row.role, agent: row.agent, model: row.model,
      startedAt: row.startedAt as string, endedAt });
  }
  return entries;
}

/** 校验 nodes.json 的 nodes 数组；任一条目不合法即返回 null。 */
function parseNodes(value: unknown): readonly NodeEntry[] | null {
  const list = (value as { nodes?: unknown } | null)?.nodes;
  if (!Array.isArray(list)) return null;
  const entries: NodeEntry[] = [];
  for (const item of list) {
    const row = item as Record<string, unknown> | null;
    if (row === null || typeof row !== "object") return null;
    if (typeof row.id !== "string" || typeof row.name !== "string" || typeof row.status !== "string") return null;
    const ownerRoleId = typeof row.ownerRoleId === "string" ? row.ownerRoleId : null;
    if (!isIsoTime(row.updatedAt)) return null;
    entries.push({ id: row.id, name: row.name, status: row.status, ownerRoleId, updatedAt: row.updatedAt as string });
  }
  return entries;
}

/** 读取并校验项目根下 `.c01` 三文件；问题逐条给出可读原因。 */
export function readDotC01(root: string): DotC01Snapshot {
  const issues: string[] = [];
  const projectRaw = safeRead(filePath(root, "project"), issues, "project.json");
  const rolesRaw = safeRead(filePath(root, "roles"), issues, "roles.json");
  const nodesRaw = safeRead(filePath(root, "nodes"), issues, "nodes.json");
  const project = projectRaw === undefined || projectRaw === null ? null : parseProject(projectRaw);
  if (projectRaw !== undefined && projectRaw !== null && project === null) issues.push("project.json 字段不合规");
  const roles = rolesRaw === undefined || rolesRaw === null ? [] : parseRoles(rolesRaw);
  if (rolesRaw !== undefined && rolesRaw !== null && roles === null) issues.push("roles.json 字段不合规");
  const nodes = nodesRaw === undefined || nodesRaw === null ? [] : parseNodes(nodesRaw);
  if (nodesRaw !== undefined && nodesRaw !== null && nodes === null) issues.push("nodes.json 字段不合规");
  return { project, roles: roles ?? [], nodes: nodes ?? [], issues };
}

/** 安全读取 JSON：缺失返回 undefined，解析失败记问题并返回 null。 */
function safeRead(path: string, issues: string[], label: string): unknown {
  try {
    return readJson(path);
  } catch {
    issues.push(`${label} 不是合法 JSON`);
    return null;
  }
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
