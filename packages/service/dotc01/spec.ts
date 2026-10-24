/**
 * @file spec.ts
 * @description `.c01` 三文件（project.json / roles.json / nodes.json）的读取与受控写入。
 *  校验规则来自 `packages/contracts/project/dotc01`；本文件只负责读盘、解析归类与原子写，
 *  路径固定为项目根内 `.c01`，不接受调用方指定文件名或越界路径。
 */
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureParents, relativeSegments, resolveChecked } from "../operations/safe-path.js";
import {
  DOT_C01_FILE_NAMES, DOT_C01_SPEC_VERSION, inspectDotC01,
  type DotC01FileInput, type DotC01Node, type DotC01Project, type DotC01Role, type DotC01Snapshot
} from "../../contracts/project/dotc01.js";

/** 读取结果别名；保留旧调用点的类型名。 */
export type { DotC01Snapshot } from "../../contracts/project/dotc01.js";

/** 一次写入结果；失败只给稳定分类，不回传文件内容。 */
export type WriteResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** 条目类型别名；保留旧调用点的类型名。 */
export type RoleEntry = DotC01Role;
export type NodeEntry = DotC01Node;
export type ProjectEntry = DotC01Project;

/** 三文件在项目根内的固定路径；name 只接受联合类型，防止路径注入。 */
function filePath(root: string, name: typeof DOT_C01_FILE_NAMES[number]): string {
  return join(root, ".c01", name);
}

/** 读取单个文件并归类：缺失、JSON 坏、已解析三种状态分开，不把坏文件当空数据。 */
function readInput(path: string): DotC01FileInput {
  if (!existsSync(path)) return { state: "missing" };
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return { state: "present", value };
  } catch {
    return { state: "invalid-json" };
  }
}

/** 读取并校验项目根下 `.c01` 三文件；问题按稳定编号逐条给出，旧格式只读不静默改写。 */
export function readDotC01(root: string): DotC01Snapshot {
  return inspectDotC01({
    project: readInput(filePath(root, "project.json")),
    roles: readInput(filePath(root, "roles.json")),
    nodes: readInput(filePath(root, "nodes.json"))
  });
}

/** 原子写 JSON：路径先经安全校验（祖先不得为链接），再写唯一临时文件并改名。 */
function writeJson(root: string, name: string, value: unknown): void {
  const segments = relativeSegments(join(".c01", name));
  const target = ensureParents(root, segments);
  const temporary = `${target}.tmp`;
  if (existsSync(temporary)) unlinkSync(temporary);
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  renameSync(temporary, resolveChecked(root, segments));
}
/** 统一写三文件之一；写入内容固定带 specVersion 2 与白名单字段。 */
function writeOne(root: string, name: typeof DOT_C01_FILE_NAMES[number], body: Record<string, unknown>): WriteResult {
  try {
    writeJson(root, name, { specVersion: DOT_C01_SPEC_VERSION, ...body });
    return { ok: true };
  } catch {
    return { ok: false, error: "WRITE_FAILED" };
  }
}

/** 写 project.json（specVersion 2）；只保留 projectId/name/createdAt。 */
export function writeProject(root: string, project: DotC01Project): WriteResult {
  const body = { projectId: project.projectId, name: project.name, createdAt: project.createdAt };
  return writeOne(root, "project.json", body);
}

/** 写 roles.json（specVersion 2）；model 为 null 时原样写 null，不补历史型号。 */
export function writeRoles(root: string, roles: readonly DotC01Role[]): WriteResult {
  return writeOne(root, "roles.json", { roles });
}

/** 写 nodes.json（specVersion 2）；ownerRoleId 为 null 时写 null，不默认归给当前角色。 */
export function writeNodes(root: string, nodes: readonly DotC01Node[]): WriteResult {
  return writeOne(root, "nodes.json", { nodes });
}

/** 写完整三文件；任职与节点引用先在内存校验，发现问题不写任何文件。 */
export function writeDotC01(root: string, value: {
  readonly project: DotC01Project; readonly roles: readonly DotC01Role[]; readonly nodes: readonly DotC01Node[];
}): WriteResult {
  const check = inspectDotC01({
    project: { state: "present", value: value.project },
    roles: { state: "present", value: { specVersion: 2, roles: value.roles } },
    nodes: { state: "present", value: { specVersion: 2, nodes: value.nodes } }
  });
  const blocking = check.issues.filter(/** 引用与重复问题都不允许写出。 */ (issue) =>
    issue.code === "UNKNOWN_OWNER" || issue.code === "DUPLICATE_ID" || issue.code === "INVALID_FIELD");
  if (blocking.length > 0) return { ok: false, error: "INVALID_SPEC" };
  const project = writeProject(root, value.project);
  if (!project.ok) return project;
  const roles = writeRoles(root, value.roles);
  if (!roles.ok) return roles;
  return writeNodes(root, value.nodes);
}
