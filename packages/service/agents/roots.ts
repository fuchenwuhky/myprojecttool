/**
 * @file roots.ts
 * @description 采集根目录登记：读写数据目录下 `agent-roots.json`，按 sourceId+agent 去重，
 *  写入采用临时文件改名；只接受七种已知智能体类型，并拦 Codex 新旧两套指向同一目录。
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readAgentRoots, type AgentRoot } from "./autoscan.js";
import { AGENT_KINDS, isCodexConflict } from "./kinds.js";

export { AGENT_KINDS };
export type { AgentKind } from "./kinds.js";

/** 登记文件路径。 */
export function rootsFile(dataDirectory: string): string {
  return join(dataDirectory, "agent-roots.json");
}

/** 写入登记；先写临时文件再改名，目录缺失时创建。 */
export function writeAgentRoots(dataDirectory: string, roots: readonly AgentRoot[]): boolean {
  try {
    const path = rootsFile(dataDirectory);
    const directory = dirname(path);
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, `${JSON.stringify({ roots }, null, 2)}\n`, "utf8");
    renameSync(temporary, path);
    return true;
  } catch {
    return false;
  }
}

/** 新增或更新一条登记；同 sourceId 与同 agent 视为同一条。冲突或字段不合法返回 null。 */
export function upsertAgentRoot(dataDirectory: string, root: AgentRoot): readonly AgentRoot[] | null {
  if (!AGENT_KINDS.includes(root.agent)) return null;
  if (root.sourceId.length === 0 || root.rootDir.length === 0) return null;
  const existing = readAgentRoots(dataDirectory);
  const rest = existing.filter(/** 去掉同来源同类型旧登记。 */ (item) => !(item.sourceId === root.sourceId && item.agent === root.agent));
  if (isCodexConflict(rest, root)) return null;
  const next = [...rest, root];
  return writeAgentRoots(dataDirectory, next) ? next : null;
}

/** 新增多条登记：按来源、类型与目录去重；任一条不合法或冲突则整批不写。 */
export function addAgentRoots(dataDirectory: string, roots: readonly AgentRoot[]): readonly AgentRoot[] | null {
  const next = [...readAgentRoots(dataDirectory)];
  for (const root of roots) {
    if (!AGENT_KINDS.includes(root.agent)) return null;
    if (root.sourceId.length === 0 || root.rootDir.length === 0) return null;
    if (isCodexConflict(next, root)) return null;
    const exists = next.some(/** 同来源同类型同目录视为已登记。 */ (item) => item.sourceId === root.sourceId
      && item.agent === root.agent && item.rootDir === root.rootDir);
    if (!exists) next.push(root);
  }
  return writeAgentRoots(dataDirectory, next) ? next : null;
}

/** 判断候选登记是否与已登记的另一套 Codex 指向同一目录；用于给出稳定失败原因。 */
export function codexRootConflict(dataDirectory: string, root: AgentRoot): boolean {
  const existing = readAgentRoots(dataDirectory);
  const others = existing.filter(/** 同来源同类型的旧登记会被替换，不参与冲突。 */ (item) =>
    !(item.sourceId === root.sourceId && item.agent === root.agent));
  return isCodexConflict(others, root);
}

/** 删除一条登记；返回删除后的列表，写入失败返回 null。 */
export function removeAgentRoot(dataDirectory: string, sourceId: string, agent: string): readonly AgentRoot[] | null {
  const existing = readAgentRoots(dataDirectory);
  const next = existing.filter(/** 保留其他登记。 */ (item) => !(item.sourceId === sourceId && item.agent === agent));
  return writeAgentRoots(dataDirectory, next) ? next : null;
}
