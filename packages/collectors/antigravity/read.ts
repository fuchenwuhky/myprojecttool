/**
 * @file read.ts
 * @description 反重力（Antigravity）会话转写 transcript.jsonl 解析：只取用户可见句与助手可见句，
 *  工具面（GENERIC／tool_calls）与系统面（SYSTEM_MESSAGE 等）不入库；正文先打码再压成一句人话。
 */
import { OVERSIZE_MARKER, readLines } from "../adapters/jsonl/read.js";
import { safeSummary } from "../adapters/summary.js";
import { lineKeyOf, textKeyOf } from "../cursor/read.js";
import { redactSecrets } from "../cursor/redact.js";

/** 一条可入库的可见发言。 */
export interface AntigravityEvent {
  readonly role: "user" | "assistant";
  readonly summary: string;
  readonly sequence: number;
  readonly occurredAt: string | null;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项。 */
export interface AntigravityProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果。 */
export interface AntigravityReadResult {
  readonly events: readonly AntigravityEvent[];
  readonly problems: readonly AntigravityProblem[];
  readonly nextOffset: number;
}

/** 用户请求包装：请求正文保留，附加元数据整段丢弃。 */
const USER_REQUEST = /<\/?USER_REQUEST>/g;
const METADATA = /<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g;
const LEADING_METADATA = /^\s*<ADDITIONAL_METADATA>[\s\S]*$/;

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 时间戳是有效 ISO 才取，否则如实空。 */
function isoOrNull(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

/** 去掉用户请求包装与元数据段，只留人写的那句。 */
function plainUserText(content: string): string {
  const withoutMeta = content.replace(METADATA, " ").replace(LEADING_METADATA, " ");
  return withoutMeta.replace(USER_REQUEST, " ").replace(/\s+/g, " ").trim();
}

/** 按记录类型判断可见角色；不可见的返回 null。 */
function roleOf(record: Record<string, unknown>): "user" | "assistant" | null {
  if (record.type === "USER_INPUT") return "user";
  if (record.type === "PLANNER_RESPONSE") return "assistant";
  return null;
}

/** 取可见正文；非字符串或空串视为没有正文。 */
function contentOf(record: Record<string, unknown>): string | null {
  const content = record.content;
  return typeof content === "string" && content.trim().length > 0 ? content : null;
}

/** 序号优先用 step_index，缺失时退回行号。 */
function stepOf(record: Record<string, unknown>, lineNo: number): number {
  const index = record.step_index;
  return typeof index === "number" && Number.isFinite(index) ? index : lineNo;
}

/** 一行读出的记录或问题；非消息行两者都空。 */
interface RowRead {
  readonly record?: Record<string, unknown>;
  readonly problem?: AntigravityProblem;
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

/** 把一行可见记录转成事件。 */
function eventsOf(record: Record<string, unknown>, lineNo: number): AntigravityEvent[] {
  const role = roleOf(record);
  if (role === null) return [];
  const raw = contentOf(record);
  if (raw === null) return [];
  const text = role === "user" ? plainUserText(raw) : raw;
  const clean = redactSecrets(text).trim();
  if (clean.length === 0) return [];
  const label = role === "user" ? "用户" : "助手";
  return [{ role, summary: safeSummary(`${label}：${clean}`), sequence: stepOf(record, lineNo) * 100,
    occurredAt: isoOrNull(record.created_at), contentKey: textKeyOf(role, clean), lineNo }];
}

/** 把一行转成事件或问题；不可见行返回 undefined。 */
function parseLine(line: string, lineNo: number): (AntigravityEvent | AntigravityProblem)[] | undefined {
  const read = readRecord(line, lineNo);
  if (read.problem !== undefined) return [read.problem];
  if (read.record === undefined) return undefined;
  const events = eventsOf(read.record, lineNo);
  return events.length > 0 ? events : undefined;
}

/** 从偏移处读取转写；末行写一半时游标退回该行起点，等下次补齐。 */
export function readAntigravityTranscript(path: string, offset = 0): AntigravityReadResult {
  const chunk = readLines(path, offset);
  const events: AntigravityEvent[] = [];
  const problems: AntigravityProblem[] = [];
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
