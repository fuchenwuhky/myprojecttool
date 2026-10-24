/**
 * @file read.ts
 * @description Gemini/Antigravity 消息解析：扫描 brain 会话下 `.system_generated/messages/*.json`，
 *  每个文件取 `timestamp` 与结构化标题作为事件；只读，不取消息正文。
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isCredentialName } from "../paths.js";
import { safeLabel, safeSummary } from "../summary.js";

/** 归一化事件：时间、类型、摘要、稳定内容键与短标签。 */
export interface GeminiEvent {
  readonly occurredAt: string;
  readonly kind: string;
  readonly summary: string;
  readonly sequence: null;
  readonly contentKey: string;
  readonly label: string;
}

/** 一条无法入库的消息文件；原因只写稳定分类。 */
export interface GeminiProblem {
  readonly contentKey: string;
  readonly label: string;
  readonly category: "rejected" | "failed";
  readonly reason: string;
}

/** 一次读取结果：事件、问题项与扫描文件数。 */
export interface GeminiReadResult {
  readonly events: readonly GeminiEvent[];
  readonly problems: readonly GeminiProblem[];
  readonly files: number;
}

/** 消息文件的内容键：优先用消息 id，缺失时退回文件内容摘要。 */
function contentKeyOf(row: Record<string, unknown>, raw: string): string {
  const identity = typeof row.id === "string" && row.id.length > 0 ? `id:${row.id}` : `raw:${raw}`;
  return createHash("sha256").update(identity).digest("hex").slice(0, 32);
}

/** 消息标签：消息 id 或文件名，不含正文。 */
function labelOf(row: Record<string, unknown>, path: string): string {
  if (typeof row.id === "string" && row.id.length > 0) return safeLabel(row.id);
  const name = path.split(/[\\/]/).pop() ?? "gemini.message";
  return safeLabel(name.replace(/\.json$/, ""));
}

/** 取结构化标题：只接受 renderDetails.messageTitle，缺失时用固定类型名。 */
function titleOf(details: Record<string, unknown>): string {
  const title = details.messageTitle;
  return typeof title === "string" && title.length > 0 ? safeSummary(title) : "gemini.message";
}

/** 递归列出 `messages` 目录下的 JSON 文件；凭证目录整段跳过，目录不存在返回空数组。 */
export function listMessageFiles(root: string, skipped: string[] = []): readonly string[] {
  const files: string[] = [];
  const directoryName = root.split(/[\\/]/).pop() ?? "";
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (isCredentialName(entry.name)) {
        skipped.push(path);
        continue;
      }
      if (entry.isDirectory()) files.push(...listMessageFiles(path, skipped));
      else if (directoryName === "messages" && entry.name.endsWith(".json")) files.push(path);
    }
  } catch {
    return files;
  }
  return files;
}

/** 把一条消息文件内容归一化成事件；坏文件返回问题项，缺时间记为不支持格式。 */
export function parseGeminiFile(raw: string, path: string): GeminiEvent | GeminiProblem {
  const fallbackKey = createHash("sha256").update(`raw:${raw}`).digest("hex").slice(0, 32);
  const fallbackLabel = safeLabel((path.split(/[\\/]/).pop() ?? "gemini.message").replace(/\.json$/, ""));
  let record: unknown;
  try {
    record = JSON.parse(raw);
  } catch {
    return { contentKey: fallbackKey, label: fallbackLabel, category: "failed", reason: "PARSE_FAILED" };
  }
  const row = record as Record<string, unknown> | null;
  if (row === null || typeof row !== "object") {
    return { contentKey: fallbackKey, label: fallbackLabel, category: "rejected", reason: "UNSUPPORTED_FORMAT" };
  }
  if (typeof row.timestamp !== "string" || !Number.isFinite(Date.parse(row.timestamp))) {
    return { contentKey: contentKeyOf(row, raw), label: labelOf(row, path), category: "rejected", reason: "UNSUPPORTED_FORMAT" };
  }
  const details = (row.renderDetails as Record<string, unknown> | undefined) ?? {};
  return { occurredAt: new Date(Date.parse(row.timestamp)).toISOString(), kind: "gemini.message",
    summary: titleOf(details), sequence: null, contentKey: contentKeyOf(row, raw), label: labelOf(row, path) };
}

/** 把一条消息文件内容归一化；异常内容返回 null（保留给调用方做单文件判断）。 */
export function toGeminiEvent(raw: string): GeminiEvent | null {
  const parsed = parseGeminiFile(raw, "message.json");
  return "category" in parsed ? null : parsed;
}

/** 读取目录下所有消息并按时间升序返回；凭证目录跳过并单列。 */
export function readGeminiMessages(root: string): GeminiReadResult & { readonly skipped: readonly string[] } {
  const skipped: string[] = [];
  const paths = listMessageFiles(root, skipped);
  const events: GeminiEvent[] = [];
  const problems: GeminiProblem[] = [];
  for (const path of paths) {
    try {
      const parsed = parseGeminiFile(readFileSync(path, "utf8"), path);
      if ("category" in parsed) problems.push(parsed);
      else events.push(parsed);
    } catch {
      const label = safeLabel((path.split(/[\\/]/).pop() ?? "gemini.message").replace(/\.json$/, ""));
      problems.push({ contentKey: createHash("sha256").update(`path:${path}`).digest("hex").slice(0, 32),
        label, category: "failed", reason: "FILE_READ_FAILED" });
    }
  }
  return { events: events.sort(/** 按发生时间升序。 */ (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt)),
    problems, files: paths.length, skipped };
}
