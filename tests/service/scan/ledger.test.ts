import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Source, SourceReadResult } from "../../../packages/contracts/identity/source.js";
import type { ScanBatchSummary, ScanListResult } from "../../../packages/contracts/scan/scan.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareProject, prepareSource } from "../harness.js";

const SECRET_TEXT = "RAW-BODY-MUST-NOT-BE-STORED";

/** 一行 Qoder 日志；正文放在 data.text，只应出现在源文件里。 */
function qoderLine(seq: number, phase: string): string {
  return JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call", seq,
    data: { phase, text: SECRET_TEXT } });
}

/** 隔离环境、项目、来源与一个构造好的日志目录。 */
function fixture(): { harness: ReturnType<typeof openHarness>; root: string; projectId: string; sourceId: string } {
  const harness = openHarness();
  const { projectId } = prepareProject(harness.deps, harness.workspace);
  const sourceId = prepareSource(harness.deps, projectId, null);
  const root = mkdtempSync(join(tmpdir(), "c02-ledger-"));
  mkdirSync(join(root, "session-a"));
  mkdirSync(join(root, "session-b"));
  mkdirSync(join(root, ".ssh"));
  writeFileSync(join(root, "session-a", "s.jsonl"), `${qoderLine(1, "alpha")}\n${qoderLine(2, "beta")}\n`, "utf8");
  writeFileSync(join(root, "session-b", "b.jsonl"), `${qoderLine(1, "gamma")}\n{"broken":\n`, "utf8");
  writeFileSync(join(root, ".ssh", "key.jsonl"), `${qoderLine(9, "credential")}\n`, "utf8");
  return { harness, root, projectId, sourceId };
}

/** 执行一次真实扫描入口。 */
function scan(deps: ReturnType<typeof openHarness>["deps"], projectId: string, sourceId: string,
  root: string): { batchId: string; discovered: number; supported: number; succeeded: number;
    duplicates: number; updated: number; rejected: number; failed: number; missing: number } {
  return expectSuccess(call(deps, "agent.scanQoder", { projectId, sourceId, rootDir: root }));
}

/** 取指定来源的读模型。 */
function sourceOf(deps: ReturnType<typeof openHarness>["deps"], projectId: string, sourceId: string): Source {
  const result = expectSuccess<SourceReadResult>(call(deps, "source.read", { projectId }));
  const source = result.sources.find(/** 按编号取来源。 */ (item) => item.id === sourceId);
  if (!source) throw new Error("SOURCE_MISSING");
  return source;
}

