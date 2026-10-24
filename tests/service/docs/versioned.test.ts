import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256Text } from "../../../packages/service/operations/file-operation.js";
import { dispatch } from "../../../packages/service/runtime/dispatch.js";
import type { DocReadData } from "../../../packages/contracts/project/docs.js";
import { call, closeHarness, context, envelope, expectFailure, expectSuccess, openHarness, prepareProject,
  reopenHarness, type Harness } from "../harness.js";

/** 一次保存结果的关键字段。 */
interface SaveData {
  readonly path: string;
  readonly sha256: string;
  readonly backupRef: string | null;
  readonly versionId: string | null;
  readonly revision: number | null;
  readonly versionStatus: string | null;
}

/** 通过真实入口保存文档；修订固定为调用方看到的值。 */
function saveDoc(harness: Harness, projectId: string, params: Record<string, unknown>,
  expectedRevision: number): SaveData {
  return expectSuccess<SaveData>(call(harness.deps, "docs.save", { projectId, ...params }, { expectedRevision }));
}

/** 读取一次文档，取出完整读取结果。 */
function readDoc(harness: Harness, projectId: string, path: string, versionId?: string): DocReadData {
  return expectSuccess<DocReadData>(call(harness.deps, "docs.read",
    { projectId, path, ...(versionId === undefined ? {} : { versionId }) }));
}

/** 把某个版本标记为批准；测试用数据库直改，模拟已存在的批准事实。 */
function approve(harness: Harness, projectId: string, path: string, revision: number): void {
  harness.deps.database.run(
    "UPDATE doc_version SET status = 'approved', approval_ref = ? WHERE project_id = ? AND path = ? AND revision = ?",
    ["DEC-TEST", projectId, path, revision]);
}

/** 新建第二个隔离项目根并登记，返回项目编号与根目录。 */
function secondProject(harness: Harness): { projectId: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), "c02-second-"));
  expectSuccess(dispatch(harness.deps, envelope("system.chooseProjectDirectory", { purpose: "project-root" }),
    { ...context, nativeDirectoryChoice: root }));
  const params = { rootDir: root, name: "第二项目", templateIds: [], agreement: false };
  const preview = expectSuccess<{ projectId: string; preparedAt: string; previewHash: string }>(
    call(harness.deps, "project.previewInit", params));
  const executed = expectSuccess<{ projectId: string }>(call(harness.deps, "project.createAndInit",
    { ...params, projectId: preview.projectId, preparedAt: preview.preparedAt, previewHash: preview.previewHash }));
  return { projectId: executed.projectId, root };
}

test("编辑固定上下文：版本快照只读，旧修订不得覆盖", /** 验证固定修订、版本读取与跨项目隔离。 */ () => {
  const harness = openHarness();
  let outside = "";
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const created = saveDoc(harness, projectId, { path: "docs/v.md", content: "v1", intent: "newDraft",
      newPath: "docs/v.md" }, 0);
    assert.equal(created.revision, 1);
    assert.equal(created.versionStatus, "draft");
    const current = readDoc(harness, projectId, "docs/v.md");
    assert.equal(current.content, "v1");
    assert.equal(current.editable, true);
    assert.equal(current.versionMatchesDisk, true);
    const snapshot = readDoc(harness, projectId, "docs/v.md", created.versionId ?? "");
    assert.equal(snapshot.content, "v1");
    assert.equal(snapshot.editable, false);
    assert.equal(snapshot.editableReason, "VERSION_SNAPSHOT");
    saveDoc(harness, projectId, { path: "docs/v.md", content: "v2", intent: "update",
      baseSha256: created.sha256 }, 1);
    assert.equal(readDoc(harness, projectId, "docs/v.md", created.versionId ?? "").content, "v1");
    assert.equal(readDoc(harness, projectId, "docs/v.md").content, "v2");
    expectFailure(call(harness.deps, "docs.save", { projectId, path: "docs/v.md", content: "旧上下文写入",
      intent: "update", baseSha256: sha256Text("v2") }, { expectedRevision: 1 }), "CONFLICT_VERSION");
    assert.equal(readDoc(harness, projectId, "docs/v.md").content, "v2", "旧修订不覆盖当前内容");
    const second = secondProject(harness);
    outside = second.root;
    saveDoc(harness, second.projectId, { path: "docs/x.md", content: "项目二",
      intent: "newDraft", newPath: "docs/x.md" }, 0);
    assert.equal(existsSync(join(second.root, "docs/x.md")), true);
    assert.equal(existsSync(join(harness.workspace, "docs/x.md")), false, "不能写入另一个项目根");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: "docs/x.md" }), "NOT_FOUND");
  } finally {
    if (outside.length > 0) rmSync(outside, { recursive: true, force: true });
    closeHarness(harness);
  }
});

