import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireBoolean, requireText } from "../../contracts/common/validate.js";
import { CAPABILITY_STATES, initialSourceState, type CapabilityState, type Source,
  type SourceCapabilities } from "../../contracts/identity/source.js";
import { recordChange } from "../audit/audit.js";
import { disableSourceConfig, writeSourceConfig, type CollectorContext } from "../observations/config.js";
import { issueIdentity, revokeIdentities } from "../observations/identity.js";
import type { SourceRow } from "../permissions/rows.js";
import { requireProject, requireSource } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import type { OperationOutcome } from "../operations/result.js";

/** 单项能力只接受已登记状态；未知值按 unknown 返回，不升级为可用。 */
function readCapability(value: unknown): CapabilityState {
  return typeof value === "string" && (CAPABILITY_STATES as readonly string[]).includes(value)
    ? value as CapabilityState
    : "unknown";
}

/** 解析来源能力字段；结构不符时逐项按未验证处理，不假装已验证。 */
function readCapabilities(value: string): SourceCapabilities {
  const parsed = JSON.parse(value) as Partial<SourceCapabilities>;
  return { eventIdentity: readCapability(parsed.eventIdentity), stageRecognition: readCapability(parsed.stageRecognition),
    backfill: readCapability(parsed.backfill), fieldSummary: readCapability(parsed.fieldSummary) };
}

/** 把存储行映射成共用来源类型；连接状态按实际存储值返回。 */
export function toSource(row: SourceRow): Source {
  return { id: row.id, projectId: row.project_id, toolName: row.tool_name, toolVersion: row.tool_version,
    entryKind: row.entry_kind, connectionState: row.connection_state as Source["connectionState"],
    capabilities: readCapabilities(row.capabilities), allowedRoot: row.allowed_root,
    lastVerifiedAt: row.last_verified_at, enabled: row.enabled === 1, createdAt: row.created_at, revision: row.revision };
}

/** 登记来源：一律以未配置、能力待验证开始，注册不等于接通。 */
export function registerSource(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<Source> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const toolName = requireText(request.params.toolName, 100);
  const toolVersion = requireText(request.params.toolVersion, 100);
  const entryKind = requireText(request.params.entryKind, 100);
  const allowedRoot = optionalText(request.params.allowedRoot, 512);
  const initial = initialSourceState();
  const id = randomUUID();
  database.run(`INSERT INTO source
    (id, project_id, tool_name, tool_version, entry_kind, connection_state, capabilities, allowed_root, last_verified_at, enabled, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 1)`,
    [id, projectId, toolName, toolVersion, entryKind, initial.connectionState, JSON.stringify(initial.capabilities),
      allowedRoot, new Date().toISOString()]);
  recordChange(database, { projectId, entry, action: "source.register", objectType: "source", objectId: id,
    fromRevision: null, toRevision: 1, result: "succeeded", reason: null });
  const saved = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [id]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: 1, data: toSource(saved) };
}

/** 读取来源：指定编号时读取单个，否则列出本项目来源。 */
export function readSources(database: ServiceDatabase, request: RequestEnvelope): Source[] {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const sourceId = optionalText(request.params.sourceId, 64);
  if (sourceId !== null) return [toSource(requireSource(database, projectId, sourceId))];
  const limit = readLimit(request.params.limit);
  return database.all<SourceRow>("SELECT * FROM source WHERE project_id = ? ORDER BY created_at LIMIT ?", [projectId, limit])
    .map(toSource);
}

/** 启用或停用来源：启用回到待验证并轮换身份，停用撤销身份；都写入受保护配置且保留历史。 */
export function setSourceEnabled(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  collector: CollectorContext | null): OperationOutcome<Source> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const sourceId = requireText(request.params.sourceId, 64);
  const row = requireSource(database, projectId, sourceId);
  if ((request.expectedRevision ?? 0) !== row.revision) fail("CONFLICT_VERSION");
  if (collector === null) fail("SERVICE_UNAVAILABLE");
  const enabled = requireBoolean(request.params.enabled);
  const revision = row.revision + 1;
  const connectionState = enabled ? "unverified" : "disabled";
  const now = new Date().toISOString();
  revokeIdentities(database, sourceId, now);
  const secret = enabled ? issueIdentity(database, sourceId, now) : null;
  database.run("UPDATE source SET enabled = ?, connection_state = ?, revision = ? WHERE id = ?",
    [enabled ? 1 : 0, connectionState, revision, sourceId]);
  recordChange(database, { projectId, entry, action: "source.setEnabled", objectType: "source", objectId: sourceId,
    fromRevision: row.revision, toRevision: revision, result: "succeeded", reason: enabled ? "启用" : "停用" });
  const saved = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  if (secret === null) disableSourceConfig(collector, database, saved);
  else writeSourceConfig(collector, database, saved, secret);
  return { objectId: sourceId, revision, data: toSource(saved) };
}
