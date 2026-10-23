/**
 * @file ingest.ts
 * @description 把 Gemini/Antigravity 消息批量写入 observation：一次扫描目录，按时间毫秒去重，
 *  重复扫描不重复落库；只读消息文件。
 */
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { storeObservation } from "../../../service/observations/observation.js";
import { readGeminiMessages } from "./read.js";

/** 一次入库结果。 */
export interface GeminiIngestResult {
  readonly scanned: number;
  readonly stored: number;
  readonly duplicates: number;
}

/** 批量入库；`sequence` 取消息时间毫秒，天然去重。 */
export function ingestGeminiMessages(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly rootDir: string;
}): GeminiIngestResult {
  const events = readGeminiMessages(options.rootDir);
  let stored = 0;
  let duplicates = 0;
  for (const event of events) {
    const outcome = storeObservation(database, { sourceId: options.sourceId, sessionRef: options.sessionRef,
      kind: "tool_activity", eventSequence: event.sequence, occurredAt: event.occurredAt,
      summary: event.summary, bindingVersion: null });
    if (outcome.duplicate) duplicates += 1;
    else stored += 1;
  }
  return { scanned: events.length, stored, duplicates };
}
