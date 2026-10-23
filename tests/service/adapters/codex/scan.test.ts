import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { scanCodexRoot } from "../../../../packages/collectors/adapters/codex/scan.js";

/** 一行 rollout 记录。 */
function line(ordinal: number): string {
  return JSON.stringify({ timestamp: "2026-10-16T08:46:21.115Z", ordinal, type: "event_msg", payload: { type: "task_started" } });
}

test("递归扫描 rollout 文件各入库一条，重扫不重复", /** 验证目录递归与偏移。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-codex-scan-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    const day = join(root, "2026", "10", "16");
    mkdirSync(day, { recursive: true });
    writeFileSync(join(day, "rollout-a.jsonl"), line(0), "utf8");
    writeFileSync(join(day, "rollout-b.jsonl"), line(0), "utf8");
    writeFileSync(join(day, "notes.jsonl"), line(0), "utf8");
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const first = scanCodexRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(first.files, 2);
    assert.equal(first.stored, 2);
    const second = scanCodexRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(second.stored, 0);
    const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
    assert.equal(row.n, 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
