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
    assert.throws(/** 非法分支名直接拒绝，不当作分支不存在。 */ () => readGitLog(root, "--evil", 10), /INVALID_INPUT/);
    assert.throws(/** 不存在的分支与非法分支名分开。 */ () => readGitLog(root, "no-such-branch", 10), /NOT_FOUND/);
    assert.equal(isValidBranch("main"), true);
    assert.equal(isValidBranch("-x"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("提交按游标分页且游标绑定分支，超过上限拒绝", /** 验证 101 条以上分页与换分支失效。 */ () => {
  const root = fixture();
  try {
    for (let index = 0; index < 105; index += 1) {
      execFileSync("git", ["-C", root, "commit", "-q", "--allow-empty", "-m", `第${index}次`], { windowsHide: true });
    }
    execFileSync("git", ["-C", root, "branch", "other"], { windowsHide: true });
    const first = readGitLog(root, null, 100);
    assert.equal(first.commits.length, 100);
    assert.equal(first.nextCursor !== null, true);
    const second = readGitLog(root, null, 100, { cursor: first.nextCursor });
    assert.equal(second.commits.length, 6);
    assert.equal(second.nextCursor, null);
    const seen = new Set([...first.commits, ...second.commits].map(/** 取提交编号。 */ (commit) => commit.hash));
    assert.equal(seen.size, 106);
    assert.throws(/** 同一游标换分支不能继续用。 */ () => readGitLog(root, "other", 100, { cursor: first.nextCursor }), /INVALID_INPUT/);
    assert.throws(/** 超过单页上限明确拒绝。 */ () => readGitLog(root, null, 101), /LIMIT_EXCEEDED/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
