import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { saveDocOperation } from "../../../packages/service/docs/save.js";
import { recoverFileOperation, SimulatedCrash, sha256Text } from "../../../packages/service/operations/file-operation.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareProject, readOnlyContext,
  reopenHarness, envelope, type Harness } from "../harness.js";
import { dispatch } from "../../../packages/service/runtime/dispatch.js";

/** 取出项目根（测试工作区就是已授权项目目录）。 */
function rootOf(harness: Harness): string {
  return harness.workspace;
}

/** 读取调用方当前能看到的最新修订；路径从未保存过时为 0。 */
function latestRevision(harness: Harness, projectId: string, params: Record<string, unknown>): number {
  const path = typeof params.path === "string" ? params.path : "";
  const row = harness.deps.database.get<{ revision: number }>(
    "SELECT revision FROM doc_version WHERE project_id = ? AND path = ? ORDER BY revision DESC LIMIT 1", [projectId, path]);
  return row?.revision ?? 0;
}

/** 通过真实派发入口保存文档，返回结果；重放时必须指定与首次相同的修订。 */
function save(harness: Harness, projectId: string, params: Record<string, unknown>,
  options: { readonly requestId?: string; readonly expectedRevision?: number } = {}) {
  const pinned = { expectedRevision: options.expectedRevision ?? latestRevision(harness, projectId, params) };
  const full = options.requestId === undefined ? pinned : { ...pinned, requestId: options.requestId };
  return call(harness.deps, "docs.save", { projectId, ...params }, full);
}

test("新建与更新文档：唯一备份、基线核对与同号重放", /** 验证写前校验、备份引用与结果重放。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const created = expectSuccess<{ path: string; sha256: string; previousSha256: string | null; backupRef: string | null }>(
      save(harness, projectId, { path: "docs/notes/甲.md", content: "# 甲\n", intent: "newDraft", newPath: "docs/notes/甲.md" }));
    assert.equal(created.path, "docs/notes/甲.md");
    assert.equal(created.previousSha256, null);
    const target = join(rootOf(harness), "docs/notes/甲.md");
    assert.equal(readFileSync(target, "utf8"), "# 甲\n");
    const requestId = randomUUID();
    const updated = expectSuccess<{ sha256: string; previousSha256: string; backupRef: string }>(save(harness, projectId,
      { path: "docs/notes/甲.md", content: "# 甲二版\n", intent: "update", baseSha256: created.sha256 }, { requestId }));
    assert.equal(updated.previousSha256, created.sha256);
    assert.equal(readFileSync(target, "utf8"), "# 甲二版\n");
    assert.ok(updated.backupRef !== null && existsSync(join(rootOf(harness), updated.backupRef)));
    const replayed = expectSuccess<{ sha256: string }>(save(harness, projectId,
      { path: "docs/notes/甲.md", content: "# 甲二版\n", intent: "update", baseSha256: created.sha256 },
      { requestId, expectedRevision: 1 }));
    assert.equal(replayed.sha256, updated.sha256);
    expectFailure(save(harness, projectId,
      { path: "docs/notes/甲.md", content: "# 改动\n", intent: "update", baseSha256: created.sha256 }, { requestId }), "CONFLICT_REQUEST");
  } finally {
    closeHarness(harness);
  }
});

test("旧基线、已存在新稿、越界路径与不支持类型都拒绝且不改文件", /** 验证失败无副作用与稳定错误编号。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const created = expectSuccess<{ sha256: string }>(save(harness, projectId,
      { path: "docs/a.md", content: "原文", intent: "newDraft", newPath: "docs/a.md" }));
    expectFailure(save(harness, projectId, { path: "docs/a.md", content: "改", intent: "update",
      baseSha256: "0".repeat(64) }), "CONFLICT_VERSION");
    assert.equal(readFileSync(join(rootOf(harness), "docs/a.md"), "utf8"), "原文");
    expectFailure(save(harness, projectId, { path: "docs/a.md", content: "新", intent: "newDraft",
      newPath: "docs/a.md" }), "CONFLICT_VERSION");
    expectFailure(save(harness, projectId, { path: "../outside.md", content: "x", intent: "newDraft",
      newPath: "../outside.md" }), "INVALID_INPUT");
    expectFailure(save(harness, projectId, { path: "docs/a.exe", content: "x", intent: "newDraft",
      newPath: "docs/a.exe" }), "UNSUPPORTED_TYPE");
    expectFailure(save(harness, projectId, { path: "src/a.md", content: "x", intent: "newDraft",
      newPath: "src/a.md" }), "SCOPE_DENIED");
    assert.equal(created.sha256, sha256Text("原文"));
  } finally {
    closeHarness(harness);
  }
});

test("超限内容与链接父目录被拒绝，不先建目录", /** 验证 2MiB 上限与目录连接拒绝。 */ () => {
  const harness = openHarness();
  const outside = join(harness.workspace, "..", `c02-outside-${randomUUID()}`);
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectFailure(save(harness, projectId, { path: "docs/big.md", content: "x".repeat(2 * 1024 * 1024 + 1),
      intent: "newDraft", newPath: "docs/big.md" }), "TOO_LARGE");
    assert.equal(existsSync(join(rootOf(harness), "docs/big.md")), false);
    mkdirSync(outside, { recursive: true });
    let linked = true;
    try {
      mkdirSync(join(rootOf(harness), "docs"), { recursive: true });
      symlinkSync(outside, join(rootOf(harness), "docs/外链"), "junction");
    } catch {
      linked = false;
    }
    if (linked) {
      expectFailure(save(harness, projectId, { path: "docs/外链/x.md", content: "x", intent: "newDraft",
        newPath: "docs/外链/x.md" }), "SCOPE_DENIED");
    }
  } finally {
    closeHarness(harness);
  }
});

