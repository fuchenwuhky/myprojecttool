import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readQoderLog, toQoderEvent } from "../../../../packages/collectors/adapters/qoder/read.js";

test("合法行归一化为时间、类型与摘要", /** 验证字段映射。 */ () => {
  const event = toQoderEvent(JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", seq: 911, type: "session.phase.started", data: { phase: "mcp_context.refresh" } }));
  assert.equal(event?.occurredAt, "2026-10-22T21:50:37.381+08:00");
  assert.equal(event?.kind, "session.phase.started");
  assert.equal(event?.summary, "session.phase.started · mcp_context.refresh");
});

test("坏行与缺字段行返回 null 并计入 errors", /** 验证容错。 */ () => {
  assert.equal(toQoderEvent("{broken"), null);
  assert.equal(toQoderEvent(JSON.stringify({ type: "x" })), null);
  const root = mkdtempSync(join(tmpdir(), "c02-qoder-"));
  const file = join(root, "s.jsonl");
  try {
    writeFileSync(file, [
      JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "a", data: {} }),
      "{broken",
      JSON.stringify({ ts: "2026-10-22T21:50:38.000+08:00", type: "b", data: { phase: "p" } })
    ].join("\n"), "utf8");
    const first = readQoderLog(file);
    assert.equal(first.events.length, 2);
    assert.equal(first.errors, 1);
    assert.equal(first.nextOffset, statSync(file).size);
    const second = readQoderLog(file, first.nextOffset);
    assert.equal(second.events.length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
