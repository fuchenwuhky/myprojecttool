import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readNodeDetail, readNodeTree } from "../../../packages/service/nodes/tree.js";

/** 建临时项目根，写两个节点；roles.json 可选，用于制造节点级归属问题。 */
function fixture(roles: "missing" | "empty" = "missing"): string {
  const root = mkdtempSync(join(tmpdir(), "c02-nodes-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  writeFileSync(join(root, ".c01", "nodes.json"), JSON.stringify({ nodes: [
    { id: "n1", name: "节点一", status: "进行中", ownerRoleId: "r1", updatedAt: "2026-10-23T08:00:00.000Z" },
    { id: "n2", name: "节点二", status: "待开始", ownerRoleId: null, updatedAt: "2026-10-23T08:00:00.000Z" }
  ] }), "utf8");
  if (roles === "empty") writeFileSync(join(root, ".c01", "roles.json"), JSON.stringify({ roles: [] }), "utf8");
  mkdirSync(join(root, "evidence", "n1"), { recursive: true });
  writeFileSync(join(root, "evidence", "n1", "proof.txt"), "ok", "utf8");
  return root;
}

test("节点树标出证据齐全，详情返回证据文件清单", /** 验证树与详情读取。 */ () => {
  const root = fixture();
  try {
    const tree = readNodeTree(root);
    assert.equal(tree.nodes.length, 2);
    assert.equal(tree.nodes[0]?.hasEvidence, true);
    assert.equal(tree.nodes[1]?.hasEvidence, false);
    const detail = readNodeDetail(root, "n1");
    assert.deepEqual(detail?.evidenceFiles, ["proof.txt"]);
    assert.equal(readNodeDetail(root, "missing"), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("详情 issues 只含节点自己的问题，项目级缺文件留在树 issues", /** 验证 B3 的问题范围。 */ () => {
  const root = fixture();
  try {
    const tree = readNodeTree(root);
    assert.equal(tree.issues.some(/** 项目级缺文件。 */ (issue) => issue.startsWith("project.json:")), true);
    const first = readNodeDetail(root, "n1");
    const second = readNodeDetail(root, "n2");
    for (const issue of first?.issues ?? []) {
      assert.equal(issue.startsWith("project.json:"), false);
      assert.equal(issue.startsWith("roles.json:"), false);
    }
    assert.equal(first?.issues.length, 1);
    assert.equal(first?.issues[0]?.includes("节点 n1"), true);
    assert.deepEqual(second?.issues, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("节点级归属问题只回该节点，不复制给另一个节点", /** 验证 B3 的节点级过滤。 */ () => {
  const root = fixture("empty");
  try {
    const first = readNodeDetail(root, "n1");
    const second = readNodeDetail(root, "n2");
    assert.equal(first?.issues.some(/** 节点一自己的归属问题。 */ (issue) => issue.includes("节点 n1")), true);
    assert.equal(second?.issues.some(/** 节点二不应带节点一的问题。 */ (issue) => issue.includes("节点 n1")), false);
    assert.equal(readNodeTree(root).issues.some(/** 树仍保留全量问题。 */ (issue) => issue.includes("节点 n1")), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
