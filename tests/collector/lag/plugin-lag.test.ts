import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCollectorConfig, loadCurrentConfig, resolveCurrentRoots,
  type ConfigScanLimits } from "../../../packages/collectors/dsh/config/read.js";
import { writeCurrentRunPointer, type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, requestRefresh } from "../../../packages/collectors/dsh/plugin/runtime.js";

/** 与插件运行时一致的固定预算：单次助手等待 4 秒、整轮 8 秒。 */
const testLimits: ConfigScanLimits = { helperTimeoutMs: 4000, roundDeadlineMs: 8000 };
/** 挂起场景专用预算：把等待压到 400 毫秒，验证超时可回收且期间事件循环仍推进。 */
const hangLimits: ConfigScanLimits = { helperTimeoutMs: 400, roundDeadlineMs: 900 };

/** 测试桩脚本路径；按仓库根解析，编译产物与源码共用同一份纯 ASCII 脚本。 */
function stubScript(): string {
  return join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
}

/** 直接加载配置，助手下一次启动未就绪时按有界次数重试：这类环境失败不应让前置条件失败，
 *  其他原因（配置过期、身份缺失）立即返回，交给调用方按真实结果断言。参数 base 为配置根。 */
async function loadWithBoundedRetry(base: string) {
  const at = new Date("2026-10-15T00:00:00.000Z");
  let last = await loadCurrentConfig(stubScript(), base, at, { limits: testLimits });
  for (let attempt = 0; attempt < 2 && !last.ok; attempt += 1) {
    if (last.reason !== "CONFIG_UNAVAILABLE") return last;
    await new Promise(/** 给助手重新就绪留出很短的时间。 */ (resolve) => setTimeout(resolve, 200));
    last = await loadCurrentConfig(stubScript(), base, at, { limits: testLimits });
  }
  return last;
}

/** 复刻规模：runCount 个运行目录、configCount 份有效配置，最新 emptyNewest 个为空目录。 */
function buildScaleWorkspace(runCount: number, configCount: number, emptyNewest: number): { base: string; configRun: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-lag-"));
  const configStart = runCount - emptyNewest - configCount;
  let configRun = "";
  for (let index = 0; index < runCount; index += 1) {
    const run = join(base, `run-2026-10-15T00-00-${String(index).padStart(3, "0")}-000Z`);
    mkdirSync(run);
    writeFileSync(join(run, "OWNER.txt"), "MYPROJECTTOOL-C01-COLLECTOR-CONFIG", "utf8");
    if (index >= configStart && index < runCount - emptyNewest) {
      writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(configFor(index)), "utf8");
      configRun = run;
    }
  }
  writeCurrentRunPointer(base, configRun);
  return { base, configRun };
}

/** 一份形状合法、远未到期的受保护配置；身份只用占位字符。 */
function configFor(index: number): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: `来源-规模-${index}`, sourceIdentity: "A".repeat(43), port: 1,
    allowedRoot: null, confirmedSessions: ["会话-规模"], bindingVersions: {},
    issuedAt: "2026-10-15T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z" };
}

/** 读取配置根下的运行目录名，按新到旧排序；只读目录名，不读配置内容。 */
function listRunNames(base: string): string[] {
  return readdirSync(base).filter(/** 只取本项目运行目录。 */ (name) => name.startsWith("run-")).sort().reverse();
}

/** 读取测试桩启动次数；每次助手调用写一行 start。 */
function stubStarts(base: string): number {
  try {
    return readFileSync(join(base, "stub-starts.log"), "utf8").split("\n")
      .filter(/** 只统计调用开始行。 */ (line) => line.startsWith("start ")).length;
  } catch {
    return 0;
  }
}

/** 清空测试桩计数，便于前后分段对照。 */
function resetStubLog(base: string): void {
  writeFileSync(join(base, "stub-starts.log"), "", "utf8");
}

