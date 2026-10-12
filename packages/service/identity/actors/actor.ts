import { randomUUID } from "node:crypto";
import { fail } from "../../../contracts/common/result.js";
import { optionalText, requireRecord, requireText } from "../../../contracts/common/validate.js";
import type { Actor, ActorInput } from "../../../contracts/identity/identity.js";
import { recordChange } from "../../audit/audit.js";
import type { ActorRow } from "../../permissions/rows.js";
import type { ServiceDatabase } from "../../storage/database.js";

/** 把存储行映射成共用执行者类型；工具与模型只是登记信息。 */
export function toActor(row: ActorRow): Actor {
  return { id: row.id, projectId: row.project_id, displayName: row.display_name, tool: row.tool, model: row.model,
    environment: row.environment, createdAt: row.created_at, revision: row.revision };
}

/** 校验执行者资料输入；带编号时表示引用已有执行者，不带编号表示本次新登记。 */
export function readActorInput(value: unknown): ActorInput {
  const record = requireRecord(value);
  return { id: optionalText(record.id, 64), displayName: requireText(record.displayName, 100),
    tool: requireText(record.tool, 100), model: requireText(record.model, 100),
    environment: requireText(record.environment, 100) };
}

/** 解析执行者：带编号时核验属于本项目，不带编号时按资料新建稳定编号。 */
export function resolveActor(database: ServiceDatabase, projectId: string, input: ActorInput, entry: string): ActorRow {
  if (input.id !== null) {
    const existing = database.get<ActorRow>("SELECT * FROM actor WHERE id = ?", [input.id]);
    if (!existing) fail("NOT_FOUND");
    if (existing.project_id !== projectId) fail("SCOPE_DENIED");
    return existing;
  }
  const row: ActorRow = { id: randomUUID(), project_id: projectId, display_name: input.displayName, tool: input.tool,
    model: input.model, environment: input.environment, created_at: new Date().toISOString(), revision: 1 };
  database.run(`INSERT INTO actor (id, project_id, display_name, tool, model, environment, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.project_id, row.display_name, row.tool, row.model, row.environment, row.created_at, row.revision]);
  recordChange(database, { projectId, entry, action: "actor.register", objectType: "actor", objectId: row.id,
    fromRevision: null, toRevision: 1, result: "succeeded", reason: null });
  return row;
}
