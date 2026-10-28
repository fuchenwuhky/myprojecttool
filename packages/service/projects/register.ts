/**
 * @file register.ts
 * @description 多项目登记与当前项目切换：项目根落 directory_grant，项目/周期落库，
 *  当前项目写数据目录指针；所有写操作记审计，失败给稳定编号。
 */
import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireText } from "../../contracts/common/validate.js";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { recordChange } from "../audit/audit.js";
import type { ServiceDatabase } from "../storage/database.js";
import { registerDirectoryGrant, toProject } from "./project.js";
import type { CycleRow, ProjectRow } from "../permissions/rows.js";
import type { Project } from "../../contracts/project/project.js";
import { currentProjectFile, pickCurrentProject, readCurrentProjectId, writeCurrentProjectId } from "./current.js";

/** 项目根目录的现场状态：可供页面说明“为什么打不开”，不改变任何登记数据。 */
export interface DirectoryState {
  readonly available: boolean;
  readonly checkedPath: string;
  readonly reason: string | null;
}

/** 项目列表项：项目基本信息 + 是否当前项目 + 根目录现场状态。 */
export interface ProjectListItem {
  readonly id: string;
  readonly name: string;
  readonly rootPath: string;
  readonly createdAt: string;
  readonly isCurrent: boolean;
  readonly directory: DirectoryState;
}

/** 项目登记结果。 */
export interface RegisterResult {
  readonly project: Project;
  readonly isCurrent: boolean;
}

/** 读取项目根：从目录授权表取规范化路径。 */
function rootOf(database: ServiceDatabase, grantId: string | null): string {
  if (grantId === null) return "";
  const row = database.get<{ normalized_path: string }>(
    "SELECT normalized_path FROM directory_grant WHERE id = ?", [grantId]);
  return row?.normalized_path ?? "";
}

/** 现场检查项目根目录是否仍可用；只读文件系统，不建目录也不写盘。
 *  未登记根路径、路径不存在、路径不是目录分别给不同原因，供页面按原文展示。 */
export function inspectDirectory(rootPath: string): DirectoryState {
  if (rootPath.length === 0) return { available: false, checkedPath: "", reason: "未登记项目根目录" };
  const stats = statSync(rootPath, { throwIfNoEntry: false });
  if (stats === undefined) return { available: false, checkedPath: rootPath, reason: "目录不存在或无法访问" };
  if (!stats.isDirectory()) return { available: false, checkedPath: rootPath, reason: "该路径不是目录" };
  return { available: true, checkedPath: rootPath, reason: null };
}

/** 列出项目并标出当前项目；无项目返回空列表。 */
export function listProjects(database: ServiceDatabase, dataDirectory: string): readonly ProjectListItem[] {
  const rows = database.all<ProjectRow>("SELECT * FROM project ORDER BY created_at");
  const pointer = readCurrentProjectId(currentProjectFile(dataDirectory));
  const current = pickCurrentProject(rows, pointer);
  return rows.map(/** 组装列表项。 */ (row) => {
    const rootPath = rootOf(database, row.directory_grant_id);
    return { id: row.id, name: row.name, rootPath, createdAt: row.created_at,
      isCurrent: current !== null && current.id === row.id, directory: inspectDirectory(rootPath) };
  });
}

/** 切换当前项目：项目不存在即拒绝，成功后写指针并记审计。 */
export function setCurrentProject(database: ServiceDatabase, dataDirectory: string, projectId: string,
  entry: string): void {
  const row = database.get<ProjectRow>("SELECT * FROM project WHERE id = ?", [projectId]);
  if (!row) fail("NOT_FOUND");
  if (!writeCurrentProjectId(currentProjectFile(dataDirectory), projectId)) fail("STORAGE_UNAVAILABLE");
  recordChange(database, { projectId, entry, action: "project.setCurrent", objectType: "project",
    objectId: projectId, fromRevision: row.revision, toRevision: row.revision, result: "succeeded", reason: null });
}

/** 登记新项目：名称与根路径必填，根路径登记为目录授权；首个项目自动成为当前项目。
 *  `projectId` 由初始化预演给出时必须原样使用，保证预演与创建是同一身份。 */
export function registerProject(database: ServiceDatabase, dataDirectory: string, request: RequestEnvelope,
  options: { readonly entry: string; readonly projectId?: string }): RegisterResult {
  const { entry } = options;
  const name = requireText(request.params.name, 200);
  const rootPath = optionalText(request.params.rootPath, 512);
  if (rootPath === null) fail("INVALID_INPUT");
  const grant = registerDirectoryGrant(database, "project-root", rootPath, entry);
  const id = options.projectId ?? randomUUID();
  const now = new Date().toISOString();
  database.run(`INSERT INTO project (id, name, remote_kind, remote_url, enterprise_state, directory_grant_id,
    created_at, revision) VALUES (?, ?, 'none', NULL, 'not_applicable', ?, ?, 1)`, [id, name, grant.id, now]);
  database.run("INSERT INTO cycle (id, project_id, label, ordinal, created_at) VALUES (?, ?, ?, 1, ?)",
    [randomUUID(), id, "第一周期", now]);
  recordChange(database, { projectId: id, entry, action: "project.register", objectType: "project",
    objectId: id, fromRevision: null, toRevision: 1, result: "succeeded", reason: null });
  const saved = database.get<ProjectRow>("SELECT * FROM project WHERE id = ?", [id]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  const existingPointer = readCurrentProjectId(currentProjectFile(dataDirectory));
  const isCurrent = existingPointer === null;
  if (isCurrent) writeCurrentProjectId(currentProjectFile(dataDirectory), id);
  return { project: toProject(saved), isCurrent };
}

/** 读取项目下的周期；供登记后回显。 */
export function cyclesOf(database: ServiceDatabase, projectId: string): readonly CycleRow[] {
  return database.all<CycleRow>("SELECT * FROM cycle WHERE project_id = ? ORDER BY ordinal", [projectId]);
}
