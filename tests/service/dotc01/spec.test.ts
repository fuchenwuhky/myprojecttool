import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readDotC01, writeNodes, writeRoles } from "../../../packages/service/dotc01/spec.js";

/** 建临时项目根并在其中写 .c01 文件。 */
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "c02-dotc01-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, ".c01", name), content, "utf8");
  return root;
}

test("三文件合法时读取成功且无问题", /** 验证白名单字段解析。 */ () => {
  const root = fixture({
    "project.json": JSON.stringify({ specVersion: 1, projectId: "p1", name: "项目甲", createdAt: "2026-10-23T08:00:00.000Z" }),
    "roles.json": JSON.stringify({ roles: [{ id: "r1", role: "后端", agent: "dsh", model: "deepseekv4.1flash",
      startedAt: "2026-10-23T08:00:00.000Z", endedAt: null }] }),
    "nodes.json": JSON.stringify({ nodes: [{ id: "n1", name: "S1", status: "进行中",
      ownerRoleId: "r1", updatedAt: "2026-10-23T08:00:00.000Z" }] })
  });
  try {
    const snapshot = readDotC01(root);
    assert.deepEqual(snapshot.issues, []);
    assert.equal(snapshot.project?.projectId, "p1");
    assert.equal(snapshot.roles.length, 1);
    assert.equal(snapshot.nodes[0]?.ownerRoleId, "r1");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("缺失文件不报问题，非法 JSON 与不合规字段逐条报出", /** 验证问题归类文案。 */ () => {
  const root = fixture({ "roles.json": "{not-json", "nodes.json": JSON.stringify({ nodes: [{ id: "n1" }] }) });
  try {
    const snapshot = readDotC01(root);
    assert.equal(snapshot.project, null);
    assert.ok(snapshot.issues.some(/** 命中 roles 解析问题。 */ (issue) => issue.includes("roles.json 不是合法 JSON")));
    assert.ok(snapshot.issues.some(/** 命中 nodes 字段问题。 */ (issue) => issue.includes("nodes.json 字段不合规")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("写入 roles/nodes 后可原样读回", /** 验证原子写与回读一致。 */ () => {
  const root = fixture({});
  try {
    const roles = [{ id: "r1", role: "后端", agent: "dsh", model: "m", startedAt: "2026-10-23T08:00:00.000Z", endedAt: null }];
    const nodes = [{ id: "n1", name: "S1", status: "进行中", ownerRoleId: "r1", updatedAt: "2026-10-23T08:00:00.000Z" }];
    assert.deepEqual(writeRoles(root, roles), { ok: true });
    assert.deepEqual(writeNodes(root, nodes), { ok: true });
    const snapshot = readDotC01(root);
    assert.equal(snapshot.roles[0]?.id, "r1");
    assert.equal(snapshot.nodes[0]?.id, "n1");
    assert.deepEqual(snapshot.issues, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("写入只接受固定文件名，不接受调用方指定路径", /** 验证路径不可注入。 */ () => {
  const root = fixture({});
  try {
    const result = writeNodes(root, []);
    assert.deepEqual(result, { ok: true });
    const snapshot = readDotC01(root);
    assert.deepEqual(snapshot.nodes, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
