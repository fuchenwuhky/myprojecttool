import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSpool, SPOOL_MAX_ITEMS } from "../../../packages/collectors/dsh/transport/spool.js";
/** 测试用零等待退避，避免真实计时拖慢用例。 */
async function noWait(): Promise<void> {}
import { ObservationQueue, type SendOutcome } from "../../../packages/collectors/dsh/transport/queue.js";

/** 构造一条只含占位内容的落盘条目。 */
function entry(index: number): { eventIdentity: string; payload: string } {
  return { eventIdentity: `事件-${index}`, payload: JSON.stringify({ summary: "工具活动（类别 read）", index }) };
}

test("落盘后重新加载仍能取回未发送条目", /** 验证插件重启后从同一目录恢复待发内容。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const first = createSpool(dir);
    first.append(entry(1));
    first.append(entry(2));
    await first.flush();
    const second = createSpool(dir);
    const loaded = second.load();
    assert.deepEqual(loaded.map(/** 取出事件身份用于断言。 */ (item) => item.eventIdentity), ["事件-1", "事件-2"]);
    assert.equal(JSON.stringify(loaded).includes("summary"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("落盘超过条数上限时丢弃最旧条目并计数", /** 验证有界落盘不会无限增长。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const spool = createSpool(dir, { maxItems: 2, maxBytes: 1024 * 1024 });
    spool.append(entry(1));
    spool.append(entry(2));
    spool.append(entry(3));
    await spool.flush();
    assert.equal(spool.items, 2);
    assert.equal(spool.dropped, 1);
    const reloaded = createSpool(dir, { maxItems: 2, maxBytes: 1024 * 1024 }).load();
    assert.deepEqual(reloaded.map(/** 取出事件身份用于断言。 */ (item) => item.eventIdentity), ["事件-2", "事件-3"]);
    assert.equal(SPOOL_MAX_ITEMS >= 100, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("删除已送达条目后文件不再包含该条目", /** 验证补送成功后落盘同步清理，避免重复投递。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const spool = createSpool(dir);
    spool.append(entry(1));
    spool.append(entry(2));
    spool.remove("事件-1");
    await spool.flush();
    const text = readFileSync(join(dir, "pending.jsonl"), "utf8");
    assert.equal(text.includes("事件-1"), false);
    assert.equal(text.includes("事件-2"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("接收端恢复后队列补送落盘条目且不重复落盘", /** 验证停用一段时间后重启可补送，发送成功后落盘清空。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const offline = createSpool(dir);
    offline.append(entry(1));
    offline.append(entry(2));
    await offline.flush();
    const reopened = createSpool(dir);
    const sent: string[] = [];
    const queue = new ObservationQueue(/** 恢复后发送成功。 */ async (payload: string): Promise<SendOutcome> => {
      sent.push(payload);
      return "sent";
    }, { spool: reopened, backoffMs: 1, windowMs: 100, sleep: noWait });
    queue.restore(reopened.load());
    await queue.drain();
    await reopened.flush();
    assert.equal(queue.state.sent, 2);
    assert.equal(queue.state.gaps, 0);
    assert.equal(reopened.items, 0);
    assert.deepEqual(reopened.load(), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("关闭队列后停止重试与入队，落盘条目保留", /** 验证取消不留下持续重试，待发内容仍可下次补送。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const spool = createSpool(dir);
    let calls = 0;
    const queue = new ObservationQueue(/** 始终返回可重试失败。 */ async (): Promise<SendOutcome> => {
      calls += 1;
      return "retry";
    }, { spool, backoffMs: 1000, windowMs: 60_000,
      sleep: /** 永不自行结束，只由关闭信号唤醒。 */ () => new Promise<void>(/** 不主动完成。 */ () => undefined) });
    queue.enqueue(entry(1));
    const draining = queue.drain();
    await new Promise(/** 让首条发送先发生。 */ (resolve) => setTimeout(resolve, 10));
    queue.close();
    await draining;
    const settled = calls;
    await new Promise(/** 观察一段退避时间。 */ (resolve) => setTimeout(resolve, 30));
    assert.equal(calls, settled);
    assert.equal(queue.enqueue(entry(2)), false);
    assert.equal(queue.state.gaps, 1);
    assert.deepEqual(spool.load().map(/** 取出事件身份用于断言。 */ (item) => item.eventIdentity), ["事件-1"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("离线超过重试窗口仍保留落盘条目，重开后补送", /** 验证超窗不丢条目、下次启动继续补送。 */ async () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-spool-"));
  try {
    const spool = createSpool(dir);
    let calls = 0;
    const queue = new ObservationQueue(/** 始终返回可重试失败。 */ async (): Promise<SendOutcome> => {
      calls += 1;
      return "retry";
    }, { spool, backoffMs: 1, windowMs: 120, sleep: noWait });
    queue.enqueue(entry(1));
    await queue.drain();
    await spool.flush();
    assert.equal(calls > 2, true);
    assert.equal(queue.state.sent, 0);
    assert.equal(queue.state.deferred, 1);
    assert.equal(queue.state.gaps, 0);
    assert.equal(spool.load().length, 1);
    const reopened = createSpool(dir);
    const sent: string[] = [];
    const next = new ObservationQueue(/** 重开后发送成功。 */ async (payload: string): Promise<SendOutcome> => {
      sent.push(payload);
      return "sent";
    }, { spool: reopened, backoffMs: 1, windowMs: 100, sleep: noWait });
    next.restore(reopened.load());
    await next.drain();
    await reopened.flush();
    assert.equal(sent.length, 1);
    assert.equal(next.state.sent, 1);
    assert.equal(reopened.items, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
