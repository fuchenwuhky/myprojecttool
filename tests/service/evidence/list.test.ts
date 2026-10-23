import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listEvidence } from "../../../packages/service/evidence/list.js";

test("证据清单给相对路径、大小与 SHA-256，缺失目录返回空", /** 验证清单与哈希。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-evidence-"));
  try {
    assert.deepEqual(listEvidence(root), { items: [], truncated: false });
    mkdirSync(join(root, "evidence", "n1"), { recursive: true });
    writeFileSync(join(root, "evidence", "n1", "proof.txt"), "hello", "utf8");
    const result = listEvidence(root);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.path, "evidence/n1/proof.txt");
    assert.equal(result.items[0]?.bytes, 5);
    assert.equal(result.items[0]?.sha256, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    assert.equal(result.truncated, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
