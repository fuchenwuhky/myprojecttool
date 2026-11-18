/**
 * @file read.ts
 * @description Claude Code 会话日志（projects 下各会话的 jsonl）解析：逐行取
 *  user／assistant 的可见文本，打码后压成一句人话；侧链、工具调用与非消息行不取正文。
 */
import { OVERSIZE_MARKER, readLines } from "../adapters/jsonl/read.js";
import { safeSummary } from "../adapters/summary.js";
import { lineKeyOf, textKeyOf } from "../cursor/read.js";
import { redactSecrets } from "../cursor/redact.js";

/** 一条可入库的可见发言。 */
export interface ClaudeEvent {
  readonly role: "user" | "assistant";
  readonly summary: string;
  readonly sequence: number;
  readonly occurredAt: string | null;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项。 */
export interface ClaudeProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果。 */
export interface ClaudeReadResult {
  readonly events: readonly ClaudeEvent[];
  readonly problems: readonly ClaudeProblem[];
  readonly nextOffset: number;
}

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 时间戳是有效 ISO 才取，否则如实空。 */
function isoOrNull(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

/** 取 message.content 里的可见文本；字符串内容与 text 项都算，工具块跳过。 */
function textsOf(row: Record<string, unknown>): readonly string[] {
  const message = row.message;
  if (!isRow(message)) return [];
  const content = message.content;
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  const texts: string[] = [];
  for (const item of content) {
    if (isRow(item) && item.type === "text" && typeof item.text === "string") texts.push(item.text);
  }
  return texts;
}

/** 一行读出的记录或问题；非消息行两者都空。 */
interface RowRead {
  readonly record?: Record<string, unknown>;
  readonly problem?: ClaudeProblem;
}

/** 读一行：超长/坏 JSON 记问题，非对象与空行跳过。 */
function readRecord(line: string, lineNo: number): RowRead {
  if (line === OVERSIZE_MARKER) {
    return { problem: { lineNo, contentKey: lineKeyOf(line), category: "failed", reason: "OVERSIZE_LINE" } };
  }
  if (line.trim().length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(line);
    return isRow(parsed) ? { record: parsed } : {};
  } catch {
    return { problem: { lineNo, contentKey: lineKeyOf(line), category: "failed", reason: "PARSE_FAILED" } };
  }
}

/** 只有 user／assistant 且非侧链的行才算可见消息。 */
function isVisibleRow(record: Record<string, unknown>): record is Record<string, unknown> & { type: "user" | "assistant" } {
  if (record.type !== "user" && record.type !== "assistant") return false;
  return record.isSidechain !== true;
}

/** 本地命令包装行属工具面，不作为对话句入库。 */
function isPlumbingText(text: string): boolean {
  return /^<(?:local-command-|command-name>|command-message>|command-args>)/.test(text);
}

/** 把一条可见消息的文本项转成事件。 */
function itemEventsOf(record: Record<string, unknown> & { type: "user" | "assistant" },
  lineNo: number): ClaudeEvent[] {
  const role = record.type;
  const label = role === "user" ? "用户" : "助手";
  const occurredAt = isoOrNull(record.timestamp);
  const events: ClaudeEvent[] = [];
  let itemIndex = 0;
  for (const raw of textsOf(record)) {
    const clean = redactSecrets(raw).trim();
    if (clean.length === 0 || isPlumbingText(clean)) continue;
    events.push({ role, summary: safeSummary(`${label}：${clean}`), sequence: lineNo * 100 + itemIndex,
      occurredAt, contentKey: textKeyOf(role, clean), lineNo });
    itemIndex += 1;
  }
  return events;
}

/** 把一行转成事件；非消息行与侧链行跳过，坏行记问题。 */
function parseLine(line: string, lineNo: number): (ClaudeEvent | ClaudeProblem)[] | undefined {
  const read = readRecord(line, lineNo);
  if (read.problem !== undefined) return [read.problem];
  if (read.record === undefined || !isVisibleRow(read.record)) return undefined;
  const events = itemEventsOf(read.record, lineNo);
  return events.length > 0 ? events : undefined;
}

/** 从偏移处读取日志；末行写一半时游标退回该行起点，等下次补齐。 */
export function readClaudeTranscript(path: string, offset = 0): ClaudeReadResult {
  const chunk = readLines(path, offset);
  const events: ClaudeEvent[] = [];
  const problems: ClaudeProblem[] = [];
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
