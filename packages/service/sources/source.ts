import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireBoolean, requireCount, requireText } from "../../contracts/common/validate.js";
import { CAPABILITY_STATES, initialSourceState, type CapabilityState, type Source, type SourceCapabilities,
  type SourceReadResult } from "../../contracts/identity/source.js";
import { recordChange } from "../audit/audit.js";
import { anyProject } from "../collector/renewal.js";
import { discoveryOf, openDiscoveryWindow } from "../observations/discovery.js";
import { rememberSecret } from "../observations/config.js";
import { issueIdentity, revokeIdentities } from "../observations/identity.js";
import { disableSourceConfig, writeSourceConfig, type CollectorContext } from "../observations/config.js";
import type { SourceRow } from "../permissions/rows.js";
import { isProjectGrantValid, requireProject, requireProjectPath, requireSource } from "../permissions/scope.js";
import { revokeSourcesWithoutGrant, invalidateStaleConfig } from "./revocation.js";
import type { ServiceDatabase } from "../storage/database.js";
import { findToolByToolName } from "../../collectors/registry/tools.js";

/** 启用来源时的默认发现窗口秒数；有界，仅启用动作触发。 */
const DEFAULT_DISCOVERY_SECONDS = 120;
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

/** 把存储行映射成共用来源类型；连接状态与发现窗口按实际存储值返回。 */
export function toSource(row: SourceRow): Source {
  return { id: row.id, projectId: row.project_id, toolName: row.tool_name, toolVersion: row.tool_version,
    format: row.tool_format ?? "unknown", license: row.tool_license ?? "未登记", licenseStatus:
    row.tool_license_status === "declared" ? "declared" : "unknown",
    entryKind: row.entry_kind, connectionState: row.connection_state as Source["connectionState"],
    capabilities: readCapabilities(row.capabilities), allowedRoot: row.allowed_root,
    lastVerifiedAt: row.last_verified_at, enabled: row.enabled === 1, createdAt: row.created_at,
    revision: row.revision, discoveryExpiresAt: row.discovery_expires_at, lastSuccessAt: null };
}

/** 来源最近一次成功时间：扫描批次与已接收观察取较晚者；两者都没有时为空。 */
function lastSuccessAt(database: ServiceDatabase, sourceId: string): string | null {
  const scan = database.get<{ at: string | null }>("SELECT MAX(last_success_at) AS at FROM scan_batch WHERE source_id = ?", [sourceId]);
  const received = database.get<{ at: string | null }>("SELECT MAX(received_at) AS at FROM observation WHERE source_id = ?", [sourceId]);
  const values = [scan?.at ?? null, received?.at ?? null].filter(/** 去掉空值。 */ (value): value is string => value !== null);
  return values.length === 0 ? null : values.sort()[values.length - 1] ?? null;
}

/** 读取可选发现窗口秒数：缺失为不登记窗口，出现时必须是正整数，上限由发现模块校验。 */
function readDiscoverySeconds(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  return requireCount(value);
}

/** 启用来源时打开一次发现窗口：显式秒数优先，未给出时使用默认 120 秒有界窗口。 */
function openWindowOnEnable(database: ServiceDatabase, sourceId: string, params: Record<string, unknown>, enabled: boolean): void {
  if (!enabled) return;
  const seconds = readDiscoverySeconds(params.discoverySeconds) ?? DEFAULT_DISCOVERY_SECONDS;
  openDiscoveryWindow(database, sourceId, seconds, new Date());
}

/** 服务启动时先复核并撤销失去授权的来源，再恢复启用中的来源：为每个启用来源轮换身份并把配置写进本次运行目录。
 *  参数 collector 为 null（没有采集上下文）时只做数据库侧复核并返回 0；恢复路径强制检查陈旧配置，
 *  因此上一次运行遗留的“已停用但配置仍有效”也能在这里收口（V03）。 */
export function restoreEnabledSources(database: ServiceDatabase, collector: CollectorContext | null): number {
  const report = revokeSourcesWithoutGrant(database, collector, "启动恢复时核对目录授权", { forceConfigCheck: true });
  if (report.configFailures > 0) {
    recordChange(database, { projectId: null, entry: "service.restore", action: "source.configInvalidated",
      objectType: "source", objectId: "", fromRevision: null, toRevision: null, result: "failed",
      reason: "CONFIG_WRITE_FAILED" });
  }
  if (collector === null) {
    recordChange(database, { projectId: anyProject(database), entry: "service.restore", action: "collector.unavailable",
      objectType: "source", objectId: "", fromRevision: null, toRevision: null, result: "failed",
      reason: "COLLECTOR_CONTEXT_MISSING" });
    return 0;
  }
  const rows = database.all<SourceRow>("SELECT * FROM source WHERE enabled = 1 ORDER BY created_at");
  const now = new Date();
  for (const source of rows) {
    revokeIdentities(database, source.id, now.toISOString());
    const secret = issueIdentity(database, source.id, now.toISOString());
    rememberSecret(source.id, secret);
    writeSourceConfig(collector, database, source, { secret });
  }
  return rows.length;
}

/** 登记来源：一律以未配置、能力待验证开始，注册不等于接通；可同时登记一次发现窗口。
 *  entry 记入更改留痕；G01：撤销的授权行不再放行，目录核对失败的请求不留来源。 */
