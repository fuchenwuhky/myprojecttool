import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanProject } from "../../../packages/service/dotc01/scan.js";

/** 建临时项目根，按需写入 .c01 与证据目录。 */
function fixture(nodeIds: readonly string[], evidence: readonly string[]): string {
  const root = mkdtempSync(join(tmpdir(), "c02-scan-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  writeFileSync(join(root, ".c01", "project.json"), JSON.stringify({ specVersion: 2, projectId: "p1", name: "扫描项目", createdAt: "2026-10-23T08:00:00.000Z" }), "utf8");
  writeFileSync(join(root, ".c01", "roles.json"), JSON.stringify({ specVersion: 2, roles: [] }), "utf8");
  writeFileSync(join(root, ".c01", "nodes.json"), JSON.stringify({ specVersion: 2, nodes: nodeIds.map(/** 组装节点。 */ (id) => ({
    id, name: id, status: "进行中", ownerRoleId: null, updatedAt: "2026-10-23T08:00:00.000Z" })) }), "utf8");
  for (const id of evidence) mkdirSync(join(root, "evidence", id), { recursive: true });
  return root;
}

test("节点齐全且证据目录存在时扫描无问题", /** 验证正常项目。 */ () => {
  const root = fixture(["n1", "n2"], ["n1", "n2"]);
  try {
    const result = scanProject(root);
    assert.deepEqual(result.issues, []);
    assert.equal(result.nodeCount, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("缺少证据目录逐节点报问题", /** 验证缺失归类。 */ () => {
  const root = fixture(["n1", "n2"], ["n1"]);
  try {
    const result = scanProject(root);
    assert.equal(result.issues.length, 1);
    assert.ok(result.issues[0]?.includes("n2"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
