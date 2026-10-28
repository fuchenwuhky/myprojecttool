/**
 * 造数的确定性随机源与时间工具：同一 seed 必得同一序列，
 * 复核时可用同一种子重跑生成并逐项比对数量与摘要，不掺入系统时间或网络值。
 */

/** 一天的毫秒数。 */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** 造数区间的起点（UTC 2026-09-29 00:00）与天数；首尾都含，覆盖 2026-09-29～2026-10-29。 */
export const START_MS = Date.parse("2026-09-29T00:00:00.000Z");
export const RANGE_DAYS = 31;

/** 明确留空的“无数据日”（从起点算第几天），用于验证空态与日期不可选。 */
export const EMPTY_DAYS = Object.freeze([6, 13, 20]);

/**
 * 未终态问答的答复期限：设在造数区间结束之后，
 * 使仍未答复的问题不会被服务按期限派生为过期，页面上才会有待处理项。
 */
export const ACTIVE_UNTIL_MS = Date.parse("2026-11-30T00:00:00.000Z");

/** mulberry32：32 位状态的小型确定性伪随机数，返回 [0,1) 浮点。 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return /** 取下一个随机数。 */ function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** 把随机源包装成造数常用取值：int 上界不含，between 含两端，pick 取一项，chance 按概率为真。 */
export function createRandom(seed) {
  const next = mulberry32(seed);
  return {
    next,
    int: /** 取 [0, max) 的整数。 */ (max) => Math.floor(next() * max),
    between: /** 取 [min, max] 的整数。 */ (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: /** 从数组里取一项。 */ (items) => items[Math.floor(next() * items.length)],
    chance: /** 按概率 p 返回真。 */ (p) => next() < p
  };
}

/** 取一个非空日期（跳过无数据日）；供文档与问答铺日，保证空日期在日历上仍为灰。 */
export function pickDay(random) {
  let day = random.int(RANGE_DAYS);
  while (EMPTY_DAYS.includes(day)) day = random.int(RANGE_DAYS);
  return day;
}

/** 第 dayIndex 天的毫秒时间；hour 与 minute 把记录铺到一天之内。 */
export function dayAt(dayIndex, hour = 9, minute = 0) {
  return START_MS + dayIndex * DAY_MS + hour * 3600000 + minute * 60000;
}

/** 区间内的日期文本（YYYY-MM-DD），供目录名与摘要使用。 */
export function dayText(dayIndex) {
  return new Date(dayAt(dayIndex)).toISOString().slice(0, 10);
}

/** 转 ISO 字符串；null 与 undefined 原样返回 null，供“未知时间”字段使用。 */
export function iso(ms) {
  return ms === null || ms === undefined ? null : new Date(ms).toISOString();
}

/** 生成可读的文件名片段：中文标题按序号拼装，长度可控，用于长标题反例。 */
export function titleOf(prefix, index, random, maxParts = 4) {
  const words = ["接入", "核对", "返工", "复核", "排版", "造数", "隔离", "联调", "归档", "统计"];
  const parts = [];
  const count = random.between(1, maxParts);
  for (let step = 0; step < count; step += 1) parts.push(random.pick(words));
  return `${prefix}-${String(index).padStart(4, "0")}-${parts.join("·")}`;
}
