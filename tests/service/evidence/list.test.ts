import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CursorPage } from "../../../packages/contracts/common/paging/cursor.js";
import { listEvidence, type EvidenceItem } from "../../../packages/service/evidence/list.js";
import { closeHarness, openHarness } from "../harness.js";

test("证据清单给相对路径、大小与 SHA-256，缺失目录返回空", /** 验证真实哈希与空目录。 */ () => {
  const harness = openHarness();
  try {
    const empty = listEvidence(harness.deps.database, harness.workspace, { projectId: "p1", limit: 50, cursor: null });
    assert.deepEqual(empty, { items: [], nextCursor: null });
    mkdirSync(join(harness.workspace, "evidence", "n1"), { recursive: true });
    writeFileSync(join(harness.workspace, "evidence", "n1", "proof.txt"), "hello", "utf8");
    const result = listEvidence(harness.deps.database, harness.workspace, { projectId: "p1", limit: 50, cursor: null });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.path, "evidence/n1/proof.txt");
    assert.equal(result.items[0]?.bytes, 5);
    assert.equal(result.items[0]?.sha256, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    assert.equal(result.items[0]?.nodeId, "n1");
    assert.equal(result.items[0]?.version, null);
    assert.equal(result.nextCursor, null);
  } finally {
    closeHarness(harness);
  }
});

test("证据清单按路径分页，游标绑定项目", /** 验证分页与作用域绑定。 */ () => {
  const harness = openHarness();
  try {
    mkdirSync(join(harness.workspace, "evidence", "n1"), { recursive: true });
    writeFileSync(join(harness.workspace, "evidence", "n1", "a.txt"), "a", "utf8");
    writeFileSync(join(harness.workspace, "evidence", "n1", "b.txt"), "b", "utf8");
    const first = listEvidence(harness.deps.database, harness.workspace, { projectId: "p1", limit: 1, cursor: null });
    assert.equal(first.items.length, 1);
    assert.equal(first.nextCursor !== null, true);
    const second: CursorPage<EvidenceItem> = listEvidence(harness.deps.database, harness.workspace,
      { projectId: "p1", limit: 1, cursor: first.nextCursor });
    assert.equal(second.items[0]?.path, "evidence/n1/b.txt");
    assert.throws(/** 另一个项目的旧游标不能继续用。 */ () => listEvidence(harness.deps.database, harness.workspace,
      { projectId: "p2", limit: 1, cursor: first.nextCursor }), /INVALID_INPUT/);
  } finally {
    closeHarness(harness);
  }
});
