/**
 * @file ingest.ts
 * @description 把 Codex 会话日志增量写入 observation：按字节偏移读取、按内容键去重，
 *  原地改写记修订；游标只在结果落稳后前进，轮转或截断时从头重读。
 */
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { readOffsetState, resolveOffset, writeOffsetState } from "../offset.js";
import { countOutcome, emptyCounts, itemRefOf, problemOutcome, storeEventItem, type ItemOutcome,
  type ScanCounts } from "../store.js";
import { readCodexLog } from "./read.js";

/** 一次入库结果：新增、重复、更新、坏行、新偏移与逐项结果。 */
export interface CodexIngestResult extends ScanCounts {
  readonly stored: number;
  readonly errors: number;
  readonly rejected: number;
  readonly missing: number;
  readonly nextOffset: number;
  readonly items: readonly ItemOutcome[];
  readonly offsetPersisted: boolean;
}

/** 日志类型映射到允许的观察类型；`session_meta` 记为会话开始。 */
function kindOf(type: string): "session_start" | "tool_activity" {
  return type === "session_meta" ? "session_start" : "tool_activity";
}

/** 把问题行转成账本项；标签只含会话与行号。 */
function problemItem(sessionRef: string, problem: { lineNo: number; contentKey: string;
  category: "failed" | "rejected"; reason: string }): ItemOutcome {
  return problemOutcome(itemRefOf(sessionRef, null, problem.contentKey), `${sessionRef}#${problem.lineNo}`,
    problem.category, problem.reason);
}

/** 增量读取一个 Codex 日志并入库；返回新偏移与逐项结果。 */
export function ingestCodexLog(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly logPath: string; readonly offsetPath: string;
}): CodexIngestResult {
  const resolved = resolveOffset(options.logPath, readOffsetState(options.offsetPath));
  const result = readCodexLog(options.logPath, resolved.offset);
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  if (resolved.rotated) {
    const rotated = problemOutcome(itemRefOf(options.sessionRef, null, "rotated"), `${options.sessionRef}#rotated`,
      "missing", "LOG_ROTATED");
    items.push(rotated);
    countOutcome(counts, rotated);
  }
  for (const problem of result.problems) {
    const item = problemItem(options.sessionRef, problem);
    items.push(item);
    countOutcome(counts, item);
  }
  for (const event of result.events) {
    const item = storeEventItem(database, { sourceId: options.sourceId, sessionRef: options.sessionRef,
      kind: kindOf(event.kind), eventSequence: event.sequence, occurredAt: event.occurredAt,
      summary: event.summary, contentKey: event.contentKey, label: `${options.sessionRef}#${event.lineNo}` });
    items.push(item);
    countOutcome(counts, item);
  }
  counts.discovered = items.length;
  counts.supported = result.events.length;
  const offsetPersisted = writeOffsetState(options.offsetPath, result.nextOffset, options.logPath);
  return { ...counts, stored: counts.succeeded, errors: counts.failed, rejected: counts.rejected,
    missing: counts.missing, nextOffset: result.nextOffset, items, offsetPersisted };
}
