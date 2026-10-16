import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCurrentRunPointerStateAsync, writeCurrentRunPointer,
  type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply, runtimeLimits } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, disposeRuntime, noteEvent, scheduleHealthFlush,
  type PluginRuntime, type RuntimeLimits } from "../../../packages/collectors/dsh/plugin/runtime.js";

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
