import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { apply, inject, name } from "../../packages/collectors/dsh/plugin/entry.js";

/** 受控插件上下文：记录注册的事件名与监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>): { on: (event: string, listener: (...args: unknown[]) => void) => void } {
  return { on: /** 记录事件名与监听器，供测试直接触发。 */ (event, listener) => { events.set(event, listener); } };
}

test("插件导出符合官方宿主插件形式且只注入会话服务", /** 验证导出名、注入键与 apply 注册的事件（含卸载收尾）。 */ () => {
  assert.equal(name, "myprojecttool-c01-collector");
  assert.deepEqual(inject, ["sessions"]);
  assert.equal(typeof apply, "function");
  const events = new Map<string, (...args: unknown[]) => void>();
  apply(stubContext(events), { configRef: join(tmpdir(), "不存在"), sourceId: "占位来源" });
  assert.deepEqual([...events.keys()].sort(), ["dispose", "session/created", "session/event"]);
});

test("配置不可用时插件不发送任何请求也不抛错", /** 验证配置根不存在时两个监听器都安静返回，不匿名退化。 */ async () => {
  const events = new Map<string, (...args: unknown[]) => void>();
  apply(stubContext(events), { configRef: join(tmpdir(), "不存在的配置根"), sourceId: "占位来源" });
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (/** 记录任何一次真实发送尝试。 */ async () => {
    calls += 1;
    throw new Error("SHOULD_NOT_SEND");
  }) as typeof fetch;
  try {
    const header = { id: "会话-占位", cwd: "C:\\占位 目录", createdAt: new Date().toISOString() };
    events.get("session/created")?.({ header });
    events.get("session/event")?.({ header }, { type: "tool/call", seq: 1, data: { tool: "read" } });
    await new Promise(/** 让可能的异步发送有机会发生。 */ (resolve) => setTimeout(resolve, 50));
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(calls, 0);
});

test("会话 header 缺字段时插件不上报也不抛错", /** 验证缺少编号或目录时安静丢弃，不猜测身份。 */ async () => {
  const events = new Map<string, (...args: unknown[]) => void>();
  apply(stubContext(events), { configRef: join(tmpdir(), "不存在"), sourceId: "占位来源" });
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (/** 记录任何一次真实发送尝试。 */ async () => {
    calls += 1;
    throw new Error("SHOULD_NOT_SEND");
  }) as typeof fetch;
  try {
    events.get("session/created")?.({ header: { id: "", cwd: "C:\\占位" } });
    events.get("session/created")?.({});
    events.get("session/event")?.({ header: { id: "会话-占位" } }, { type: "tool/call" });
    await new Promise(/** 让可能的异步发送有机会发生。 */ (resolve) => setTimeout(resolve, 50));
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(calls, 0);
});