export function registerSource(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<Source> {
  const projectId = requireText(request.params.projectId, 64);
  const project = requireProject(database, projectId);
  const toolName = requireText(request.params.toolName, 100);
  const toolVersion = requireText(request.params.toolVersion, 100);
  const entryKind = requireText(request.params.entryKind, 100);
  const tool = findToolByToolName(toolName);
  const format = optionalText(request.params.format, 100) ?? tool?.format ?? "unknown";
  const license = optionalText(request.params.license, 200) ?? tool?.license ?? "未登记";
  const licenseStatus = tool?.licenseStatus ?? "unknown";
  // F04a：页面传来的目录必须与本项目已授权的可信目录一致，不直接采信文本。
  const requestedRoot = optionalText(request.params.allowedRoot, 512);
  const allowedRoot = requestedRoot === null ? null : requireProjectPath(database, project, requestedRoot);
  const discoverySeconds = readDiscoverySeconds(request.params.discoverySeconds);
  const initial = initialSourceState();
  const id = randomUUID();
  database.run(`INSERT INTO source
    (id, project_id, tool_name, tool_version, tool_format, tool_license, tool_license_status, entry_kind,
      connection_state, capabilities, allowed_root, last_verified_at, enabled, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 1)`,
    [id, projectId, toolName, toolVersion, format, license, licenseStatus, entryKind, initial.connectionState,
      JSON.stringify(initial.capabilities), allowedRoot, new Date().toISOString()]);
  if (discoverySeconds !== null) openDiscoveryWindow(database, id, discoverySeconds, new Date());
  recordChange(database, { projectId, entry, action: "source.register", objectType: "source", objectId: id,
    fromRevision: null, toRevision: 1, result: "succeeded", reason: null });
  const saved = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [id]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: 1, data: toSource(saved) };
}

/** 读取来源：指定编号时读取单个并附上发现状态；否则只列出本项目来源。 */
export function readSources(database: ServiceDatabase, request: RequestEnvelope): SourceReadResult {
  const projectId = requireText(request.params.projectId, 64);
  const project = requireProject(database, projectId);
  const sourceId = optionalText(request.params.sourceId, 64);
  if (sourceId !== null) {
    const row = requireSource(database, projectId, sourceId);
    return { sources: [{ ...toSource(row), lastSuccessAt: lastSuccessAt(database, row.id) }],
      discovery: discoveryOf(database, row, new Date()) };
  }
  const limit = readLimit(request.params.limit);
  const rows = database.all<SourceRow>("SELECT * FROM source WHERE project_id = ? ORDER BY created_at LIMIT ?", [projectId, limit]);
  return { sources: rows.map(/** 附上最近成功时间。 */ (row) => ({ ...toSource(row),
    lastSuccessAt: lastSuccessAt(database, row.id) })), discovery: { windowExpiresAt: null, candidates: [] } };
}

/** 一次启停所需的上下文；打包传递以保持参数个数在约定范围内。 */
interface ToggleInput {
  readonly database: ServiceDatabase;
  readonly entry: string;
  readonly projectId: string;
  readonly sourceId: string;
  readonly row: SourceRow;
  readonly enabled: boolean;
  readonly collector: CollectorContext;
  readonly params: Record<string, unknown>;
}

/** 落库执行启停：轮换身份、更新状态、写更改记录并重写受保护配置；返回新修订与实际读取的来源行。 */
function applyToggle(input: ToggleInput): OperationOutcome<Source> {
  const { database, entry, projectId, sourceId, row, enabled, collector } = input;
  const revision = row.revision + 1;
  const connectionState = enabled ? "unverified" : "disabled";
  const now = new Date().toISOString();
  revokeIdentities(database, sourceId, now);
  const secret = enabled ? issueIdentity(database, sourceId, now) : null;
  database.run("UPDATE source SET enabled = ?, connection_state = ?, revision = ? WHERE id = ?",
    [enabled ? 1 : 0, connectionState, revision, sourceId]);
  recordChange(database, { projectId, entry, action: "source.setEnabled", objectType: "source", objectId: sourceId,
    fromRevision: row.revision, toRevision: revision, result: "succeeded", reason: enabled ? "启用" : "停用" });
  rememberSecret(sourceId, secret);
  openWindowOnEnable(database, sourceId, input.params, enabled);
  const saved = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  if (secret === null) disableSourceConfig(collector, database, saved);
  else writeSourceConfig(collector, database, saved, { secret });
  return { objectId: sourceId, revision, data: toSource(saved) };
}

/** 启用或停用来源：启用前必须核对本项目授权仍有效（V01），启用后回到待验证并轮换身份，停用撤销身份；
 *  都写入受保护配置且保留历史。启用被拒时不签发身份、不写有效配置，来源保持停用。 */
export function setSourceEnabled(database: ServiceDatabase, request: RequestEnvelope, entry: string,
  collector: CollectorContext | null): OperationOutcome<Source> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const sourceId = requireText(request.params.sourceId, 64);
  const row = requireSource(database, projectId, sourceId);
  if ((request.expectedRevision ?? 0) !== row.revision) fail("CONFLICT_VERSION");
  if (collector === null) fail("SERVICE_UNAVAILABLE");
  const enabled = requireBoolean(request.params.enabled);
  if (enabled && !isProjectGrantValid(database, projectId)) {
    // V01：拒绝启用时顺手清理可能遗留的陈旧配置，避免旧配置继续被当成许可。
    invalidateStaleConfig(database, collector);
    fail("SCOPE_DENIED");
  }
  return applyToggle({ database, entry, projectId, sourceId, row, enabled, collector, params: request.params });
}
