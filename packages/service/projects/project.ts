import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText } from "../../contracts/common/validate.js";
import { REMOTE_KINDS, type Cycle, type DirectoryGrant, type Project, type RemoteKind } from "../../contracts/project/project.js";
import { recordChange } from "../audit/audit.js";
import type { CycleRow, DirectoryGrantRow, ProjectRow } from "../permissions/rows.js";
import { normalizeGrantPath, requireGrant } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { OperationOutcome } from "../operations/result.js";

/** 个人远端登记的最大长度；企业本期合法为空，不建立占位远端。 */
const REMOTE_URL_MAX = 300;

/** 把存储行映射成共用类型；企业状态按实际存储值返回。 */
export function toProject(row: ProjectRow): Project {
  return { id: row.id, name: row.name, remoteKind: row.remote_kind as RemoteKind, remoteUrl: row.remote_url,
    enterpriseState: "not_applicable", directoryGrantId: row.directory_grant_id, createdAt: row.created_at,
    revision: row.revision };
}

/** 把存储行映射成周期类型。 */
export function toCycle(row: CycleRow): Cycle {
  return { id: row.id, projectId: row.project_id, label: row.label, ordinal: row.ordinal, createdAt: row.created_at };
}

/** 把存储行映射成目录授权引用。 */
function toGrant(row: DirectoryGrantRow): DirectoryGrant {
  return { id: row.id, purpose: row.purpose, normalizedPath: row.normalized_path, createdAt: row.created_at,
    revokedAt: row.revoked_at };
}

/** 校验远端登记：个人远端必须是无内嵌凭证的地址，企业为空时不接受任何地址。 */
function readRemote(remoteKind: RemoteKind, remoteUrl: string | null): { remoteUrl: string | null } {
  if (remoteKind === "none") {
    if (remoteUrl !== null) fail("INVALID_INPUT");
    return { remoteUrl: null };
  }
  if (remoteUrl === null) fail("INVALID_INPUT");
  if (/\/\/[^/]*@/.test(remoteUrl)) fail("INVALID_INPUT");
  return { remoteUrl };
}

/** 登记可信原生目录选择产生的授权引用；同一用途与路径只保留一条未撤销记录。 */
export function registerDirectoryGrant(database: ServiceDatabase, purpose: string, chosenPath: string, entry: string): DirectoryGrant {
  const normalized = normalizeGrantPath(chosenPath);
  const existing = database.get<DirectoryGrantRow>(
    "SELECT * FROM directory_grant WHERE purpose = ? AND normalized_path = ? AND revoked_at IS NULL", [purpose, normalized]);
  if (existing) return toGrant(existing);
  const row: DirectoryGrantRow = { id: randomUUID(), purpose, normalized_path: normalized,
    created_at: new Date().toISOString(), revoked_at: null };
  database.transact(/** 授权引用与更改记录一起提交，失败不留下半条记录。 */ () => {
    database.run("INSERT INTO directory_grant (id, purpose, normalized_path, created_at, revoked_at) VALUES (?, ?, ?, ?, NULL)",
      [row.id, row.purpose, row.normalized_path, row.created_at]);
    recordChange(database, { projectId: null, entry, action: "directory.grant", objectType: "directory_grant",
      objectId: row.id, fromRevision: null, toRevision: null, result: "succeeded", reason: null });
  });
  return toGrant(row);
}

/** 读取本工作空间唯一的项目；没有项目时按未找到拒绝，不猜编号。 */
export function readSingleProject(database: ServiceDatabase): ProjectRow {
  const row = database.get<ProjectRow>("SELECT * FROM project ORDER BY created_at LIMIT 1");
  if (!row) fail("NOT_FOUND");
  return row;
}

/** 读取项目下的周期，按登记顺序返回。 */
export function listCycles(database: ServiceDatabase, projectId: string): Cycle[] {
  return database.all<CycleRow>("SELECT * FROM cycle WHERE project_id = ? ORDER BY ordinal", [projectId]).map(toCycle);
}

/** 保存本工作空间唯一的项目；已有项目时按修订核对，旧修订不能覆盖新结果。 */
export function saveProject(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<{ project: Project; cycles: Cycle[] }> {
  const name = requireText(request.params.name, 200);
  const remoteKind = requireEnum(request.params.remoteKind, REMOTE_KINDS);
  const remote = readRemote(remoteKind, optionalText(request.params.remoteUrl, REMOTE_URL_MAX));
  const grantId = requireText(request.params.directoryGrantId, 64);
  const cycleLabel = requireText(request.params.cycleLabel, 100);
  requireGrant(database, grantId);
  const expected = request.expectedRevision ?? 0;
  const current = database.get<ProjectRow>("SELECT * FROM project ORDER BY created_at LIMIT 1");
  if ((current?.revision ?? 0) !== expected) fail("CONFLICT_VERSION");
  const revision = expected + 1;
  const id = current?.id ?? randomUUID();
  const now = new Date().toISOString();
  if (current) {
    database.run("UPDATE project SET name = ?, remote_kind = ?, remote_url = ?, directory_grant_id = ?, revision = ? WHERE id = ?",
      [name, remoteKind, remote.remoteUrl, grantId, revision, id]);
    database.run("UPDATE cycle SET label = ? WHERE project_id = ?", [cycleLabel, id]);
  } else {
    database.run(`INSERT INTO project (id, name, remote_kind, remote_url, enterprise_state, directory_grant_id, created_at, revision)
      VALUES (?, ?, ?, ?, 'not_applicable', ?, ?, ?)`, [id, name, remoteKind, remote.remoteUrl, grantId, now, revision]);
    database.run("INSERT INTO cycle (id, project_id, label, ordinal, created_at) VALUES (?, ?, ?, 1, ?)",
      [randomUUID(), id, cycleLabel, now]);
  }
  recordChange(database, { projectId: id, entry, action: "project.save", objectType: "project", objectId: id,
    fromRevision: current?.revision ?? null, toRevision: revision, result: "succeeded", reason: null });
  const project = database.get<ProjectRow>("SELECT * FROM project WHERE id = ?", [id]);
  if (!project) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision, data: { project: toProject(project), cycles: listCycles(database, id) } };
}
