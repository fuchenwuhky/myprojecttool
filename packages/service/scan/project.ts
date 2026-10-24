/**
 * @file project.ts
 * @description 项目规范扫描进账：执行 `.c01` 与证据目录检查，把每个检查项写进同一本扫描账，
 *  返回原扫描结果与批次编号；账本写入失败整体失败，不返回未入账的结果。
 */
import { scanProject, type ProjectCheck, type ScanResult } from "../dotc01/scan.js";
import type { ServiceDatabase } from "../storage/database.js";
import { appendScanEntry, finishScanBatch, startScanBatch, type BatchCounts } from "./ledger.js";

/** 把检查项按类别计数；这里的发现数等于逐项检查数。 */
function countChecks(checks: readonly ProjectCheck[]): BatchCounts {
  const succeeded = checks.filter(/** 统计通过项。 */ (item) => item.category === "succeeded").length;
  const missing = checks.filter(/** 统计缺失项。 */ (item) => item.category === "missing").length;
  const rejected = checks.filter(/** 统计拒绝项。 */ (item) => item.category === "rejected").length;
  return { discovered: checks.length, supported: checks.length - rejected, succeeded, duplicates: 0,
    updated: 0, rejected, failed: 0, missing };
}

/** 扫描项目根并把结果写进账本；返回扫描结果与本次批次编号。 */
export function scanProjectWithLedger(database: ServiceDatabase, projectId: string,
  root: string): ScanResult & { readonly batchId: string } {
  const result = scanProject(root);
  const input = { projectId, sourceId: null, agent: "project", rootDir: root };
  const batchId = startScanBatch(database, input);
  try {
    for (const check of result.checks) {
      appendScanEntry(database, batchId, input, { itemRef: check.itemRef, label: check.label,
        category: check.category, reason: check.reason, format: "c01-project-v2", occurredAt: null,
        observationId: null });
    }
    const counts = countChecks(result.checks);
    finishScanBatch(database, batchId, { status: counts.rejected + counts.missing > 0 ? "partial" : "succeeded",
      counts, reason: null });
  } catch (error) {
    finishScanBatch(database, batchId, { status: "failed", counts: { discovered: 0, supported: 0, succeeded: 0,
      duplicates: 0, updated: 0, rejected: 0, failed: 1, missing: 0 }, reason: "LEDGER_WRITE_FAILED" });
    throw error;
  }
  return { ...result, batchId };
}
