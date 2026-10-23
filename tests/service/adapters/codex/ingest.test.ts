import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { ingestCodexLog } from "../../../../packages/collectors/adapters/codex/ingest.js";

/** 一行 rollout 记录。 */
function line(ordinal: number, type: string): string {
  return JSON.stringify({ timestamp: "2026-10-16T08:46:21.115Z", ordinal, type, payload: { type: "message" } });
}

/** 统计 observation 行数。 */
function countRows(harness: { deps: { database: { get: (sql: string, params: unknown[]) => unknown } } }): number {
  const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
  return row.n;
}

test("Codex 日志首次入库两条，重读不重复", /** 验证解析、偏移与去重。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-codex-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    const logPath = join(root, "rollout.jsonl");
    const offsetPath = join(root, "offset.json");
    writeFileSync(logPath, [line(0, "session_meta"), line(1, "event_msg")].join("\n"), "utf8");
    const first = ingestCodexLog(harness.deps.database, { sourceId, sessionRef: "c-1", logPath, offsetPath });
    assert.equal(first.stored, 2);
    assert.equal(first.errors, 0);
    assert.equal(first.nextOffset, statSync(logPath).size);
    assert.equal(countRows(harness), 2);
    const second = ingestCodexLog(harness.deps.database, { sourceId, sessionRef: "c-1", logPath, offsetPath });
    assert.equal(second.stored, 0);
    assert.equal(countRows(harness), 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
