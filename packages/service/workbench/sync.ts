/**
 * @file sync.ts
 * @description 项目仓库同步状态：只读执行 git 命令，给出与上游的领先/落后数和未提交文件数；
 *  统计只用于展示，不作为完成依据；非仓库、无上游或读取失败都明确报 unknown，不冒称已同步。
 */
import { execFileSync } from "node:child_process";
import type { SyncStatus } from "../../contracts/report/status.js";

/** 上游分支名只接受常见字符，避免把读取结果拼成危险参数。 */
const UPSTREAM = /^[A-Za-z0-9._/-]{1,200}$/;

/** 执行只读 git 命令；失败返回 null，不把异常抛给调用方。 */
function runGit(root: string, args: readonly string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 5000, windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** 读取上游分支名；没有上游或名称不合规时返回 null。 */
function upstreamOf(root: string): string | null {
  const name = runGit(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  return name !== null && UPSTREAM.test(name) ? name : null;
}

/** 解析领先/落后计数；格式不符返回 null。 */
function parseAheadBehind(raw: string | null): { ahead: number; behind: number } | null {
  if (raw === null) return null;
  const parts = raw.split(/\s+/).filter(/** 去掉空段。 */ (part) => part.length > 0);
  const ahead = Number(parts[0]);
  const behind = Number(parts[1]);
  if (parts.length !== 2 || !Number.isSafeInteger(ahead) || !Number.isSafeInteger(behind)) return null;
  return { ahead, behind };
}

/** 只按领先/落后给出同步状态；未提交文件单独计数，不改变提交关系。 */
function stateOf(ahead: number, behind: number): SyncStatus["state"] {
  if (ahead === 0 && behind === 0) return "in-sync";
  if (behind === 0) return "ahead";
  if (ahead === 0) return "behind";
  return "diverged";
}

/** 统计未提交文件数；输出为空表示工作树干净。 */
function dirtyCount(root: string): number {
  const raw = runGit(root, ["status", "--porcelain"]);
  if (raw === null || raw.length === 0) return 0;
  return raw.split("\n").filter(/** 去掉空行。 */ (line) => line.length > 0).length;
}

/** 读取同步状态；任一检查失败都按 unknown 返回，并保留已读到的未提交数。 */
export function readSyncStatus(root: string, now = new Date()): SyncStatus {
  const checkedAt = now.toISOString();
  const dirtyFiles = dirtyCount(root);
  if (runGit(root, ["rev-parse", "--is-inside-work-tree"]) !== "true") {
    return { state: "not-repo", ahead: 0, behind: 0, dirtyFiles: 0, basis: "git", checkedAt };
  }
  const upstream = upstreamOf(root);
  const counts = upstream === null ? null
    : parseAheadBehind(runGit(root, ["rev-list", "--left-right", "--count", `HEAD...${upstream}`]));
  if (counts === null) return { state: "unknown", ahead: 0, behind: 0, dirtyFiles, basis: "git", checkedAt };
  return { state: stateOf(counts.ahead, counts.behind), ahead: counts.ahead, behind: counts.behind,
    dirtyFiles, basis: "git", checkedAt };
}
