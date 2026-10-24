import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, openHarness, prepareProject, prepareSource } from "../harness.js";
import { OVERSIZE_MARKER, readLines } from "../../../packages/collectors/adapters/jsonl/read.js";
import { ingestQoderLog } from "../../../packages/collectors/adapters/qoder/ingest.js";

/** 一行 Qoder 日志；seq 为空时不写序号。 */
function qoderLine(seq: number | null, phase: string, ts = "2026-10-22T21:50:37.381+08:00"): string {
  const row: Record<string, unknown> = { ts, type: "tool.call", data: { phase } };
  if (seq !== null) row.seq = seq;
  return JSON.stringify(row);
}

/** 隔离环境与来源；所有用例共用同一形状。 */
function fixture(): { harness: ReturnType<typeof openHarness>; root: string; sourceId: string } {
  const harness = openHarness();
  const { projectId } = prepareProject(harness.deps, harness.workspace);
  const sourceId = prepareSource(harness.deps, projectId, null);
  return { harness, root: mkdtempSync(join(tmpdir(), "c02-incremental-")), sourceId };
}

/** 读取观察行数。 */
function countObservations(harness: ReturnType<typeof openHarness>): number {
  return (harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number }).n;
}

test("末行写到一半不计失败，补齐后只入库一次", /** 验证半行回退与游标不越过未完成行。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "s.jsonl");
  const offsetPath = join(root, "offset.json");
  try {
    const first = qoderLine(1, "alpha");
    const half = '{"ts":"2026-10-22T21:50:38.000+08:00","type":"tool.call","data"';
    writeFileSync(logPath, `${first}\n${half}`, "utf8");
    const initial = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "s", logPath, offsetPath });
    assert.equal(initial.stored, 1);
    assert.equal(initial.errors, 0);
    assert.equal(initial.rejected, 0);
    assert.equal(initial.nextOffset, Buffer.byteLength(`${first}\n`));
    const again = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "s", logPath, offsetPath });
    assert.equal(again.stored, 0);
    assert.equal(again.errors, 0);
    appendFileSync(logPath, `:{}}\n${qoderLine(2, "beta")}\n`, "utf8");
    const completed = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "s", logPath, offsetPath });
    assert.equal(completed.stored, 2);
    assert.equal(completed.duplicates, 0);
    assert.equal(countObservations(harness), 3);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("跨块中文按字节切开仍整行还原", /** 验证分块边界落在多字节字符中间也不乱码。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-cjk-"));
  const file = join(root, "cjk.jsonl");
  const content = ["第一行中文", "第二行也含中文字符", "第三行"].join("\n");
  try {
    writeFileSync(file, content, "utf8");
    const result = readLines(file, 0, 5);
    assert.deepEqual(result.lines, ["第一行中文", "第二行也含中文字符", "第三行"]);
    assert.equal(result.nextOffset, Buffer.byteLength(content));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("文件被截断或换头时记缺失并从开头重读", /** 验证轮转识别与新内容只入库一次。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "rotate.jsonl");
  const offsetPath = join(root, "rotate-offset.json");
  try {
    writeFileSync(logPath, `${qoderLine(1, "a")}\n${qoderLine(2, "b")}\n`, "utf8");
    assert.equal(ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "r", logPath, offsetPath }).stored, 2);
    writeFileSync(logPath, `${qoderLine(9, "c")}\n`, "utf8");
    const rotated = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "r", logPath, offsetPath });
    assert.equal(rotated.stored, 1);
    assert.ok(rotated.items.some(/** 轮转记为缺失。 */ (item) => item.category === "missing" && item.reason === "LOG_ROTATED"));
    assert.equal(countObservations(harness), 3);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("同序号原地改写记内容修订，不新增记录", /** 验证 updated 类别与内容修订号。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "update.jsonl");
  const offsetPath = join(root, "update-offset.json");
  try {
    writeFileSync(logPath, `${qoderLine(7, "第一次摘要")}\n`, "utf8");
    assert.equal(ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "u", logPath, offsetPath }).stored, 1);
    appendFileSync(logPath, `${qoderLine(7, "第二次摘要")}\n`, "utf8");
    const updated = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "u", logPath, offsetPath });
    assert.equal(updated.updated, 1);
    assert.equal(updated.stored, 0);
    const row = harness.deps.database.get("SELECT content_revision, summary FROM observation", []) as
      { content_revision: number; summary: string };
    assert.equal(row.content_revision, 2);
    assert.ok(row.summary.includes("第二次摘要"));
    assert.equal(countObservations(harness), 1);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("缺序号且同毫秒的不同记录分别入库", /** 验证缺序号时按内容键区分，不互相覆盖。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "noseq.jsonl");
  const offsetPath = join(root, "noseq-offset.json");
  const ts = "2026-10-22T21:50:37.381+08:00";
  try {
    writeFileSync(logPath, `${qoderLine(null, "one", ts)}\n${qoderLine(null, "two", ts)}\n`, "utf8");
    const result = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "n", logPath, offsetPath });
    assert.equal(result.stored, 2);
    const rows = harness.deps.database.all("SELECT event_sequence FROM observation", []) as { event_sequence: number | null }[];
    assert.equal(rows.length, 2);
    assert.ok(rows.every(/** 缺序号均为空。 */ (row) => row.event_sequence === null));
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("超过 64KiB 的合法行只存结构摘要，不存正文", /** 验证大行可入库但正文不进观察库。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "big.jsonl");
  const offsetPath = join(root, "big-offset.json");
  const filler = "x".repeat(70 * 1024);
  try {
    writeFileSync(logPath, `${JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call", seq: 5,
      data: { phase: "big", text: filler } })}\n`, "utf8");
    const result = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "b", logPath, offsetPath });
    assert.equal(result.stored, 1);
    const row = harness.deps.database.get("SELECT summary FROM observation", []) as { summary: string };
    assert.ok(row.summary.length <= 500);
    assert.ok(!row.summary.includes("xxxx"));
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("超过 4MiB 的合法行跨块读取后仍入库", /** 验证大行跨默认块边界时不丢项。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "four.jsonl");
  const offsetPath = join(root, "four-offset.json");
  const filler = "z".repeat(4 * 1024 * 1024 + 64 * 1024);
  try {
    writeFileSync(logPath, `${JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call", seq: 6,
      data: { phase: "four", text: filler } })}\n`, "utf8");
    const result = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "four", logPath, offsetPath });
    assert.equal(result.stored, 1);
    assert.equal(result.errors, 0);
    assert.equal(result.nextOffset, statSync(logPath).size);
    const row = harness.deps.database.get("SELECT summary FROM observation", []) as { summary: string };
    assert.ok(row.summary.length <= 500);
    assert.ok(!row.summary.includes("zzzz"));
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("超过 32MiB 的合法行仍按结构摘要入库且游标到行尾", /** 验证 32MiB 以上合法记录不因原始大小被丢弃。 */ () => {
  const { harness, root, sourceId } = fixture();
  const logPath = join(root, "huge.jsonl");
  const offsetPath = join(root, "huge-offset.json");
  const filler = "y".repeat(33 * 1024 * 1024);
  try {
    writeFileSync(logPath, `${JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call", seq: 7,
      data: { phase: "huge", text: filler } })}\n`, "utf8");
    const result = ingestQoderLog(harness.deps.database, { sourceId, sessionRef: "huge", logPath, offsetPath });
    assert.equal(result.stored, 1);
    assert.equal(result.errors, 0);
    assert.equal(result.nextOffset, statSync(logPath).size);
    const row = harness.deps.database.get("SELECT summary FROM observation", []) as { summary: string };
    assert.ok(row.summary.length <= 500);
    assert.ok(!row.summary.includes("yyyy"));
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("超过单行上限的原始行记超限标记且游标照常推进", /** 验证真正超限时记失败分类而不阻塞后续行。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-oversize-"));
  const file = join(root, "over.jsonl");
  try {
    const huge = JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call",
      data: { text: "p".repeat(2048) } });
    const next = qoderLine(1, "after");
    writeFileSync(file, `${huge}\n${next}\n`, "utf8");
    const result = readLines(file, 0, 256, 1024);
    assert.equal(result.oversize, 1);
    assert.equal(result.lines[0], OVERSIZE_MARKER);
    assert.equal(result.lines[1], next);
    assert.equal(result.nextOffset, statSync(file).size);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
