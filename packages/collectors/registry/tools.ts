/**
 * @file tools.ts
 * @description 已声明支持的工具登记：版本由来源登记提供，这里固定格式与许可状态。
 *  没有实证的能力一律写未验证；许可未取得文本时写 unknown，不冒充已确认。
 */

/** 工具能力声明；只描述当前代码路径能证明的范围。 */
export interface ToolCapabilities {
  readonly eventIdentity: "verified" | "unverified" | "unsupported" | "unknown";
  readonly stageRecognition: "verified" | "unverified" | "unsupported" | "unknown";
  readonly backfill: "verified" | "unverified" | "unsupported" | "unknown";
  readonly fieldSummary: "verified" | "unverified" | "unsupported" | "unknown";
}

/** 一个工具的登记项。 */
export interface ToolDefinition {
  readonly agent: ToolAgent;
  readonly displayName: string;
  /** 日志格式标识；用于扫描账本与来源说明。 */
  readonly format: string;
  /** 许可文字；未取得文本时明确写未知。 */
  readonly license: string;
  readonly licenseStatus: "declared" | "unknown" | "denied";
  readonly capabilities: ToolCapabilities;
}

export const TOOL_AGENTS = ["qoder", "codex", "gemini", "cursor", "claude", "copilot", "dsh"] as const;
export type ToolAgent = typeof TOOL_AGENTS[number];

const UNVERIFIED: ToolCapabilities = { eventIdentity: "unverified", stageRecognition: "unverified",
  backfill: "unsupported", fieldSummary: "unverified" };

export const TOOL_REGISTRY: readonly ToolDefinition[] = [
  { agent: "qoder", displayName: "Qoder", format: "qoder-session-jsonl-v1",
    license: "未取得许可文本（只读本机日志，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "codex", displayName: "Codex CLI", format: "codex-rollout-jsonl-v1",
    license: "未取得许可文本（只读本机日志，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "gemini", displayName: "Gemini / Antigravity", format: "antigravity-brain-json-v1",
    license: "未取得许可文本（只读本机消息文件，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "cursor", displayName: "Cursor", format: "cursor-agent-transcript-jsonl-v1",
    license: "未取得许可文本（只读本机会话日志，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "claude", displayName: "Claude Code", format: "claude-code-transcript-jsonl-v1",
    license: "未取得许可文本（只读本机会话日志，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "copilot", displayName: "Copilot", format: "copilot-chat-jsonl-v1",
    license: "未取得许可文本（只读本机会话日志，不复制源文件）", licenseStatus: "unknown", capabilities: UNVERIFIED },
  { agent: "dsh", displayName: "DeepSeek Harness（本项目插件）", format: "c01-plugin-observation-v1",
    license: "本项目自有", licenseStatus: "declared", capabilities: UNVERIFIED }
];

/** 按智能体类型取登记项；未知类型返回 null，不临时发明格式或许可。 */
export function findTool(agent: string): ToolDefinition | null {
  return TOOL_REGISTRY.find(/** 严格按类型匹配。 */ (tool) => tool.agent === agent) ?? null;
}

/** 工具名别名表：来源登记的文本里出现任一关键词，就认到对应登记项。 */
const NAME_ALIASES: readonly (readonly [readonly string[], ToolAgent])[] = [
  [["qoder"], "qoder"],
  [["codex"], "codex"],
  [["gemini", "antigravity", "反重力"], "gemini"],
  [["cursor"], "cursor"],
  [["claude"], "claude"],
  [["copilot"], "copilot"],
  [["deepseek", "dsh", "harness"], "dsh"]
];

/** 按来源登记的工具名称推断登记项；只做名称别名匹配，不据此宣称能力已验证。 */
export function findToolByToolName(toolName: string): ToolDefinition | null {
  const name = toolName.toLowerCase();
  const hit = NAME_ALIASES.find(/** 任一关键词命中即算。 */ ([keys]) =>
    keys.some(/** 子串匹配，大小写不敏感。 */ (key) => name.includes(key)));
  return hit === undefined ? null : findTool(hit[1]);
}
