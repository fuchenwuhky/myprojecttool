/**
 * @file ingest.ts
 * @description 把 Cursor 会话转写增量写入 observation：只收授权根内的文件，按偏移读取、
 *  按内容键去重；游标在结果落稳后前进。正文先打码，摘要只写人话。
 */
import { resolve, sep } from "node:path";
import type { ServiceDatabase } from "../../service/storage/database.js";
import { readOffsetState, resolveOffset, writeOffsetState } from "../adapters/offset.js";
import { countOutcome, emptyCounts, itemRefOf, problemOutcome, storeEventItem,
  type ItemOutcome, type ScanCounts } from "../adapters/store.js";
import { readCursorTranscript } from "./read.js";

/** 一次入库结果。 */
export interface CursorIngestResult extends ScanCounts {
  readonly stored: number;
  readonly errors: number;
  readonly missing: number;
  readonly nextOffset: number;
  readonly items: readonly ItemOutcome[];
  readonly offsetPersisted: boolean;
}

/** 判断路径是否位于授权根内；只做前缀比较，符号链接由调用方保证根不可穿越。 */
export function isWithinRoot(rootDir: string, path: string): boolean {
  const root = resolve(rootDir);
  const target = resolve(path);
  return target === root || target.startsWith(`${root}${sep}`);
}

/** 记录一条越权/失败项但不入库。 */
function rejectItem(sessionRef: string, reason: string, label: string): ItemOutcome {
  return problemOutcome(itemRefOf(sessionRef, null, `reject:${reason}`), label, "rejected", reason);
}

/** 增量读取一份转写并入库；越权路径直接拒绝，不读文件。 */
export function ingestCursorTranscript(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly logPath: string;
  readonly offsetPath: string; readonly rootDir: string;
}): CursorIngestResult {
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  if (!isWithinRoot(options.rootDir, options.logPath)) {
    const item = rejectItem(options.sessionRef, "PATH_OUTSIDE_ROOT", options.sessionRef);
    items.push(item);
    countOutcome(counts, item);
    return { ...counts, stored: 0, errors: 0, missing: 0, nextOffset: 0, items, offsetPersisted: false };
  }
  const resolved = resolveOffset(options.logPath, readOffsetState(options.offsetPath));
  const result = readCursorTranscript(options.logPath, resolved.offset);
  if (resolved.rotated) {
    const rotated = problemOutcome(itemRefOf(options.sessionRef, null, "rotated"),
      `${options.sessionRef}#rotated`, "missing", "LOG_ROTATED");
    items.push(rotated);
    countOutcome(counts, rotated);
  }
  for (const problem of result.problems) {
    const item = problemOutcome(itemRefOf(options.sessionRef, problem.lineNo, problem.contentKey),
      `${options.sessionRef}#${problem.lineNo}`, problem.category, problem.reason);
    items.push(item);
    countOutcome(counts, item);
  }
  for (const event of result.events) {
    const item = storeEventItem(database, { sourceId: options.sourceId, sessionRef: options.sessionRef,
      kind: "tool_activity", eventSequence: event.sequence, occurredAt: null, summary: event.summary,
      contentKey: event.contentKey, label: `${options.sessionRef}#${event.lineNo}` });
    items.push(item);
    countOutcome(counts, item);
  }
  counts.discovered = items.length;
  counts.supported = result.events.length;
  const offsetPersisted = writeOffsetState(options.offsetPath, result.nextOffset, options.logPath);
  return { ...counts, stored: counts.succeeded, errors: counts.failed, missing: counts.missing,
    nextOffset: result.nextOffset, items, offsetPersisted };
}
