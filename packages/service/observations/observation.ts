import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireText } from "../../contracts/common/validate.js";
import type { ObservationKind, ObservationPage, ObservationSummary } from "../../contracts/observation/observation.js";
import type { ObservationRow, RunBindingRow, RunRow, SourceRow } from "../permissions/rows.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 一条已通过边界校验的观察提交；字段都在白名单内，不含提示词、参数或正文。 */
export interface ObservationInput {
  readonly sourceId: string;
  readonly kind: ObservationKind;
  readonly eventSequence: number | null;
  readonly occurredAt: string | null;
  readonly summary: string;
  readonly sessionRef: string;
  readonly bindingVersion: { readonly runId: string; readonly bindingId: string } | null;
}

/** 保存结果：新记录编号、是否进入待核对区、是否为重复接收。 */
export interface StoreOutcome {
  readonly observationId: string;
  readonly pendingReview: boolean;
  readonly duplicate: boolean;
}

/** 绑定归属解析结果；没有运行或绑定版本不一致都按待核对处理。 */
interface BindingResolution {
  readonly runId: string | null;
  readonly taskId: string | null;
  readonly bindingId: string | null;
  readonly matched: boolean;
}

/** 把存储行映射成共用观察摘要；不含提示词、回答正文、工具参数或命令文本。 */
function toSummary(row: ObservationRow): ObservationSummary {
  return { id: row.id, projectId: row.project_id, taskId: row.task_id, runId: row.run_id, bindingId: row.binding_id,
    sourceId: row.source_id, sessionRef: row.session_ref, kind: row.kind as ObservationKind,
    eventSequence: row.event_sequence, occurredAt: row.occurred_at, receivedAt: row.received_at, summary: row.summary,
    pendingReview: row.pending_review === 1, duplicateCount: row.duplicate_count };
}

/** 列出观察摘要；没有写入者时返回空列表而不是把未知显示为已观察。 */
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

/** 解析提交的绑定归属：没有运行、没有当前绑定或绑定版本不一致都按待核对处理。 */
function resolveBinding(database: ServiceDatabase, input: ObservationInput): BindingResolution {
  const run = database.get<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_ref = ?",
    [input.sourceId, input.sessionRef]);
  if (!run) return { runId: null, taskId: null, bindingId: null, matched: false };
  const binding = database.get<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [run.id]);
  if (!binding || input.bindingVersion === null) return { runId: run.id, taskId: null, bindingId: null, matched: false };
  const matched = input.bindingVersion.runId === run.id && input.bindingVersion.bindingId === binding.id;
  return { runId: run.id, taskId: matched ? run.task_id : null, bindingId: matched ? binding.id : null, matched };
}

/** 查找同一来源、同一会话与同一事件顺序的已有记录；事件顺序缺失时不判重复。 */
function findDuplicate(database: ServiceDatabase, input: ObservationInput): ObservationRow | undefined {
  if (input.eventSequence === null) return undefined;
  return database.get<ObservationRow>(
    "SELECT * FROM observation WHERE source_id = ? AND session_ref = ? AND event_sequence = ?",
    [input.sourceId, input.sessionRef, input.eventSequence]);
}

/** 保存一条观察摘要：先确定唯一绑定，无法确定时进入待核对区，落盘后才算成功。 */
export function storeObservation(database: ServiceDatabase, input: ObservationInput): StoreOutcome {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [input.sourceId]);
  if (!source) fail("SOURCE_UNAVAILABLE");
  const existing = findDuplicate(database, input);
  if (existing) {
    database.run("UPDATE observation SET duplicate_count = duplicate_count + 1 WHERE id = ?", [existing.id]);
    return { observationId: existing.id, pendingReview: existing.pending_review === 1, duplicate: true };
  }
  const resolution = resolveBinding(database, input);
  const id = randomUUID();
  database.run(`INSERT INTO observation
    (id, project_id, task_id, run_id, binding_id, source_id, session_ref, kind, event_sequence, occurred_at, received_at, summary, pending_review, duplicate_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [id, source.project_id, resolution.taskId, resolution.runId, resolution.bindingId, input.sourceId, input.sessionRef,
      input.kind, input.eventSequence, input.occurredAt, new Date().toISOString(), input.summary,
      resolution.matched ? 0 : 1]);
  return { observationId: id, pendingReview: !resolution.matched, duplicate: false };
}
