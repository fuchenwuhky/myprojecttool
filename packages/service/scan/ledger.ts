/**
 * @file ledger.ts
 * @description 扫描账本写入：批次先落运行态，逐项只记最终类别与短标签，结束后写汇总与最后成功时间。
 *  这里不保存日志正文、命令或提示词；计数由调用方按实际处理结果提供。
 */
import { randomUUID } from "node:crypto";
import type { ScanBatchSummary, ScanCategory } from "../../contracts/scan/scan.js";
import type { ScanBatchRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 一个批次的归属与扫描根。 */
export interface BatchInput {
  readonly projectId: string;
  readonly sourceId: string | null;
  readonly agent: string;
  readonly rootDir: string;
}

/** 逐项结果输入；标签与原因会被截短，不允许带入正文。 */
export interface ScanEntryInput {
  readonly itemRef: string;
  readonly label: string;
  readonly category: ScanCategory;
  readonly reason: string | null;
  readonly format: string | null;
  readonly occurredAt: string | null;
  readonly observationId: string | null;
}

/** 批次结束输入：最终状态、计数与失败原因。 */
export interface FinishInput {
  readonly status: ScanBatchSummary["status"];
  readonly counts: BatchCounts;
  readonly reason: string | null;
}

/** 批次汇总计数；发现与支持之外都按最终类别计。 */
export interface BatchCounts {
  readonly discovered: number;
  readonly supported: number;
  readonly succeeded: number;
  readonly duplicates: number;
  readonly updated: number;
  readonly rejected: number;
  readonly failed: number;
  readonly missing: number;
}

/** 截短到上限并去掉换行，避免标签或原因携带正文。 */
function shortText(value: string | null, limit: number): string | null {
  if (value === null) return null;
  const flat = value.replace(/[\r\n\t]+/g, " ").trim();
  return flat.length > limit ? flat.slice(0, limit) : flat;
}

/** 开始一个批次；返回编号供逐项写入与结束使用。 */
export function startScanBatch(database: ServiceDatabase, input: BatchInput): string {
  const id = randomUUID();
  database.run(`INSERT INTO scan_batch
    (id, project_id, source_id, agent, root_dir, status, reason, started_at)
    VALUES (?, ?, ?, ?, ?, 'running', NULL, ?)`,
    [id, input.projectId, input.sourceId, input.agent, input.rootDir, new Date().toISOString()]);
  return id;
}

/** 追加一条逐项结果；标签与原因截短，正文类字段不在此出现。 */
export function appendScanEntry(database: ServiceDatabase, batchId: string,
  input: BatchInput, entry: ScanEntryInput): void {
  database.run(`INSERT INTO scan_entry
    (id, batch_id, project_id, source_id, agent, item_ref, label, category, reason, format, occurred_at, recorded_at, observation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [randomUUID(), batchId, input.projectId, input.sourceId, input.agent, entry.itemRef.slice(0, 128),
      shortText(entry.label, 120) ?? entry.itemRef.slice(0, 40), entry.category, shortText(entry.reason, 120),
      shortText(entry.format, 60), entry.occurredAt, new Date().toISOString(), entry.observationId]);
}

/** 把存储行映射成批次汇总；计数直接取实际落库值。 */
export function toBatchSummary(row: ScanBatchRow): ScanBatchSummary {
  return { id: row.id, projectId: row.project_id, sourceId: row.source_id, agent: row.agent, rootDir: row.root_dir,
    status: row.status as ScanBatchSummary["status"], reason: row.reason, startedAt: row.started_at,
    finishedAt: row.finished_at, discovered: row.discovered, supported: row.supported, succeeded: row.succeeded,
    duplicates: row.duplicates, updated: row.updated, rejected: row.rejected, failed: row.failed,
    missing: row.missing, lastSuccessAt: row.last_success_at };
}

/** 结束批次：写状态、失败原因、汇总计数与本次最后成功时间；批次不存在按未找到拒绝。 */
export function finishScanBatch(database: ServiceDatabase, batchId: string,
  input: FinishInput): ScanBatchSummary {
  const { status, counts } = input;
  const finishedAt = new Date().toISOString();
  const lastSuccessAt = counts.succeeded + counts.duplicates + counts.updated > 0 ? finishedAt : null;
  const changes = database.run(`UPDATE scan_batch SET status = ?, reason = ?, finished_at = ?,
    discovered = ?, supported = ?, succeeded = ?, duplicates = ?, updated = ?, rejected = ?, failed = ?, missing = ?,
    last_success_at = COALESCE(?, last_success_at) WHERE id = ?`,
    [status, shortText(input.reason, 120), finishedAt, counts.discovered, counts.supported, counts.succeeded,
      counts.duplicates, counts.updated, counts.rejected, counts.failed, counts.missing, lastSuccessAt, batchId]);
  if (changes === 0) throw new Error("SCAN_BATCH_NOT_FOUND");
  const row = database.get<ScanBatchRow>("SELECT * FROM scan_batch WHERE id = ?", [batchId]);
  if (!row) throw new Error("SCAN_BATCH_NOT_FOUND");
  return toBatchSummary(row);
}
