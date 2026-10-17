import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unprotectFromFileAsync } from "../../../packages/collectors/windows/config-protection.js";
import { readCurrentRunPointerStateAsync, writeCurrentRunPointer,
  type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply, runtimeLimits } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, disposeRuntime, noteEvent, requestRefresh, scheduleHealthFlush,
  type PluginRuntime, type RuntimeLimits } from "../../../packages/collectors/dsh/plugin/runtime.js";
import { waitForSnapshot } from "../refresh-ready.js";

/** 诊断与退避的快速预算，便于在毫秒级观察限频与后台写入。 */
const fastLimits: RuntimeLimits = { ...runtimeLimits, healthMinIntervalMs: 10, healthFailureBackoffMs: 200 };

/** 建立单运行目录并写好指针；返回配置根与运行目录。 */
function buildWorkspace(): { base: string; run: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-thread-"));
  const run = join(base, "run-2026-10-15T00-00-000-000Z");
  mkdirSync(run);
  writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(configFor("来源-线程")), "utf8");
  writeCurrentRunPointer(base, run);
  return { base, run };
}

/** 一份形状合法的受保护配置；身份只用占位字符。 */
function configFor(sourceId: string): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId, sourceIdentity: "A".repeat(43), port: 1, allowedRoot: null,
    confirmedSessions: ["会话-线程"], bindingVersions: {}, issuedAt: "2026-10-15T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z" };
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

/** 把一份有效快照注入运行时，避免用例依赖打包目录里的真实助手。 */
async function injectSnapshot(runtime: PluginRuntime, base: string): Promise<void> {
  const pointer = await readCurrentRunPointerStateAsync(base);
  assert.ok(pointer);
  runtime.snapshot = configFor("来源-线程");
  runtime.snapshotAt = runtime.clock();
  runtime.snapshotRun = pointer.run;
  runtime.snapshotPointerMtimeMs = pointer.mtimeMs;
}

/** 统计给定源码中同步文件或同步进程调用；用于断言回调与调度器不做同步 I/O。 */
function syncIoHits(source: string): string[] {
  return source.split("\n").filter(/** 只保留同步文件与同步进程调用。 */ (line) =>
    /\b(existsSync|lstatSync|statSync|readFileSync|writeFileSync|readdirSync|mkdirSync|spawnSync)\(/.test(line));
}

test("插件回调与调度器不含同步文件或进程调用", /** 验证 A01/A03：宿主回调路径上没有同步 I/O。 */ () => {
  const root = process.cwd();
  for (const relative of ["packages/collectors/dsh/plugin/entry.ts", "packages/collectors/dsh/plugin/runtime.ts"]) {
    const hits = syncIoHits(readFileSync(join(root, relative), "utf8"));
    assert.deepEqual(hits, [], `${relative} 不应含同步 I/O：${hits.join(" | ")}`);
  }
});

test("事件与创建回调在有效快照下快速返回，I/O 计数只由异步发起推动", /** 验证 A01：回调内不完成任何文件操作。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  await awaitRefresh(runtime);
  await injectSnapshot(runtime, ws.base);
  const before = runtime.ioCalls;
  const started = Date.now();
  events.get("session/created")?.({ header: { id: "会话-线程", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } });
  events.get("session/event")?.({ header: { id: "会话-线程", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } },
    { type: "tool/call", seq: 1, data: { name: "read" } });
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 100, `回调应快速返回：${elapsed}ms`);
  assert.ok(runtime.ioCalls - before <= 2, `回调期间 I/O 计数不应显著增长：${runtime.ioCalls - before}`);
  process.stdout.write(`F09_EVIDENCE_CALLBACK ${JSON.stringify({ elapsedMs: elapsed, ioDelta: runtime.ioCalls - before })}\n`);
});

test("卸载取消在途候选请求且之后不再记账", /** 验证 A02：发送中卸载会中止请求，且卸载后不记成功。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  await awaitRefresh(runtime);
  await injectSnapshot(runtime, ws.base);
  const original = globalThis.fetch;
  let aborted = false;
  let calls = 0;
  globalThis.fetch = (/** 假响应工厂：请求不自然返回，只有取消才结束。 */ (_url: unknown,
    init: { signal?: AbortSignal }) => new Promise(/** 在途请求仅在取消时结算。 */ (_resolve, reject) => {
    calls += 1;
    init.signal?.addEventListener("abort", /** 卸载中止请求时记录并拒绝。 */ () => {
      aborted = true;
      reject(new Error("ABORTED"));
    }, { once: true });
  })) as typeof fetch;
  try {
    events.get("session/created")?.({ header: { id: "会话-卸载", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } });
    await new Promise(/** 让请求进入在途状态。 */ (resolve) => setTimeout(resolve, 50));
    assert.equal(calls >= 1, true);
    const sentBefore = runtime.counters.sent;
    events.get("dispose")?.();
    events.get("dispose")?.();
    await new Promise(/** 观察卸载后的记账情况。 */ (resolve) => setTimeout(resolve, 50));
    assert.equal(aborted, true);
    assert.equal(runtime.counters.sent, sentBefore);
    assert.equal(runtime.disposed, true);
  } finally {
    globalThis.fetch = original;
  }
});

