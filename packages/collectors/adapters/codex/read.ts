/**
 * @file read.ts
 * @description Codex 会话日志（rollout-*.jsonl）解析：逐行取 `timestamp/ordinal/type/payload.type`，
 *  归一化成统一事件；只取结构字段作摘要，坏行与不支持的格式分别记录，不影响后续行。
 */
import { createHash } from "node:crypto";
import { readLines, OVERSIZE_MARKER } from "../jsonl/read.js";
import { summaryOf } from "../summary.js";

/** 归一化事件：时间、类型、一句话摘要、日志序号与内容键（去重用）。 */
export interface CodexEvent {
  readonly occurredAt: string;
  readonly kind: string;
  readonly summary: string;
  readonly sequence: number | null;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项；原因只写稳定分类。 */
export interface CodexProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果：事件、问题项、新偏移与计数。 */
export interface CodexReadResult {
  readonly events: readonly CodexEvent[];
  readonly problems: readonly CodexProblem[];
  readonly nextOffset: number;
  readonly errors: number;
  readonly rejected: number;
  readonly oversize: number;
}

/** 判断 ISO 时间字符串。 */
function isIso(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** 行内容键：同一行重复读取得到同键，原地改写得到不同键；行号变化不影响去重。 */
function contentKeyOf(line: string): string {
  return createHash("sha256").update(line).digest("hex").slice(0, 32);
}

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 判断对象是否带本格式要求的时间与类型字段。 */
function hasEnvelope(row: Record<string, unknown>): row is Record<string, unknown> & { timestamp: string; type: string } {
  return isIso(row.timestamp) && typeof row.type === "string";
}

/** 解析一行；空白行返回 undefined，问题行返回阅读问题。 */
function parseLine(line: string, lineNo: number): CodexEvent | CodexProblem | undefined {
  if (line === OVERSIZE_MARKER) {
    return { lineNo, contentKey: contentKeyOf(line), category: "failed", reason: "OVERSIZE_LINE" };
  }
  if (line.trim().length === 0) return undefined;
  const contentKey = contentKeyOf(line);
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return { lineNo, contentKey, category: "failed", reason: "PARSE_FAILED" };
  }
  if (!isRow(record)) return { lineNo, contentKey, category: "rejected", reason: "UNSUPPORTED_FORMAT" };
  if (!hasEnvelope(record)) return { lineNo, contentKey, category: "rejected", reason: "UNSUPPORTED_FORMAT" };
  const payload = (record.payload as Record<string, unknown> | undefined) ?? {};
  const inner = typeof payload.type === "string" ? payload.type : null;
  return { occurredAt: record.timestamp, kind: record.type, summary: summaryOf(record.type, inner),
    sequence: typeof record.ordinal === "number" ? record.ordinal : null, contentKey, lineNo };
}

/** 把一行 rollout 记录归一化；坏行或缺字段返回 null（保留给调用方做单行判断）。 */
export function toCodexEvent(line: string): CodexEvent | null {
  const parsed = parseLine(line, 1);
  return parsed !== undefined && !("category" in parsed) ? parsed : null;
}

/** 从偏移处读取日志；返回事件、问题项与新偏移。 */
export function readCodexLog(path: string, offset = 0): CodexReadResult {
  const chunk = readLines(path, offset);
  const events: CodexEvent[] = [];
  const problems: CodexProblem[] = [];
  let errors = 0;
  let rejected = 0;
  let nextOffset = chunk.nextOffset;
  const lastIndex = chunk.lines.length - 1;
  chunk.lines.forEach(/** 逐行归类。 */ (line, index) => {
    const parsed = parseLine(line, index + 1);
    if (parsed === undefined) return;
    if ("category" in parsed) {
      if (index === lastIndex && chunk.tailStart !== null) {
        // 末行没有换行且无法解析，视为写到一半：不计失败，游标退回该行起点等下次补齐。
        nextOffset = chunk.tailStart ?? nextOffset;
        return;
      }
      if (parsed.category === "failed") errors += 1;
      else rejected += 1;
      problems.push(parsed);
      return;
    }
    events.push(parsed);
  });
  return { events, problems, nextOffset, errors, rejected, oversize: chunk.oversize };
}
