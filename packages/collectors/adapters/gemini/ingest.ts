/**
 * @file ingest.ts
 * @description 把 Gemini/Antigravity 消息批量写入 observation：按消息身份去重，
 *  同一消息内容变化记为修订；只读消息文件，不保存正文。
 */
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { countOutcome, emptyCounts, itemRefOf, problemOutcome, storeEventItem, type ItemOutcome,
  type ScanCounts } from "../store.js";
import { readGeminiMessages } from "./read.js";

/** 一次入库结果：扫描数、各类结果与逐项账。 */
export interface GeminiIngestResult extends ScanCounts {
  readonly scanned: number;
  readonly files: number;
  readonly stored: number;
  readonly duplicates: number;
  readonly items: readonly ItemOutcome[];
  readonly skipped: readonly string[];
}

/** 批量入库；同一消息 id 重复扫描不重复落库。 */
export function ingestGeminiMessages(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly rootDir: string;
}): GeminiIngestResult {
  const result = readGeminiMessages(options.rootDir);
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  for (const problem of result.problems) {
    const item = problemOutcome(itemRefOf(options.sessionRef, null, problem.contentKey), problem.label,
      problem.category, problem.reason);
    items.push(item);
    countOutcome(counts, item);
  }
  for (const event of result.events) {
    const item = storeEventItem(database, { sourceId: options.sourceId, sessionRef: options.sessionRef,
      kind: "tool_activity", eventSequence: event.sequence, occurredAt: event.occurredAt,
      summary: event.summary, contentKey: event.contentKey, label: event.label });
    items.push(item);
    countOutcome(counts, item);
  }
  counts.discovered = items.length;
  counts.supported = result.events.length;
  return { ...counts, scanned: result.events.length, files: result.files, stored: counts.succeeded,
    duplicates: counts.duplicates, items, skipped: result.skipped };
}
