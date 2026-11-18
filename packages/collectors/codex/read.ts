/**
 * @file read.ts
 * @description Codex 会话日志（rollout-*.jsonl）解析：只取 `response_item/message` 里
 *  用户与助手可见的文本；系统注入段（环境、应用上下文）与工具面、推理、计费行都不入库。
 */
import { OVERSIZE_MARKER, readLines } from "../adapters/jsonl/read.js";
import { safeSummary } from "../adapters/summary.js";
import { lineKeyOf, textKeyOf } from "../cursor/read.js";
import { redactSecrets } from "../cursor/redact.js";

/** 一条可入库的可见发言。 */
export interface CodexEvent {
  readonly role: "user" | "assistant";
  readonly summary: string;
  readonly sequence: number;
  readonly occurredAt: string | null;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项。 */
export interface CodexProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果。 */
export interface CodexReadResult {
  readonly events: readonly CodexEvent[];
  readonly problems: readonly CodexProblem[];
  readonly nextOffset: number;
}

/** 系统注入段：整段丢弃，不算用户说的话。 */
const INJECTED = /<(environment_context|user_instructions|app-context|external_codex_apps_open_page)>[\s\S]*?<\/\1>/g;

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 时间戳是有效 ISO 才取，否则如实空。 */
function isoOrNull(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

/** 取 payload 对象；不是对象时按空处理。 */
function payloadOf(record: Record<string, unknown>): Record<string, unknown> {
  return isRow(record.payload) ? record.payload : {};
}

/** 判断一条记录是不是可见消息，是则返回角色。 */
function roleOf(record: Record<string, unknown>): "user" | "assistant" | null {
  if (record.type !== "response_item") return null;
  const payload = payloadOf(record);
  if (payload.type !== "message") return null;
  if (payload.role === "user") return "user";
  if (payload.role === "assistant") return "assistant";
  return null;
}

/** 拼出消息里所有文本项。 */
function textsOf(payload: Record<string, unknown>): string {
  const content = payload.content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const item of content) {
    if (isRow(item) && typeof item.text === "string") parts.push(item.text);
  }
  return parts.join("\n");
}

/** 去掉系统注入段后剩下的人说的话。 */
function plainText(text: string): string {
  return text.replace(INJECTED, " ").replace(/\s+/g, " ").trim();
}

/** 序号优先用 ordinal，缺失时退回行号。 */
function sequenceOf(record: Record<string, unknown>, lineNo: number): number {
  const ordinal = record.ordinal;
  return (typeof ordinal === "number" && Number.isFinite(ordinal) ? ordinal : lineNo) * 100;
}

/** 一行读出的记录或问题；非消息行两者都空。 */
interface RowRead {
  readonly record?: Record<string, unknown>;
  readonly problem?: CodexProblem;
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
function eventsOf(record: Record<string, unknown>, lineNo: number): CodexEvent[] {
  const role = roleOf(record);
  if (role === null) return [];
  const clean = redactSecrets(plainText(textsOf(payloadOf(record)))).trim();
  if (clean.length === 0) return [];
  const label = role === "user" ? "用户" : "助手";
  return [{ role, summary: safeSummary(`${label}：${clean}`), sequence: sequenceOf(record, lineNo),
    occurredAt: isoOrNull(record.timestamp), contentKey: textKeyOf(role, clean), lineNo }];
}

/** 把一行转成事件或问题；不可见行返回 undefined。 */
function parseLine(line: string, lineNo: number): (CodexEvent | CodexProblem)[] | undefined {
  const read = readRecord(line, lineNo);
  if (read.problem !== undefined) return [read.problem];
  if (read.record === undefined) return undefined;
  const events = eventsOf(read.record, lineNo);
  return events.length > 0 ? events : undefined;
}

/** 从偏移处读取日志；末行写一半时游标退回该行起点，等下次补齐。 */
export function readCodexTranscript(path: string, offset = 0): CodexReadResult {
  const chunk = readLines(path, offset);
  const events: CodexEvent[] = [];
  const problems: CodexProblem[] = [];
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
