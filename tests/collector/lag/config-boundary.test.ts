import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCurrentConfig, resolveCurrentRoots, type ConfigScanLimits } from "../../../packages/collectors/dsh/config/read.js";
import { writeCurrentRunPointer, type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply, runtimeLimits } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, disposeRuntime, isSnapshotStale, noteEvent, requestRefresh,
  type RuntimeLimits } from "../../../packages/collectors/dsh/plugin/runtime.js";

/** 与插件运行时一致的预算：单次助手等待 4 秒、整轮 8 秒。 */
const limits: ConfigScanLimits = { helperTimeoutMs: 4000, roundDeadlineMs: 8000 };
/** 诊断与退避的快速预算，用于把限频行为在毫秒级观察清楚。 */
const fastLimits: RuntimeLimits = { ...runtimeLimits, healthMinIntervalMs: 20, healthFailureBackoffMs: 400 };

/** 测试桩脚本路径；按仓库根解析，编译产物与源码共用同一份纯 ASCII 脚本。 */
function stubScript(): string {
  return join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
}

/** 建立两个运行目录：较旧的含有效配置，较新的由调用方决定内容；指针指向较新目录。 */
function buildPairWorkspace(newestContent: string | null): { base: string; olderRun: string; newerRun: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-bound-"));
  const olderRun = join(base, "run-2026-10-15T00-00-000-000Z");
  const newerRun = join(base, "run-2026-10-15T00-00-001-000Z");
  mkdirSync(olderRun);
  mkdirSync(newerRun);
  writeFileSync(join(olderRun, "plugin-config.dat"), JSON.stringify(configFor("来源-旧")), "utf8");
  if (newestContent !== null) writeFileSync(join(newerRun, "plugin-config.dat"), newestContent, "utf8");
  writeCurrentRunPointer(base, newerRun);
  return { base, olderRun, newerRun };
}

/** 一份形状合法的受保护配置；身份只用占位字符。 */
function configFor(sourceId: string, expiresAt = "2099-01-01T00:00:00.000Z"): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId, sourceIdentity: "A".repeat(43), port: 1, allowedRoot: null,
    confirmedSessions: ["会话-已确认"], bindingVersions: {}, issuedAt: "2026-10-15T00:00:00.000Z", expiresAt };
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

/** 等待给定条件成立；超时即失败，避免用例无限等待。 */
async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !condition()) {
    await new Promise(/** 短暂等待后重试。 */ (resolve) => setTimeout(resolve, 20));
  }
  assert.equal(condition(), true, "等待条件超时");
}

test("已过期配置不算可用，且不会回退到更早的配置", /** 验证到期即不可用，旧运行目录不兜底。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新", "2026-01-01T00:00:00.000Z")));
  const loaded = await loadCurrentConfig(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), { limits });
  assert.equal(loaded.ok, false);
  assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_EXPIRED");
});

test("配置损坏时按来源不可用处理，不抛出也不匿名退化", /** 验证非法内容只产生稳定不可用原因。 */ async () => {
  const ws = buildPairWorkspace("{ 这不是合法 JSON");
  const loaded = await loadCurrentConfig(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), { limits });
  assert.equal(loaded.ok, false);
  assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_UNAVAILABLE");
});

test("停用后指针目标无配置时不回退旧配置", /** 验证旧运行目录的有效配置不能绕过停用。 */ async () => {
  const ws = buildPairWorkspace(null);
  const loaded = await loadCurrentConfig(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), { limits });
  assert.equal(loaded.ok, false);
  assert.equal(readFileSync(join(ws.olderRun, "plugin-config.dat"), "utf8").includes("来源-旧"), true);
});

