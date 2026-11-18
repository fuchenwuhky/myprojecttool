/**
 * @file kinds.ts
 * @description 采集根目录的智能体类型：旧三种（qoder／codex／gemini）加新接入的
 *  cursor／claude／antigravity／codex-sessions／copilot；同时给出路径归一口径与 Codex 双跑冲突判断。
 *  这里只管类型与判断，不读写登记文件。
 */

/** 允许登记的八种智能体类型。 */
export const AGENT_KINDS = ["qoder", "codex", "gemini", "cursor", "claude", "antigravity", "codex-sessions",
  "copilot"] as const;

export type AgentKind = typeof AGENT_KINDS[number];

/** 登记 kind 到工具登记项的映射；antigravity／codex-sessions 只是登记名，入库仍按旧工具名。 */
const TOOL_AGENT: Readonly<Record<AgentKind, string>> = {
  qoder: "qoder", codex: "codex", gemini: "gemini",
  cursor: "cursor", claude: "claude", antigravity: "gemini", "codex-sessions": "codex", copilot: "copilot"
};

/** 取该登记类型对应的工具登记键；未知类型返回 null。 */
export function toolAgentOf(kind: AgentKind): string {
  return TOOL_AGENT[kind];
}

/** 路径归一：分隔符统一、大小写不敏感、去掉结尾分隔符，用于同目录判断。 */
export function normalizeRootDir(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/** 判断两个登记类型是否 Codex 的旧／新两套。 */
function isCodexPair(a: AgentKind, b: AgentKind): boolean {
  return (a === "codex" && b === "codex-sessions") || (a === "codex-sessions" && b === "codex");
}

/** 同一目录被 Codex 两套实现同时登记时返回真；其余组合不拦。 */
export function isCodexConflict(existing: readonly { readonly agent: AgentKind; readonly rootDir: string }[],
  candidate: { readonly agent: AgentKind; readonly rootDir: string }): boolean {
  const target = normalizeRootDir(candidate.rootDir);
  return existing.some(/** 只看 Codex 旧新两套指向同一目录。 */ (item) => isCodexPair(item.agent, candidate.agent)
    && normalizeRootDir(item.rootDir) === target);
}
