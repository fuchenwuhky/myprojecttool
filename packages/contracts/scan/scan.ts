/**
 * @file scan.ts
 * @description 扫描账本读模型：批次汇总与逐项结果按批次分页返回，供原始记录页和设置页核对。
 */

export const SCAN_CATEGORIES = ["succeeded", "duplicate", "updated", "rejected", "failed", "missing"] as const;
export type ScanCategory = typeof SCAN_CATEGORIES[number];

/** 批次汇总：发现与支持各记一个数，其余按最终类别计数。 */
export interface ScanBatchSummary {
  readonly id: string;
  readonly projectId: string;
  readonly sourceId: string | null;
  readonly agent: string;
  readonly rootDir: string;
  readonly status: "running" | "succeeded" | "partial" | "failed" | "rejected";
  readonly reason: string | null;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly discovered: number;
  readonly supported: number;
  readonly succeeded: number;
  readonly duplicates: number;
  readonly updated: number;
  readonly rejected: number;
  readonly failed: number;
  readonly missing: number;
  readonly lastSuccessAt: string | null;
}

/** 逐项结果：只保留稳定编号、短标签与类别，不存日志正文、命令或提示词。 */
export interface ScanEntryView {
  readonly id: string;
  readonly batchId: string;
  readonly itemRef: string;
  readonly label: string;
  readonly category: ScanCategory;
  readonly reason: string | null;
  readonly format: string | null;
  readonly occurredAt: string | null;
  readonly recordedAt: string;
  readonly observationId: string | null;
}

/** 批次列表或单批次分页；没有指定批次时返回批次清单，不混入条目。 */
export interface ScanListResult {
  readonly batchId: string | null;
  readonly batch: ScanBatchSummary | null;
  readonly batches: readonly ScanBatchSummary[];
  readonly items: readonly ScanEntryView[];
  readonly nextCursor: string | null;
}
