import type { ObservationKind } from "../../../contracts/observation/observation.js";

/** 允许观察的工具类别；未知类别一律记为 other，不照抄原文。 */
const allowedToolCategories = ["read", "search", "edit", "shell"] as const;
type ToolCategory = typeof allowedToolCategories[number] | "other";

/** 宿主事件的只读形状：只取白名单字段，绝不复制事件 data 全体。 */
export interface RawSessionEvent {
  readonly sessionRef: string;
  readonly kind: string;
  readonly sequence: number | null;
  readonly occurredAt: string | null;
  readonly toolCategory: string | null;
  readonly hasError: boolean;
}

/** 投影后的白名单观察：只含种类、顺序、时间与有限摘要。 */
export interface ProjectedObservation {
  readonly kind: ObservationKind;
  readonly eventSequence: number | null;
  readonly occurredAt: string | null;
  readonly summary: string;
}

/** 投影结果：允许发送的白名单摘要，或明确的丢弃原因。 */
export type ProjectionResult =
  | { readonly allowed: true; readonly observation: ProjectedObservation }
  | { readonly allowed: false; readonly reason: "SESSION_NOT_ALLOWED" | "EVENT_KIND_UNSUPPORTED" };

/** 判断工具类别是否在白名单内；未知类别按 other 处理，不保留原始文字。 */
function readToolCategory(value: string | null): ToolCategory {
  if (value === null) return "other";
  return (allowedToolCategories as readonly string[]).includes(value) ? value as ToolCategory : "other";
}

/** 工具名到类别的固定映射；只按名称分类，不读取参数、输出或命令文本。 */
const toolCategoryByName: Readonly<Record<string, ToolCategory>> = {
  read: "read", fs: "read", "fs-read": "read",
  grep: "search", glob: "search", search: "search",
  edit: "edit", write: "edit", "str-replace-editor": "edit",
  bash: "shell", pwsh: "shell", shell: "shell", terminal: "shell"
};

/** 把工具名映射成白名单类别；未知名称归为 other，不照抄名称以外的任何内容。 */
export function toolNameToCategory(toolName: string | null): ToolCategory {
  if (toolName === null) return "other";
  return toolCategoryByName[toolName] ?? "other";
}

/** 判断事件顺序：只接受非负安全整数，其他一律记为顺序未知。 */
function readSequence(value: number | null): number | null {
  return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** 判断发生时间：只接受 ISO 8601 UTC 字符串，其他一律记为时间未知。 */
function readOccurredAt(value: string | null): string | null {
  if (value === null) return null;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) ? value : null;
}

/** 由事件种类与工具类别生成有限摘要；不复制参数、输出、命令文本或正文。 */
function summarize(kind: ObservationKind, category: ToolCategory, hasError: boolean): string {
  if (kind === "session_start") return "会话开始";
  if (kind === "waiting_note") return "等待说明（人工来源）";
  const base = `工具活动（类别 ${category}）`;
  return hasError ? `${base}，结果异常` : base;
}

/** 把宿主事件投影成白名单观察；会话不是本次允许的会话或事件种类不支持都丢弃。 */
export function projectEvent(raw: RawSessionEvent, allowedSessionRef: string): ProjectionResult {
  if (raw.sessionRef !== allowedSessionRef) return { allowed: false, reason: "SESSION_NOT_ALLOWED" };
  if (raw.kind === "session/created") {
    return { allowed: true, observation: { kind: "session_start", eventSequence: readSequence(raw.sequence),
      occurredAt: readOccurredAt(raw.occurredAt), summary: summarize("session_start", "other", false) } };
  }
  if (raw.kind === "tool/call") {
    const category = raw.toolCategory === null ? "other" : readToolCategory(raw.toolCategory);
    return { allowed: true, observation: { kind: "tool_activity", eventSequence: readSequence(raw.sequence),
      occurredAt: readOccurredAt(raw.occurredAt), summary: summarize("tool_activity", category, raw.hasError) } };
  }
  return { allowed: false, reason: "EVENT_KIND_UNSUPPORTED" };
}