/** 取文件字节哈希，用于确认扫描不修改源文件。 */
function hashOf(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

test("扫描批次按最终类别计数，凭证目录拒绝且账本不存正文", /** 验证分类计数、格式、拒绝原因与最小化。 */ () => {
  const { harness, root, projectId, sourceId } = fixture();
  try {
    const data = scan(harness.deps, projectId, sourceId, root);
    assert.equal(data.discovered, 5);
    assert.equal(data.supported, 3);
    assert.equal(data.succeeded, 3);
    assert.equal(data.duplicates, 0);
    assert.equal(data.updated, 0);
    assert.equal(data.rejected, 1);
    assert.equal(data.failed, 1);
    assert.equal(data.missing, 0);
    const page = expectSuccess<ScanListResult>(call(harness.deps, "scan.list", { projectId, batchId: data.batchId }));
    const batch = page.batch as ScanBatchSummary;
    assert.equal(batch.status, "partial");
    assert.equal(batch.discovered, 5);
    assert.equal(batch.supported, 3);
    assert.equal(batch.succeeded, 3);
    assert.equal(batch.rejected, 1);
    assert.equal(batch.failed, 1);
    assert.equal(batch.missing, 0);
    assert.ok(batch.lastSuccessAt !== null);
    const categories = page.items.map(/** 取逐项类别。 */ (item) => item.category).sort();
    assert.deepEqual(categories, ["failed", "rejected", "succeeded", "succeeded", "succeeded"]);
    const rejected = page.items.find(/** 取拒绝项。 */ (item) => item.category === "rejected");
    assert.equal(rejected?.reason, "CREDENTIAL_PATH_SKIPPED");
    assert.ok(page.items.some(/** 坏行按解析失败记账。 */ (item) => item.reason === "PARSE_FAILED"));
    assert.ok(page.items.filter(/** 成功项带格式标识。 */ (item) => item.category === "succeeded")
      .every(/** 格式来自工具登记。 */ (item) => item.format === "qoder-session-jsonl-v1"));
    const stored = JSON.stringify(page.items);
    assert.ok(!stored.includes(SECRET_TEXT));
    const observations = harness.deps.database.all("SELECT summary FROM observation", []) as { summary: string }[];
    assert.equal(observations.length, 3);
    assert.ok(observations.every(/** 摘要只含结构与阶段。 */ (row) => !row.summary.includes(SECRET_TEXT)));
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("扫描只读源目录，扫描前后文件字节不变", /** 验证不修改原厂源文件，凭证文件也不被改动。 */ () => {
  const { harness, root, projectId, sourceId } = fixture();
  try {
    const files = [join(root, "session-a", "s.jsonl"), join(root, "session-b", "b.jsonl"), join(root, ".ssh", "key.jsonl")];
    const before = files.map(/** 取扫描前哈希。 */ (path) => hashOf(path));
    scan(harness.deps, projectId, sourceId, root);
    assert.deepEqual(files.map(/** 取扫描后哈希。 */ (path) => hashOf(path)), before);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("最近成功时间在扫描成功后才出现，未知时保持为空", /** 验证来源最近成功时间不被连接状态顶替。 */ () => {
  const { harness, root, projectId, sourceId } = fixture();
  try {
    assert.equal(sourceOf(harness.deps, projectId, sourceId).lastSuccessAt, null);
    scan(harness.deps, projectId, sourceId, root);
    const after = sourceOf(harness.deps, projectId, sourceId);
    assert.ok(after.lastSuccessAt !== null);
    const batches = expectSuccess<ScanListResult>(call(harness.deps, "scan.list", { projectId })).batches;
    const batch = batches[0];
    if (!batch) throw new Error("BATCH_MISSING");
    assert.equal(after.lastSuccessAt, batch.lastSuccessAt);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("重复读取计为重复，不新增观察记录", /** 验证游标生效时不再读，游标丢失时按内容去重。 */ () => {
  const { harness, root, projectId, sourceId } = fixture();
  try {
    scan(harness.deps, projectId, sourceId, root);
    const incremental = scan(harness.deps, projectId, sourceId, root);
    assert.equal(incremental.succeeded, 0);
    assert.equal(incremental.duplicates, 0);
    rmSync(join(harness.dataDirectory, "qoder-offsets"), { recursive: true, force: true });
    const reread = scan(harness.deps, projectId, sourceId, root);
    assert.equal(reread.succeeded, 0);
    assert.equal(reread.duplicates, 3);
    assert.equal(reread.failed, 1);
    const count = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation", []) as { n: number };
    assert.equal(count.n, 3);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("scan.list 批次分页且不返回不存在批次", /** 验证批次清单与逐项页分开、未知批次拒绝。 */ () => {
  const { harness, root, projectId, sourceId } = fixture();
  try {
    scan(harness.deps, projectId, sourceId, root);
    const second = scan(harness.deps, projectId, sourceId, root);
    const firstPage = expectSuccess<ScanListResult>(call(harness.deps, "scan.list", { projectId, limit: 1 }));
    assert.equal(firstPage.batch, null);
    assert.equal(firstPage.batches.length, 1);
    assert.equal(firstPage.items.length, 0);
    assert.ok(firstPage.nextCursor !== null);
    const secondPage = expectSuccess<ScanListResult>(call(harness.deps, "scan.list",
      { projectId, limit: 1, cursor: firstPage.nextCursor }));
    assert.equal(secondPage.batches.length, 1);
    assert.notEqual(secondPage.batches[0]?.id, firstPage.batches[0]?.id);
    assert.equal(secondPage.nextCursor, null);
    expectFailure(call(harness.deps, "scan.list", { projectId, batchId: second.batchId,
      cursor: "not-a-cursor" }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "scan.list", { projectId, batchId: "missing-batch" }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
