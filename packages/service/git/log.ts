/**
 * @file log.ts
 * @description 只读 Git 信息：分支列表、当前分支与按游标分页的提交；使用 execFile 直接调用 git，
 *  不经 shell、不接受任意参数注入；非仓库返回 isRepo=false，分支不存在与分支名非法分开报告。
 */
import { execFileSync } from "node:child_process";
import { decodeBoundCursor, encodeBoundCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";

/** 单条提交；parents 为 git 输出的完整父提交编号，空数组表示 git 明确给出根提交，null 表示未取得。 */
export interface GitCommit {
  readonly hash: string;
  readonly author: string;
  readonly committedAt: string;
  readonly subject: string;
  readonly parents: readonly string[] | null;
}

/** 仓库读取结果；nextCursor 为空表示已到最后一页。 */
export interface GitLog {
  readonly isRepo: boolean;
  readonly current: string;
  readonly branches: readonly string[];
  readonly commits: readonly GitCommit[];
  readonly nextCursor: string | null;
}

/** 每页条数上限；超过按规模超限拒绝，不截断后冒称返回全部。 */
export const GIT_MAX_LIMIT = 100;

/** 提交编号只接受十六进制，防止把游标拼成 git 参数。 */
const COMMIT_HASH = /^[0-9a-f]{7,64}$/i;

/** 执行只读 git 命令；失败返回 null。 */
function runGit(root: string, args: readonly string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 5000, windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}

/** 分支名只允许字母数字、斜杠、点、连字符与下划线，避免参数注入。 */
export function isValidBranch(name: string): boolean {
  return /^[A-Za-z0-9._/-]{1,120}$/.test(name) && !name.includes("..") && !name.startsWith("-");
}

/** 列出本地分支与当前分支；非仓库返回空。 */
function readBranches(root: string): { current: string; branches: readonly string[] } {
  const current = runGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (current === null) return { current: "", branches: [] };
  const raw = runGit(root, ["branch", "--format=%(refname:short)"]) ?? "";
  return { current: current.trim(), branches: raw.split("\n").map(/** 去掉空行。 */ (line) => line.trim())
    .filter(/** 去掉空行与 origin/HEAD。 */ (line) => line.length > 0 && !line.endsWith("/HEAD")) };
}

/** 读取分支上的全部提交编号（新到旧）；游标按编号定位，不依赖偏移量。 */
function allHashes(root: string, target: string): readonly string[] | null {
  const raw = runGit(root, ["rev-list", target]);
  if (raw === null) return null;
  return raw.split("\n").map(/** 去掉空白。 */ (line) => line.trim()).filter(/** 跳过空行。 */ (line) => line.length > 0);
}

/** 把 git 的 `%P` 字段拆成完整父提交编号；字段缺失返回 null 表示未知，空字段返回空数组表示 git 给出的根提交。 */
function readParents(field: string | undefined): readonly string[] | null {
  if (field === undefined) return null;
  return field.split(" ").map(/** 去掉空白。 */ (hash) => hash.trim()).filter(/** 跳过空项。 */ (hash) => hash.length > 0);
}

/** 读取一页提交；after 为上一页最后一条提交编号，下一页从它更旧的一条继续。 */
function readCommits(root: string, target: string, paging: { readonly limit: number; readonly after: string | null }):
{ commits: readonly GitCommit[]; hasMore: boolean } {
  const hashes = allHashes(root, target);
  if (hashes === null) return { commits: [], hasMore: false };
  let start = 0;
  if (paging.after !== null) {
    const index = hashes.indexOf(paging.after);
    // 游标指向已不在此分支的提交说明历史被改写，不能静默返回空页。
    if (index < 0) fail("INVALID_INPUT");
    start = index + 1;
  }
  const picked = hashes.slice(start, start + paging.limit + 1);
  if (picked.length === 0) return { commits: [], hasMore: false };
  const raw = runGit(root, ["show", "--no-patch", "--format=%H%x1f%an%x1f%aI%x1f%s%x1f%P", ...picked]) ?? "";
  const commits = raw.split("\n").filter(/** 跳过空行。 */ (line) => line.length > 0).map(/** 拆成字段。 */ (line) => {
    const parts = line.split("\x1f");
    return { hash: parts[0] ?? "", author: parts[1] ?? "", committedAt: parts[2] ?? "", subject: parts[3] ?? "",
      parents: readParents(parts[4]) };
  });
  return { commits: commits.slice(0, paging.limit), hasMore: commits.length > paging.limit };
}

/** 判断目标分支是否存在；空仓库的当前分支允许返回空提交。 */
function branchExists(root: string, target: string, current: string): boolean {
  if (runGit(root, ["rev-parse", "--verify", "--quiet", `${target}^{commit}`]) !== null) return true;
  return target === current && runGit(root, ["rev-parse", "--verify", "--quiet", "HEAD"]) === null;
}

/** 解析目标分支并核对存在；分支名非法与分支不存在分开报告。 */
function targetBranch(root: string, branch: string | null, current: string): string {
  const target = branch ?? current;
  if (!isValidBranch(target)) fail("INVALID_INPUT");
  if (!branchExists(root, target, current)) fail("NOT_FOUND");
  return target;
}

/** 解出游标并核对提交编号形状；上一页缺省返回 null。 */
function cursorAfter(cursor: string | null, scope: string): string | null {
  const after = decodeBoundCursor(cursor, scope);
  if (after === undefined || (after !== null && !COMMIT_HASH.test(after))) fail("INVALID_INPUT");
  return after;
}

/** 分页选项：游标与作用域由调用方给出，默认按仓库读取。 */
export interface GitLogOptions {
  readonly cursor?: string | null;
  readonly scope?: string;
}

/** 读取仓库信息；游标绑定项目与分支，换条件后旧游标拒绝。 */
export function readGitLog(root: string, branch: string | null, limit: number,
  options: GitLogOptions = {}): GitLog {
  const { current, branches } = readBranches(root);
  if (current === "") return { isRepo: false, current: "", branches: [], commits: [], nextCursor: null };
  if (limit < 1 || limit > GIT_MAX_LIMIT) fail("LIMIT_EXCEEDED");
  const target = targetBranch(root, branch, current);
  const boundScope = `${options.scope ?? "git.read"}|${target}`;
  const { commits, hasMore } = readCommits(root, target,
    { limit, after: cursorAfter(options.cursor ?? null, boundScope) });
  const last = commits[commits.length - 1];
  const nextCursor = hasMore && last !== undefined ? encodeBoundCursor(boundScope, last.hash) : null;
  return { isRepo: true, current, branches, commits, nextCursor };
}
