/**
 * @file store.ts
 * @description 逐项结果落库与计数：把一次解析结果映射成成功、重复、更新、拒绝、失败或缺失，
 *  同时给出稳定项编号；原始日志正文不进入结果，也不写进观察库。
 */
import { createHash } from "node:crypto";
import type { ObservationKind } from "../../contracts/observation/observation.js";
import { storeObservation } from "../../service/observations/observation.js";
import type { ServiceDatabase } from "../../service/storage/database.js";

export type ItemCategory = "succeeded" | "duplicate" | "updated" | "rejected" | "failed" | "missing";

/** 一条源项的最终结果；标签最多 120 字，不含正文。 */
export interface ItemOutcome {
  readonly itemRef: string;
  readonly label: string;
  readonly category: ItemCategory;
  readonly reason: string | null;
  readonly occurredAt: string | null;
  readonly observationId: string | null;
}

/** 一次扫描的逐项计数；发现与支持之外都按最终类别累计。 */
export interface ScanCounts {
  discovered: number;
  supported: number;
  succeeded: number;
  duplicates: number;
  updated: number;
  rejected: number;
  failed: number;
  missing: number;
}

/** 空计数。 */
export function emptyCounts(): ScanCounts {
  return { discovered: 0, supported: 0, succeeded: 0, duplicates: 0, updated: 0, rejected: 0, failed: 0, missing: 0 };
}

/** 按最终类别累加一项；发现数由调用方在读取源项时增加。 */
export function countOutcome(counts: ScanCounts, outcome: ItemOutcome): void {
  if (outcome.category === "succeeded") counts.succeeded += 1;
  else if (outcome.category === "duplicate") counts.duplicates += 1;
  else if (outcome.category === "updated") counts.updated += 1;
  else if (outcome.category === "rejected") counts.rejected += 1;
  else if (outcome.category === "missing") counts.missing += 1;
  else counts.failed += 1;
}

/** 把一次子扫描的计数累加到总账。 */
export function addCounts(target: ScanCounts, source: ScanCounts): void {
  target.discovered += source.discovered;
  target.supported += source.supported;
  target.succeeded += source.succeeded;
  target.duplicates += source.duplicates;
  target.updated += source.updated;
  target.rejected += source.rejected;
  target.failed += source.failed;
  target.missing += source.missing;
}

/** 生成稳定项编号：会话、序号与内容键的组合，不暴露原始路径或正文。 */
export function itemRefOf(sessionRef: string, sequence: number | null, contentKey: string): string {
  return createHash("sha256").update(`${sessionRef}\u0000${sequence ?? "none"}\u0000${contentKey}`)
    .digest("hex").slice(0, 32);
}

/** 一条准备落库的事件；摘要必须是结构标签，不是正文。 */
export interface EventInput {
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly kind: ObservationKind;
  readonly eventSequence: number | null;
  readonly occurredAt: string | null;
  readonly summary: string;
  readonly contentKey: string;
  readonly label: string;
}

/** 落库一条事件并映射结果；失败向上抛出，由扫描器记为该文件失败。 */
export function storeEventItem(database: ServiceDatabase, input: EventInput): ItemOutcome {
  const outcome = storeObservation(database, { sourceId: input.sourceId, sessionRef: input.sessionRef,
    kind: input.kind, eventSequence: input.eventSequence, occurredAt: input.occurredAt, summary: input.summary,
    contentKey: input.contentKey, bindingVersion: null });
  return { itemRef: itemRefOf(input.sessionRef, input.eventSequence, input.contentKey), label: input.label,
    category: outcome.duplicate ? "duplicate" : outcome.updated ? "updated" : "succeeded",
    reason: null, occurredAt: input.occurredAt, observationId: outcome.observationId };
}

/** 构造拒绝、失败或缺失项；标签与原因都由调用方给出稳定分类，不带正文。 */
export function problemOutcome(itemRef: string, label: string, category: "rejected" | "failed" | "missing",
  reason: string): ItemOutcome {
  return { itemRef, label, category, reason, occurredAt: null, observationId: null };
}
