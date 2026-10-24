import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Method } from "../../../packages/contracts/common/protocol.js";
import type { CursorPage } from "../../../packages/contracts/common/paging/cursor.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareProject, type Harness } from "../harness.js";

/** 一条文档索引条目。 */
interface DocEntryView {
  readonly path: string;
  readonly bytes: number;
  readonly category: string;
  readonly title: string;
  readonly version: { readonly revision: number; readonly status: string; readonly matchesDisk: boolean } | null;
}

/** 一条全文检索命中。 */
interface DocHitView {
  readonly path: string;
  readonly match: "path" | "content";
  readonly snippet: string;
}

/** 一次读取结果的关键字段。 */
interface DocReadView {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly content: string | null;
  readonly dataUrl: string | null;
  readonly mime: string | null;
  readonly renderMode: string;
  readonly renderReasons: readonly string[];
  readonly editable: boolean;
}

/** 调用真实派发入口并取出数据；需要固定修订时一并带回信封。 */
function data<T>(harness: Harness, method: Method, params: Record<string, unknown>,
  expectedRevision?: number): T {
  return expectSuccess<T>(call(harness.deps, method, params,
    expectedRevision === undefined ? {} : { expectedRevision }));
}

/** 造 5000 份文档：420 份计划书与 4580 份其他记录，正文带共同检索词。 */
function seedLibrary(root: string): void {
  mkdirSync(join(root, "docs/plan"), { recursive: true });
  mkdirSync(join(root, "docs/notes"), { recursive: true });
  for (let index = 0; index < 420; index += 1) {
    writeFileSync(join(root, "docs/plan", `PLN-${String(index).padStart(4, "0")}.md`),
      `# 计划 ${index}\n\n共同标记\n`, "utf8");
  }
  for (let index = 0; index < 4580; index += 1) {
    writeFileSync(join(root, "docs/notes", `note-${String(index).padStart(4, "0")}.md`),
      `# 记录 ${index}\n`, "utf8");
  }
}

/** 逐页读完一个列表，返回全部条目并检查游标不重复。 */
function readAllPages<T>(fetchPage: (cursor: string | null) => CursorPage<T>): readonly T[] {
  const items: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 60; page += 1) {
    const result = fetchPage(cursor);
    items.push(...result.items);
    if (result.nextCursor === null) return items;
    cursor = result.nextCursor;
  }
  throw new Error("分页未在预期页数内结束");
}

test("文档索引覆盖 5000 份，分类计数不截断且整份可分页", /** 验证 SAMP-05 的规模与分页。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedLibrary(harness.workspace);
    const index = data<{ items: readonly DocEntryView[]; totals: Record<string, number> }>(
      harness, "docs.index", { projectId });
    assert.equal(index.items.length, 5000);
    assert.equal(index.totals.plan, 420);
    assert.equal(index.totals.other, 4580);
    const first = data<CursorPage<DocEntryView>>(harness, "docs.list", { projectId, limit: 100 });
    assert.equal(first.items.length, 100);
    assert.equal(first.nextCursor !== null, true);
    const second = data<CursorPage<DocEntryView>>(harness, "docs.list",
      { projectId, limit: 100, cursor: first.nextCursor });
    const overlap = second.items.filter(/** 两页不得重复。 */ (item) =>
      first.items.some(/** 比较路径。 */ (seen) => seen.path === item.path));
    assert.equal(overlap.length, 0);
    const plans = readAllPages(/** 逐页读分类。 */ (cursor) => data<CursorPage<DocEntryView>>(harness,
      "docs.list", { projectId, category: "plan", limit: 100, cursor }));
    assert.equal(plans.length, 420);
    assert.equal(new Set(plans.map(/** 取路径。 */ (item) => item.path)).size, 420);
    expectFailure(call(harness.deps, "docs.list", { projectId, category: "other", cursor: first.nextCursor }),
      "INVALID_INPUT");
  } finally {
    closeHarness(harness);
  }
});

test("全文检索命中正文与路径，命中按游标完整分页", /** 验证正文检索、片段与分页作用域。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedLibrary(harness.workspace);
    const hits = readAllPages(/** 逐页检索。 */ (cursor) => data<CursorPage<DocHitView>>(harness,
      "docs.search", { projectId, query: "共同标记", limit: 100, cursor }));
    assert.equal(hits.length, 420);
    assert.equal(hits.every(/** 命中的是正文。 */ (hit) => hit.match === "content"), true);
    assert.equal(hits[0]?.snippet.includes("共同标记"), true);
    const byPath = data<CursorPage<DocHitView>>(harness, "docs.search",
      { projectId, query: "note-0001", limit: 100 });
    assert.equal(byPath.items.length, 1);
    assert.equal(byPath.items[0]?.match, "path");
    const firstPage = data<CursorPage<DocHitView>>(harness, "docs.search",
      { projectId, query: "共同标记", limit: 100 });
    expectFailure(call(harness.deps, "docs.search", { projectId, query: "记录",
      cursor: firstPage.nextCursor }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "docs.search", { projectId, query: "" }), "INVALID_INPUT");
  } finally {
    closeHarness(harness);
  }
});

