import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCollectorConfigWithinDeadline, type ConfigScanLimits } from "../../../packages/collectors/dsh/config/read.js";
import { writeCurrentRunPointer, type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { runtimeLimits } from "../../../packages/collectors/dsh/plugin/entry.js";
import { apply } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, requestRefresh } from "../../../packages/collectors/dsh/plugin/runtime.js";

/** 与插件运行时一致的预算：候选 3 个、单次助手等待 4 秒、整轮 8 秒。 */
const limits: ConfigScanLimits = { candidateLimit: 3, helperTimeoutMs: 4000, roundDeadlineMs: 8000 };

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

/** 建立只含运行时的插件实例，助手直接指向测试桩；不触碰打包目录里的真实助手。 */
function runtimeFor(base: string) {
  return createRuntime(stubScript(), base, runtimeLimits);
}

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

test("已过期配置不算可用，且不会回退到更早的配置", /** 验证到期即不可用，旧运行目录不兜底。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新", "2026-01-01T00:00:00.000Z")));
  const loaded = await loadCollectorConfigWithinDeadline(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), limits);
  assert.equal(loaded.ok, false);
  assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_EXPIRED");
});

test("配置损坏时按来源不可用处理，不抛出也不匿名退化", /** 验证非法内容只产生稳定不可用原因。 */ async () => {
  const ws = buildPairWorkspace("{ 这不是合法 JSON");
  const loaded = await loadCollectorConfigWithinDeadline(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), limits);
  assert.equal(loaded.ok, false);
  assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_UNAVAILABLE");
});

test("停用后指针目标无配置时不回退旧配置", /** 验证旧运行目录的有效配置不能绕过停用。 */ async () => {
  const ws = buildPairWorkspace(null);
  const loaded = await loadCollectorConfigWithinDeadline(stubScript(), ws.base, new Date("2026-10-15T00:00:00.000Z"), limits);
  assert.equal(loaded.ok, false);
  assert.equal(readFileSync(join(ws.olderRun, "plugin-config.dat"), "utf8").includes("来源-旧"), true);
});

test("失败后进入退避，恢复后重新可用", /** 验证失败限频、退避计时与恢复路径。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  writeFileSync(join(ws.base, "stub-fail.flag"), "", "utf8");
  const runtime = runtimeFor(ws.base);
  requestRefresh(runtime);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null, true);
  assert.equal(runtime.lastError, "CONFIG_UNAVAILABLE");
  assert.equal(runtime.nextAttemptAt > Date.now(), true);
  const attemptsAfterFailure = runtime.attempts;
  requestRefresh(runtime);
  assert.equal(runtime.attempts, attemptsAfterFailure);
  rmSync(join(ws.base, "stub-fail.flag"), { force: true });
  requestRefresh(runtime, true);
  await awaitRefresh(runtime);
  assert.equal(runtime.snapshot === null ? null : runtime.snapshot.sourceId, "来源-新");
  assert.equal(runtime.failures >= 1, true);
});

test("高频事件只做内存处理，助手启动与刷新次数不随事件增长", /** 验证连续事件下的回调耗时、刷新单飞与可见缺口计数。 */ async () => {
  const ws = buildPairWorkspace(JSON.stringify(configFor("来源-新")));
  writeFileSync(join(ws.base, "stub-hang.txt"), "30", "utf8");
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: ws.base });
  const handler = events.get("session/event");
  assert.ok(handler);
  const session = { header: { id: "会话-高频", cwd: "C:\\占位目录", createdAt: new Date().toISOString() } };
  const started = Date.now();
  for (let index = 0; index < 200; index += 1) {
    handler(session, { type: "tool/call", seq: index, data: { name: "read" } });
  }
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 500, `200 次回调应远低于 500 毫秒：${elapsed}ms`);
  assert.equal(runtime.attempts, 1);
  assert.equal(runtime.counters.seen, 200);
  assert.equal(runtime.counters.byReason.config, 200);
  rmSync(join(ws.base, "stub-hang.txt"), { force: true });
  await awaitRefresh(runtime);
});
