/**
 * @file autoscan.ts
 * @description 智能体日志自动采集：读取数据目录下 `agent-roots.json` 的登记项，
 *  按智能体类型调用对应扫描器；只处理已启用来源，单条登记失败不影响其他登记。
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServiceDatabase } from "../storage/database.js";
import { scanQoderRoot } from "../../collectors/adapters/qoder/scan.js";
import { scanCodexRoot } from "../../collectors/adapters/codex/scan.js";
import { scanGeminiRoot } from "../../collectors/adapters/gemini/scan.js";

/** 单条登记：来源、智能体类型与日志根目录。 */
export interface AgentRoot {
  readonly sourceId: string;
  readonly agent: "qoder" | "codex" | "gemini";
  readonly rootDir: string;
}

/** 一次自动采集汇总。 */
export interface AutoScanResult {
  readonly roots: number;
  readonly stored: number;
  readonly failed: readonly string[];
}

/** 读取登记文件；缺失或格式不合规返回空数组，不抛出。 */
export function readAgentRoots(dataDirectory: string): readonly AgentRoot[] {
  const path = join(dataDirectory, "agent-roots.json");
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { roots?: unknown };
    if (!Array.isArray(parsed.roots)) return [];
    return parsed.roots.filter(/** 过滤字段完整的登记。 */ (item): item is AgentRoot => {
      const row = item as Record<string, unknown> | null;
      if (row === null || typeof row !== "object") return false;
      if (typeof row.sourceId !== "string" || typeof row.rootDir !== "string") return false;
      return row.agent === "qoder" || row.agent === "codex" || row.agent === "gemini";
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

/** 按类型调用对应扫描器，返回入库数量。 */
function scanOne(database: ServiceDatabase, root: AgentRoot, dataDirectory: string): number {
  const offsetDir = join(dataDirectory, `${root.agent}-offsets`, root.sourceId);
  if (root.agent === "qoder") return scanQoderRoot(database, { sourceId: root.sourceId, rootDir: root.rootDir, offsetDir }).stored;
  if (root.agent === "codex") return scanCodexRoot(database, { sourceId: root.sourceId, rootDir: root.rootDir, offsetDir }).stored;
  return scanGeminiRoot(database, { sourceId: root.sourceId, rootDir: root.rootDir }).stored;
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
