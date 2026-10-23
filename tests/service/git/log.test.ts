import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isValidBranch, readGitLog } from "../../../packages/service/git/log.js";

/** 建一个临时仓库并提交一次。 */
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "c02-git-"));
  execFileSync("git", ["-C", root, "init", "-q"], { windowsHide: true });
  execFileSync("git", ["-C", root, "config", "user.email", "test@example.com"], { windowsHide: true });
  execFileSync("git", ["-C", root, "config", "user.name", "测试"], { windowsHide: true });
  writeFileSync(join(root, "a.txt"), "a", "utf8");
  execFileSync("git", ["-C", root, "add", "."], { windowsHide: true });
  execFileSync("git", ["-C", root, "commit", "-q", "-m", "首次提交"], { windowsHide: true });
  return root;
}

test("非仓库返回 isRepo=false", /** 验证非仓库目录。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-nogit-"));
  try {
    const result = readGitLog(root, null, 10);
    assert.equal(result.isRepo, false);
    assert.deepEqual(result.commits, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("仓库读出当前分支与最近提交，非法分支名被拒绝", /** 验证分支与提交读取。 */ () => {
  const root = fixture();
  try {
    const result = readGitLog(root, null, 10);
    assert.equal(result.isRepo, true);
    assert.equal(result.commits.length, 1);
    assert.equal(result.commits[0]?.subject, "首次提交");
    assert.ok(result.branches.includes(result.current));
    assert.equal(readGitLog(root, "--evil", 10).commits.length, 0);
    assert.equal(isValidBranch("main"), true);
    assert.equal(isValidBranch("-x"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
