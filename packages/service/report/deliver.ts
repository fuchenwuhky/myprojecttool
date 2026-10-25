/**
 * @file deliver.ts
 * @description 交付记账：只接受本项目有效开工记录及其仍有效的任职，产物按授权路径由服务端实读，
 *  声明哈希只作对照；身份核对另表存放，未知不补历史型号，冲突进待核对。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { requireText } from "../../contracts/common/validate.js";
import type { DeclaredIdentity, DeliveryArtifact, DeliveryView } from "../../contracts/report/report.js";
import { recordChange } from "../audit/audit.js";
import { deriveNotices } from "../notifications/notify.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import type { ProjectRow, SourceRow } from "../permissions/rows.js";
import { requireEffectiveAssignment, requireProject, requireSource } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { artifactsHashOf, readArtifactList } from "./artifacts.js";
import { classifyIdentity, readDeclaredIdentity } from "./identity.js";
import { requireStartReport, toDelivery, type DeliveryRow, type StartReportRow } from "./rows.js";

/** 已核验的交付目标；开工记录、任职、来源与产物都在进入写入前核过。 */
interface DeliveryTarget {
  readonly project: ProjectRow;
  readonly start: StartReportRow;
  readonly source: SourceRow | null;
  readonly deliveryVersion: string;
  readonly declared: DeclaredIdentity;
  readonly artifacts: readonly DeliveryArtifact[];
}

/** 读取交付目标：任职必须在交付时仍有效，来源上报的登记来源必须仍启用。 */
function readDeliveryTarget(database: ServiceDatabase, params: Record<string, unknown>): DeliveryTarget {
  const projectId = requireText(params.projectId, 64);
  const project = requireProject(database, projectId);
  const start = requireStartReport(database, projectId, requireText(params.startReportId, 64));
  requireEffectiveAssignment(database, start.assignment_id, start.task_id, new Date().toISOString());
  const source = start.source_id === null ? null : requireSource(database, projectId, start.source_id);
  if (source !== null && source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
  return { project, start, source, deliveryVersion: requireText(params.deliveryVersion, 100),
    declared: readDeclaredIdentity(params), artifacts: readArtifactList(database, project, params.artifacts) };
}

/** 同一开工记录内的下一版本号；旧版本与旧验收不动。 */
function nextVersionNumber(database: ServiceDatabase, startReportId: string): number {
  const row = database.get<{ n: number | null }>(
    "SELECT MAX(version_number) AS n FROM delivery WHERE start_report_id = ?", [startReportId]);
  return (row?.n ?? 0) + 1;
}

/** 写入交付行；集合哈希只由服务端实读产物计算。 */
function insertDeliveryRow(database: ServiceDatabase, target: DeliveryTarget,
  entry: { readonly id: string; readonly artifactsHash: string; readonly pendingReview: number }): void {
  database.run(`INSERT INTO delivery
    (id, project_id, task_id, start_report_id, version_number, delivery_version, source_id, assignment_id,
     artifacts_hash, artifact_count, declared_agent, declared_tool, declared_model, model_status, hash_scope,
     pending_review, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'bytes-only', ?, ?, 1)`,
    [entry.id, target.project.id, target.start.task_id, target.start.id,
      nextVersionNumber(database, target.start.id), target.deliveryVersion, target.start.source_id,
      target.start.assignment_id, entry.artifactsHash, target.artifacts.length, target.declared.agent,
      target.declared.tool, target.declared.model, target.declared.modelStatus, entry.pendingReview,
      new Date().toISOString()]);
}

/** 逐项保存产物；服务端实算值与声明值分开，声明不符不留成已核对。 */
function insertArtifacts(database: ServiceDatabase, deliveryId: string, artifacts: readonly DeliveryArtifact[]): void {
  const now = new Date().toISOString();
  for (const artifact of artifacts) {
    database.run(`INSERT INTO delivery_artifact
      (delivery_id, path, bytes, sha256, declared_sha256, hash_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [deliveryId, artifact.path, artifact.bytes, artifact.sha256, artifact.declaredSha256, artifact.hashStatus, now]);
  }
}

/** 写入身份核对行；与交付、观察分开存放，冲突由交付标为待核对。 */
function insertIdentityCheck(database: ServiceDatabase, target: DeliveryTarget, deliveryId: string,
  verdict: ReturnType<typeof classifyIdentity>): void {
  database.run(`INSERT INTO identity_check
    (id, project_id, delivery_id, start_report_id, source_id, assignment_id, claimed_agent, claimed_tool,
     claimed_model, claimed_model_status, observed_agent, observed_tool, observed_model, observed_model_status,
     result, cited_source_id, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [randomUUID(), target.project.id, deliveryId, target.start.id, target.start.source_id,
      target.start.assignment_id, target.declared.agent, target.declared.tool, target.declared.model,
      target.declared.modelStatus, verdict.observed.agent, verdict.observed.tool, verdict.observed.model,
      verdict.observed.modelStatus, verdict.result, verdict.citedSourceId, verdict.note, new Date().toISOString()]);
}

/** 写入交付、产物与身份核对；身份冲突或声明哈希不符时交付待核对。 */
export function deliverReport(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<DeliveryView> {
  const target = readDeliveryTarget(database, request.params);
  const deliveryId = randomUUID();
  const verdict = classifyIdentity(target.start, target.declared, target.source);
  const hashMismatch = target.artifacts.some(/** 任一产物声明值与实算不符即待核对。 */ (item) => item.hashStatus === "mismatch");
  const pendingReview = verdict.result === "conflict" || hashMismatch ? 1 : 0;
  insertDeliveryRow(database, target, { id: deliveryId, artifactsHash: artifactsHashOf(target.artifacts), pendingReview });
  insertArtifacts(database, deliveryId, target.artifacts);
  insertIdentityCheck(database, target, deliveryId, verdict);
  recordChange(database, { projectId: target.project.id, entry: context.entry, action: "report.deliver",
    objectType: "delivery", objectId: deliveryId, fromRevision: null, toRevision: 1, result: "succeeded",
    reason: pendingReview === 1 ? "身份或声明哈希待核对" : "交付已记录，等待独立验收" });
  deriveNotices(database, target.project.id);
  const row = database.get<DeliveryRow>("SELECT * FROM delivery WHERE id = ?", [deliveryId]);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return { objectId: deliveryId, revision: 1, data: { delivery: toDelivery(database, row), state: "pending-review" } };
}
