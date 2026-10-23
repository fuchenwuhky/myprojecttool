import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readNodeDetail, readNodeTree } from "../../../packages/service/nodes/tree.js";

/** 建临时项目根，写节点与证据目录。 */
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "c02-nodes-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  writeFileSync(join(root, ".c01", "nodes.json"), JSON.stringify({ nodes: [
    { id: "n1", name: "节点一", status: "进行中", ownerRoleId: "r1", updatedAt: "2026-10-23T08:00:00.000Z" },
    { id: "n2", name: "节点二", status: "待开始", ownerRoleId: null, updatedAt: "2026-10-23T08:00:00.000Z" }
  ] }), "utf8");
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
