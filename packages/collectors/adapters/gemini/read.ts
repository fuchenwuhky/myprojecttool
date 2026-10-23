/**
 * @file read.ts
 * @description Gemini/Antigravity 消息解析：扫描 brain 目录下 `.system_generated/messages/*.json`，
 *  每个文件取 `timestamp` 与标题/首行作为事件；只读，不修改原文件。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** 归一化事件。 */
export interface GeminiEvent {
  readonly occurredAt: string;
  readonly kind: string;
  readonly summary: string;
  readonly sequence: number;
}

/** 递归列出 `messages` 目录下的 JSON 文件；目录不存在返回空数组。 */
export function listMessageFiles(root: string): readonly string[] {
  const files: string[] = [];
  const directoryName = root.split(/[\\/]/).pop() ?? "";
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) files.push(...listMessageFiles(path));
      else if (directoryName === "messages" && entry.name.endsWith(".json")) files.push(path);
    }
  } catch {
    return files;
  }
  return files;
}

/** 取消息标题：优先 renderDetails.messageTitle，其次 content 首行。 */
function titleOf(content: unknown, title: unknown): string {
  if (typeof title === "string" && title.length > 0) return title.slice(0, 200);
  if (typeof content !== "string") return "gemini.message";
  const first = content.split("\n").find(/** 找第一条非空行。 */ (line) => line.trim().length > 0);
  return (first ?? "gemini.message").trim().slice(0, 200);
}

/** 把一条消息文件内容归一化；缺时间返回 null。 */
export function toGeminiEvent(raw: string): GeminiEvent | null {
  let record: unknown;
  try {
    record = JSON.parse(raw);
  } catch {
    return null;
  }
  const row = record as Record<string, unknown> | null;
  if (row === null || typeof row !== "object") return null;
  if (typeof row.timestamp !== "string") return null;
  const ms = Date.parse(row.timestamp);
  if (!Number.isFinite(ms)) return null;
  const details = (row.renderDetails as Record<string, unknown> | undefined) ?? {};
  return { occurredAt: new Date(ms).toISOString(), kind: "gemini.message",
    summary: titleOf(row.content, details.messageTitle), sequence: ms };
}

/** 读取目录下所有消息并按时间升序返回。 */
export function readGeminiMessages(root: string): readonly GeminiEvent[] {
  const events: GeminiEvent[] = [];
  for (const path of listMessageFiles(root)) {
    try {
      const event = toGeminiEvent(readFileSync(path, "utf8"));
      if (event !== null) events.push(event);
    } catch { /* 单文件读取失败跳过 */ }
  }
  return events.sort(/** 按发生时间升序。 */ (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
}
