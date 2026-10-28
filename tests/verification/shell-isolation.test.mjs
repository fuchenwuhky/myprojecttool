/**
 * 测试壳的隔离守卫测试：标记、目录边界、真实数据目录名与生成器覆盖规则，
 * 以及测试壳启动前就被拒绝的两条路径；都不触碰真实数据目录。
 */

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { assertIsolated } from "../../scripts/verification/web/isolation.mjs";
import { resetWorkspace, workspacePaths } from "../../scripts/verification/web/data/layout.mjs";
import { repoRoot, makeWorkspace, runShell } from "./shell-harness.mjs";

/** 断言调用抛出指定稳定编号。 */
function expectThrow(action, code) {
  assert.throws(action, /** 只接受同一条编号。 */ (error) => error.message === code);
}

/** 建一个临时根并在其下建子目录；返回路径与清理函数。 */
function scratchDir(name) {
  const base = mkdtempSync(join(tmpdir(), "c02-iso-"));
  const target = join(base, name);
  mkdirSync(target, { recursive: true });
  return { base, target, cleanup: /** 删除整个临时根。 */ () => rmSync(base, { recursive: true, force: true }) };
}

/** 写一份标记文件；projectRoot 由调用方给出。 */
function writeMarkerFile(workspace, projectRoot) {
  writeFileSync(join(workspace, "c02-web-test.json"),
    `${JSON.stringify({ kind: "synthetic-test-data", generator: "tests", seed: 1, projectRoot })}\n`, "utf8");
}

test("缺少标记文件时拒绝启动前核对", /** 用例：缺少标记文件时拒绝启动前核对。 */ () => {
  const fixture = makeWorkspace({ marker: false });
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => assertIsolated({ workspace: fixture.root, data: join(fixture.root, "data"),
      project: fixture.project, repoRoot }), "SHELL_WORKSPACE_MARKER_MISSING");
  } finally {
    fixture.cleanup();
  }
});

test("库目录不在合成测试根内时拒绝", /** 用例：库目录不在合成测试根内时拒绝。 */ () => {
  const fixture = makeWorkspace();
  const other = scratchDir("data");
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => assertIsolated({ workspace: fixture.root, data: other.target,
      project: fixture.project, repoRoot }), "SHELL_DATA_OUTSIDE_WORKSPACE");
  } finally {
    other.cleanup();
    fixture.cleanup();
  }
});

test("合成测试根落在仓库内时拒绝", /** 用例：合成测试根落在仓库内时拒绝。 */ () => {
  const fixture = makeWorkspace();
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => assertIsolated({ workspace: fixture.root, data: join(fixture.root, "data"),
      project: fixture.project, repoRoot: tmpdir() }), "SHELL_WORKSPACE_IN_REPOSITORY");
  } finally {
    fixture.cleanup();
  }
});

test("目录名命中真实数据目录时拒绝", /** 用例：目录名命中真实数据目录时拒绝。 */ () => {
  const scratch = scratchDir("C01 内部验证");
  const project = join(scratch.target, "project");
  mkdirSync(project, { recursive: true });
  writeMarkerFile(scratch.target, project);
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => assertIsolated({ workspace: scratch.target, data: join(scratch.target, "data"),
      project, repoRoot }), "SHELL_WORKSPACE_TOUCHES_REAL_DATA");
  } finally {
    scratch.cleanup();
  }
});

test("标记里的项目根与传入项目根不一致时拒绝", /** 用例：标记里的项目根与传入项目根不一致时拒绝。 */ () => {
  const fixture = makeWorkspace();
  const other = join(fixture.root, "other-project");
  mkdirSync(other, { recursive: true });
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => assertIsolated({ workspace: fixture.root, data: join(fixture.root, "data"),
      project: other, repoRoot }), "SHELL_PROJECT_NOT_MARKED");
  } finally {
    fixture.cleanup();
  }
});

test("生成器不覆盖没有标记的非空目录", /** 用例：生成器不覆盖没有标记的非空目录。 */ () => {
  const scratch = scratchDir("plain");
  writeFileSync(join(scratch.target, "keep.txt"), "非测试目录里的既有文件\n", "utf8");
  try {
    expectThrow(/** 触发被拒绝的调用。 */ () => resetWorkspace(workspacePaths(scratch.target), true), "SHELL_WORKSPACE_NOT_MARKED");
    assert.equal(scratch.target.includes("keep.txt"), false);
  } finally {
    scratch.cleanup();
  }
});

test("测试壳对没有标记的工作目录直接退出", /** 用例：测试壳对没有标记的工作目录直接退出。 */ () => {
  const fixture = makeWorkspace({ marker: false });
  try {
    const execution = runShell(["--workspace", fixture.root]);
    assert.equal(execution.status, 1);
    assert.match(execution.stderr, /SHELL_WORKSPACE_MARKER_MISSING/);
  } finally {
    fixture.cleanup();
  }
});

test("测试壳对根外的库目录直接退出", /** 用例：测试壳对根外的库目录直接退出。 */ () => {
  const fixture = makeWorkspace();
  const other = scratchDir("data");
  try {
    const execution = runShell(["--workspace", fixture.root, "--data", other.target]);
    assert.equal(execution.status, 1);
    assert.match(execution.stderr, /SHELL_DATA_OUTSIDE_WORKSPACE/);
  } finally {
    other.cleanup();
    fixture.cleanup();
  }
});
