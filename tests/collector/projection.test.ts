import { test } from "node:test";
import assert from "node:assert/strict";
import { projectEvent, toolNameToCategory, type RawSessionEvent } from "../../packages/collectors/dsh/projection/project.js";

/** 构造一个允许发送的新会话工具事件；只含白名单字段。 */
function rawEvent(overrides: Partial<RawSessionEvent> = {}): RawSessionEvent {
  return { sessionRef: "会话-允许", kind: "tool/call", sequence: 7,
    occurredAt: "2026-10-13T00:00:00.000Z", toolCategory: "read", hasError: false, ...overrides };
}

test("会话不符与不支持事件种类都被丢弃", /** 验证投影先核对会话，再核对事件种类；会话来源性质由候选路径与服务窗口核验。 */ () => {
  assert.deepEqual(projectEvent(rawEvent({ sessionRef: "其他会话" }), "会话-允许"),
    { allowed: false, reason: "SESSION_NOT_ALLOWED" });
assert.deepEqual(projectEvent(rawEvent({ kind: "message/delta" }), "会话-允许"),
    { allowed: false, reason: "EVENT_KIND_UNSUPPORTED" });
});

test("允许的事件只产生有限摘要且字段集合固定", /** 验证投影结果只有种类、顺序、时间与白名单摘要。 */ () => {
  const result = projectEvent(rawEvent(), "会话-允许");
  assert.equal(result.allowed, true);
  if (!result.allowed) return;
  assert.deepEqual(Object.keys(result.observation).sort(), ["eventSequence", "kind", "occurredAt", "summary"]);
  assert.equal(result.observation.kind, "tool_activity");
  assert.equal(result.observation.summary, "工具活动（类别 read）");
  assert.equal(result.observation.eventSequence, 7);
  const start = projectEvent(rawEvent({ kind: "session/created", sequence: null, occurredAt: null }), "会话-允许");
  assert.equal(start.allowed, true);
  if (!start.allowed) return;
  assert.equal(start.observation.kind, "session_start");
  assert.equal(start.observation.summary, "会话开始");
  assert.equal(start.observation.eventSequence, null);
  assert.equal(start.observation.occurredAt, null);
});

test("未知工具类别按 other、异常标记与非法顺序时间如实处理", /** 验证未知类别不被照抄，非法顺序与时间记为未知。 */ () => {
  const unknown = projectEvent(rawEvent({ toolCategory: "自定义类别-带原文", hasError: true }), "会话-允许");
  assert.equal(unknown.allowed, true);
  if (!unknown.allowed) return;
  assert.equal(unknown.observation.summary, "工具活动（类别 other），结果异常");
  assert.equal(unknown.observation.summary.includes("原文"), false);
  const invalid = projectEvent(rawEvent({ sequence: -1, occurredAt: "2026/10/13 08:00" }), "会话-允许");
  assert.equal(invalid.allowed, true);
  if (!invalid.allowed) return;
  assert.equal(invalid.observation.eventSequence, null);
  assert.equal(invalid.observation.occurredAt, null);
});

test("工具名映射成固定类别，未知名称归为 other", /** 验证只按名称分类，不读取参数或输出内容。 */ () => {
  assert.equal(toolNameToCategory("read"), "read");
  assert.equal(toolNameToCategory("grep"), "search");
  assert.equal(toolNameToCategory("str-replace-editor"), "edit");
  assert.equal(toolNameToCategory("pwsh"), "shell");
  assert.equal(toolNameToCategory("自定义工具-带原文"), "other");
  assert.equal(toolNameToCategory(null), "other");
});