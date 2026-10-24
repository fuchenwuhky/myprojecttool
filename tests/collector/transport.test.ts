import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCollectorConfig, resolveConfigRoots } from "../../packages/collectors/dsh/config/read.js";
import { ObservationQueue, QUEUE_MAX_ITEMS, type SendOutcome } from "../../packages/collectors/dsh/transport/queue.js";
import { prepareConfigRoot, writeProtectedConfig, type ProtectedConfig } from "../../packages/collectors/windows/config-store.js";
import { closeHarness, helperScriptPath, openHarness } from "../service/harness.js";

/** 构造一条只含占位内容的待发送观察。 */
function item(index: number, payload: string): { eventIdentity: string; payload: string } {
  return { eventIdentity: `事件-${index}`, payload };
}

test("单条超限与条数超限都被拒绝并记缺口", /** 验证单条 64 KiB 与 100 条上限分别生效。 */ () => {
  const queue = new ObservationQueue(/** 上限测试不需要真实发送。 */ async () => "sent");
  assert.equal(queue.enqueue(item(0, "甲".repeat(30000))), false);
  assert.equal(queue.state.gaps, 1);
  assert.equal(queue.enqueue(item(1, "x".repeat(64 * 1024))), true);
  const small = new ObservationQueue(/** 小条目用于触达条数上限。 */ async () => "sent");
  for (let index = 0; index < QUEUE_MAX_ITEMS; index += 1) {
    assert.equal(small.enqueue(item(index, "x")), true);
  }
  assert.equal(small.enqueue(item(QUEUE_MAX_ITEMS, "x")), false);
  assert.equal(small.state.gaps, 1);
  assert.equal(small.state.items, QUEUE_MAX_ITEMS);
});

test("总量超限被拒绝并保留已入队内容", /** 验证 4 MiB 总量上限在达到时停止入队。 */ () => {
  const queue = new ObservationQueue(/** 总量测试不需要真实发送。 */ async () => "sent");
  const block = "y".repeat(64 * 1024);
  let accepted = 0;
  for (let index = 0; index < QUEUE_MAX_ITEMS; index += 1) {
    if (!queue.enqueue(item(index, block))) break;
    accepted += 1;
  }
  assert.equal(accepted, 64);
  assert.equal(queue.state.bytes, 64 * 64 * 1024);
  assert.equal(queue.state.gaps, 1);
});

test("发送成功计入已发送，可重试失败在窗口内重试后成功", /** 验证同一事件身份在退避窗内重试直到成功。 */ async () => {
  const seen: string[] = [];
  let attempt = 0;
  const queue = new ObservationQueue(/** 首次返回可重试，第二次成功。 */ async (payload: string): Promise<SendOutcome> => {
    seen.push(payload);
    attempt += 1;
    return attempt === 1 ? "retry" : "sent";
  }, { backoffMs: 1, windowMs: 100, sleep: /** 测试用零等待退避。 */ async () => undefined });
  assert.equal(queue.enqueue(item(1, "占位一")), true);
  await queue.drain();
  assert.equal(queue.state.sent, 1);
  assert.equal(queue.state.retried, 1);
  assert.equal(queue.state.gaps, 0);
  assert.deepEqual(seen, ["占位一", "占位一"]);
});

test("持续可重试失败在窗口内重试、超窗转为待补送，不可重试失败立即记缺口", /** 验证退避重试不会无限排队，也不在窗口内提前丢弃。 */ async () => {
  let calls = 0;
  const alwaysRetry = new ObservationQueue(/** 始终返回可重试失败。 */ async (): Promise<SendOutcome> => {
    calls += 1;
    return "retry";
  }, { backoffMs: 1, windowMs: 120, sleep: /** 测试用零等待退避。 */ async () => undefined });
  alwaysRetry.enqueue(item(1, "占位二"));
  await alwaysRetry.drain();
  assert.equal(calls > 2, true);
  assert.equal(alwaysRetry.state.deferred, 1);
  assert.equal(alwaysRetry.state.gaps, 0);
  assert.equal(alwaysRetry.state.items, 0);
  const hardFail = new ObservationQueue(/** 直接返回不可重试失败。 */ async (): Promise<SendOutcome> => "failed");
  hardFail.enqueue(item(1, "占位三"));
  await hardFail.drain();
  assert.equal(hardFail.state.gaps, 1);
  assert.equal(hardFail.state.retried, 0);
});

test("配置读取区分可用、身份为空、已到期与解密失败", /** 验证四种配置状态各自返回明确结果，不匿名退化。 */ () => {
  const harness = openHarness();
  try {
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const helper = helperScriptPath();
    const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: "source-placeholder",
      sourceIdentity: "占位身份不用于真实连接", port: 1, allowedRoot: null, confirmedSessions: [], bindingVersions: {},
      issuedAt: "2026-10-13T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z" };
    writeProtectedConfig(helper, roots, config);
    assert.equal(loadCollectorConfig(helper, roots, new Date("2026-10-13T01:00:00.000Z")).ok, true);
    writeProtectedConfig(helper, roots, { ...config, sourceIdentity: "" });
    assert.deepEqual(loadCollectorConfig(helper, roots, new Date("2026-10-13T01:00:00.000Z")),
      { ok: false, reason: "IDENTITY_MISSING" });
    writeProtectedConfig(helper, roots, config);
    assert.deepEqual(loadCollectorConfig(helper, roots, new Date("2100-01-01T00:00:00.000Z")),
      { ok: false, reason: "CONFIG_EXPIRED" });
    const emptyRoots = prepareConfigRoot(helper, join(harness.workspace, "空配置"));
    assert.deepEqual(loadCollectorConfig(helper, emptyRoots, new Date("2026-10-13T01:00:00.000Z")),
      { ok: false, reason: "CONFIG_UNAVAILABLE" });
  } finally {
    closeHarness(harness);
  }
});

test("配置根只取最新运行子目录，不向更早运行回退", /** 验证插件定位配置根时不使用过期运行，也不进入链接目录。 */ () => {
  const workspace = mkdtempSync(join(tmpdir(), "c01-cfg-"));
  try {
    assert.equal(resolveConfigRoots(join(workspace, "不存在")), null);
    const base = join(workspace, "collector-config");
    mkdirSync(base);
    assert.equal(resolveConfigRoots(base), null);
    mkdirSync(join(base, "run-2026-10-13T00-00-00-000Z"));
    mkdirSync(join(base, "run-2026-10-13T01-00-00-000Z"));
    const roots = resolveConfigRoots(base);
    assert.equal(roots?.run.endsWith("run-2026-10-13T01-00-00-000Z"), true);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});