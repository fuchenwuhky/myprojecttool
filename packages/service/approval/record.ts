/**
 * @file record.ts
 * @description 批准记录：计划批准与路线批准分开记，每条绑定对象版本、内容哈希与依据来源；
 *  只有可信用户入口能写，历史文件导入只落成待核，不自动生效。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText } from "../../contracts/common/validate.js";
import { APPROVAL_DECISIONS, APPROVAL_KINDS, RECORD_ORIGINS, type Approval, type ApprovalDecision,
  type ApprovalKind, type RecordOrigin } from "../../contracts/report/approval.js";
import { recordChange } from "../audit/audit.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 已校验的批准输入。 */
interface ApprovalInput {
  readonly projectId: string;
  readonly kind: ApprovalKind;
  readonly objectId: string;
  readonly objectVersion: string;
  readonly contentSha256: string;
  readonly decision: ApprovalDecision;
  readonly scope: string;
  readonly limits: string | null;
  readonly basisRef: string;
  readonly sourceRef: string;
  readonly origin: RecordOrigin;
}

/** 读取并校验批准输入；内容哈希必须是 64 位十六进制，不接受空或缩短值。 */
function readApprovalInput(database: ServiceDatabase, params: Record<string, unknown>): ApprovalInput {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const contentSha256 = requireText(params.contentSha256, 64).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(contentSha256)) fail("INVALID_INPUT");
  return { projectId, kind: requireEnum(params.kind, APPROVAL_KINDS),
    objectId: requireText(params.objectId, 120), objectVersion: requireText(params.objectVersion, 120),
    contentSha256, decision: requireEnum(params.decision, APPROVAL_DECISIONS),
    scope: requireText(params.scope, 500), limits: optionalText(params.limits, 500),
    basisRef: requireText(params.basisRef, 300), sourceRef: requireText(params.sourceRef, 300),
    origin: requireEnum(params.origin, RECORD_ORIGINS) };
}

/** 同一对象版本只允许一条生效批准；已有生效记录时拒绝，不靠覆盖改写历史。 */
function requireFreeSlot(database: ServiceDatabase, input: ApprovalInput): void {
  const existing = database.get<{ id: string }>(
    "SELECT id FROM approval WHERE project_id = ? AND kind = ? AND object_id = ? AND object_version = ? AND effective = 1",
    [input.projectId, input.kind, input.objectId, input.objectVersion]);
  if (existing) fail("CONFLICT_VERSION");
}

/** 写入批准记录；仅主进程可信用户入口有效，导入记录只待核。 */
export function recordApproval(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<Approval> {
  if (context.entry !== "main-process") fail("PERMISSION_DENIED");
  const input = readApprovalInput(database, request.params);
  const effective = input.origin === "user";
  if (effective) requireFreeSlot(database, input);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  database.run(`INSERT INTO approval
    (id, project_id, kind, object_id, object_version, content_sha256, decision, scope, limits, basis_ref,
     source_ref, origin, effective, entry, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.projectId, input.kind, input.objectId, input.objectVersion, input.contentSha256, input.decision,
      input.scope, input.limits, input.basisRef, input.sourceRef, input.origin, effective ? 1 : 0,
      context.entry, createdAt]);
  recordChange(database, { projectId: input.projectId, entry: context.entry, action: "approval.record",
    objectType: "approval", objectId: id, fromRevision: null, toRevision: null, result: "succeeded",
    reason: effective ? `${input.kind} 批准生效` : `${input.kind} 历史导入待核` });
  return { objectId: id, revision: null, data: { id, ...input, effective, entry: context.entry, createdAt } };
}