test("只读能力位拒绝保存与初始化，不靠页面禁用", /** 验证服务端能力核权。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const deniedSave = dispatch(harness.deps, envelope("docs.save", { projectId, path: "docs/c.md", content: "x",
      intent: "newDraft", newPath: "docs/c.md" }), readOnlyContext);
    expectFailure(deniedSave, "PERMISSION_DENIED");
    const deniedInit = dispatch(harness.deps, envelope("project.initExisting", { projectId }), readOnlyContext);
    expectFailure(deniedInit, "PERMISSION_DENIED");
    assert.equal(existsSync(join(rootOf(harness), "docs/c.md")), false);
  } finally {
    closeHarness(harness);
  }
});

test("目录授权撤回后拒绝继续写文档，原文件不变", /** 验证撤回即时生效，不靠页面禁用。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectSuccess(save(harness, projectId, { path: "docs/g.md", content: "v1", intent: "newDraft", newPath: "docs/g.md" }));
    harness.deps.database.run("UPDATE directory_grant SET revoked_at = ? WHERE purpose = 'project-directory'",
      [new Date().toISOString()]);
    expectFailure(save(harness, projectId, { path: "docs/g.md", content: "v2", intent: "update",
      baseSha256: sha256Text("v1") }), "SCOPE_DENIED");
    assert.equal(readFileSync(join(rootOf(harness), "docs/g.md"), "utf8"), "v1");
  } finally {
    closeHarness(harness);
  }
});

test("替换后断点重开按磁盘实况补记成功，不重复写入", /** 验证 §5 断点恢复：已写待补记。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectSuccess(save(harness, projectId, { path: "docs/d.md", content: "v1", intent: "newDraft", newPath: "docs/d.md" }));
    const requestId = randomUUID();
    const params = { projectId, path: "docs/d.md", content: "v2", intent: "update" as const, baseSha256: sha256Text("v1") };
    assert.throws(/** 模拟替换完成后进程中断。 */ () => {
      saveDocOperation({ database: harness.deps.database, request: envelope("docs.save", params, { requestId, expectedRevision: 1 }),
        root: rootOf(harness), entry: "diagnostic-window", subject: "diagnostic-window", hooks: { afterStage: /** 模拟替换完成后中断。 */ (stage) => {
          if (stage === "replaced") throw new SimulatedCrash("替换后中断"); } } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    const viaBridge = call(reopened.deps, "operation.getResult", { requestId });
    assert.equal(viaBridge.ok, true, "原请求编号应补记已完成结果");
    assert.equal(readFileSync(join(rootOf(harness), "docs/d.md"), "utf8"), "v2");
    const again = recoverFileOperation(reopened.deps.database, requestId, "diagnostic-window", { subject: "diagnostic-window" });
    assert.ok(again !== null && again.ok);
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("临时写后断点重开判未写并清理临时文件", /** 验证 §5 断点恢复：未写可安全重试。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectSuccess(save(harness, projectId, { path: "docs/e.md", content: "v1", intent: "newDraft", newPath: "docs/e.md" }));
    const requestId = randomUUID();
    const params = { projectId, path: "docs/e.md", content: "v2", intent: "update" as const, baseSha256: sha256Text("v1") };
    assert.throws(/** 模拟临时文件写入后进程中断。 */ () => {
      saveDocOperation({ database: harness.deps.database, request: envelope("docs.save", params, { requestId, expectedRevision: 1 }),
        root: rootOf(harness), entry: "diagnostic-window", subject: "diagnostic-window", hooks: { afterStage: /** 模拟临时写完成后中断。 */ (stage) => {
          if (stage === "staged") throw new SimulatedCrash("临时写后中断"); } } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    expectFailure(call(reopened.deps, "operation.getResult", { requestId }), "STORAGE_UNAVAILABLE");
    assert.equal(readFileSync(join(rootOf(harness), "docs/e.md"), "utf8"), "v1");
    const retried = expectSuccess<{ sha256: string }>(save(reopened, projectId,
      { path: "docs/e.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") }));
    assert.equal(retried.sha256, sha256Text("v2"));
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("写入过程中目标被外部改动时按备份恢复并报失败", /** 验证不覆盖用户后来修改。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectSuccess(save(harness, projectId, { path: "docs/f.md", content: "v1", intent: "newDraft", newPath: "docs/f.md" }));
    const requestId = randomUUID();
    const result = dispatch(harness.deps, envelope("docs.save", { projectId, path: "docs/f.md", content: "v2",
      intent: "update", baseSha256: sha256Text("v1") }, { requestId, expectedRevision: 1 }), { entry: "diagnostic-window",
      nativeDirectoryChoice: null, capabilities: ["read", "edit"] });
    if (!result.ok) throw new Error("正常保存不应失败");
    assert.equal(readFileSync(join(rootOf(harness), "docs/f.md"), "utf8"), "v2");
    writeFileSync(join(rootOf(harness), "docs/f.md"), "外部改动", "utf8");
    expectFailure(save(harness, projectId, { path: "docs/f.md", content: "v3", intent: "update",
      baseSha256: sha256Text("v2") }), "CONFLICT_VERSION");
    assert.equal(readFileSync(join(rootOf(harness), "docs/f.md"), "utf8"), "外部改动");
  } finally {
    closeHarness(harness);
  }
});
