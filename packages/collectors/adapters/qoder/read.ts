/**
 * @file read.ts
 * @description Qoder 会话日志（JSONL）解析：逐行读取 `ts/type/data`，归一化成统一事件，
 *  只读文件、按偏移增量前进；坏行计入 errors 并跳过，不影响后续行。
 */
import { readFileSync } from "node:fs";

/** 归一化事件：时间、类型、一句话摘要与日志序号（去重用）。 */
export interface AgentEvent {
  readonly occurredAt: string;
  readonly kind: string;
  readonly summary: string;
  readonly sequence: number | null;
}

/** 一次读取结果：事件、新偏移与坏行计数。 */
export interface ReadResult {
  readonly events: readonly AgentEvent[];
  readonly nextOffset: number;
  readonly errors: number;
}

/** 判断是否存在可用的 ISO 时间字符串。 */
function isIso(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** 把一行记录归一化；字段不全返回 null，由调用方计入坏行。 */
export function toQoderEvent(line: string): AgentEvent | null {
  if (line.trim().length === 0) return null;
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  const row = record as Record<string, unknown> | null;
  if (row === null || typeof row !== "object") return null;
  if (!isIso(row.ts) || typeof row.type !== "string") return null;
  const data = (row.data as Record<string, unknown> | undefined) ?? {};
  const phase = typeof data.phase === "string" ? ` · ${data.phase}` : "";
  const sequence = typeof row.seq === "number" ? row.seq : null;
  return { occurredAt: row.ts, kind: row.type, summary: `${row.type}${phase}`, sequence };
}

/** 从偏移处读取日志；返回新偏移为文件末尾，供下次增量。 */
export function readQoderLog(path: string, offset = 0): ReadResult {
  const buffer = readFileSync(path);
  const start = Math.min(offset, buffer.length);
  const text = buffer.subarray(start).toString("utf8");
  const events: AgentEvent[] = [];
  let errors = 0;
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    const event = toQoderEvent(line);
    if (event === null) errors += 1;
    else events.push(event);
  }
  return { events, nextOffset: buffer.length, errors };
}