test("卸载前未发送的入队不再发出", /** 验证 A02：卸载关闭队列后不再新发送。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  await awaitRefresh(runtime);
  await injectSnapshot(runtime, ws.base);
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (/** 记录任何一次发送尝试。 */ async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    events.get("dispose")?.();
    events.get("session/event")?.({ header: { id: "会话-线程", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } },
      { type: "tool/call", seq: 9, data: { name: "read" } });
    await new Promise(/** 给可能的异步发送留出观察窗口。 */ (resolve) => setTimeout(resolve, 80));
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("诊断写入不在当前同步回合内发生", /** 验证 A03：限频写出被推迟到后台，不占用调用方线程。 */ async () => {
  const ws = buildWorkspace();
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base, fastLimits);
  noteEvent(runtime, "dropped", "config");
  assert.equal(runtime.healthAttempts, 0);
  scheduleHealthFlush(runtime);
  assert.equal(runtime.healthAttempts, 0, "同一同步回合内不应发生写出");
  let ticks = 0;
  const timer = setInterval(/** 记录写入期间事件循环是否继续推进。 */ () => { ticks += 1; }, 5);
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && runtime.healthAttempts === 0) {
    await new Promise(/** 让出事件循环。 */ (resolve) => setTimeout(resolve, 5));
  }
  clearInterval(timer);
  assert.equal(runtime.healthAttempts >= 1, true, "后台应完成至少一次写出");
  assert.ok(ticks >= 1, `写入期间事件循环应继续推进：${ticks}`);
  disposeRuntime(runtime);
  rmSync(ws.base, { recursive: true, force: true });
});

/** 统计测试桩启动次数；助手每次调用写一行 start。 */
function stubStarts(base: string): number {
  try {
    return readFileSync(join(base, "stub-starts.log"), "utf8").split("\n")
      .filter(/** 只统计调用开始行。 */ (line) => line.startsWith("start ")).length;
  } catch {
    return 0;
  }
}

/** 等待给定条件成立；超时即失败，避免用例无限等待。 */
async function waitUntil(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !condition()) {
    await new Promise(/** 短暂等待后重试。 */ (resolve) => setTimeout(resolve, 20));
  }
  assert.equal(condition(), true, "等待条件超时");
}

test("L01 已取消的信号在助手启动前即被拒绝", /** 验证卸载后的等待点不再新增助手进程。 */ async () => {
  const ws = buildWorkspace();
  const controller = new AbortController();
  controller.abort();
  const helper = join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
  const result = await unprotectFromFileAsync(helper, ws.base, join(ws.run, "plugin-config.dat"),
    { timeoutMs: 2000, signal: controller.signal });
  assert.equal(result.ok, false);
  assert.equal(result.ok === false ? result.error : "", "HELPER_CANCELLED");
  assert.equal(stubStarts(ws.base), 0);
});

test("L01 刷新开始后立即卸载不产生助手进程", /** 验证初读完成点的校验能阻止后续 spawn。 */ async () => {
  const ws = buildWorkspace();
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"),
    ws.base, runtimeLimits);
  requestRefresh(runtime);
  disposeRuntime(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot, null);
  assert.equal(stubStarts(ws.base), 0);
});

