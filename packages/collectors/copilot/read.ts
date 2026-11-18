/**
 * @file read.ts
 * @description Copilot 会话日志解析：同时认 VS Code 的两种 JSONL 形态——
 *  `transcripts/*.jsonl` 的事件行（user.message／assistant.message）与
 *  `chatSessions/*.jsonl` 的全量快照行（kind=0 的 requests）。工具、推理与快照增量行不取正文。
 */
import { OVERSIZE_MARKER, readLines } from "../adapters/jsonl/read.js";
import { safeSummary } from "../adapters/summary.js";
import { lineKeyOf, textKeyOf } from "../cursor/read.js";
import { redactSecrets } from "../cursor/redact.js";

/** 一条可入库的可见发言。 */
export interface CopilotEvent {
  readonly role: "user" | "assistant";
  readonly summary: string;
  readonly sequence: number;
  readonly occurredAt: string | null;
  readonly contentKey: string;
  readonly lineNo: number;
}

/** 一条无法入库的源项。 */
export interface CopilotProblem {
  readonly lineNo: number;
  readonly contentKey: string;
  readonly category: "failed" | "rejected";
  readonly reason: string;
}

/** 一次读取结果。 */
export interface CopilotReadResult {
  readonly events: readonly CopilotEvent[];
  readonly problems: readonly CopilotProblem[];
  readonly nextOffset: number;
}

/** 判断 JSON 解析结果是不是对象。 */
function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 时间戳：ISO 字符串或 epoch 毫秒都转成 ISO；无效返回 null，不编造。 */
function isoOf(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value).toISOString();
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}

/** 取文本项：字符串、`{text}` 数组或 `{value}` 数组都认，其余跳过。 */
function textsOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string") out.push(item);
    else if (isRow(item) && typeof item.text === "string") out.push(item.text);
    else if (isRow(item) && typeof item.value === "string") out.push(item.value);
  }
  return out;
}

/** 一条事件的定位信息。 */
interface EventPlace {
  readonly sequence: number;
  readonly occurredAt: string | null;
  readonly lineNo: number;
}

/** 组装一条事件；空正文返回 null。 */
function eventOf(role: "user" | "assistant", text: string, place: EventPlace): CopilotEvent | null {
  const clean = redactSecrets(text).trim();
  if (clean.length === 0) return null;
  const label = role === "user" ? "用户" : "助手";
  return { role, summary: safeSummary(`${label}：${clean}`), sequence: place.sequence,
    occurredAt: place.occurredAt, contentKey: textKeyOf(role, clean), lineNo: place.lineNo };
}

/** transcripts 事件行：只收 user.message／assistant.message 两条。 */
function transcriptEvents(record: Record<string, unknown>, lineNo: number): readonly CopilotEvent[] {
  const data = record.data;
  if (!isRow(data)) return [];
  const type = record.type;
  if (type !== "user.message" && type !== "assistant.message") return [];
  const role = type === "user.message" ? "user" : "assistant";
  const occurredAt = isoOf(record.timestamp) ?? isoOf(data.startTime);
  return textsOf(data.content).map(/** 每个文本项一条。 */ (text, index) =>
    eventOf(role, text, { sequence: lineNo * 100 + index, occurredAt, lineNo })).filter(/** 丢掉空正文。 */ (
    event): event is CopilotEvent => event !== null);
}

/** 用户输入：优先 message.text，空则退回 parts 里的文本项。 */
function userTextsOf(message: Record<string, unknown>): readonly string[] {
  return typeof message.text === "string" && message.text.trim().length > 0
    ? [message.text] : textsOf(message.parts);
}

/** 一条 request 的问答事件：用户一句、助手可多段。 */
function requestEvents(request: Record<string, unknown>, index: number, lineNo: number,
  occurredAt: string | null): readonly CopilotEvent[] {
  const message = isRow(request.message) ? request.message : {};
  const base = lineNo * 1000 + index * 10;
  const events: CopilotEvent[] = [];
  for (const text of userTextsOf(message)) {
    const event = eventOf("user", text, { sequence: base, occurredAt, lineNo });
    if (event !== null) events.push(event);
  }
  for (const [partIndex, text] of textsOf(request.response).entries()) {
    const event = eventOf("assistant", text, { sequence: base + partIndex + 1, occurredAt, lineNo });
    if (event !== null) events.push(event);
  }
  return events;
}

/** chatSessions 快照行：kind=0 的 requests 里 user 取 message，assistant 取 response 文本项。 */
function snapshotEvents(record: Record<string, unknown>, lineNo: number): readonly CopilotEvent[] {
  if (record.kind !== 0 || !isRow(record.v)) return [];
  const snapshot = record.v;
  const requests = Array.isArray(snapshot.requests) ? snapshot.requests : [];
  const events: CopilotEvent[] = [];
  for (const [index, request] of requests.entries()) {
    if (!isRow(request)) continue;
    const occurredAt = isoOf(request.timestamp) ?? isoOf(snapshot.creationDate);
    events.push(...requestEvents(request, index, lineNo, occurredAt));
  }
  return events;
}

/** 把一行转成事件或问题；其余形态跳过。 */
function parseLine(line: string, lineNo: number): readonly (CopilotEvent | CopilotProblem)[] | undefined {
  if (line === OVERSIZE_MARKER) {
    return [{ lineNo, contentKey: lineKeyOf(line), category: "failed", reason: "OVERSIZE_LINE" }];
  }
  if (line.trim().length === 0) return undefined;
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return [{ lineNo, contentKey: lineKeyOf(line), category: "failed", reason: "PARSE_FAILED" }];
  }
  if (!isRow(record)) return undefined;
  const events = record.type !== undefined ? transcriptEvents(record, lineNo) : snapshotEvents(record, lineNo);
  return events.length > 0 ? events : undefined;
}

/** 从偏移处读取日志；末行写一半时游标退回该行起点，等下次补齐。 */
export function readCopilotTranscript(path: string, offset = 0): CopilotReadResult {
  const chunk = readLines(path, offset);
  const events: CopilotEvent[] = [];
  const problems: CopilotProblem[] = [];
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
