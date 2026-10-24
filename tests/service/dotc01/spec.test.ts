import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readDotC01, writeDotC01, writeNodes, writeProject, writeRoles } from "../../../packages/service/dotc01/spec.js";

/** 建临时项目根并在其中写 .c01 文件。 */
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "c02-dotc01-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, ".c01", name), content, "utf8");
  return root;
}

/** specVersion 2 的合法三文件内容；模型写 null 表示未提供。 */
function validFiles(): Record<string, string> {
  return {
    "project.json": JSON.stringify({ specVersion: 2, projectId: "p1", name: "项目甲", createdAt: "2026-10-23T08:00:00.000Z" }),
    "roles.json": JSON.stringify({ specVersion: 2, roles: [{ id: "r1", role: "后端", agent: "dsh", model: null,
      startedAt: "2026-10-23T08:00:00.000Z", endedAt: null }] }),
    "nodes.json": JSON.stringify({ specVersion: 2, nodes: [{ id: "n1", name: "S1", status: "进行中",
      ownerRoleId: "r1", updatedAt: "2026-10-23T08:00:00.000Z" }] })
  };
}

test("specVersion2 三文件合法时读取成功且无问题", /** 验证 v2 解析、模型 null 与归属引用。 */ () => {
  const root = fixture(validFiles());
  try {
    const snapshot = readDotC01(root);
    assert.deepEqual(snapshot.issues, []);
    assert.equal(snapshot.specVersion, 2);
    assert.equal(snapshot.legacy, false);
    assert.equal(snapshot.project?.projectId, "p1");
    assert.equal(snapshot.roles[0]?.model, null);
    assert.equal(snapshot.nodes[0]?.ownerRoleId, "r1");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("旧格式只读检测：缺 specVersion 与 id 别名可显示但标记待迁移", /** 验证旧格式不静默升级。 */ () => {
  const root = fixture({
    "project.json": JSON.stringify({ id: "p0", name: "旧项目", createdAt: "2026-10-20T08:00:00.000Z" }),
    "roles.json": JSON.stringify({ roles: [{ id: "r0", role: "后端", agent: "dsh", startedAt: "2026-10-20T08:00:00.000Z", endedAt: null }] }),
    "nodes.json": JSON.stringify({ nodes: [{ id: "n0", name: "S0", status: "完成", updatedAt: "2026-10-20T08:00:00.000Z" }] })
  });
  try {
    const snapshot = readDotC01(root);
    assert.equal(snapshot.legacy, true);
    assert.equal(snapshot.project?.projectId, "p0");
    assert.equal(snapshot.roles[0]?.model, null);
    assert.ok(snapshot.issues.some(/** 三文件各有一条旧格式问题。 */ (issue) => issue.code === "LEGACY_SPEC_VERSION"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("未知版本、缺文件、坏 JSON 分别给稳定问题，不当作空数据", /** 验证问题分类与禁止改写标记。 */ () => {
  const unknown = fixture({ ...validFiles(), "project.json": JSON.stringify({ specVersion: 9, projectId: "p1", name: "x", createdAt: "2026-10-23T08:00:00.000Z" }) });
  const missing = fixture({ "project.json": validFiles()["project.json"] ?? "" });
  const broken = fixture({ ...validFiles(), "roles.json": "{not-json" });
  try {
    const u = readDotC01(unknown);
    assert.equal(u.unknownVersion, true);
    assert.ok(u.issues.some(/** 未知版本单独编号。 */ (issue) => issue.code === "UNKNOWN_SPEC_VERSION"));
    const m = readDotC01(missing);
    assert.ok(m.issues.some(/** 缺文件单独编号。 */ (issue) => issue.code === "MISSING_FILE"));
    const b = readDotC01(broken);
    assert.ok(b.issues.some(/** 坏 JSON 单独编号。 */ (issue) => issue.code === "INVALID_JSON"));
  } finally {
    rmSync(unknown, { recursive: true, force: true });
    rmSync(missing, { recursive: true, force: true });
    rmSync(broken, { recursive: true, force: true });
  }
});

test("未知归属与重复编号列为问题，写入时拒绝", /** 验证不把未知 owner 归给当前角色。 */ () => {
  const root = fixture({
    ...validFiles(),
    "nodes.json": JSON.stringify({ specVersion: 2, nodes: [
      { id: "n1", name: "S1", status: "进行中", ownerRoleId: "r9", updatedAt: "2026-10-23T08:00:00.000Z" },
      { id: "n1", name: "重复", status: "进行中", ownerRoleId: null, updatedAt: "2026-10-23T08:00:00.000Z" }] })
  });
  try {
    const snapshot = readDotC01(root);
    assert.ok(snapshot.issues.some(/** 未登记任职。 */ (issue) => issue.code === "UNKNOWN_OWNER"));
    assert.ok(snapshot.issues.some(/** 节点编号重复。 */ (issue) => issue.code === "DUPLICATE_ID"));
    const result = writeDotC01(root, { project: snapshot.project!, roles: snapshot.roles, nodes: snapshot.nodes });
    assert.deepEqual(result, { ok: false, error: "INVALID_SPEC" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("写入三文件后可原样读回，且写入的是 specVersion2", /** 验证初始化与规范使用同一格式。 */ () => {
  const root = fixture({});
  try {
    assert.deepEqual(writeProject(root, { specVersion: 2, projectId: "p1", name: "项目甲", createdAt: "2026-10-23T08:00:00.000Z" }), { ok: true });
    assert.deepEqual(writeRoles(root, [{ id: "r1", role: "后端", agent: "dsh", model: null,
      startedAt: "2026-10-23T08:00:00.000Z", endedAt: null }]), { ok: true });
    assert.deepEqual(writeNodes(root, []), { ok: true });
    const snapshot = readDotC01(root);
    assert.equal(snapshot.project?.projectId, "p1");
    assert.equal(snapshot.roles[0]?.id, "r1");
    assert.deepEqual(snapshot.issues, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
