import { test } from "node:test";
import { loadCurrentConfig } from "../../../packages/collectors/dsh/config/read.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCurrentRunPointerState, readCurrentRunPointerStateAsync,
  type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply, runtimeLimits } from "../../../packages/collectors/dsh/plugin/entry.js";
import { ObservationQueue } from "../../../packages/collectors/dsh/transport/queue.js";
import { awaitRefresh, createRuntime, disposeRuntime, requestRefresh,
  type RuntimeLimits } from "../../../packages/collectors/dsh/plugin/runtime.js";

/** 快速预算：把限频压到毫秒级，便于观察刷新与写出行为。 */
const fastLimits: RuntimeLimits = { ...runtimeLimits, healthMinIntervalMs: 10, healthFailureBackoffMs: 100 };

/** 测试桩脚本路径；按仓库根解析。 */
function stubScript(): string {
  return join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
}

/** 建立单运行目录并写好指针；返回配置根与运行目录。 */
function buildWorkspace(): { base: string; run: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-b-"));
  const run = join(base, "run-2026-10-15T00-00-000-000Z");
  mkdirSync(run);
  writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(configFor()), "utf8");
  writeFileSync(join(base, "current-run.json"), JSON.stringify({ run: "run-2026-10-15T00-00-000-000Z" }), "utf8");
  return { base, run };
}

/** 一份形状合法的受保护配置；身份只用占位字符。 */
function configFor(): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: "来源-乙", sourceIdentity: "A".repeat(43), port: 1, allowedRoot: null,
    confirmedSessions: ["会话-乙"], bindingVersions: {}, issuedAt: "2026-10-15T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z" };
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

/** 统计测试桩启动次数；助手每次调用写一行 start。 */
function stubStarts(base: string): number {
  try {
    return readFileSync(join(base, "stub-starts.log"), "utf8").split("\n")
      .filter(/** 只统计调用开始行。 */ (line) => line.startsWith("start ")).length;
  } catch {
    return 0;
  }
}

test("B01 有效缓存下连续事件不触发新刷新，助手启动数不增长", /** 验证成功缓存不再被跳过。 */ async () => {
  const ws = buildWorkspace();
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  const pointer = await readCurrentRunPointerStateAsync(ws.base);
  assert.ok(pointer);
  runtime.snapshot = configFor();
  runtime.snapshotAt = runtime.clock();
  runtime.snapshotRun = pointer.run;
  runtime.snapshotPointerMtimeMs = pointer.mtimeMs;
  const startsAfterLoad = stubStarts(ws.base);
  const attemptsAfterLoad = runtime.attempts;
  const session = { header: { id: "会话-乙", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } };
  for (let index = 0; index < 5; index += 1) {
    events.get("session/event")?.(session, { type: "tool/call", seq: index, data: { name: "read" } });
    events.get("session/created")?.(session);
  }
  await new Promise(/** 给可能的刷新留出观察窗口。 */ (resolve) => setTimeout(resolve, 200));
  assert.equal(runtime.attempts, attemptsAfterLoad);
  assert.equal(stubStarts(ws.base), startsAfterLoad);
});

test("B02 插件读取链不再间接调用同步指针读取", /** 验证完整链已异步化，同步函数不再被间接调用。 */ () => {
  const root = process.cwd();
  for (const relative of ["packages/collectors/dsh/plugin/entry.ts", "packages/collectors/dsh/plugin/runtime.ts",
    "packages/collectors/dsh/config/read.ts"]) {
    const source = readFileSync(join(root, relative), "utf8");
    assert.equal(source.includes("readCurrentRunPointerState("), false, `${relative} 仍间接调用同步指针读取`);
  }
});

test("B03 目录连接在同步与异步读取下都被拒绝", /** 验证异步校验不跟随链接，与同步版本等价。 */ async () => {
  const base = mkdtempSync(join(tmpdir(), "c01-junction-"));
  const realRun = join(base, "run-2026-10-15T00-00-000-000Z");
  mkdirSync(realRun);
  writeFileSync(join(realRun, "plugin-config.dat"), JSON.stringify(configFor()), "utf8");
  const junction = join(base, "run-2026-10-15T00-00-001-000Z");
  symlinkSync(realRun, junction, "junction");
  writeFileSync(join(base, "current-run.json"), JSON.stringify({ run: "run-2026-10-15T00-00-001-000Z" }), "utf8");
  assert.equal(readCurrentRunPointerState(base), null);
  assert.equal(await readCurrentRunPointerStateAsync(base), null);
});

test("B04 关闭队列后迟到结果不再结算且不产生负字节", /** 验证关闭后不计数、不重试、不启动下一条。 */ async () => {
  let resolveSend: ((outcome: "sent" | "failed" | "retry") => void) | undefined;
  const queue = new ObservationQueue(/** 返回一个可由用例控制结算时机的发送。 */ () => new Promise(
    /** 记录结算函数，由用例决定何时返回结果。 */ (resolve) => {
      resolveSend = resolve;
    }));
  assert.equal(queue.enqueue({ eventIdentity: "会话-乙:1", payload: "{}" }), true);
  const draining = queue.drain();
  await new Promise(/** 让发送进入在途状态。 */ (resolve) => setTimeout(resolve, 20));
  queue.close();
  assert.equal(queue.state.items, 0);
  assert.equal(queue.state.bytes, 0);
  resolveSend?.("sent");
  await draining;
  assert.equal(queue.state.sent, 0);
  assert.equal(queue.state.gaps, 0);
  assert.equal(queue.state.bytes, 0);
  assert.equal(queue.enqueue({ eventIdentity: "会话-乙:2", payload: "{}" }), false);
  queue.close();
  assert.equal(queue.state.bytes, 0);
});

test("B05 刷新与卸载的每个完成点都重新校验代次", /** 验证末次读取后与助手返回后都不写状态。 */ async () => {
  const root = process.cwd();
  const source = readFileSync(join(root, "packages/collectors/dsh/plugin/runtime.ts"), "utf8");
  const checks = source.split("\n").filter(/** 统计代次与卸载的完成点校验。 */ (line) =>
    line.includes("isRoundDiscarded(runtime, generation)"));
  assert.equal(checks.length >= 2, true, "助手返回后与末次读取后都应重新校验");
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-hang.txt"), "1", "utf8");
  const runtime = createRuntime(stubScript(), ws.base, fastLimits);
  requestRefresh(runtime);
  await new Promise(/** 让刷新进入助手等待。 */ (resolve) => setTimeout(resolve, 150));
  disposeRuntime(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot, null);
  assert.equal(runtime.lastSuccessAt, null);
});

test("助手输出非法内容时按来源不可用处理且不抛错", /** 验证助手成功退出但输出非法时只产生稳定不可用原因。 */ async () => {
  const ws = buildWorkspace();
  writeFileSync(join(ws.base, "stub-garbage.flag"), "", "utf8");
  const loaded = await loadCurrentConfig(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"),
    { limits: { helperTimeoutMs: 4000, roundDeadlineMs: 8000 } });
  assert.equal(loaded.ok, false);
  assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_UNAVAILABLE");
  assert.equal(readFileSync(join(ws.run, "plugin-config.dat"), "utf8").includes("来源-乙"), true,
    "配置原文件不应被改动");
});