test("批准版本拒绝原地修改，只能另存新稿", /** 验证批准保护与新稿规则。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const created = saveDoc(harness, projectId, { path: "docs/a.md", content: "批准前", intent: "newDraft",
      newPath: "docs/a.md" }, 0);
    const second = saveDoc(harness, projectId, { path: "docs/a.md", content: "待批准", intent: "update",
      baseSha256: created.sha256 }, 1);
    approve(harness, projectId, "docs/a.md", 2);
    const approved = readDoc(harness, projectId, "docs/a.md");
    assert.equal(approved.status, "approved");
    assert.equal(approved.editable, false);
    assert.equal(approved.editableReason, "APPROVED_VERSION");
    expectFailure(call(harness.deps, "docs.save", { projectId, path: "docs/a.md", content: "原地改",
      intent: "update", baseSha256: second.sha256 }, { expectedRevision: 2 }), "APPROVAL_REQUIRED");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "待批准");
    const draft = saveDoc(harness, projectId, { path: "docs/a.md", intent: "newDraft",
      newPath: "docs/a-copy.md", content: "新稿" }, 2);
    assert.equal(draft.versionStatus, "draft");
    assert.equal(draft.revision, 1);
    assert.equal(readFileSync(join(harness.workspace, "docs/a-copy.md"), "utf8"), "新稿");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "待批准");
    expectFailure(call(harness.deps, "docs.save", { projectId, path: "docs/a.md", intent: "newDraft",
      newPath: "docs/a-copy.md", content: "覆盖" }, { expectedRevision: 2 }), "CONFLICT_VERSION");
    assert.equal(readFileSync(join(harness.workspace, "docs/a-copy.md"), "utf8"), "新稿");
    expectFailure(call(harness.deps, "docs.save", { projectId, path: "docs/a.md", intent: "newDraft",
      newPath: "../outside.md", content: "越界" }, { expectedRevision: 2 }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "docs.save", { projectId, path: "docs/a.md", intent: "newDraft",
      newPath: "src/a.md", content: "越界" }, { expectedRevision: 2 }), "SCOPE_DENIED");
  } finally {
    closeHarness(harness);
  }
});

test("恢复受备份引用与批准保护，重开后仍一致", /** 验证恢复生成草稿、引用核对与重开一致。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const first = saveDoc(harness, projectId, { path: "docs/r.md", content: "v1", intent: "newDraft",
      newPath: "docs/r.md" }, 0);
    const second = saveDoc(harness, projectId, { path: "docs/r.md", content: "v2", intent: "update",
      baseSha256: first.sha256 }, 1);
    const third = saveDoc(harness, projectId, { path: "docs/r.md", content: "v3", intent: "update",
      baseSha256: second.sha256 }, 2);
    const other = saveDoc(harness, projectId, { path: "docs/o.md", content: "o1", intent: "newDraft",
      newPath: "docs/o.md" }, 0);
    const otherBackup = saveDoc(harness, projectId, { path: "docs/o.md", content: "o2", intent: "update",
      baseSha256: other.sha256 }, 1).backupRef ?? "";
    const restored = expectSuccess<SaveData>(call(harness.deps, "docs.restore", { projectId, path: "docs/r.md",
      baseSha256: third.sha256, backupRef: second.backupRef }, { expectedRevision: 3 }));
    assert.equal(restored.versionStatus, "draft");
    assert.equal(restored.revision, 4);
    assert.equal(readFileSync(join(harness.workspace, "docs/r.md"), "utf8"), "v1");
    expectFailure(call(harness.deps, "docs.restore", { projectId, path: "docs/r.md",
      baseSha256: "0".repeat(64), backupRef: second.backupRef }, { expectedRevision: 4 }), "CONFLICT_VERSION");
    expectFailure(call(harness.deps, "docs.restore", { projectId, path: "docs/r.md",
      baseSha256: sha256Text("v1"), backupRef: otherBackup }, { expectedRevision: 4 }), "NOT_FOUND");
    expectFailure(call(harness.deps, "docs.restore", { projectId, path: "docs/r.md",
      baseSha256: sha256Text("v1"), backupRef: "../../etc/passwd" }, { expectedRevision: 4 }), "INVALID_INPUT");
    approve(harness, projectId, "docs/r.md", 4);
    expectFailure(call(harness.deps, "docs.restore", { projectId, path: "docs/r.md",
      baseSha256: sha256Text("v1"), backupRef: second.backupRef }, { expectedRevision: 4 }), "APPROVAL_REQUIRED");
    assert.equal(readFileSync(join(harness.workspace, "docs/r.md"), "utf8"), "v1");
    const audits = harness.deps.database.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM audit_record WHERE project_id = ? AND object_id = ?", [projectId, "docs/r.md"]);
    assert.equal((audits?.count ?? 0) >= 4, true, "每次真实写入都有审计");
    reopened = reopenHarness(harness);
    const after = readDoc(reopened, projectId, "docs/r.md");
    assert.equal(after.content, "v1");
    assert.equal(after.revision, 4);
    assert.equal(after.status, "approved");
  } finally {
    if (reopened !== null) closeHarness(reopened); else closeHarness(harness);
  }
});
