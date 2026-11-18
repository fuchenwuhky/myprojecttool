/**
 * @file autoscan.ts
 * @description 智能体日志自动采集：读取数据目录下 `agent-roots.json` 的登记项，
 *  按智能体类型调用对应扫描器；只处理已启用来源，单条登记失败不影响其他登记。
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServiceDatabase } from "../storage/database.js";
import { recordAgentScan } from "../scan/agent.js";
import { scanQoderRoot } from "../../collectors/adapters/qoder/scan.js";
import { scanCodexRoot } from "../../collectors/adapters/codex/scan.js";
import { scanGeminiRoot } from "../../collectors/adapters/gemini/scan.js";
import { scanCursorRoot } from "../../collectors/cursor/scan.js";
import { scanClaudeRoot } from "../../collectors/claude/scan.js";
import { scanAntigravityRoot } from "../../collectors/antigravity/scan.js";
import { scanCodexSessions } from "../../collectors/codex/scan.js";
import { scanCopilotRoot } from "../../collectors/copilot/scan.js";
import type { ItemOutcome, ScanCounts } from "../../collectors/adapters/store.js";
import { AGENT_KINDS, type AgentKind } from "./kinds.js";

/** 单条登记：来源、智能体类型与日志根目录。 */
export interface AgentRoot {
  readonly sourceId: string;
  readonly agent: AgentKind;
  readonly rootDir: string;
}

/** 一次自动采集汇总。 */
export interface AutoScanResult {
  readonly roots: number;
  readonly stored: number;
  readonly failed: readonly string[];
}

/** 适配器返回的最小结果形状；七种扫描器都满足。 */
type AdapterResult = ScanCounts & { readonly stored: number; readonly items: readonly ItemOutcome[] };

/** 读取登记文件；缺失或格式不合规返回空数组，不抛出。 */
export function readAgentRoots(dataDirectory: string): readonly AgentRoot[] {
  const path = join(dataDirectory, "agent-roots.json");
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { roots?: unknown };
    if (!Array.isArray(parsed.roots)) return [];
    return parsed.roots.filter(/** 过滤字段完整、类型在白名单里的登记。 */ (item): item is AgentRoot => {
      const row = item as Record<string, unknown> | null;
      if (row === null || typeof row !== "object") return false;
      if (typeof row.sourceId !== "string" || typeof row.rootDir !== "string") return false;
      return typeof row.agent === "string" && (AGENT_KINDS as readonly string[]).includes(row.agent);
    });
  } catch {
    return [];
  }
}

/** 判断来源是否存在且已启用；不存在或停用都跳过。 */
function isEnabled(database: ServiceDatabase, sourceId: string): boolean {
  const row = database.get<{ enabled: number }>("SELECT enabled FROM source WHERE id = ?", [sourceId]);
  return row !== undefined && row.enabled === 1;
}

/** 取来源所属项目；来源不存在返回 null。 */
function projectOf(database: ServiceDatabase, sourceId: string): string | null {
  const row = database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
  return row?.project_id ?? null;
}

/** 按登记类型调用对应扫描器；旧三种仍走旧适配器。 */
function runAdapter(database: ServiceDatabase, root: AgentRoot, offsetDir: string): AdapterResult {
  const options = { sourceId: root.sourceId, rootDir: root.rootDir, offsetDir };
  switch (root.agent) {
    case "qoder": return scanQoderRoot(database, options);
    case "codex": return scanCodexRoot(database, options);
    case "gemini": return scanGeminiRoot(database, { sourceId: root.sourceId, rootDir: root.rootDir });
    case "cursor": return scanCursorRoot(database, options);
    case "claude": return scanClaudeRoot(database, options);
    case "antigravity": return scanAntigravityRoot(database, options);
    case "codex-sessions": return scanCodexSessions(database, options);
    case "copilot": return scanCopilotRoot(database, options);
  }
}

/** 按类型调用对应扫描器并记账，返回新增数量；根目录不存在按失败抛出。 */
function scanOne(database: ServiceDatabase, root: AgentRoot, dataDirectory: string): number {
  if (!existsSync(root.rootDir)) throw new Error("ROOT_MISSING");
  const projectId = projectOf(database, root.sourceId);
  if (projectId === null) return 0;
  const offsetDir = join(dataDirectory, `${root.agent}-offsets`, root.sourceId);
  const options = { projectId, sourceId: root.sourceId, agent: root.agent, rootDir: root.rootDir };
  return recordAgentScan(database, options, /** 调用对应扫描器。 */ () =>
    runAdapter(database, root, offsetDir)).stored;
}

/** 执行一次自动采集；停用来源跳过，失败登记进 failed。 */
export function runAgentAutoScan(database: ServiceDatabase, dataDirectory: string): AutoScanResult {
  const roots = readAgentRoots(dataDirectory);
  let stored = 0;
  const failed: string[] = [];
  for (const root of roots) {
    if (!isEnabled(database, root.sourceId)) continue;
    try {
      stored += scanOne(database, root, dataDirectory);
    } catch {
      failed.push(root.sourceId);
    }
  }
  return { roots: roots.length, stored, failed };
}