test("指针缺失、损坏或目标消失时一律不可用", /** 验证不确定当前运行即暂停采集，禁止回退旧目录。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  rmSync(join(ws.base, "current-run.json"), { force: true });
  assert.equal(await resolveCurrentRoots(ws.base), null);
  writeFileSync(join(ws.base, "current-run.json"), "{ 损坏的指针", "utf8");
  assert.equal(await resolveCurrentRoots(ws.base), null);
  writeCurrentRunPointer(ws.base, join(ws.base, "run-2026-10-15T00-00-002-000Z"));
  assert.equal(await resolveCurrentRoots(ws.base), null);
  const loaded = await loadCurrentConfig(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), { limits });
  assert.equal(loaded.ok, false);
});

test("失败后进入退避，force 也不能越过退避，恢复后重新可用", /** 验证失败限频对所有入口生效。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  writeFileSync(join(ws.base, "stub-fail.flag"), "", "utf8");
  const runtime = createRuntime(stubScript(), ws.base, runtimeLimits);
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true);
  assert.equal(runtime.lastError, "CONFIG_UNAVAILABLE");
  const attemptsAfterFailure = runtime.attempts;
  requestRefresh(runtime, { force: true });
  requestRefresh(runtime, { force: true });
  assert.equal(runtime.attempts, attemptsAfterFailure);
  rmSync(join(ws.base, "stub-fail.flag"), { force: true });
  runtime.nextAttemptAt = 0;
  requestRefresh(runtime, { force: true });
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null ? null : runtime.snapshot.sourceId, "来源-新");
  assert.equal(runtime.failures >= 1, true);
});

test("读取期间运行切换时丢弃旧轮次结果", /** 验证 A→B 切换不会被旧结果倒灌。
 *  助手在整组并行时可能未就绪而报 CONFIG_UNAVAILABLE；这类环境失败按有界次数重试，
 *  只有“切换后仍拿旧结果”或重试耗尽才算失败，不把环境问题当成通过。 */ async () => {
  const errors: (string | null)[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
    const secondRun = join(ws.base, "run-2026-10-15T00-00-002-000Z");
    mkdirSync(secondRun);
    writeFileSync(join(secondRun, "plugin-config.dat"), JSON.stringify(configFor("来源-乙")), "utf8");
    writeFileSync(join(ws.base, "stub-hang.txt"), "1", "utf8");
    const runtime = createRuntime(stubScript(), ws.base, runtimeLimits);
    requestRefresh(runtime);
    await new Promise(/** 让刷新进入助手等待后再切换运行。 */ (resolve) => setTimeout(resolve, 200));
    writeCurrentRunPointer(ws.base, secondRun);
    await awaitRefresh(runtime);
    const error = runtime.lastError;
    // 先断言旧快照确实被丢弃，再 dispose；只看错误码会让“保留旧结果”的错误实现漏检。
    const snapshotDropped = runtime.snapshot === null && runtime.snapshotRun === null;
    errors.push(error);
    disposeRuntime(runtime);
    rmSync(ws.base, { recursive: true, force: true });
    if (error === "CONFIG_CHANGED_DURING_READ") {
      assert.equal(snapshotDropped, true, "切换运行后旧快照必须已清空");
      return;
    }
    if (error !== "CONFIG_UNAVAILABLE" && error !== "ROUND_DEADLINE_EXCEEDED") break;
    assert.equal(snapshotDropped, true, `环境重试时也不得保留旧快照：${error}`);
  }
  assert.fail(`运行切换本应丢弃旧结果：实际 ${errors.join("/")}`);
});

test("成功后指针失效使快照过期", /** 验证指针删除或变化立即令快照不可用，不等缓存到期。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  const runtime = createRuntime(stubScript(), ws.base, runtimeLimits);
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null ? null : runtime.snapshot.sourceId, "来源-新");
  assert.equal(await isSnapshotStale(runtime), false);
  rmSync(join(ws.base, "current-run.json"), { force: true });
  assert.equal(await isSnapshotStale(runtime), true);
});

test("刷新中卸载不写回结果且可重复卸载", /** 验证 D01：取消在途助手、丢弃结果、重复卸载无副作用。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const runtime = createRuntime(stubScript(), ws.base, runtimeLimits);
  requestRefresh(runtime);
  await new Promise(/** 让刷新进入助手等待。 */ (resolve) => setTimeout(resolve, 150));
  disposeRuntime(runtime);
  disposeRuntime(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true);
  assert.equal(runtime.disposed, true);
  const logFile = join(ws.base, "stub-starts.log");
  const log = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
  assert.equal(log.includes("end "), false, "在途助手应被取消而不是自然结束");
});

test("事件路径不写文件：高频事件只累加计数", /** 验证 D05：诊断写入不在事件路径上同步发生。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  const runtime = createRuntime(stubScript(), ws.base, fastLimits);
  const started = Date.now();
  for (let index = 0; index < 200; index += 1) noteEvent(runtime, "dropped", "config");
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 500, `200 次计数应远低于 500 毫秒：${elapsed}ms`);
  assert.equal(runtime.counters.seen, 200);
  assert.equal(runtime.counters.byReason.config, 200);
  await waitFor(/** 等待后台限频写出发生。 */ () => runtime.healthAttempts >= 1);
  assert.ok(runtime.healthAttempts <= 3, `限频后写出次数应很少：${runtime.healthAttempts}`);
});

test("健康记录写失败后限频退避", /** 验证 D05：写失败也限频并进入退避，不影响采集。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  const blocker = join(tmpdir(), `c01-health-${Date.now()}`);
  writeFileSync(blocker, "not a directory", "utf8");
  const original = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = blocker;
  try {
    const runtime = createRuntime(stubScript(), ws.base, fastLimits);
    noteEvent(runtime, "dropped", "config");
    await waitFor(/** 等待一次失败的写出被记录。 */ () => runtime.healthFailures >= 1);
    const failures = runtime.healthFailures;
    noteEvent(runtime, "dropped", "config");
    await new Promise(/** 观察退避期内是否重复尝试。 */ (resolve) => setTimeout(resolve, 60));
    assert.equal(runtime.healthFailures, failures, "退避期内不应重复尝试写入");
    assert.ok(runtime.healthNextAttemptAt > 0);
  } finally {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(blocker, { force: true });
  }
});

test("真实插件入口的连续会话创建不越过失败退避", /** 验证普通入口不会反复重试失败的配置刷新。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  await awaitRefresh(runtime);
  const attempts = runtime.attempts;
  for (let index = 0; index < 5; index += 1) {
    events.get("session/created")?.({ header: { id: `会话-连续-${index}`, cwd: "C:\\占位目录",
      createdAt: new Date().toISOString() } });
  }
  await new Promise(/** 给可能的刷新留出观察窗口。 */ (resolve) => setTimeout(resolve, 300));
  assert.ok(runtime.attempts <= attempts + 1, `连续创建不应反复刷新：${attempts} -> ${runtime.attempts}`);
});
