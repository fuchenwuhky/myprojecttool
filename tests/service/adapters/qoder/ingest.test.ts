import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { ingestQoderLog } from "../../../../packages/collectors/adapters/qoder/ingest.js";

/** 统计 observation 行数；用于断言增量与去重。 */
function countRows(harness: { deps: { database: { get: (sql: string, params: unknown[]) => unknown } } }): number {
  const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
  return row.n;
}

/** 生成一行可入库日志。 */
function line(seq: number, type: string): string {
  return JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", seq, type, data: { phase: "p" } });
}

test("首次入库写入事件，二次读取同偏移不重复落库", /** 验证增量与去重。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-qoder-ingest-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    const logPath = join(root, "segment.jsonl");
    const offsetPath = join(root, "offset.json");
    writeFileSync(logPath, [line(1, "session.chat"), line(2, "tool.call")].join("\n"), "utf8");
    const first = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "q-1", logPath, offsetPath });
    assert.equal(first.stored, 2);
    assert.equal(first.errors, 0);
    assert.equal(countRows(harness), 2);
    const second = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "q-1", logPath, offsetPath });
    assert.equal(second.stored, 0);
    assert.equal(countRows(harness), 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
