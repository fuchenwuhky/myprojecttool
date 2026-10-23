/**
 * @file ingest.ts
 * @description 把 Qoder 会话日志增量写入 observation 表：按字节偏移读取、按事件序号去重，
 *  偏移持久化在数据目录；解析失败只计数，不阻断其他事件。
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { storeObservation } from "../../../service/observations/observation.js";
import { readQoderLog } from "./read.js";

/** 一次入库结果：新增、重复、坏行与新偏移。 */
export interface IngestResult {
  readonly stored: number;
  readonly duplicates: number;
  readonly errors: number;
  readonly nextOffset: number;
}

/** 读取偏移文件；缺失或损坏按 0 处理。 */
export function readOffset(path: string): number {
  if (!existsSync(path)) return 0;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { offset?: unknown };
    return typeof parsed.offset === "number" && parsed.offset >= 0 ? parsed.offset : 0;
  } catch {
    return 0;
  }
}

/** 写入偏移文件；失败不抛出，下次会重读已入库事件并靠序号去重。 */
export function writeOffset(path: string, offset: number): void {
  try {
    writeFileSync(path, `${JSON.stringify({ offset, updatedAt: new Date().toISOString() })}\n`, "utf8");
  } catch { /* 偏移写入失败时依赖事件序号去重 */ }
}

/** 把日志类型映射到允许的四类观察类型；摘要里仍保留原始类型。 */
function toObservationKind(type: string): "session_start" | "tool_activity" {
  return type.includes("session") && type.includes("start") ? "session_start" : "tool_activity";
}

/** 把一条日志事件落库；缺序号的事件无法去重，直接跳过并计为坏行。 */
function storeEvent(database: ServiceDatabase, sourceId: string, sessionRef: string,
  event: { occurredAt: string; kind: string; summary: string; sequence: number | null }): boolean {
  if (event.sequence === null) return false;
  storeObservation(database, {
    sourceId, sessionRef, kind: toObservationKind(event.kind), eventSequence: event.sequence,
    occurredAt: event.occurredAt, summary: event.summary, bindingVersion: null });
  return true;
}

/** 增量读取一个日志文件并入库；返回新偏移供下次调用。 */
export function ingestQoderLog(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly sessionRef: string; readonly logPath: string; readonly offsetPath: string;
}): IngestResult {
  const offset = readOffset(options.offsetPath);
  const result = readQoderLog(options.logPath, offset);
  let stored = 0;
  let duplicates = 0;
  let errors = result.errors;
  for (const event of result.events) {
    const inserted = storeEvent(database, options.sourceId, options.sessionRef, event);
    if (!inserted) errors += 1;
    else stored += 1;
  }
  writeOffset(options.offsetPath, result.nextOffset);
  return { stored, duplicates, errors, nextOffset: result.nextOffset };
}