test("L01 候选等待期间卸载后不再发送或记账", /** 验证失效检查等待中卸载即不发送、不计数。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  const pointer = await readCurrentRunPointerStateAsync(ws.base);
  assert.ok(pointer);
  runtime.snapshot = configFor("来源-线程");
  runtime.snapshotAt = runtime.clock();
  runtime.snapshotRun = pointer.run;
  runtime.snapshotPointerMtimeMs = pointer.mtimeMs;
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (/** 记录任何一次发送尝试。 */ async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    events.get("session/created")?.({ header: { id: "会话-线程", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } });
    disposeRuntime(runtime);
    await new Promise(/** 给可能的异步发送留出观察窗口。 */ (resolve) => setTimeout(resolve, 80));
    assert.equal(calls, 0);
    assert.equal(runtime.counters.sent, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("L02 写入期间的新事件进入后续写入且最终文件含最新计数", /** 验证单在途合并与旧结果不覆盖新计数。 */ async () => {
  const ws = buildWorkspace();
  const dir = mkdtempSync(join(tmpdir(), "c01-health-"));
  const original = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = dir;
  try {
    const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"),
      ws.base, fastLimits);
    noteEvent(runtime, "dropped", "config");
    scheduleHealthFlush(runtime);
    await waitUntil(/** 等待首次写出完成。 */ () => runtime.healthAttempts >= 1);
    noteEvent(runtime, "dropped", "config");
    noteEvent(runtime, "dropped", "config");
    await waitUntil(/** 等待最新变更被写入。 */ () => runtime.healthSavedSequence === runtime.healthSequence, 4000);
    const saved = JSON.parse(readFileSync(join(dir, "myprojecttool", "C01", "plugin-health.json"), "utf8")) as
      { counters: { seen: number } };
    assert.equal(saved.counters.seen, 3);
    assert.equal(runtime.healthWriting, false);
  } finally {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("L02 卸载后不再发起新的诊断写入", /** 验证卸载后不记账、不调度。 */ async () => {
  const ws = buildWorkspace();
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"),
    ws.base, fastLimits);
  noteEvent(runtime, "dropped", "config");
  disposeRuntime(runtime);
  const attempts = runtime.healthAttempts;
  noteEvent(runtime, "dropped", "config");
  scheduleHealthFlush(runtime);
  await new Promise(/** 观察卸载后是否仍有写入。 */ (resolve) => setTimeout(resolve, 120));
  assert.equal(runtime.healthAttempts, attempts);
  assert.equal(runtime.counters.seen, 1);
});

test("L03 整轮截止点覆盖文件读取与助手，超时结算且可恢复", /** 验证单调截止、失败退避、不叠加与合法恢复。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 5000, roundDeadlineMs: 2500 } });
  const started = Date.now();
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 5000, `应在整轮预算内结算：${elapsed}ms`);
  assert.equal(runtime.snapshot === null, true);
  assert.equal(runtime.lastError, "ROUND_DEADLINE_EXCEEDED");
  assert.equal(runtime.nextAttemptAt > runtime.clock(), true);
  const starts = stubStarts(ws.base);
  await new Promise(/** 观察超时后是否叠加新助手。 */ (resolve) => setTimeout(resolve, 200));
  assert.equal(stubStarts(ws.base), starts);
  // 恢复用独立实例与正常运行预算：助手在并行负载下可能一次启动失败，按有界次数等待就绪，不延长单次预算。
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
  const recovered = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base, runtimeLimits);
  await waitForSnapshot(recovered);
  assert.equal(recovered.snapshot === null ? null : recovered.snapshot.sourceId, "来源-线程",
    `恢复轮应取得快照：lastError=${recovered.lastError ?? "none"} attempts=${recovered.attempts}`);
});

