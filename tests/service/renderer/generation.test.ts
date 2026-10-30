import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";

/** 渲染层脚本根；按真实相对路径读取，不复制代码进测试。 */
const RENDERER = join(process.cwd(), "apps", "desktop", "renderer", "c02");

/** 最小页面桩：脚本只在确有响应时才碰 DOM，这里让查询一律落空。 */
function documentStub(): Record<string, unknown> {
  return {
    addEventListener: /** 忽略全局监听。 */ () => undefined,
    querySelector: /** 页面未渲染。 */ () => null,
    querySelectorAll: /** 页面未渲染。 */ () => [],
    getElementById: /** 页面未渲染。 */ () => null
  };
}

/** 载入若干渲染层脚本并返回上下文；window 即全局对象，与浏览器行为一致。 */
function load(files: readonly string[]): Record<string, unknown> {
  const sandbox: Record<string, unknown> = { document: documentStub(), console, Date, setTimeout };
  sandbox.window = sandbox;
  sandbox.addEventListener = /** 忽略页面事件注册。 */ () => undefined;
  createContext(sandbox);
  for (const file of files) {
    runInContext(readFileSync(join(RENDERER, "scripts", file), "utf8"), sandbox, { filename: file });
  }
  return sandbox;
}

/** 在上下文中执行一段脚本并取回结果。 */
function run<T>(context: Record<string, unknown>, code: string): T {
  return runInContext(code, context) as T;
}

test("切换项目后代次递增，旧代次回包被判过期，页面筛选回到默认", /** 验证代次与按项目清空筛选。 */ () => {
  const context = load(["data/live-map.js", "data/live-rows.js", "app.js",
    "collapse/time-scope-widget.js", "data/live-bridge.js"]);
  const first = run<number>(context, "c02BeginGeneration()");
  const second = run<number>(context, "c02BeginGeneration()");
  assert.equal(second, first + 1);
  assert.equal(run(context, `c02Stale(${first})`), true);
  assert.equal(run(context, `c02Stale(${second})`), false);
  run(context, "AppState.rawRecordsTab = 'pending'; AppState.rawRecordsSearch = '关键字';"
    + " AppState.gitBranch = 'dev'; AppState.nodeTreeFilter.time = 'month';");
  run(context, "resetProjectLocalState({ nodes: [], plans: [], artifacts: [] })");
  assert.equal(run(context, "AppState.rawRecordsTab"), "all");
  assert.equal(run(context, "AppState.rawRecordsSearch"), "");
  assert.equal(run(context, "AppState.gitBranch"), "all");
  assert.equal(run(context, "AppState.nodeTreeFilter.time"), "today");
  assert.equal(run(context, "AppState.nodeTreeFilter.day"), null);
});

test("记录行分列发生与接收时间，归属只显示任务名或待核对，不泄露绑定编号", /** 验证记录行的时间与归属口径。 */ () => {
  const context = load(["core/modals.js", "core/content-view.js"]);
  const html = run<string>(context, `renderRecordRow({
    id: "o1", type: "工具活动", content: "<b>原始</b>", displaySummary: "读取样例",
    tool: "dsh v0.2.7", session: "会话甲", occurredAt: "2026-10-22T01:00:00.000Z",
    receivedAt: "2026-10-22T01:00:05.000Z", status: "pending",
    associatedNode: "node-x", bindingId: "binding-abc"
  }, { nodes: [] })`);
  assert.ok(html.includes("2026-10-22"));
  assert.ok(html.includes("01:00"));
  assert.ok(html.includes("接收时间"));
  assert.ok(html.includes("2026-10-22T01:00:05.000Z"));
  assert.ok(html.includes("尚未确认归属"));
  assert.ok(html.includes("待核对"));
  assert.ok(!html.includes("binding-abc"));
  assert.ok(!html.includes("<b>原始</b>"));
  const unknown = run<string>(context, `renderRecordRow({ id: "o2", type: "会话", content: "x",
    displaySummary: "x", tool: "dsh", session: "s", occurredAt: "", receivedAt: "",
    status: "confirmed", associatedNode: "", bindingId: "" }, { nodes: [] })`);
  assert.ok(unknown.includes("发生时间未知"));
});

