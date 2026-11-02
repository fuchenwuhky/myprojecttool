/**
 * @file read.ts
 * @description Cursor 会话转写（agent-transcripts 下各会话的 jsonl）解析：逐行取 role 与
 *  message.content 里的可见文本，打码后压成一句人话；工具调用块不取正文，只跳过。
 */
import { createHash } from "node:crypto";
import { OVERSIZE_MARKER, readLines } from "../adapters/jsonl/read.js";
import { safeSummary } from "../adapters/summary.js";
import { redactSecrets } from "./redact.js";

/** 一条可入库的可见发言。 */
export interface CursorEvent {
  readonly role: "user" | "assistant";
  readonly summary: string;
  readonly sequence: number;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项；原因只写稳定分类。 */
export interface CursorProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果。 */
export interface CursorReadResult {
  readonly events: readonly CursorEvent[];
  readonly problems: readonly CursorProblem[];
  readonly nextOffset: number;
}

/** 行内容键：同一行重复读取得到同键，行号变化不影响去重。 */
function contentKeyOf(line: string): string {
  return createHash("sha256").update(line).digest("hex").slice(0, 32);
}

/** 文本内容键：同一句重复出现即同键；角色参与计算，避免问答同文互吞。 */
function textKeyOf(role: string, text: string): string {
  return createHash("sha256").update(`${role}\u0000${text}`).digest("hex").slice(0, 32);
}

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 取 message.content 数组；不是数组按空处理。 */
function contentOf(row: Record<string, unknown>): readonly Record<string, unknown>[] {
  const message = row.message;
  if (!isRow(message) || !Array.isArray(message.content)) return [];
  return message.content.filter(/** 只保留对象项。 */ (item): item is Record<string, unknown> => isRow(item));
}

/** 把一行的可见文本项转成事件；工具调用块不取正文。 */
function itemEvents(role: "user" | "assistant", record: Record<string, unknown>, lineNo: number): CursorEvent[] {
  const label = role === "user" ? "用户" : "助手";
  const events: CursorEvent[] = [];
  let itemIndex = 0;
  for (const item of contentOf(record)) {
    if (item.type !== "text" || typeof item.text !== "string") continue;
    const clean = redactSecrets(item.text).trim();
    if (clean.length === 0) continue;
    events.push({ role, summary: safeSummary(`${label}：${clean}`),
      sequence: lineNo * 100 + itemIndex, contentKey: textKeyOf(role, clean), lineNo });
    itemIndex += 1;
  }
  return events;
}

/** 解析一行：返回该行的可见发言、问题项或空；一条 assistant 行可能有多段文字。 */
function parseLine(line: string, lineNo: number): (CursorEvent | CursorProblem)[] | undefined {
  if (line === OVERSIZE_MARKER) {
    return [{ lineNo, contentKey: contentKeyOf(line), category: "failed", reason: "OVERSIZE_LINE" }];
  }
  if (line.trim().length === 0) return undefined;
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return [{ lineNo, contentKey: contentKeyOf(line), category: "failed", reason: "PARSE_FAILED" }];
  }
  if (!isRow(record)) {
    return [{ lineNo, contentKey: contentKeyOf(line), category: "rejected", reason: "UNSUPPORTED_FORMAT" }];
  }
  const role = record.role;
  if (role !== "user" && role !== "assistant") {
    return [{ lineNo, contentKey: contentKeyOf(line), category: "rejected", reason: "UNSUPPORTED_ROLE" }];
  }
  const events = itemEvents(role, record, lineNo);
  return events.length > 0 ? events : undefined;
}

/** 从偏移处读取转写文件；末行写一半时游标退回该行起点，等下次补齐。 */
export function readCursorTranscript(path: string, offset = 0): CursorReadResult {
  const chunk = readLines(path, offset);
  const events: CursorEvent[] = [];
  const problems: CursorProblem[] = [];
  let nextOffset = chunk.nextOffset;
  const lastIndex = chunk.lines.length - 1;
  chunk.lines.forEach(/** 逐行归类。 */ (line, index) => {
    const parsed = parseLine(line, index + 1);
    if (parsed === undefined) return;
    const problem = parsed.find(/** 只取问题项。 */ (item) => "category" in item);
    if (problem !== undefined && index === lastIndex && chunk.tailStart !== null) {
      nextOffset = chunk.tailStart ?? nextOffset;
      return;
    }
    for (const item of parsed) {
      if ("category" in item) problems.push(item);
      else events.push(item);
    }
  });
  return { events, problems, nextOffset };
}