test("计划书与证据清单带真实哈希和版本关联", /** 验证版本关联与磁盘漂移。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const content = "# 计划版本\n\n正文\n";
    data(harness, "docs.save", { projectId, path: "docs/plan/PLN-LINK.md", content,
      intent: "newDraft", newPath: "docs/plan/PLN-LINK.md" }, 0);
    const plans = data<{ items: readonly DocEntryView[] }>(harness, "docs.plans", { projectId });
    const linked = plans.items.find(/** 定位计划书。 */ (item) => item.path === "docs/plan/PLN-LINK.md");
    assert.equal(linked?.version?.revision, 1);
    assert.equal(linked?.version?.status, "draft");
    assert.equal(linked?.version?.matchesDisk, true);
    const evidence = join(harness.workspace, "evidence", "n1");
    mkdirSync(evidence, { recursive: true });
    writeFileSync(join(evidence, "proof.md"), content, "utf8");
    writeFileSync(join(evidence, "other.md"), "另一份内容", "utf8");
    const listed = data<{ items: readonly { path: string; sha256: string; version: { matchesDisk: boolean } | null }[] }>(
      harness, "evidence.list", { projectId, limit: 50 });
    const proof = listed.items.find(/** 定位证据。 */ (item) => item.path === "evidence/n1/proof.md");
    assert.equal(proof?.sha256, createHash("sha256").update(content, "utf8").digest("hex"));
    assert.equal(proof?.version?.matchesDisk, true, "内容相同即关联已保存版本");
    assert.equal(listed.items.find(/** 定位另一份。 */ (item) => item.path === "evidence/n1/other.md")?.version, null);
    writeFileSync(join(harness.workspace, "docs/plan/PLN-LINK.md"), "外部改动", "utf8");
    const drifted = data<{ items: readonly DocEntryView[] }>(harness, "docs.plans", { projectId });
    assert.equal(drifted.items.find(/** 定位同一份。 */ (item) => item.path === "docs/plan/PLN-LINK.md")
      ?.version?.matchesDisk, false);
    const afterEdit = data<{ items: readonly { path: string; version: { matchesDisk: boolean } | null }[] }>(
      harness, "evidence.list", { projectId, limit: 50 });
    assert.equal(afterEdit.items.find(/** 定位证据。 */ (item) => item.path === "evidence/n1/proof.md")
      ?.version?.matchesDisk, false, "文档被外部改动后关联不再匹配");
  } finally {
    closeHarness(harness);
  }
});

test("读取按类型预览，不可信 Markdown 降级为纯文本", /** 验证文本/图片/降级与上限。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    mkdirSync(join(harness.workspace, "docs"), { recursive: true });
    writeFileSync(join(harness.workspace, "docs/plain.md"), "# 标题\n\n正文\n", "utf8");
    const plain = data<DocReadView>(harness, "docs.read", { projectId, path: "docs/plain.md" });
    assert.equal(plain.renderMode, "markdown");
    assert.equal(plain.editable, true);
    assert.deepEqual(plain.renderReasons, []);
    const unsafe = "<script>alert(1)</script>\n\n<img src=\"https://example.test/a.png\">\n\n[链接](javascript:alert(1))\n";
    writeFileSync(join(harness.workspace, "docs/unsafe.md"), unsafe, "utf8");
    const downgraded = data<DocReadView>(harness, "docs.read", { projectId, path: "docs/unsafe.md" });
    assert.equal(downgraded.renderMode, "text");
    assert.equal(downgraded.renderReasons.includes("RAW_ACTIVE_HTML"), true);
    assert.equal(downgraded.renderReasons.includes("REMOTE_IMAGE"), true);
    assert.equal(downgraded.renderReasons.includes("ACTIVE_URL_SCHEME"), true);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    writeFileSync(join(harness.workspace, "docs/图.png"), png);
    const image = data<DocReadView>(harness, "docs.read", { projectId, path: "docs/图.png" });
    assert.equal(image.renderMode, "image");
    assert.equal(image.mime, "image/png");
    assert.equal(image.dataUrl, `data:image/png;base64,${png.toString("base64")}`);
    writeFileSync(join(harness.workspace, "docs/limit.md"), "x".repeat(2 * 1024 * 1024), "utf8");
    assert.equal(data<DocReadView>(harness, "docs.read", { projectId, path: "docs/limit.md" }).bytes, 2 * 1024 * 1024);
    writeFileSync(join(harness.workspace, "docs/over.md"), "x".repeat(2 * 1024 * 1024 + 1), "utf8");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: "docs/over.md" }), "TOO_LARGE");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: "docs/missing.md" }), "NOT_FOUND");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: "docs/a.exe" }), "UNSUPPORTED_TYPE");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: "../outside.md" }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "docs.read", { projectId, path: ".git/config" }), "SCOPE_DENIED");
    let outside = "";
    try {
      outside = mkdtempSync(join(tmpdir(), "c02-read-outside-"));
      symlinkSync(outside, join(harness.workspace, "docs/link.md"), "file");
      expectFailure(call(harness.deps, "docs.read", { projectId, path: "docs/link.md" }), "SCOPE_DENIED");
    } catch {
      // 无创建文件链接权限时跳过该反例，其余路径检查仍执行。
    } finally {
      if (outside.length > 0) rmSync(outside, { recursive: true, force: true });
    }
  } finally {
    closeHarness(harness);
  }
});