/** 在给定异步任务运行期间按固定间隔打点，返回打点次数；用于判断事件循环是否被阻塞。 */
async function heartbeatDuring(run: () => Promise<void>, intervalMs: number): Promise<number> {
  let ticks = 0;
  const timer = setInterval(/** 每次打点累加，验证事件循环是否仍在推进。 */ () => { ticks += 1; }, intervalMs);
  try {
    await run();
  } finally {
    clearInterval(timer);
  }
  return ticks;
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

test("111 个运行目录、24 份配置：修复前逐目录同步尝试，修复后单次有界读取", /** 对照配置定位的助手启动次数与耗时。 */ async () => {
  const runCount = 111;
  const configCount = 24;
  const emptyNewest = 40;
  const probeLimit = 12;
  const ws = buildScaleWorkspace(runCount, configCount, emptyNewest);
  const at = new Date("2026-10-15T00:00:00.000Z");
  const names = listRunNames(ws.base).slice(0, probeLimit);
  assert.equal(names.length, probeLimit);
  const beforeStart = Date.now();
  for (const name of names) loadCollectorConfig(stubScript(), { base: ws.base, run: join(ws.base, name) }, at);
  const beforeMs = Date.now() - beforeStart;
  const beforeStarts = stubStarts(ws.base);
  resetStubLog(ws.base);
  const afterStart = Date.now();
  const loaded = await loadCurrentConfig(stubScript(), ws.base, at, { limits: testLimits });
  const afterMs = Date.now() - afterStart;
  const afterStarts = stubStarts(ws.base);
  assert.equal(loaded.ok, true);
  assert.equal(beforeStarts, probeLimit);
  assert.equal(afterStarts, 1);
  assert.ok(afterMs < beforeMs, `修复后耗时应更短：before=${beforeMs} after=${afterMs}`);
  process.stdout.write(`F09_EVIDENCE ${JSON.stringify({ runCount, configCount, emptyNewest, probeLimit, beforeMs,
    beforeStarts, afterMs, afterStarts, note: "空目录数量是隔离样例安排，非现场观察到的排列" })}\n`);
});

test("助手被挂起时：同步旧路径阻塞事件循环，有界异步路径不阻塞", /** 验证助手挂起期间宿主心跳仍能推进。 */ async () => {
  const ws = buildScaleWorkspace(3, 1, 0);
  const at = new Date("2026-10-15T00:00:00.000Z");
  writeFileSync(join(ws.base, "stub-hang.txt"), "1", "utf8");
  const beforeTicks = await heartbeatDuring(/** 修复前的同步调用会占住事件循环。 */ async () => {
    loadCollectorConfig(stubScript(), { base: ws.base, run: ws.configRun }, at);
  }, 25);
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const afterTicks = await heartbeatDuring(/** 修复后的异步调用在等待期间让出事件循环。 */ async () => {
    await loadCurrentConfig(stubScript(), ws.base, at, { limits: hangLimits });
  }, 25);
  assert.ok(beforeTicks <= 1, `同步路径不应有心跳：${beforeTicks}`);
  assert.ok(afterTicks >= 8, `异步路径应持续心跳：${afterTicks}`);
  process.stdout.write(`F09_EVIDENCE_HEARTBEAT ${JSON.stringify({ beforeTicks, afterTicks })}\n`);
});

test("事件路径只做内存操作，且同时最多一轮刷新", /** 验证助手挂起时事件回调立即返回且刷新不并发。 */ async () => {
  const ws = buildScaleWorkspace(3, 1, 0);
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  for (let index = 0; index < 5; index += 1) requestRefresh(runtime, { force: true });
  assert.equal(runtime.attempts, 1);
  const started = Date.now();
  events.get("session/event")?.({ header: { id: "会话-挂起", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } },
    { type: "tool/call", seq: 1, data: { name: "read" } });
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 100, `事件回调不应等待助手：${elapsed}ms`);
  assert.equal(runtime.counters.byReason.config, 1);
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
  await awaitRefresh(runtime);
});

test("有效配置不在名称排序首位时仍被定位；指针缺失即不可用且不回退", /** 验证只认当前运行指针，不用旧目录兜底。 */ async () => {
  const ws = buildScaleWorkspace(20, 3, 5);
  const loaded = await loadWithBoundedRetry(ws.base);
  assert.equal(loaded.ok, true);
  assert.equal(stubStarts(ws.base), 1);
  rmSync(join(ws.base, "current-run.json"), { force: true });
  assert.equal(await resolveCurrentRoots(ws.base), null);
  const at = new Date("2026-10-15T00:00:00.000Z");
  const fallback = await loadCurrentConfig(stubScript(), ws.base, at, { limits: testLimits });
  assert.equal(fallback.ok, false);
  assert.equal(stubStarts(ws.base), 1);
  assert.equal(listRunNames(ws.base).length, 20);
});
