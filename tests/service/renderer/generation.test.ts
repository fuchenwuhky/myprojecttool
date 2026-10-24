import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";

/** 渲染层脚本根；按真实相对路径读取，不复制代码进测试。 */
const RENDERER = join(process.cwd(), "apps", "desktop", "renderer", "c02");

/** 最小页面桩：脚本只在确有响应时才碰 DOM，这里记录被写入的内容。 */
function documentStub(): { body: { appendChild: () => void }; createElement: () => Record<string, unknown>;
  querySelector: () => null; getElementById: () => null } {
  return { body: { appendChild: /** 忽略脚本插入。 */ () => undefined },
    createElement: /** 返回空标签壳。 */ () => ({}), querySelector: /** 页面未渲染。 */ () => null,
    getElementById: /** 页面未渲染。 */ () => null };
}

/** 载入若干渲染层脚本并返回上下文；window 只作为脚本自己的命名空间。 */
function load(files: readonly string[]): Record<string, unknown> {
  const sandbox: Record<string, unknown> = { window: {}, document: documentStub(), console, Date };
  createContext(sandbox);
  for (const file of files) {
    runInContext(readFileSync(join(RENDERER, "scripts", "live", file), "utf8"), sandbox, { filename: file });
  }
  return sandbox;
}

/** 取上下文里的函数并断言存在。 */
function fn(context: Record<string, unknown>, name: string): (...args: unknown[]) => unknown {
  const value = context[name];
  if (typeof value !== "function") throw new Error(`缺少渲染函数：${name}`);
  return value as (...args: unknown[]) => unknown;
}

test("切换项目后代次递增，旧代次回包被判过期", /** 验证代次与按项目缓存的清空。 */ () => {
  const context = load(["core/live-data.js"]);
  const begin = fn(context, "c02BeginGeneration");
  const stale = fn(context, "c02Stale");
  const window = context.window as Record<string, unknown>;
  window.__c02PageState = { mode: "pending" };
  window.__c02RecordState = { kind: "tool_activity" };
  const first = begin() as number;
  const second = begin() as number;
  assert.equal(second, first + 1);
  assert.equal(stale(first), true);
  assert.equal(stale(second), false);
  assert.equal(window.__c02PageState, null);
  assert.equal(window.__c02RecordState, null);
});

test("记录页把发生、接收、可见时间分列，步骤只显示名称或未知", /** 验证三时间列与步骤列不带绑定编号。 */ () => {
  const context = load(["core/live-data.js", "ui/records/live-records-page.js"]);
  runInContext("function c02KindSelectHtml() { return ''; } function c02SessionSelectHtml() { return ''; }"
    + " function c02ModeLabel() { return '全部'; }", context);
  const rows = fn(context, "c02PageRowsHtml") as unknown as (state: unknown, items: unknown[]) => string;
  const state = { visibleAt: {} };
  const html = String(rows(state, [
    { id: "o1", kind: "tool_activity", occurredAt: "2026-10-22T01:00:00.000Z",
      receivedAt: "2026-10-22T01:00:05.000Z", summary: "工具活动", pendingReview: true,
      attributedStageName: "读取样例", bindingId: "binding-abc" },
    { id: "o2", kind: "session_start", occurredAt: null, receivedAt: "2026-10-22T02:00:05.000Z",
      summary: "<b>原始</b>", pendingReview: false, attributedStageName: null, bindingId: "binding-def" }
  ]));
  assert.ok(html.includes("读取样例"));
  assert.ok(html.includes("未知"));
  assert.ok(!html.includes("binding-abc"));
  assert.ok(!html.includes("binding-def"));
  assert.ok(html.includes("未提供"));
  assert.ok(!html.includes("<b>原始</b>"));
  const body = fn(context, "c02RecordsPageHtml") as unknown as (state: unknown, items: unknown[]) => string;
  const page = String(body(state, []));
  for (const header of ["发生时间", "接收时间", "可见时间", "步骤", "摘要", "状态"]) assert.ok(page.includes(header));
});

test("设置页把连接、心跳、新鲜度、扫描进度和发现周期分开显示", /** 验证状态口径不被合并或写成实时。 */ () => {
  const context = load(["core/live-data.js", "ui/live-settings.js"]);
  const rows = fn(context, "c02CollectionRowsHtml") as unknown as (status: unknown, sources: unknown[], scan: unknown) => string;
  const html = String(rows({ receivedAt: "2026-10-24T10:20:30.000Z" },
    [{ toolName: "Qoder", lastSuccessAt: "2026-10-24T10:00:00.000Z" },
      { toolName: "Codex", lastSuccessAt: null }],
    { batches: [{ agent: "qoder", status: "partial", discovered: 5, supported: 3, succeeded: 3, duplicates: 0,
      updated: 0, rejected: 1, failed: 1, missing: 0, startedAt: "2026-10-24T09:59:00.000Z", finishedAt: null }] }));
  for (const label of ["服务连接", "服务心跳", "数据新鲜度（最近成功）", "最近扫描进度", "日志发现周期"]) {
    assert.ok(html.includes(label));
  }
  assert.ok(html.includes("已连接（本次读取成功）"));
  assert.ok(html.includes("2026-10-24 10:20:30"));
  assert.ok(html.includes("Qoder：2026-10-24 10:00:00"));
  assert.ok(html.includes("Codex：未知"));
  assert.ok(html.includes("发现 5 / 支持 3"));
  assert.ok(html.includes("拒绝 1 · 失败 1"));
  assert.ok(html.includes("这不是实时延迟"));
  const capability = fn(context, "c02CapabilityText") as unknown as (state: string) => string;
  assert.equal(capability("unverified"), "未验证");
  assert.equal(capability("verified"), "已验证");
  assert.equal(capability("unknown"), "未知");
});

test("旧项目迟到的记录回包不写入新项目页面", /** 验证等待期间切换代次后丢弃列表结果。 */ async () => {
  const context = load(["core/live-data.js", "ui/records/live-records-page.js"]);
  runInContext("function c02ItemsOf(result) { return (result && result.data && result.data.items) || []; }", context);
  const card = { innerHTML: "", querySelector: /** 无按钮。 */ () => null, querySelectorAll: /** 无筛选。 */ () => [] };
  (context.document as { querySelector: () => unknown }).querySelector = /** 返回记录页空态卡。 */ () => card;
  context.AppState = { currentProjectId: "project-old" };
  const begin = fn(context, "c02BeginGeneration");
  const loadPage = fn(context, "c02LoadRecordsPage") as unknown as (mode: string) => Promise<void>;
  const window = context.window as Record<string, unknown>;
  window.myprojecttool = {
    observationKinds: /** 无类型分布。 */ async () => ({ data: { items: [] } }),
    observationSessions: /** 无会话分布。 */ async () => ({ data: { items: [] } }),
    projectOverview: /** 总数一条。 */ async () => ({ data: { records: 1 } }),
    listObservations: /** 返回前发生项目切换。 */ async () => {
      begin();
      return { data: { items: [{ id: "o-old", kind: "tool_activity", occurredAt: null, receivedAt: null,
        summary: "旧项目记录", pendingReview: true }], nextCursor: null } };
    }
  };
  await loadPage("all");
  assert.equal(card.innerHTML, "");
  assert.equal(window.__c02PageState, null);
});
