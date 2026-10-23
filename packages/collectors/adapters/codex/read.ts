/**
 * @file read.ts
 * @description Codex 会话日志（rollout-*.jsonl）解析：逐行取 `timestamp/ordinal/type/payload.type`，
 *  归一化成统一事件；只读文件，按字节偏移增量前进，坏行计数跳过。
 */
import { readFileSync } from "node:fs";

/** 归一化事件：时间、类型、摘要与序号。 */
export interface CodexEvent {
  readonly occurredAt: string;
  readonly kind: string;
  readonly summary: string;
  readonly sequence: number | null;
}

/** 一次读取结果。 */
export interface CodexReadResult {
  readonly events: readonly CodexEvent[];
  readonly nextOffset: number;
  readonly errors: number;
}

/** 判断 ISO 时间字符串。 */
function isIso(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** 把一行 rollout 记录归一化；缺时间或缺类型返回 null。 */
export function toCodexEvent(line: string): CodexEvent | null {
  if (line.trim().length === 0) return null;
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  const row = record as Record<string, unknown> | null;
  if (row === null || typeof row !== "object") return null;
  if (!isIso(row.timestamp) || typeof row.type !== "string") return null;
  const payload = (row.payload as Record<string, unknown> | undefined) ?? {};
  const inner = typeof payload.type === "string" ? ` · ${payload.type}` : "";
  const sequence = typeof row.ordinal === "number" ? row.ordinal : null;
  return { occurredAt: row.timestamp, kind: row.type, summary: `${row.type}${inner}`, sequence };
}

/** 从偏移处读取日志；返回新偏移供下次增量。 */
export function readCodexLog(path: string, offset = 0): CodexReadResult {
  const buffer = readFileSync(path);
  const start = Math.min(offset, buffer.length);
  const text = buffer.subarray(start).toString("utf8");
  const events: CodexEvent[] = [];
  let errors = 0;
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    const event = toCodexEvent(line);
    if (event === null) errors += 1;
    else events.push(event);
  }
  return { events, nextOffset: buffer.length, errors };
}
