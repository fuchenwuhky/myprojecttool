/**
 * @file read.ts
 * @description `scan.list` 读取：未给批次时按项目列最近批次，给了批次时按时间分页列逐项结果。
 *  只读账本，不触发扫描；游标只含排序键，不含业务内容。
 */
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { decodeCursor, encodeCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireText } from "../../contracts/common/validate.js";
import type { ScanBatchSummary, ScanEntryView, ScanListResult } from "../../contracts/scan/scan.js";
import { requireProject } from "../permissions/scope.js";
import type { ScanBatchRow, ScanEntryRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";
import { toBatchSummary } from "./ledger.js";

/** 读取并校验分页游标；非法游标按输入错误拒绝。 */
function readCursor(value: unknown): string[] | null {
  const cursor = optionalText(value, 512);
  if (cursor === null) return null;
  const keys = decodeCursor(cursor, 2);
  if (keys === null) fail("INVALID_INPUT");
  return keys;
}

/** 把逐项存储行映射成读模型。 */
function toEntry(row: ScanEntryRow): ScanEntryView {
  return { id: row.id, batchId: row.batch_id, itemRef: row.item_ref, label: row.label,
    category: row.category as ScanEntryView["category"], reason: row.reason, format: row.format,
    occurredAt: row.occurred_at, recordedAt: row.recorded_at, observationId: row.observation_id };
}

/** 单批次逐项分页的查询条件。 */
interface EntryQuery {
  readonly projectId: string;
  readonly batchId: string;
  readonly limit: number;
  readonly keys: string[] | null;
}

/** 最近批次分页的查询条件。 */
interface BatchQuery {
  readonly projectId: string;
  readonly sourceId: string | null;
  readonly limit: number;
  readonly keys: string[] | null;
}

/** 读取指定批次的逐项页；批次必须属于本项目。 */
function entriesOf(database: ServiceDatabase,
  query: EntryQuery): { batch: ScanBatchSummary; items: ScanEntryView[]; nextCursor: string | null } {
  const { projectId, batchId, limit, keys } = query;
  const row = database.get<ScanBatchRow>("SELECT * FROM scan_batch WHERE id = ? AND project_id = ?", [batchId, projectId]);
  if (!row) fail("NOT_FOUND");
  const rows = keys === null
    ? database.all<ScanEntryRow>("SELECT * FROM scan_entry WHERE batch_id = ? ORDER BY recorded_at, id LIMIT ?", [batchId, limit + 1])
    : database.all<ScanEntryRow>("SELECT * FROM scan_entry WHERE batch_id = ? AND (recorded_at, id) > (?, ?) ORDER BY recorded_at, id LIMIT ?",
      [batchId, keys[0], keys[1], limit + 1]);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return { batch: toBatchSummary(row), items: rows.slice(0, limit).map(toEntry),
    nextCursor: last === undefined ? null : encodeCursor([last.recorded_at, last.id]) };
}

/** 列出最近批次；可按来源过滤，返回顺序与分页键都是开始时间倒序。 */
function batchesOf(database: ServiceDatabase,
  query: BatchQuery): { batches: ScanBatchSummary[]; nextCursor: string | null } {
  const { projectId, sourceId, limit, keys } = query;
  const filter = "WHERE project_id = ? AND (? IS NULL OR source_id = ?)";
  const args = [projectId, sourceId, sourceId];
  const rows = keys === null
    ? database.all<ScanBatchRow>(`SELECT * FROM scan_batch ${filter} ORDER BY started_at DESC, id DESC LIMIT ?`,
      [...args, limit + 1])
    : database.all<ScanBatchRow>(`SELECT * FROM scan_batch ${filter} AND (started_at, id) < (?, ?) ORDER BY started_at DESC, id DESC LIMIT ?`,
      [...args, keys[0], keys[1], limit + 1]);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return { batches: rows.slice(0, limit).map(toBatchSummary),
    nextCursor: last === undefined ? null : encodeCursor([last.started_at, last.id]) };
}

/** 读取扫描账本：批次清单或单批次逐项页；批次不存在按未找到拒绝。 */
export function listScanLedger(database: ServiceDatabase, request: RequestEnvelope): ScanListResult {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const limit = readLimit(request.params.limit);
  const keys = readCursor(request.params.cursor);
  const batchId = optionalText(request.params.batchId, 64);
  if (batchId === null) {
    const page = batchesOf(database, { projectId, sourceId: optionalText(request.params.sourceId, 64), limit, keys });
    return { batchId: null, batch: null, batches: page.batches, items: [], nextCursor: page.nextCursor };
  }
  const page = entriesOf(database, { projectId, batchId, limit, keys });
  return { batchId, batch: page.batch, batches: [], items: page.items, nextCursor: page.nextCursor };
}
