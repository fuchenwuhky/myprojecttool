/**
 * @file ingest.ts
 * @description 把 Codex 会话日志增量写入 observation：偏移复用通用实现，按 `ordinal` 去重，
 *  `session_meta` 记为会话开始，其余记工具活动。
 */
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { storeObservation } from "../../../service/observations/observation.js";
import { readCodexLog, type CodexEvent } from "./read.js";
import { readOffset, writeOffset } from "../qoder/ingest.js";

/** 一次入库结果。 */
export interface CodexIngestResult {
  readonly stored: number;
  readonly errors: number;
  readonly nextOffset: number;
}

/** 日志类型映射到允许的观察类型。 */
function kindOf(type: string): "session_start" | "tool_activity" {
  return type === "session_meta" ? "session_start" : "tool_activity";
}

/** 落一条事件；缺序号无法去重时跳过。 */
function storeEvent(database: ServiceDatabase, sourceId: string, sessionRef: string, event: CodexEvent): boolean {
  if (event.sequence === null) return false;
  storeObservation(database, { sourceId, sessionRef, kind: kindOf(event.kind), eventSequence: event.sequence,
    occurredAt: event.occurredAt, summary: event.summary, bindingVersion: null });
  return true;
}

/** 增量读取一个 Codex 日志并入 observation。 */
export function ingestCodexLog(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly logPath: string; readonly offsetPath: string;
}): CodexIngestResult {
  const offset = readOffset(options.offsetPath);
  const result = readCodexLog(options.logPath, offset);
  let stored = 0;
  let errors = result.errors;
  for (const event of result.events) {
    if (storeEvent(database, options.sourceId, options.sessionRef, event)) stored += 1;
    else errors += 1;
  }
  writeOffset(options.offsetPath, result.nextOffset);
  return { stored, errors, nextOffset: result.nextOffset };
}
