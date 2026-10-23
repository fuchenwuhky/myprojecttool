import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { scanQoderRoot } from "../../../../packages/collectors/adapters/qoder/scan.js";

/** 一行合法日志。 */
function line(seq: number): string {
  return JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", seq, type: "tool.call", data: { phase: "p" } });
}

test("批量扫描两个会话文件各入库一条，重扫不重复", /** 验证目录扫描与偏移持久化。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-qoder-scan-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    for (const name of ["a", "b"]) {
      const dir = join(root, name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "seg.jsonl"), line(1), "utf8");
    }
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const first = scanQoderRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(first.files, 2);
    assert.equal(first.stored, 2);
    const second = scanQoderRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(second.stored, 0);
    const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
    assert.equal(row.n, 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
