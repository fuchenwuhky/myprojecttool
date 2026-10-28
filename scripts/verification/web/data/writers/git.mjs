/**
 * 合成测试项目内的真实 Git 仓库：分支、跨 30 天的提交与可复现的作者时间。
 * 只用命令行 git，不模拟提交数据；失败按稳定编号抛出，不吞掉 git 的错误原文。
 */

import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** 合成作者身份；写进仓库本地配置，不改本机全局 git 配置。 */
const AUTHOR = Object.freeze({ name: "合成测试数据", email: "synthetic@c02.test" });

/** 运行一条 git 命令并返回标准输出；失败时带上原文，便于定位是哪个子命令失败。 */
function run(project, args, dateIso) {
  const env = { ...process.env, GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email,
    GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email, GIT_TERMINAL_PROMPT: "0" };
  if (dateIso) { env.GIT_AUTHOR_DATE = dateIso; env.GIT_COMMITTER_DATE = dateIso; }
  return execFileSync("git", args, { cwd: project, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** 初始化仓库并写本地作者身份；分支固定为 main，便于页面显示当前分支。 */
export function initRepository(project) {
  run(project, ["init", "-b", "main"]);
  run(project, ["config", "user.name", AUTHOR.name]);
  run(project, ["config", "user.email", AUTHOR.email]);
  run(project, ["config", "commit.gpgsign", "false"]);
}

/** 提交指定路径；路径清单写入临时文件后经 --pathspec-from-file 传入，避开命令行长度上限。 */
export function commitPaths(project, input) {
  const listFile = join(project, ".git", "c02-paths.txt");
  writeFileSync(listFile, `${input.paths.join("\n")}\n`, "utf8");
  try {
    run(project, ["add", "--pathspec-from-file", listFile]);
    run(project, ["commit", "--no-gpg-sign", "-m", input.message], input.dateIso);
  } finally {
    rmSync(listFile, { force: true });
  }
  return run(project, ["rev-parse", "HEAD"]).trim();
}

/** 从指定起点建分支并切换过去；起点用提交编号或分支名。 */
export function createBranch(project, name, from) {
  run(project, ["checkout", "-b", name, from]);
}

/** 切回已有分支；用于分支提交结束后回到 main。 */
export function checkout(project, name) {
  run(project, ["checkout", name]);
}

/** 分支名清单（含当前分支所在分支）；供造数完成后核对提交分布。 */
export function branchNames(project) {
  return run(project, ["branch", "--format=%(refname:short)"]).split("\n")
    .map(/** 去掉空白。 */ (line) => line.trim()).filter(/** 跳过空行。 */ (line) => line.length > 0);
}

/** 单个分支的提交数；只用于计数清单，不参与页面呈现。 */
export function commitCount(project, branch) {
  return run(project, ["rev-list", "--count", branch]).trim();
}
