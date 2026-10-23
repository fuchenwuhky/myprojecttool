import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { ingestGeminiMessages } from "../../../../packages/collectors/adapters/gemini/ingest.js";

/** 造一条消息文件。 */
function message(id: string, timestamp: string, title: string): string {
  return JSON.stringify({ id, timestamp, renderDetails: { messageTitle: title }, content: "body", sender: "s" });
}

test("消息按时间入库，重扫全部为重复", /** 验证标题映射与按时间去重。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c02-gemini-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    const messages = join(root, ".system_generated", "messages");
    mkdirSync(messages, { recursive: true });
    writeFileSync(join(messages, "a.json"), message("a", "2026-10-22T02:16:19.895329Z", "Push finished"), "utf8");
    writeFileSync(join(messages, "b.json"), message("b", "2026-10-22T02:17:19.895329Z", "Second"), "utf8");
    const first = ingestGeminiMessages(harness.deps.database, { sourceId, sessionRef: "g-1", rootDir: root });
    assert.equal(first.scanned, 2);
    assert.equal(first.stored, 2);
    const second = ingestGeminiMessages(harness.deps.database, { sourceId, sessionRef: "g-1", rootDir: root });
    assert.equal(second.stored, 0);
    assert.equal(second.duplicates, 2);
    const row = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
    assert.equal(row.n, 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
