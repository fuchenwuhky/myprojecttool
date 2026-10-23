import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { decodeCursor, encodeCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireText } from "../../contracts/common/validate.js";
import type { ObservationKind, ObservationPage, ObservationSummary } from "../../contracts/observation/observation.js";
import type { ObservationRow, RunBindingRow, RunRow, SourceRow } from "../permissions/rows.js";
import { isProjectGrantValid, requireProject } from "../permissions/scope.js";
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

/** 列出观察摘要；按接收时间倒序、最多 limit 条，用不透明游标翻页；空列表不代表已接通。 */
/** 读取观察列表过滤条件；since 必须是可解析时间，否则按输入错误拒绝。 */
function readObservationFilters(request: RequestEnvelope): ListFilters {
  const since = optionalText(request.params.since, 40);
  if (since !== null && !Number.isFinite(Date.parse(since))) fail("INVALID_INPUT");
  return {
    taskId: optionalText(request.params.taskId, 64),
    runId: optionalText(request.params.runId, 64),
    sourceId: optionalText(request.params.sourceId, 64),
    kind: optionalText(request.params.kind, 100),
    sessionRef: optionalText(request.params.sessionRef, 300),
    pendingOnly: request.params.pendingOnly === true,
    since
  };
}

/** 分页读取观察；支持任务、运行、来源、只看待核对与起始时间过滤。 */
export function listObservations(database: ServiceDatabase, request: RequestEnvelope): ObservationPage {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const filters = readObservationFilters(request);
  const limit = readLimit(request.params.limit);
  const cursor = optionalText(request.params.cursor, 512);
  const keys = cursor === null ? null : decodeCursor(cursor, 2);
  if (cursor !== null && keys === null) fail("INVALID_INPUT");
  const filter = "WHERE project_id = ? AND (? IS NULL OR task_id = ?) AND (? IS NULL OR run_id = ?)"
    + " AND (? IS NULL OR source_id = ?) AND (? IS NULL OR kind = ?) AND (? IS NULL OR session_ref = ?)"
    + " AND (? = 0 OR pending_review = 1) AND (? IS NULL OR received_at >= ?)";
  const args = [projectId, filters.taskId, filters.taskId, filters.runId, filters.runId,
    filters.sourceId, filters.sourceId, filters.kind, filters.kind,
    filters.sessionRef, filters.sessionRef,
    filters.pendingOnly ? 1 : 0, filters.since, filters.since];
  const rows = keys === null
    ? database.all<ObservationRow>(`SELECT * FROM observation ${filter} ORDER BY received_at DESC, id DESC LIMIT ?`,
      [...args, limit + 1])
    : database.all<ObservationRow>(`SELECT * FROM observation ${filter} AND (received_at, id) < (?, ?) ORDER BY received_at DESC, id DESC LIMIT ?`,
      [...args, keys[0], keys[1], limit + 1]);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return { items: rows.slice(0, limit).map(toSummary),
    nextCursor: last === undefined ? null : encodeCursor([last.received_at, last.id]) };
}

/** 按事件类型统计项目观察数量，供记录页筛选下拉使用。 */
export function observationKinds(database: ServiceDatabase, projectId: string): readonly { kind: string; count: number }[] {
  return database.all<{ kind: string; count: number }>(
    "SELECT kind, COUNT(*) AS count FROM observation WHERE project_id = ? GROUP BY kind ORDER BY count DESC", [projectId]);
}

/** 按会话统计项目观察数量与最近时间，供记录页的会话筛选。 */
export function observationSessions(database: ServiceDatabase, projectId: string): readonly { sessionRef: string; count: number; lastAt: string | null }[] {
  return database.all<{ sessionRef: string; count: number; lastAt: string | null }>(
    "SELECT session_ref AS sessionRef, COUNT(*) AS count, MAX(occurred_at) AS lastAt FROM observation"
    + " WHERE project_id = ? AND session_ref IS NOT NULL GROUP BY session_ref ORDER BY count DESC", [projectId]);
}

/** 列表过滤条件。 */
interface ListFilters {  readonly taskId: string | null;
  readonly runId: string | null;
  readonly sourceId: string | null;
  readonly kind: string | null;
  readonly sessionRef: string | null;
  readonly pendingOnly: boolean;
  readonly since: string | null;
}

/** 解析提交的绑定归属：没有运行、没有当前绑定或绑定版本不一致都按待核对处理。 */
/** 判断事件时刻是否落在任职有效区间内：结束后的新活动不得承接，结束前的迟到历史仍可归属。 */
function withinAssignment(database: ServiceDatabase, assignmentId: string, occurredAt: string | null): boolean {
  const assignment = database.get<{ starts_at: string; ends_at: string | null; ended_at: string | null }>(
    "SELECT starts_at, ends_at, ended_at FROM assignment WHERE id = ?", [assignmentId]);
  if (!assignment) return false;
  const occurred = occurredAt ?? new Date().toISOString();
  if (occurred < assignment.starts_at) return false;
  const effectiveEnd = assignment.ended_at ?? assignment.ends_at;
  return effectiveEnd === null || occurred <= effectiveEnd;
}

/** 判断运行是否已核对（G02）：接收端独立核对会话确认事实，不依赖插件或配置过滤；
 *  声明式运行即使带着合法编号和来源身份也不得获得已确认归属。 */
function isVerifiedRun(run: RunRow): boolean {
  return run.session_check === "verified";
}

/** 解析提交的绑定归属：没有运行、没有当前绑定、版本不一致、运行未核对、来源授权已撤销
 *  或任职区间不符，一律按待核对处理（G02）。 */
function resolveBinding(database: ServiceDatabase, input: ObservationInput, source: SourceRow): BindingResolution {
  const run = database.get<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_ref = ?",
    [input.sourceId, input.sessionRef]);
  if (!run) return { runId: null, taskId: null, bindingId: null, matched: false };
  if (!isVerifiedRun(run) || !isProjectGrantValid(database, source.project_id)) {
    return { runId: run.id, taskId: null, bindingId: null, matched: false };
  }
  const binding = database.get<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [run.id]);
  if (!binding || input.bindingVersion === null) return { runId: run.id, taskId: null, bindingId: null, matched: false };
  const matched = input.bindingVersion.runId === run.id && input.bindingVersion.bindingId === binding.id;
  if (!matched || !withinAssignment(database, binding.assignment_id, input.occurredAt)) {
    return { runId: run.id, taskId: null, bindingId: null, matched: false };
  }
  return { runId: run.id, taskId: run.task_id, bindingId: binding.id, matched: true };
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
  const resolution = resolveBinding(database, input, source);
  const id = randomUUID();
  database.run(`INSERT INTO observation
    (id, project_id, task_id, run_id, binding_id, source_id, session_ref, kind, event_sequence, occurred_at, received_at, summary, pending_review, duplicate_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [id, source.project_id, resolution.taskId, resolution.runId, resolution.bindingId, input.sourceId, input.sessionRef,
      input.kind, input.eventSequence, input.occurredAt, new Date().toISOString(), input.summary,
      resolution.matched ? 0 : 1]);
  return { observationId: id, pendingReview: !resolution.matched, duplicate: false };
}
