/**
 * @file log.ts
 * @description 只读 Git 信息：分支列表、当前分支与最近提交；使用 execFile 直接调用 git，
 *  不经 shell、不接受任意参数注入；非仓库目录返回 isRepo=false。
 */
import { execFileSync } from "node:child_process";

/** 单条提交。 */
export interface GitCommit {
  readonly hash: string;
  readonly author: string;
  readonly committedAt: string;
  readonly subject: string;
}

/** 仓库读取结果。 */
export interface GitLog {
  readonly isRepo: boolean;
  readonly current: string;
  readonly branches: readonly string[];
  readonly commits: readonly GitCommit[];
}

/** 执行只读 git 命令；失败返回 null。 */
function runGit(root: string, args: readonly string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 5000, windowsHide: true });
  } catch {
    return null;
  }
}

/** 分支名只允许字母数字、斜杠、点、连字符与下划线，避免参数注入。 */
export function isValidBranch(name: string): boolean {
  return /^[A-Za-z0-9._/-]{1,120}$/.test(name) && !name.includes("..") && !name.startsWith("-");
}

/** 列出分支与当前分支；非仓库返回空。 */
function readBranches(root: string): { current: string; branches: readonly string[] } {
  const current = runGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (current === null) return { current: "", branches: [] };
  const raw = runGit(root, ["branch", "--format=%(refname:short)"]) ?? "";
  return { current: current.trim(), branches: raw.split("\n").map(/** 去掉空行。 */ (line) => line.trim())
    .filter(/** 去掉空行与 origin/HEAD。 */ (line) => line.length > 0 && !line.endsWith("/HEAD")) };
}

/** 读取最近提交；分支为空时取当前分支。 */
function readCommits(root: string, branch: string, limit: number): readonly GitCommit[] {
  const raw = runGit(root, ["log", branch, `-n${limit}`, "--pretty=format:%H%x1f%an%x1f%aI%x1f%s"]) ?? "";
  return raw.split("\n").filter(/** 跳过空行。 */ (line) => line.length > 0).map(/** 拆成字段。 */ (line) => {
    const parts = line.split("\x1f");
    return { hash: parts[0] ?? "", author: parts[1] ?? "", committedAt: parts[2] ?? "", subject: parts[3] ?? "" };
  });
}

/** 读取仓库信息；limit 限制 1..200。 */
export function readGitLog(root: string, branch: string | null, limit: number): GitLog {
  const { current, branches } = readBranches(root);
  if (current === "") return { isRepo: false, current: "", branches: [], commits: [] };
  const target = branch ?? current;
  if (!isValidBranch(target)) return { isRepo: true, current, branches, commits: [] };
  return { isRepo: true, current, branches, commits: readCommits(root, target, Math.min(Math.max(limit, 1), 200)) };
}