test("间隔类预算只随单调时钟推进，真实时间流逝不延长缓存", /** 验证成功缓存与退避按单调时钟衡量，不受系统时钟调整影响。 */ async () => {
  const ws = buildWorkspace();
  let monotonic = 1000;
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    runtimeLimits, /** 注入可控制的单调时钟。 */ () => monotonic);
  // 助手在并行负载下可能快速失败：按有界次数重试并推进注入时钟越过退避，避免把环境问题当成缓存逻辑错误。
  await waitForSnapshot(runtime, { advanceClock: /** 把注入时钟推进给定毫秒。 */ (ms) => { monotonic += ms; } });
  assert.equal(runtime.snapshot === null ? null : runtime.snapshot.sourceId, "来源-线程",
    `首轮刷新应取得快照：lastError=${runtime.lastError ?? "none"} attempts=${runtime.attempts}`);
  const attempts = runtime.attempts;
  await new Promise(/** 让真实时间流逝，但单调时钟不动。 */ (resolve) => setTimeout(resolve, 150));
  requestRefresh(runtime);
  assert.equal(runtime.attempts, attempts, "真实时间流逝不应使成功缓存失效");
  monotonic += runtimeLimits.successTtlMs + 1;
  requestRefresh(runtime);
  assert.equal(runtime.attempts, attempts + 1, "单调时钟越过缓存期后应允许刷新");
  await awaitRefresh(runtime);
});

test("推进单调时钟不会复活已到期配置", /** 验证绝对到期按墙上时钟核验，不受间隔时钟影响。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.run, "plugin-config.dat"), JSON.stringify({ ...configFor("来源-线程"),
    expiresAt: "2020-01-01T00:00:00.000Z" }), "utf8");
  let monotonic = 1000;
  // 放宽助手预算：并行跑整个集成套件时 PowerShell 启动会变慢，过紧的预算会把「已到期」误判成「助手超时」。
  const wide = { ...runtimeLimits, scan: { helperTimeoutMs: 15000, roundDeadlineMs: 20000 } };
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    wide, /** 注入可控制的单调时钟。 */ () => monotonic);
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true, "已到期配置不得可用");
  assert.equal(runtime.lastError, "CONFIG_EXPIRED");
  monotonic += 10 * 365 * 24 * 3600 * 1000;
  runtime.nextAttemptAt = 0;
  requestRefresh(runtime, { force: true });
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true, "推进单调时钟不得复活已到期配置");
});

/** 由测试桩日志计算同时运行的助手进程峰值；开始与结束都带时间戳。 */
function peakHelperConcurrency(base: string): number {
  const logFile = join(base, "stub-starts.log");
  if (!existsSync(logFile)) return 0;
  const events: { at: number; delta: number }[] = [];
  for (const line of readFileSync(logFile, "utf8").split("\n")) {
    const parts = line.trim().split(" ");
    if (parts.length < 3) continue;
    const at = Date.parse(parts[2] ?? "");
    if (Number.isNaN(at)) continue;
    if (parts[0] === "start") events.push({ at, delta: 1 });
    if (parts[0] === "end") events.push({ at, delta: -1 });
  }
  events.sort(/** 同一时刻先减后加，避免把首尾相接算成并发。 */ (left, right) => left.at - right.at || left.delta - right.delta);
  let current = 0;
  let peak = 0;
  for (const event of events) {
    current += event.delta;
    peak = Math.max(peak, current);
  }
  return peak;
}

test("并发刷新与高频事件下助手并发数不超过 1", /** 验证单飞约束：同时运行的助手进程峰值为 1。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-hang.txt"), "1", "utf8");
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  for (let index = 0; index < 10; index += 1) requestRefresh(runtime, { force: true });
  for (let index = 0; index < 20; index += 1) {
    events.get("session/event")?.({ header: { id: "会话-并发", cwd: "C:\\占位目录",
      createdAt: new Date().toISOString() } }, { type: "tool/call", seq: index, data: { name: "read" } });
  }
  await awaitRefresh(runtime);
  await new Promise(/** 让被取消的助手进程收尾。 */ (resolve) => setTimeout(resolve, 300));
  assert.equal(peakHelperConcurrency(ws.base) <= 1, true,
    `同时运行的助手进程应不超过 1，实际峰值 ${peakHelperConcurrency(ws.base)}`);
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
});

