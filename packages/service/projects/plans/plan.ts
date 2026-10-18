import { createHash, randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../../contracts/common/protocol.js";
import { fail } from "../../../contracts/common/result.js";
import { optionalText, requireRecordList, requireText } from "../../../contracts/common/validate.js";
import { PLAN_CONTENT_MAX_BYTES, PLAN_STAGE_MAX_COUNT, type PlanRevision, type PlanStage,
  type PlanStageInput } from "../../../contracts/project/plan.js";
import { recordChange } from "../../audit/audit.js";
import type { PlanRevisionRow, PlanStageRow } from "../../permissions/rows.js";
import { readTaskById, requirePlanRevision } from "../../permissions/scope.js";
import type { ServiceDatabase } from "../../storage/database.js";
import { findSuspectedSecret } from "./secret-scan.js";
import type { OperationOutcome } from "../../operations/result.js";

/** 读取计划版本的阶段，按登记顺序返回。 */
function listStages(database: ServiceDatabase, revisionId: string): PlanStage[] {
  return database.all<PlanStageRow>("SELECT * FROM plan_stage WHERE plan_revision_id = ? ORDER BY ordinal", [revisionId])
    .map(/** 逐项映射为共用阶段类型。 */ (row) => ({ id: row.id, ordinal: row.ordinal, name: row.name,
      sourceLocation: row.source_location, completionCondition: row.completion_condition }));
}

/** 把存储行映射成共用计划版本类型，并附上实际阶段。 */
export function toPlanRevision(database: ServiceDatabase, row: PlanRevisionRow): PlanRevision {
  return { id: row.id, taskId: row.task_id, documentId: row.document_id, versionLabel: row.version_label,
    revisionNumber: row.revision_number, parentRevisionId: row.parent_revision_id, content: row.content,
    contentHash: row.content_hash, contentBytes: row.content_bytes, originNote: row.origin_note,
    createdAt: row.created_at, stages: listStages(database, row.id) };
}

/** 校验计划核对文本：必须非空、UTF-8 字节不超过上限、不含疑似凭证，并计算内容校验值。 */
function readPlanContent(value: unknown): { content: string; contentBytes: number; contentHash: string } {
  const content = requireText(value, PLAN_CONTENT_MAX_BYTES);
  const bytes = Buffer.from(content, "utf8");
  if (bytes.byteLength > PLAN_CONTENT_MAX_BYTES) fail("LIMIT_EXCEEDED");
  if (findSuspectedSecret(content) !== null) fail("INVALID_INPUT");
  return { content, contentBytes: bytes.byteLength, contentHash: createHash("sha256").update(bytes).digest("hex") };
}

/** 校验阶段输入：每项必须有名称、原文位置与完成条件，顺序按提交顺序确定。 */
function readStages(value: unknown): PlanStageInput[] {
  const records = requireRecordList(value, PLAN_STAGE_MAX_COUNT);
  if (records.length === 0) fail("INVALID_INPUT");
  return records.map(/** 逐项校验三个必要字段，不跳过不合法项。 */ (record) => ({
    name: requireText(record.name, 200), sourceLocation: requireText(record.sourceLocation, 300),
    completionCondition: requireText(record.completionCondition, 300) }));
}

/** 读取某文档的最新版本；没有版本时返回 undefined，由调用方决定拒绝方式。 */
function latestRevision(database: ServiceDatabase, taskId: string, documentId: string | null): PlanRevisionRow | undefined {
  const sql = documentId === null
    ? "SELECT * FROM plan_revision WHERE task_id = ? ORDER BY created_at DESC, revision_number DESC LIMIT 1"
    : "SELECT * FROM plan_revision WHERE task_id = ? AND document_id = ? ORDER BY revision_number DESC LIMIT 1";
  return database.get<PlanRevisionRow>(sql, documentId === null ? [taskId] : [taskId, documentId]);
}

/** 核验新版本只能接在当前最新版本之后；旧页面保存一律返回修订冲突。 */
function assertAppendable(database: ServiceDatabase, taskId: string, documentId: string, parentId: string | null): PlanRevisionRow | undefined {
  const latest = latestRevision(database, taskId, documentId);
  if (parentId === null) {
    if (latest) fail("CONFLICT_VERSION");
    return undefined;
  }
  const parent = requirePlanRevision(database, taskId, parentId);
  if (parent.document_id !== documentId) fail("SCOPE_DENIED");
  if (!latest || latest.id !== parent.id) fail("CONFLICT_VERSION");
  return latest;
}

/** 保存计划新版本；追加不可覆盖，内容校验值对应实际保存的核对文本。 */
export function savePlanRevision(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<PlanRevision> {
  const taskId = requireText(request.params.taskId, 64);
  const task = readTaskById(database, taskId);
  const documentId = requireText(request.params.documentId, 100);
  const versionLabel = requireText(request.params.versionLabel, 100);
  const originNote = requireText(request.params.originNote, 300);
  const content = readPlanContent(request.params.content);
  const stages = readStages(request.params.stages);
  const parentId = optionalText(request.params.parentRevisionId, 64);
  const latest = assertAppendable(database, taskId, documentId, parentId);
  const revisionNumber = (latest?.revision_number ?? 0) + 1;
  const id = randomUUID();
  database.run(`INSERT INTO plan_revision
    (id, task_id, document_id, version_label, revision_number, parent_revision_id, content, content_hash, content_bytes, origin_note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, taskId, documentId, versionLabel, revisionNumber, parentId, content.content, content.contentHash,
      content.contentBytes, originNote, new Date().toISOString()]);
  for (const [index, stage] of stages.entries()) {
    database.run(`INSERT INTO plan_stage (id, plan_revision_id, ordinal, name, source_location, completion_condition)
      VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), id, index + 1, stage.name, stage.sourceLocation, stage.completionCondition]);
  }
  recordChange(database, { projectId: task.project_id, entry, action: "plan.saveRevision", objectType: "plan_revision",
    objectId: id, fromRevision: latest?.revision_number ?? null, toRevision: revisionNumber, result: "succeeded", reason: null });
  const saved = database.get<PlanRevisionRow>("SELECT * FROM plan_revision WHERE id = ?", [id]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: revisionNumber, data: toPlanRevision(database, saved) };
}

/** 读取计划版本：指定编号时按编号读取，否则读取该文档或该任务的最新版本。 */
export function readPlan(database: ServiceDatabase, request: RequestEnvelope): PlanRevision {
  const taskId = requireText(request.params.taskId, 64);
  readTaskById(database, taskId);
  const revisionId = optionalText(request.params.revisionId, 64);
  if (revisionId !== null) return toPlanRevision(database, requirePlanRevision(database, taskId, revisionId));
  const row = latestRevision(database, taskId, optionalText(request.params.documentId, 100));
  if (!row) fail("NOT_FOUND");
  return toPlanRevision(database, row);
}
