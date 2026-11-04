/**
 * @file agent.ts
 * @description 智能体目录扫描进账：先按工具登记检查许可与格式，再执行扫描，
 *  把逐项结果写进扫描账本并给出批次状态；账本写入失败整体失败，不返回未入账结果。
 */
import type { ItemOutcome, ScanCounts } from "../../collectors/adapters/store.js";
import { findTool } from "../../collectors/registry/tools.js";
import { fail } from "../../contracts/common/result.js";
import type { ServiceDatabase } from "../storage/database.js";
import { toolAgentOf, type AgentKind } from "../agents/kinds.js";
import { appendScanEntry, finishScanBatch, startScanBatch } from "./ledger.js";

/** 一个智能体扫描批次的输入。 */
export interface AgentScanInput {
  readonly projectId: string;
  readonly sourceId: string;
  readonly agent: AgentKind;
  readonly rootDir: string;
}

/** 扫描器返回的最小结果；具体适配器结果结构兼容此形状。 */
export interface AgentRootScan extends ScanCounts {
  readonly stored: number;
  readonly items: readonly ItemOutcome[];
}

/** 按计数决定批次状态：有成功也有问题记部分，全部无成功记失败。 */
function statusOf(counts: ScanCounts): "succeeded" | "partial" | "failed" {
  const good = counts.succeeded + counts.duplicates + counts.updated;
  const problems = counts.rejected + counts.failed + counts.missing;
  if (problems === 0) return "succeeded";
  return good > 0 ? "partial" : "failed";
}

/** 执行扫描并记账；工具未登记或许可被拒时直接拒绝。 */
export function recordAgentScan<T extends AgentRootScan>(database: ServiceDatabase,
  input: AgentScanInput, run: () => T): T & { readonly batchId: string } {
  const tool = findTool(toolAgentOf(input.agent));
  if (tool === null) fail("INVALID_INPUT");
  if (tool.licenseStatus === "denied") fail("SCOPE_DENIED");
  const batchId = startScanBatch(database, input);
  let result: T;
  try {
    result = run();
  } catch (error) {
    finishScanBatch(database, batchId, { status: "failed", counts: { discovered: 0, supported: 0, succeeded: 0,
      duplicates: 0, updated: 0, rejected: 0, failed: 1, missing: 0 }, reason: "SCAN_FAILED" });
    throw error;
  }
  try {
    for (const item of result.items) {
      appendScanEntry(database, batchId, input, { itemRef: item.itemRef, label: item.label,
        category: item.category, reason: item.reason, format: tool.format, occurredAt: item.occurredAt,
        observationId: item.observationId });
    }
    finishScanBatch(database, batchId, { status: statusOf(result), counts: result, reason: null });
  } catch (error) {
    finishScanBatch(database, batchId, { status: "failed", counts: { discovered: 0, supported: 0, succeeded: 0,
      duplicates: 0, updated: 0, rejected: 0, failed: 1, missing: 0 }, reason: "LEDGER_WRITE_FAILED" });
    throw error;
  }
  return { ...result, batchId };
}