test("整轮截止到点即结束调用者等待，且底层助手仍被扣住", /** 验证 L03-a：不依赖助手返回就结束等待并结算。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 20000, roundDeadlineMs: 400 } });
  const started = Date.now();
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 1500, `整轮应在预算内结束调用者等待：${elapsed}ms`);
  assert.equal(runtime.snapshot === null, true, "到点应清空不可用快照");
  assert.equal(runtime.lastError, "ROUND_DEADLINE_EXCEEDED");
  assert.equal(runtime.nextAttemptAt > runtime.clock(), true, "到点应进入退避");
  const logFile = join(ws.base, "stub-starts.log");
  const log = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
  assert.equal(log.includes("end "), false, "断言时底层助手应仍被扣住（未写出结束行）");
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
});

test("截止点在初读阶段即生效：不进入助手调用", /** 验证 L03-a：整轮预算覆盖初读与目录属性检查。 */ async () => {
  const ws = buildWorkspace();
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 20000, roundDeadlineMs: 1 } });
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true, "预算耗尽应清空不可用快照");
  assert.equal(runtime.lastError, "ROUND_DEADLINE_EXCEEDED");
  assert.equal(stubStarts(ws.base), 0, "截止点应在初读阶段即结束本轮，不启动助手");
});

test("候选前置检查共享同一份在途读取，不线性堆积文件任务", /** 验证 L03-b：20 个候选只应产生一次在途指针读取。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  await awaitRefresh(runtime);
  const pointer = await readCurrentRunPointerStateAsync(ws.base);
  assert.ok(pointer);
  runtime.snapshot = configFor("来源-线程");
  runtime.snapshotAt = runtime.clock();
  runtime.snapshotRun = pointer.run;
  runtime.snapshotPointerMtimeMs = pointer.mtimeMs;
  const before = runtime.pointerReadCount;
  for (let index = 0; index < 20; index += 1) {
    events.get("session/created")?.({ header: { id: `会话-堆积-${index}`, cwd: "C:\\占位目录",
      createdAt: new Date().toISOString() } });
  }
  await new Promise(/** 让 20 个候选走完失效检查。 */ (resolve) => setTimeout(resolve, 400));
  const used = runtime.pointerReadCount - before;
  assert.ok(used <= 2, `20 个候选不应线性堆积读取，实际新增读取 ${used} 次`);
});

test("卸载后放开的写入闸门不再记账也不落盘", /** 验证 L02-late：闸门扣住时卸载，放开后不记账、不写文件。 */ async () => {
  const ws = buildWorkspace();
  const dir = mkdtempSync(join(tmpdir(), "c01-gate-"));
  const original = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = dir;
  let release: (() => void) | null = null;
  const gate = new Promise<void>(/** 由用例决定何时放开闸门。 */ (resolve) => {
    release = resolve;
  });
  try {
    const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
      { ...runtimeLimits, healthMinIntervalMs: 0 });
    runtime.writeGate = /** 扣住写入开始前的时机。 */ async () => {
      await gate;
    };
    noteEvent(runtime, "dropped", "config");
    scheduleHealthFlush(runtime);
    const gateDeadline = Date.now() + 8000;
    while (Date.now() < gateDeadline && !runtime.healthWriting) {
      await new Promise(/** 轮询等待写入任务进入在途状态；写入被闸门扣住，不会自行完成。 */ (resolve) => setTimeout(resolve, 20));
    }
    assert.equal(runtime.healthWriting, true, "写入任务应在途");
    const savedBefore = runtime.healthSavedSequence;
    const failuresBefore = runtime.healthFailures;
    const nextBefore = runtime.healthNextAttemptAt;
    disposeRuntime(runtime);
    if (release !== null) (release as () => void)();
    await new Promise(/** 让迟到的完成回调执行。 */ (resolve) => setTimeout(resolve, 200));
    assert.equal(runtime.healthSavedSequence, savedBefore, "卸载后不得更新保存序号");
    assert.equal(runtime.healthFailures, failuresBefore, "卸载后不得增加失败次数");
    assert.equal(runtime.healthNextAttemptAt, nextBefore, "卸载后不得改退避时间");
    assert.equal(existsSync(join(dir, "myprojecttool", "C01", "plugin-health.json")), false, "卸载后不得落盘");
  } finally {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(dir, { recursive: true, force: true });
  }
});
