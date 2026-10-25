/**
 * @file record.ts
 * @description 独立验收记录：绑定确切交付版本与实算内容哈希；只有可信用户入口能写，
 *  复核者不得与被验交付同一任职或同一来源，退回后必须交新版本重新验收。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText, requireTextList } from "../../contracts/common/validate.js";
import { RECORD_ORIGINS } from "../../contracts/report/approval.js";
import { REVIEW_CONCLUSIONS, type Review, type ReviewInput } from "../../contracts/report/review.js";
import { recordChange } from "../audit/audit.js";
import { deriveNotices } from "../notifications/notify.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import type { ServiceDatabase } from "../storage/database.js";
import { requireDelivery, requireStartReport, type DeliveryRow, type StartReportRow } from "../report/rows.js";

/** 已核验的验收目标；交付、开工记录与复核者身份都在写入前核过。 */
interface ReviewTarget {
  readonly delivery: DeliveryRow;
  readonly start: StartReportRow;
  readonly input: ReviewInput;
}

/** 复核者身份；与来源、任职和执行者名逐项比较，不允许自己验自己。 */
interface ReviewerClaim {
  readonly reviewer: string;
  readonly reviewerSourceId: string | null;
  readonly reviewerAssignmentId: string | null;
}

/** 拒绝复核者与被验交付同一任职、同一来源或同名执行者。 */
function requireIndependent(delivery: DeliveryRow, start: StartReportRow, claim: ReviewerClaim): void {
  if (claim.reviewerAssignmentId !== null && claim.reviewerAssignmentId === delivery.assignment_id) {
    fail("SCOPE_DENIED");
  }
  const sourceId = delivery.source_id ?? start.source_id;
  if (claim.reviewerSourceId !== null && sourceId !== null && claim.reviewerSourceId === sourceId) {
    fail("SCOPE_DENIED");
  }
  if (claim.reviewer.trim().toLowerCase() === start.declared_agent.trim().toLowerCase()) fail("SCOPE_DENIED");
}

/** 读取并校验验收输入；内容哈希必须与交付实算哈希一致，否则按版本冲突拒绝。 */
function readReviewTarget(database: ServiceDatabase, params: Record<string, unknown>): ReviewTarget {
  const projectId = requireText(params.projectId, 64);
  const delivery = requireDelivery(database, projectId, requireText(params.deliveryId, 64));
  const start = requireStartReport(database, projectId, delivery.start_report_id);
  const contentSha256 = requireText(params.contentSha256, 64).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(contentSha256)) fail("INVALID_INPUT");
  if (contentSha256 !== delivery.artifacts_hash) fail("CONFLICT_VERSION");
  const basisRefs = requireTextList(params.basisRefs, 10, 300);
  if (basisRefs.length === 0) fail("INVALID_INPUT");
  const reviewer = requireText(params.reviewer, 100);
  const input: ReviewInput = { projectId, deliveryId: delivery.id, contentSha256,
    conclusion: requireEnum(params.conclusion, REVIEW_CONCLUSIONS), scope: requireText(params.scope, 500),
    limits: optionalText(params.limits, 500), basisRefs, reviewer,
    reviewerSourceId: optionalText(params.reviewerSourceId, 64),
    reviewerAssignmentId: optionalText(params.reviewerAssignmentId, 64),
    origin: requireEnum(params.origin, RECORD_ORIGINS) };
  requireIndependent(delivery, start, { reviewer, reviewerSourceId: input.reviewerSourceId,
    reviewerAssignmentId: input.reviewerAssignmentId });
  return { delivery, start, input };
}

/** 一个交付版本只允许一条生效验收；退回后要重新验收必须先交新版本。 */
function requireUnreviewed(database: ServiceDatabase, deliveryId: string): void {
  const existing = database.get<{ id: string }>(
    "SELECT id FROM review WHERE delivery_id = ? AND effective = 1", [deliveryId]);
  if (existing) fail("CONFLICT_VERSION");
}

/** 写入验收记录；导入记录只落待核，不进入完成数。 */
export function recordReview(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<Review> {
  if (context.entry !== "main-process") fail("PERMISSION_DENIED");
  const target = readReviewTarget(database, request.params);
  const effective = target.input.origin === "user";
  if (effective) requireUnreviewed(database, target.delivery.id);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  database.run(`INSERT INTO review
    (id, project_id, delivery_id, start_report_id, object_version, content_sha256, conclusion, scope, limits,
     basis_refs_json, reviewer, reviewer_source_id, reviewer_assignment_id, origin, effective, entry, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, target.input.projectId, target.delivery.id, target.start.id, target.delivery.delivery_version,
      target.input.contentSha256, target.input.conclusion, target.input.scope, target.input.limits,
      JSON.stringify(target.input.basisRefs), target.input.reviewer, target.input.reviewerSourceId,
      target.input.reviewerAssignmentId, target.input.origin, effective ? 1 : 0, context.entry, createdAt]);
  recordChange(database, { projectId: target.input.projectId, entry: context.entry, action: "review.record",
    objectType: "review", objectId: id, fromRevision: null, toRevision: null, result: "succeeded",
    reason: effective ? `验收${target.input.conclusion === "passed" ? "通过" : "退回"}` : "历史导入待核" });
  deriveNotices(database, target.input.projectId);
  return { objectId: id, revision: null, data: { id, ...target.input, startReportId: target.start.id,
    objectVersion: target.delivery.delivery_version, effective, entry: context.entry, createdAt } };
}
