/**
 * @file rows.ts
 * @description 开工、交付、产物与身份核对的存储行与视图映射；
 *  只做形状转换和范围核验，不在这里决定状态，也不改写历史行。
 */
import { fail } from "../../contracts/common/result.js";
import { HASH_MEANING, type DeclaredIdentity, type Delivery, type DeliveryArtifact,
  type IdentityCheck, type ModelStatus, type ReportOrigin, type StartReport } from "../../contracts/report/report.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 开工记录行。 */
export interface StartReportRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly node_id: string | null;
  readonly assignment_id: string;
  readonly run_id: string | null;
  readonly source_id: string | null;
  readonly origin: string;
  readonly entry: string;
  readonly declared_agent: string;
  readonly declared_tool: string;
  readonly declared_model: string;
  readonly model_status: string;
  readonly source_ref: string;
  readonly scope_version: string;
  readonly created_at: string;
  readonly revision: number;
}

/** 交付行。 */
export interface DeliveryRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly start_report_id: string;
  readonly version_number: number;
  readonly delivery_version: string;
  readonly source_id: string | null;
  readonly assignment_id: string;
  readonly artifacts_hash: string;
  readonly artifact_count: number;
  readonly declared_agent: string;
  readonly declared_tool: string;
  readonly declared_model: string;
  readonly model_status: string;
  readonly hash_scope: string;
  readonly pending_review: number;
  readonly created_at: string;
  readonly revision: number;
}

/** 产物行；服务端实算值与声明值分开保存。 */
export interface DeliveryArtifactRow {
  readonly delivery_id: string;
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly declared_sha256: string | null;
  readonly hash_status: string;
  readonly created_at: string;
}

/** 身份核对行；与观察、交付分开存放。 */
export interface IdentityCheckRow {
  readonly id: string;
  readonly project_id: string;
  readonly delivery_id: string;
  readonly start_report_id: string;
  readonly source_id: string | null;
  readonly assignment_id: string;
  readonly claimed_agent: string;
  readonly claimed_tool: string;
  readonly claimed_model: string;
  readonly claimed_model_status: string;
  readonly observed_agent: string | null;
  readonly observed_tool: string | null;
  readonly observed_model: string | null;
  readonly observed_model_status: string | null;
  readonly result: string;
  readonly cited_source_id: string | null;
  readonly note: string;
  readonly created_at: string;
}

/** 按编号读取开工记录；不存在按未找到拒绝。 */
export function findStartReport(database: ServiceDatabase, startReportId: string): StartReportRow | undefined {
  return database.get<StartReportRow>("SELECT * FROM start_report WHERE id = ?", [startReportId]);
}

/** 读取属于指定项目的开工记录；跨项目与不存在都按范围拒绝。 */
export function requireStartReport(database: ServiceDatabase, projectId: string, startReportId: string): StartReportRow {
  const row = findStartReport(database, startReportId);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 读取属于指定项目的交付；跨项目与不存在都按范围拒绝。 */
export function requireDelivery(database: ServiceDatabase, projectId: string, deliveryId: string): DeliveryRow {
  const row = database.get<DeliveryRow>("SELECT * FROM delivery WHERE id = ?", [deliveryId]);
  if (!row) fail("NOT_FOUND");
  if (row.project_id !== projectId) fail("SCOPE_DENIED");
  return row;
}

/** 开工记录声明的身份。 */
export function startIdentity(row: StartReportRow): DeclaredIdentity {
  return { agent: row.declared_agent, tool: row.declared_tool, model: row.declared_model,
    modelStatus: row.model_status as ModelStatus };
}

/** 交付声明的身份。 */
export function deliveryIdentity(row: DeliveryRow): DeclaredIdentity {
  return { agent: row.declared_agent, tool: row.declared_tool, model: row.declared_model,
    modelStatus: row.model_status as ModelStatus };
}

/** 开工记录对外视图。 */
export function toStartReport(row: StartReportRow): StartReport {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, nodeId: row.node_id,
    assignmentId: row.assignment_id, runId: row.run_id, sourceId: row.source_id,
    origin: row.origin as ReportOrigin, entry: row.entry, declared: startIdentity(row),
    sourceRef: row.source_ref, scopeVersion: row.scope_version, createdAt: row.created_at,
    revision: row.revision };
}

/** 读取交付的产物行，按路径排序。 */
export function artifactRows(database: ServiceDatabase, deliveryId: string): DeliveryArtifactRow[] {
  return database.all<DeliveryArtifactRow>(
    "SELECT * FROM delivery_artifact WHERE delivery_id = ? ORDER BY path", [deliveryId]);
}

/** 读取最近一次身份核对；按构造每次交付都有一条。 */
export function identityRow(database: ServiceDatabase, deliveryId: string): IdentityCheckRow | undefined {
  return database.get<IdentityCheckRow>(
    "SELECT * FROM identity_check WHERE delivery_id = ? ORDER BY created_at DESC LIMIT 1", [deliveryId]);
}

/** 把产物行转成对外条目。 */
function toArtifact(row: DeliveryArtifactRow): DeliveryArtifact {
  return { path: row.path, bytes: row.bytes, sha256: row.sha256, declaredSha256: row.declared_sha256,
    hashStatus: row.hash_status as DeliveryArtifact["hashStatus"] };
}

/** 把身份核对行转成对外条目；观察身份缺失时明确为 null，不补历史型号。 */
function toIdentityCheck(row: IdentityCheckRow): IdentityCheck {
  const observed = row.observed_agent === null || row.observed_tool === null || row.observed_model === null
    ? null
    : { agent: row.observed_agent, tool: row.observed_tool, model: row.observed_model,
      modelStatus: (row.observed_model_status ?? "unknown") as ModelStatus };
  return { id: row.id, deliveryId: row.delivery_id, startReportId: row.start_report_id, sourceId: row.source_id,
    assignmentId: row.assignment_id,
    claimed: { agent: row.claimed_agent, tool: row.claimed_tool, model: row.claimed_model,
      modelStatus: row.claimed_model_status as ModelStatus },
    observed, result: row.result as IdentityCheck["result"], citedSourceId: row.cited_source_id,
    note: row.note, createdAt: row.created_at };
}

/** 交付对外视图：产物与身份核对一起返回，哈希口径写明只证明字节。 */
export function toDelivery(database: ServiceDatabase, row: DeliveryRow): Delivery {
  const check = identityRow(database, row.id);
  if (!check) fail("STORAGE_UNAVAILABLE");
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, startReportId: row.start_report_id,
    versionNumber: row.version_number, deliveryVersion: row.delivery_version, sourceId: row.source_id,
    assignmentId: row.assignment_id, declared: deliveryIdentity(row), artifactsHash: row.artifacts_hash,
    artifactCount: row.artifact_count, hashScope: "bytes-only", hashMeaning: HASH_MEANING,
    pendingReview: row.pending_review === 1, createdAt: row.created_at, revision: row.revision,
    artifacts: artifactRows(database, row.id).map(toArtifact), identityCheck: toIdentityCheck(check) };
}
