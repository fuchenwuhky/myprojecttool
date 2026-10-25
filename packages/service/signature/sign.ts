/**
 * @file sign.ts
 * @description 智能体签名：只能挂在一条本项目开工记录上，认证状态固定为“声明”；
 *  任职与来源取自那条开工记录，交付必须属于同一条开工，调用方不能把签名写成已认证。
 */
import { createHash, randomUUID } from "node:crypto";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireCount, requireText } from "../../contracts/common/validate.js";
import type { OperationOutcome } from "../operations/result.js";
import { requireDelivery, requireStartReport } from "../report/rows.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 调用方不得自行声明的认证字段；出现即拒绝，签名状态只能由本服务写。 */
const CLAIM_FIELDS: readonly string[] = ["authState", "authenticated", "identityVerified", "verified"];

/** 产出文件条目；字节与哈希由调用方声明，只用于签名内容，不当作独立验收。 */
export interface Artifact {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** 签名输入；开工记录与交付都必须属于本项目，任职与来源由开工记录决定。 */
export interface SignatureInput {
  readonly projectId: string;
  readonly startReportId: string;
  readonly deliveryId: string | null;
  readonly sessionRef: string | null;
  readonly agent: string;
  readonly tool: string;
  readonly model: string;
  readonly startedAt: string | null;
  readonly finishedAt: string;
  readonly artifacts: readonly Artifact[];
}

/** 签名结果；认证状态固定为声明，只引用已有开工与交付。 */
export interface SignatureView extends SignatureInput {
  readonly id: string;
  readonly assignmentId: string;
  readonly sourceId: string | null;
  readonly authState: "declared";
  readonly artifactsHash: string;
  readonly signatureHash: string;
  readonly createdAt: string;
}

/** 计算一段文本的 sha256。 */
function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 规范化产出清单：按 path 排序后序列化，保证同一产出哈希稳定。 */
function normalizeArtifacts(artifacts: readonly Artifact[]): string {
  const sorted = [...artifacts].sort(/** 按路径排序。 */ (a, b) => a.path.localeCompare(b.path));
  return JSON.stringify(sorted.map(/** 只保留稳定字段。 */ (item) => ({ path: item.path, bytes: item.bytes, sha256: item.sha256 })));
}

/** 读取产出清单；路径与哈希逐项校验，未知形状按非法输入拒绝。 */
export function readSignatureArtifacts(value: unknown): readonly Artifact[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail("INVALID_INPUT");
  if (value.length > 100) fail("LIMIT_EXCEEDED");
  return value.map(/** 逐项校验路径、字节与哈希。 */ (item: unknown) => {
    if (item === null || typeof item !== "object") fail("INVALID_INPUT");
    const record = item as Record<string, unknown>;
    const path = requireText(record.path, 512);
    const sha = requireText(record.sha256, 64).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha)) fail("INVALID_INPUT");
    return { path, bytes: requireCount(record.bytes), sha256: sha };
  });
}

/** 生成签名并入库；同一签名重复写入拒绝，认证状态不接受调用方输入。 */
export function createSignature(database: ServiceDatabase, input: SignatureInput): SignatureView {
  const start = requireStartReport(database, input.projectId, input.startReportId);
  if (input.deliveryId !== null && requireDelivery(database, input.projectId, input.deliveryId).start_report_id !== start.id) {
    fail("SCOPE_DENIED");
  }
  const artifactsHash = sha256(normalizeArtifacts(input.artifacts));
  const payload = [input.projectId, start.task_id, start.assignment_id, start.source_id, start.id,
    input.deliveryId, input.sessionRef, input.agent, input.tool, input.model, input.startedAt, input.finishedAt, artifactsHash].join("|");
  const signatureHash = sha256(payload);
  const exists = database.get<{ id: string }>("SELECT id FROM agent_signature WHERE signature_hash = ?", [signatureHash]);
  if (exists) fail("CONFLICT_VERSION");
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  database.run("INSERT INTO agent_signature (id, project_id, task_id, assignment_id, source_id, session_ref, agent, tool, model,"
    + " started_at, finished_at, artifacts_json, artifacts_hash, signature_hash, created_at, auth_state, start_report_id, delivery_id)"
    + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'declared', ?, ?)",
    [id, input.projectId, start.task_id, start.assignment_id, start.source_id, input.sessionRef, input.agent, input.tool,
      input.model, input.startedAt, input.finishedAt, normalizeArtifacts(input.artifacts), artifactsHash, signatureHash,
      createdAt, start.id, input.deliveryId]);
  return { ...input, id, assignmentId: start.assignment_id, sourceId: start.source_id, authState: "declared",
    artifactsHash, signatureHash, createdAt };
}

/** 从请求参数读取签名：拒绝任何自称已认证的字段，开工记录由服务端核对。 */
export function createSignatureFromParams(database: ServiceDatabase,
  params: Record<string, unknown>): OperationOutcome<SignatureView> {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  if (CLAIM_FIELDS.some(/** 任一认证字样都拒绝。 */ (key) => key in params)) fail("INVALID_INPUT");
  const data = createSignature(database, {
    projectId, startReportId: requireText(params.startReportId, 64),
    deliveryId: optionalText(params.deliveryId, 64),
    sessionRef: optionalText(params.sessionRef, 300),
    agent: requireText(params.agent, 100), tool: requireText(params.tool, 100),
    model: requireText(params.model, 100), startedAt: optionalText(params.startedAt, 40),
    finishedAt: requireText(params.finishedAt, 40), artifacts: readSignatureArtifacts(params.artifacts)
  });
  return { objectId: data.id, revision: null, data };
}
