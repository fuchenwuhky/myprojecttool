import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readAgentRoots } from "../../../packages/service/agents/autoscan.js";
import { removeAgentRoot, upsertAgentRoot } from "../../../packages/service/agents/roots.js";

test("登记按来源与类型去重，可删除", /** 验证登记读写与去重。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-roots-"));
  try {
    assert.equal(upsertAgentRoot(root, { sourceId: "s1", agent: "qoder", rootDir: "D:/q1" })?.length, 1);
    assert.equal(upsertAgentRoot(root, { sourceId: "s1", agent: "qoder", rootDir: "D:/q2" })?.length, 1);
    assert.equal(readAgentRoots(root)[0]?.rootDir, "D:/q2");
    assert.equal(upsertAgentRoot(root, { sourceId: "s1", agent: "unknown" as never, rootDir: "D:/x" }), null);
    assert.equal(removeAgentRoot(root, "s1", "qoder")?.length, 0);
    assert.equal(readAgentRoots(root).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
