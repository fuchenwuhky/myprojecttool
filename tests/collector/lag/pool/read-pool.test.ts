import { test } from "node:test";
import { getEventListeners } from "node:events";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeCurrentRunPointer, type ProtectedConfig } from "../../../../packages/collectors/windows/config-store.js";
import { apply, runtimeLimits } from "../../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, disposeRuntime, requestRefresh } from "../../../../packages/collectors/dsh/plugin/runtime.js";

/** 测试桩脚本路径；按仓库根解析。 */
function stubScript(): string {
  return join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
}

/** 建立单运行目录并写好指针；返回配置根与运行目录。 */
function buildWorkspace(): { base: string; run: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-pool-"));
  const run = join(base, "run-2026-10-15T00-00-000-000Z");
  mkdirSync(run);
  writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(configFor()), "utf8");
  writeCurrentRunPointer(base, run);
  return { base, run };
}

/** 一份形状合法的受保护配置；身份只用占位字符。 */
function configFor(): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: "来源-池", sourceIdentity: "A".repeat(43), port: 1, allowedRoot: null,
    confirmedSessions: ["会话-池"], bindingVersions: {}, issuedAt: "2026-10-15T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z" };
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}
test("反复超时重试后底层读取不累积，且迟到结果不重复结算", /** 验证 D07/D08：跨轮上限与单次结算。 */ async () => {
  const ws = buildWorkspace();
  let release: (() => void) | null = null;
  const gate = new Promise<void>(/** 由用例决定何时放开底层读取。 */ (resolve) => { release = resolve; });
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 4000, roundDeadlineMs: 120 } });
  runtime.readGate = /** 扣住底层读取的完成时机。 */ async () => { await gate; };
  for (let round = 0; round < 5; round += 1) {
    runtime.nextAttemptAt = 0;
    requestRefresh(runtime, { force: true });
    await awaitRefresh(runtime);
  }
  assert.ok(runtime.pointerReadsInFlight <= 1, `底层在途读取应不超过 1，实际 ${runtime.pointerReadsInFlight}`);
  const failures = runtime.failures;
  const nextAt = runtime.nextAttemptAt;
  if (release !== null) (release as () => void)();
  await new Promise(/** 让迟到的读取完成回调执行。 */ (resolve) => setTimeout(resolve, 300));
  assert.equal(runtime.failures, failures, "迟到结果不得重复记账");
  assert.equal(runtime.nextAttemptAt, nextAt, "迟到结果不得改变退避");
});

test("候选与刷新混合时底层读取仍受同一上限约束", /** 验证 D07：混合场景不突破声明上限。 */ async () => {
  const ws = buildWorkspace();
  let release: (() => void) | null = null;
  const gate = new Promise<void>(/** 由用例决定何时放开底层读取。 */ (resolve) => { release = resolve; });
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  runtime.readGate = /** 扣住底层读取的完成时机。 */ async () => { await gate; };
  for (let index = 0; index < 20; index += 1) {
    events.get("session/created")?.({ header: { id: `会话-混合-${index}`, cwd: "C:\\占位目录",
      createdAt: new Date().toISOString() } });
  }
  runtime.nextAttemptAt = 0;
  requestRefresh(runtime, { force: true });
  await new Promise(/** 让候选与刷新同时进入等待。 */ (resolve) => setTimeout(resolve, 300));
  assert.ok(runtime.pointerReadsInFlight <= 1, `混合场景底层在途读取应不超过 1，实际 ${runtime.pointerReadsInFlight}`);
  if (release !== null) (release as () => void)();
  await new Promise(/** 让迟到的读取完成。 */ (resolve) => setTimeout(resolve, 200));
});

test("卸载立即结束等待，且末读卸载后不写回快照", /** 验证 D09/B05：取消不依赖文件返回，卸载后不写回。 */ async () => {
  const ws = buildWorkspace();
  let release: (() => void) | null = null;
  const gate = new Promise<void>(/** 由用例决定何时放开底层读取。 */ (resolve) => { release = resolve; });
  const runtime = createRuntime(join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1"), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 20000, roundDeadlineMs: 20000 } });
  runtime.readGate = /** 扣住底层读取的完成时机。 */ async () => { await gate; };
  requestRefresh(runtime);
  await new Promise(/** 让本轮进入被扣住的读取。 */ (resolve) => setTimeout(resolve, 50));
  const started = Date.now();
  disposeRuntime(runtime);
  await awaitRefresh(runtime);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 1000, `取消应在预算内结束调用者等待：${elapsed}ms`);
  if (release !== null) (release as () => void)();
  await new Promise(/** 让迟到的读取完成回调执行。 */ (resolve) => setTimeout(resolve, 300));
  assert.equal(runtime.snapshot === null, true, "卸载后不得写回快照");
  assert.equal(runtime.lastSuccessAt, null, "卸载后不得写回成功时间");
});

test("五轮超时后助手任务不累积", /** 验证 D07：内部读并入有界资源，实际在途助手数不超过 1。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const runtime = createRuntime(stubScript(), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 4000, roundDeadlineMs: 120 } });
  for (let round = 0; round < 5; round += 1) {
    runtime.nextAttemptAt = 0;
    requestRefresh(runtime, { force: true });
    await awaitRefresh(runtime);
  }
  assert.ok(runtime.helpersInFlight <= 1, `实际在途助手应不超过 1，实际 ${runtime.helpersInFlight}`);
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
});

test("连续检查后取消监听不累积", /** 验证 D10：等待结束即移除 abort 监听。 */ async () => {
  const ws = buildWorkspace();
  const runtime = createRuntime(stubScript(), ws.base,
    { ...runtimeLimits, scan: { helperTimeoutMs: 4000, roundDeadlineMs: 8000 } });
  const signal = runtime.lifecycle.signal;
  const before = getEventListeners(signal, "abort").length;
  for (let round = 0; round < 30; round += 1) {
    runtime.nextAttemptAt = 0;
    requestRefresh(runtime, { force: true });
    await awaitRefresh(runtime);
  }
  const after = getEventListeners(signal, "abort").length;
  assert.ok(after - before <= 2, `30 轮后取消监听不应累积：before=${before} after=${after}`);
});