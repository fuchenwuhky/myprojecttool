/**
 * @file autoconnect.ts
 * @description 一键接入“最近使用的智能体”：探测本机 Qoder / Codex / Gemini 数据目录，
 *  取各自最新会话目录登记为采集根并立即扫描；只读源目录，不动原文件。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ServiceDatabase } from "../storage/database.js";
import { addAgentRoots } from "./roots.js";
import { recordAgentScan } from "../scan/agent.js";
import { scanQoderRoot } from "../../collectors/adapters/qoder/scan.js";
import { scanCodexRoot } from "../../collectors/adapters/codex/scan.js";
import { scanGeminiRoot } from "../../collectors/adapters/gemini/scan.js";

/** 单个智能体的接入结果；`sessions` 为本次纳入候选的会话数。 */
export interface ConnectResult {
  readonly agent: string;
  readonly rootDir: string;
  readonly sessions: number;
  readonly stored: number;
  readonly error: string | null;
}

/** 是否是可扫描的会话目录：目录本身或其一层子目录含 jsonl。 */
function hasJsonl(dir: string): boolean {
  try {
    return readdirSync(dir, { withFileTypes: true }).some(/** 找 jsonl 文件。 */ function find(entry) {
      return entry.isFile() && entry.name.endsWith(".jsonl");
    });
  } catch {
    return false;
  }
}

/** 列出子目录；读取失败返回空数组。 */
function childDirs(root: string): readonly string[] {
  try {
    return readdirSync(root, { withFileTypes: true }).filter(/** 只看目录。 */ function isDir(entry) {
      return entry.isDirectory();
    }).map(/** 取路径。 */ function path(entry) {
      return join(root, entry.name);
    });
  } catch {
    return [];
  }
}

/** 收集候选会话目录：自身含 jsonl 的目录与其子目录候选。 */
function candidates(root: string, depth: number): { dir: string; time: number }[] {
  const found: { dir: string; time: number }[] = [];
  for (const child of childDirs(root)) {
    if (hasJsonl(child)) found.push({ dir: child, time: statSync(child).mtimeMs });
    if (depth < 4) found.push(...candidates(child, depth + 1));
  }
  return found;
}

/** 找最新的会话目录；没有候选返回 null。 */
export function newestSessionDir(root: string, depth = 0): string | null {
  const [first] = newestSessionDirs(root, 1, depth);
  return first ?? null;
}

/** 按修改时间取最近的若干个会话目录；每个工具至少纳入两个候选，避免只看最新一个。 */
export function newestSessionDirs(root: string, count = 2, depth = 0): readonly string[] {
  const found = candidates(root, depth);
  return found.sort(/** 按修改时间倒序。 */ function byTime(a, b) {
    return b.time - a.time;
  }).slice(0, count).map(/** 取目录路径。 */ function dir(item) {
    return item.dir;
  });
}


/** dsh 插件健康文件：本工具自身通过插件采集，不扫描日志。 */
function dshHealthPath(): string {
  return join(process.env.LOCALAPPDATA ?? homedir(), "myprojecttool", "C01", "plugin-health.json");
}

/** 各智能体在本机的数据根；dsh 走插件，单独标记。 */
function agentRoots(): readonly { agent: "qoder" | "codex" | "gemini" | "dsh"; root: string }[] {
  const home = homedir();
  return [
    { agent: "dsh", root: dshHealthPath() },
    { agent: "qoder", root: join(home, ".qoder", "logs", "sessions") },
    { agent: "codex", root: join(home, ".codex", "sessions") },
    { agent: "gemini", root: join(home, ".gemini", "antigravity", "brain") }
  ];
}

/** dsh 是否已通过插件接入；返回健康文件路径或 null。 */
function dshConnected(): string | null {
  const path = dshHealthPath();
  try {
    readFileSync(path, "utf8");
    return path;
  } catch {
    return null;
  }
}

/** 取来源所属项目；来源不存在返回 null。 */
function projectOf(database: ServiceDatabase, sourceId: string): string | null {
  const row = database.get<{ project_id: string }>("SELECT project_id FROM source WHERE id = ?", [sourceId]);
  return row?.project_id ?? null;
}

/** 扫描一个会话目录并记账；来源不存在时返回 0。 */
function scanOne(database: ServiceDatabase, target: {
  readonly sourceId: string; readonly dataDir: string;
  readonly agent: "qoder" | "codex" | "gemini"; readonly dir: string;
}): number {
  const { sourceId, dataDir, agent, dir } = target;
  const projectId = projectOf(database, sourceId);
  if (projectId === null) return 0;
  const options = { projectId, sourceId, agent, rootDir: dir };
  if (agent === "gemini") {
    return recordAgentScan(database, options, /** 扫描 Gemini。 */ () =>
      scanGeminiRoot(database, { sourceId, rootDir: dir })).stored;
  }
  const offsetDir = join(dataDir, `${agent}-offsets`, sourceId);
  if (agent === "qoder") {
    return recordAgentScan(database, options, /** 扫描 Qoder。 */ () =>
      scanQoderRoot(database, { sourceId, rootDir: dir, offsetDir })).stored;
  }
  return recordAgentScan(database, options, /** 扫描 Codex。 */ () =>
    scanCodexRoot(database, { sourceId, rootDir: dir, offsetDir })).stored;
}

/** 探测并接入最近使用的智能体；每个工具取最近两个会话，返回每个工具的结果。 */
export function autoConnectAgents(database: ServiceDatabase, dataDir: string, sourceId: string): readonly ConnectResult[] {
  const results: ConnectResult[] = [];
  for (const item of agentRoots()) {
    if (item.agent === "dsh") {
      const health = dshConnected();
      results.push({ agent: "dsh", rootDir: health ?? item.root, sessions: 0, stored: 0,
        error: health === null ? '插件健康文件不存在' : null });
      continue;
    }
    const agent = item.agent;
    const dirs = newestSessionDirs(item.root, 2);
    if (dirs.length === 0) {
      results.push({ agent, rootDir: item.root, sessions: 0, stored: 0, error: '未找到会话目录' });
      continue;
    }
    addAgentRoots(dataDir, dirs.map(/** 每个会话目录一条登记。 */ (dir) => ({ sourceId, agent, rootDir: dir })));
    try {
      let stored = 0;
      for (const dir of dirs) stored += scanOne(database, { sourceId, dataDir, agent, dir });
      results.push({ agent, rootDir: dirs[0] ?? item.root, sessions: dirs.length, stored, error: null });
    } catch {
      results.push({ agent, rootDir: dirs[0] ?? item.root, sessions: dirs.length, stored: 0, error: '扫描失败' });
    }
  }
  return results;
}
