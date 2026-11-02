import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apply } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, createRuntime, disposeRuntime, requestRefresh,
  type RuntimeLimits } from "../../../packages/collectors/dsh/plugin/runtime.js";
import { writeCurrentRunPointer, type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";

/** 隔离测试用助手：只按请求返回测试目录里的明文配置，不接触真实运行目录。 */
function stubScript(): string {
  return join(process.cwd(), "tests", "collector", "lag", "stub-helper.ps1");
}

/** 一份形状合法、远未到期的受保护配置；身份默认用占位字符。 */
function config(overrides: Partial<ProtectedConfig> = {}): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: "来源-隔离", sourceIdentity: "A".repeat(43), port: 1,
    allowedRoot: null, confirmedSessions: ["其他会话"], bindingVersions: {},
    issuedAt: "2026-11-02T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", ...overrides };
}

/** 建一个只含单次运行的隔离配置根，写入给定配置并登记当前运行指针。 */
function workspace(initial: ProtectedConfig): { base: string; run: string } {
  const base = mkdtempSync(join(tmpdir(), "c01-refresh-"));
  const run = join(base, "run-2026-11-02T00-00-00-000Z");
  mkdirSync(run);
  writeFileSync(join(run, "OWNER.txt"), "MYPROJECTTOOL-C01-COLLECTOR-CONFIG", "utf8");
  writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(initial), "utf8");
  writeCurrentRunPointer(base, run);
  return { base, run };
}

/** 把隔离根里的配置整份换掉，保持同一运行目录（模拟应用侧重写配置，不改指针）。 */
function rewriteConfig(run: string, next: ProtectedConfig): void {
  writeFileSync(join(run, "plugin-config.dat"), JSON.stringify(next), "utf8");
}

/** 短退避预算：失败后 40 毫秒起退避、80 毫秒封顶，使有界重试能在用例内观察到；
 *  助手与整轮时限放宽到 15/20 秒，避免整套并行跑时 PowerShell 启动慢于单跑造成假失败。 */
const fastLimits: RuntimeLimits = { successTtlMs: 60_000, failureBackoffMs: 40, maxFailureBackoffMs: 80,
  healthMinIntervalMs: 10, healthFailureBackoffMs: 10, healthMaxBytes: 64 * 1024, staleCheckTimeoutMs: 1_000,
  scan: { helperTimeoutMs: 15_000, roundDeadlineMs: 20_000 } };

/** 轮询等待条件成立；默认 20 秒：整套并行跑时每个配置读取都要起一次 PowerShell 助手，慢于单跑。 */
async function waitFor(condition: () => boolean, timeoutMs = 20_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await new Promise(/** 短暂让出事件循环，再检查条件。 */ (resolve) => setTimeout(resolve, 25));
  }
  return condition();
}

test("空身份记 IDENTITY_MISSING，随后仍有下一次刷新尝试", /**
 * RWK-20261102-001 §2.4 第一条：身份被写成空时来源不可用，但插件不得因此永久停住刷新；
 * 失败退避到点后必须自动再试，refreshAttempts 随尝试上涨。
 */ async () => {
  const { base } = workspace(config({ sourceIdentity: "" }));
  const runtime = createRuntime(stubScript(), base, fastLimits);
  try {
    requestRefresh(runtime);
    await awaitRefresh(runtime);
    assert.equal(runtime.snapshot, null);
    assert.equal(runtime.lastError, "IDENTITY_MISSING");
    const first = runtime.attempts;
    const grew = await waitFor(/** 等待退避到点后的自动重试。 */ () => runtime.attempts > first);
    assert.ok(grew, `refreshAttempts 应随有界重试上涨，实际 ${first} -> ${runtime.attempts}`);
    assert.equal(runtime.lastError, "IDENTITY_MISSING");
  } finally {
    disposeRuntime(runtime);
    rmSync(base, { recursive: true, force: true });
  }
});

test("未确认会话事件触发有界刷新，配置补上后后续事件可入队", /**
 * RWK §2.4 第二条：快照里没有某会话时事件记 not-confirmed，并触发一次有界刷新；
 * 刷新读到已确认名单后，后续事件可以入队（不要求补发此前丢掉的条目）。
 */ async () => {
  const { base, run } = workspace(config());
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply({ on: /** 记录监听器供用例直接触发。 */ (event, listener) => { events.set(event, listener); } },
    { configRef: base }, { limits: fastLimits, helperScript: stubScript() });
  const session = { header: { id: "会话-未确认", cwd: "C:\\隔离 目录", createdAt: new Date().toISOString() } };
  const original = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = (/** 记录发送次数并返回成功。 */ async () => {
    sent += 1;
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    await awaitRefresh(runtime);
    assert.notEqual(runtime.snapshot, null);
    const before = runtime.attempts;
    events.get("session/event")?.(session, { type: "tool/call", seq: 1, data: { name: "read" } });
    assert.equal(runtime.counters.byReason["not-confirmed"], 1);
    const refreshed = await waitFor(/** 等待未确认事件触发的有界刷新。 */ () => runtime.attempts > before);
    assert.ok(refreshed, `not-confirmed 应触发有界刷新，实际 ${before} -> ${runtime.attempts}`);
    rewriteConfig(run, config({ confirmedSessions: ["会话-未确认"] }));
    assert.ok(await waitFor(/** 等待刷新读到新的已确认名单。 */ () =>
      runtime.snapshot?.confirmedSessions.includes("会话-未确认") === true), "刷新应读到新的已确认名单");
    events.get("session/event")?.(session, { type: "tool/call", seq: 2, data: { name: "read" } });
    assert.ok(await waitFor(/** 等待刷新后的事件入队并发送。 */ () => sent > 0), "刷新后的事件应能入队并发送");
  } finally {
    globalThis.fetch = original;
    events.get("dispose")?.();
    rmSync(base, { recursive: true, force: true });
  }
});

test("成功读到非空身份后清掉过期的 IDENTITY_MISSING", /**
 * RWK §2.4 第三条：失败原因只描述最近一次结果；成功刷新后健康文件不得继续显示旧错误。
 */ async () => {
  const { base, run } = workspace(config({ sourceIdentity: "" }));
  const runtime = createRuntime(stubScript(), base, fastLimits);
  try {
    requestRefresh(runtime);
    await awaitRefresh(runtime);
    assert.equal(runtime.lastError, "IDENTITY_MISSING");
    rewriteConfig(run, config());
    requestRefresh(runtime, { force: true });
    const cleared = await waitFor(/** 等待成功刷新清掉旧错误。 */ () =>
      runtime.snapshot !== null && runtime.lastError === null);
    assert.ok(cleared, `成功刷新后不应再有旧错误，lastError=${runtime.lastError ?? "null"}`);
    assert.equal(runtime.health.lastError, null);
    assert.equal(runtime.health.configState, "readable");
  } finally {
    disposeRuntime(runtime);
    rmSync(base, { recursive: true, force: true });
  }
});
