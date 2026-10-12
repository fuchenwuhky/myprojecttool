import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { optionalText, readLimit, requireText } from "../../contracts/common/validate.js";
import type { ObservationKind, ObservationPage, ObservationSummary } from "../../contracts/observation/observation.js";
import type { ObservationRow } from "../permissions/rows.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 把存储行映射成共用观察摘要；不含提示词、回答正文、工具参数或命令文本。 */
function toSummary(row: ObservationRow): ObservationSummary {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, runId: row.run_id, bindingId: row.binding_id,
    sourceId: row.source_id, kind: row.kind as ObservationKind, eventSequence: row.event_sequence,
    occurredAt: row.occurred_at, receivedAt: row.received_at, summary: row.summary,
    pendingReview: row.pending_review === 1, duplicateCount: row.duplicate_count };
}

/** 列出观察摘要；本期没有写入者，返回空列表而不是把未知显示为已观察。 */
export function listObservations(database: ServiceDatabase, request: RequestEnvelope): ObservationPage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const taskId = optionalText(request.params.taskId, 64);
  const runId = optionalText(request.params.runId, 64);
  const limit = readLimit(request.params.limit);
  const rows = database.all<ObservationRow>(
    `SELECT * FROM observation WHERE project_id = ? AND (? IS NULL OR task_id = ?) AND (? IS NULL OR run_id = ?)
     ORDER BY received_at DESC LIMIT ?`, [projectId, taskId, taskId, runId, runId, limit]);
  return { items: rows.map(toSummary), nextCursor: null };
}
