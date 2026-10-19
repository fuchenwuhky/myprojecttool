import { test } from "node:test";
import assert from "node:assert/strict";
import { toIsoTime } from "../../packages/collectors/dsh/projection/time.js";

test("数字毫秒被精确转换为 ISO 8601 UTC", /** 验证宿主 epoch 毫秒路径。 */ () => {
  const millis = Date.UTC(2026, 9, 19, 9, 0, 0);
  assert.equal(toIsoTime(millis), new Date(millis).toISOString());
  assert.equal(toIsoTime(millis), "2026-10-19T09:00:00.000Z");
  assert.equal(toIsoTime(946_684_800_000), "2000-01-01T00:00:00.000Z");
});

test("已是严格 ISO 的字符串原样保留，非 ISO 字符串一律为 null", /** 验证字符串路径只接受严格 ISO。 */ () => {
  assert.equal(toIsoTime("2026-10-19T09:00:00.000Z"), "2026-10-19T09:00:00.000Z");
  assert.equal(toIsoTime("2026-10-19T09:00:00Z"), "2026-10-19T09:00:00Z");
  assert.equal(toIsoTime("2026-10-19 09:00:00"), null);
  assert.equal(toIsoTime("2026-10-19T09:00:00+08:00"), null);
  assert.equal(toIsoTime("1792400000000"), null);
  assert.equal(toIsoTime("not-a-time"), null);
});

test("NaN、无穷、负数、秒级时间戳与越界年代都为 null", /** 验证异常数字不被误当作合法时间。 */ () => {
  assert.equal(toIsoTime(Number.NaN), null);
  assert.equal(toIsoTime(Number.POSITIVE_INFINITY), null);
  assert.equal(toIsoTime(Number.NEGATIVE_INFINITY), null);
  assert.equal(toIsoTime(-1), null);
  assert.equal(toIsoTime(0), null);
  assert.equal(toIsoTime(1_792_400_000), null);
  assert.equal(toIsoTime(4_102_444_800_000), null);
  assert.equal(toIsoTime(9_999_999_999_999), null);
  assert.equal(toIsoTime(1.5), null);
});

test("缺失与非数字非字符串类型为 null，不产生估算时间", /** 验证 null/undefined/对象等输入不被替代为当前时间。 */ () => {
  assert.equal(toIsoTime(null), null);
  assert.equal(toIsoTime(undefined), null);
  assert.equal(toIsoTime({}), null);
  assert.equal(toIsoTime([]), null);
  assert.equal(toIsoTime(true), null);
});
