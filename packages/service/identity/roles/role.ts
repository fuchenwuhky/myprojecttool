import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../../contracts/common/protocol.js";
import { fail } from "../../../contracts/common/result.js";
import { optionalText, readLimit, requireBoolean, requireText } from "../../../contracts/common/validate.js";
import type { Role, RolePage } from "../../../contracts/identity/identity.js";
import { recordChange } from "../../audit/audit.js";
import type { RoleRow } from "../../permissions/rows.js";
import { requireProject } from "../../permissions/scope.js";
import type { ServiceDatabase } from "../../storage/database.js";
import { readKeyedPage } from "../../storage/paging.js";
import type { OperationOutcome } from "../../operations/result.js";

/** 把存储行映射成共用角色类型；启用状态按实际存储值返回。 */
export function toRole(row: RoleRow): Role {
  return { id: row.id, projectId: row.project_id, name: row.name, description: row.description,
    enabled: row.enabled === 1, createdAt: row.created_at, revision: row.revision };
}

/** 列出项目下的角色；按登记顺序返回一页，多读一条只用于判断是否还有下一页。 */
export function listRoles(database: ServiceDatabase, projectId: string, limit: number, cursor: string | null): RolePage {
  const page = readKeyedPage<RoleRow>(database, { table: "role", where: "project_id = ?", params: [projectId], limit,
    cursor, order: "asc", timeColumn: "created_at" });
  return { items: page.items.map(toRole), nextCursor: page.nextCursor };
}

/** 读取项目下的角色列表；项目不存在时按未找到拒绝，不返回空列表冒充成功。 */
export function readRoles(database: ServiceDatabase, request: RequestEnvelope): RolePage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  return listRoles(database, projectId, readLimit(request.params.limit), optionalText(request.params.cursor, 512));
}

/** 解析待保存角色：新建时修订预期必须为 0，修改时核验归属与当前修订。 */
function resolveRoleTarget(database: ServiceDatabase, projectId: string, requestedId: string | null, expected: number): RoleRow | undefined {
  if (requestedId === null) {
    if (expected !== 0) fail("CONFLICT_VERSION");
    return undefined;
  }
  const row = database.get<RoleRow>("SELECT * FROM role WHERE id = ?", [requestedId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  if (row.revision !== expected) fail("CONFLICT_VERSION");
  return row;
}

/** 保存角色；停用只禁止建立新任职，不结束现有任职、不改写历史。 */
export function saveRole(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<Role> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const name = requireText(request.params.name, 100);
  const description = optionalText(request.params.description, 300) ?? "";
  const enabled = requireBoolean(request.params.enabled);
  const expected = request.expectedRevision ?? 0;
  const current = resolveRoleTarget(database, projectId, optionalText(request.params.roleId, 64), expected);
  const revision = expected + 1;
  const roleId = current === undefined ? randomUUID() : current.id;
  const flag = enabled ? 1 : 0;
  if (current === undefined) {
    database.run("INSERT INTO role (id, project_id, name, description, enabled, created_at, revision) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [roleId, projectId, name, description, flag, new Date().toISOString(), revision]);
  } else {
    database.run("UPDATE role SET name = ?, description = ?, enabled = ?, revision = ? WHERE id = ?",
      [name, description, flag, revision, roleId]);
  }
  recordChange(database, { projectId, entry, action: "role.save", objectType: "role", objectId: roleId,
    fromRevision: current?.revision ?? null, toRevision: revision, result: "succeeded", reason: null });
  const saved = database.get<RoleRow>("SELECT * FROM role WHERE id = ?", [roleId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: roleId, revision, data: toRole(saved) };
}