test("设置页分行显示连接、端口与目录检查，未配置项写明未提供", /** 验证设置页只读真实状态。 */ () => {
  const context = load(["data/live-map.js", "data/live-rows.js", "app.js",
    "core/modals.js", "views/team-settings-view.js"]);
  run(context, "LiveRows.buildAll([{ id: 'p1', name: '真实项目', rootPath: 'D:/真实',"
    + " createdAt: '2026-10-20T00:00:00.000Z', isCurrent: true }]);");
  run(context, "const row = LiveRows.rowOf('p1'); row.collectorStatus.connected = true;"
    + " row.settings.collector = { dshPlugin: 'dsh 0.2.7', port: 43917, serverPid: 1,"
    + " mode: '', autoRetry: '离线 1 秒重试' };"
    + " row.settings.directoryTemplate.standardTree = ["
    + " { path: '.c01/docs', desc: '文档目录', status: 'valid', notice: '' },"
    + " { path: '.c01/evidence', desc: '证据目录', status: 'missing', notice: '缺少目录' } ];"
    + " AppState.currentProjectId = 'p1'; AppState.scenario = 'normal';");
  const html = String(run(context, "window.renderSettingsView()"));
  for (const label of ["当前项目", "采集连接", "目录检查", "宿主插件", "接收端口",
    "重试策略", "运行模式", "采集工具"]) {
    assert.ok(html.includes(label));
  }
  assert.ok(html.includes("已连接"));
  assert.ok(html.includes("127.0.0.1:43917"));
  assert.ok(html.includes("dsh 0.2.7"));
  assert.ok(html.includes("未提供"));
  assert.ok(html.includes("等待验证"));
  assert.ok(html.includes("待核对"));
  assert.ok(html.includes("缺少目录"));
  run(context, "AppState.scenario = 'offline'");
  const offline = String(run(context, "window.renderSettingsView()"));
  assert.ok(offline.includes("离线"));
  assert.ok(!offline.includes("已连接"));
});

test("旧项目迟到的记录回包只写回旧项目，不落到新项目页面", /** 验证切项目后迟到响应的归属。 */ async () => {
  const context = load(["data/live-bridge.js", "data/live-map.js", "data/live-rows.js", "app.js"]);
  run(context, "LiveRows.buildAll(["
    + " { id: 'project-old', name: '旧项目', rootPath: '', createdAt: '2026-10-01T00:00:00.000Z', isCurrent: true },"
    + " { id: 'project-new', name: '新项目', rootPath: '', createdAt: '2026-10-02T00:00:00.000Z', isCurrent: false } ]);"
    + " AppState.currentProjectId = 'project-old'; AppState.scenario = 'normal';");
  run(context, "window.myprojecttool = {"
    + " listObservations: async () => {"
    + "   AppState.currentProjectId = 'project-new';"
    + "   return { ok: true, data: { items: [{ id: 'o-old', kind: 'tool_activity', summary: '旧项目记录',"
    + "     pendingReview: true, occurredAt: null, receivedAt: null }] } };"
    + " },"
    + " workbenchSummary: async () => ({ ok: true, data: { pending: 0 } })"
    + " };");
  await run<Promise<void>>(context, "LiveRows.refreshRecords()");
  assert.equal(run(context, "PROJECT_ROWS['project-new'].rawRecords.length"), 0);
  assert.equal(run(context, "PROJECT_ROWS['project-old'].rawRecords.length"), 1);
});

test("服务返回失败时记录切片留下失败原因，不当作空列表", /** 验证失败解包后仍可被页面读到。 */ async () => {
  const context = load(["data/live-bridge.js", "data/live-map.js", "data/live-rows.js", "app.js"]);
  run(context, "LiveRows.buildAll([{ id: 'p1', name: '真实项目', rootPath: '',"
    + " createdAt: '2026-10-01T00:00:00.000Z', isCurrent: true }]);"
    + " AppState.currentProjectId = 'p1';");
  run(context, "window.myprojecttool = {"
    + " listObservations: async () => ({ ok: false, error: 'INTERNAL', message: '记录表读取失败' }),"
    + " workbenchSummary: async () => ({ ok: true, data: { pending: 2 } })"
    + " };");
  await run<Promise<void>>(context, "LiveRows.refreshRecords()");
  assert.equal(run(context, "PROJECT_ROWS['p1'].rawRecords.length"), 0);
  assert.ok(String(run(context, "window.__c02SliceErrors.records")).includes("INTERNAL"));
});
