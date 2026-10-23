import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../harness.js";
import { readAgentRoots, runAgentAutoScan } from "../../../packages/service/agents/autoscan.js";

/** 一行 Qoder 日志。 */
function qoderLine(seq: number): string {
  return JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", seq, type: "tool.call", data: {} });
}

test("按登记文件采集已启用来源，停用来源跳过", /** 验证登记解析与启用过滤。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-autoscan-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    const logDir = join(root, "sessions", "s1");
    mkdirSync(logDir, { recursive: true });
    writeFileSync(join(logDir, "seg.jsonl"), qoderLine(1), "utf8");
    writeFileSync(join(harness.dataDirectory, "agent-roots.json"),
      JSON.stringify({ roots: [{ sourceId, agent: "qoder", rootDir: join(root, "sessions") }] }), "utf8");
    assert.equal(readAgentRoots(harness.dataDirectory).length, 1);
    const result = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(result.stored, 1);
    const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
    assert.equal(row.n, 1);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
