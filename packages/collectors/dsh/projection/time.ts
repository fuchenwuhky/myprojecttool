/** 事件时间的可接受范围：2000-01-01 至 2100-01-01（epoch 毫秒），用于识别秒/毫秒误换算与垃圾值。 */
const MIN_EPOCH_MS = 946_684_800_000;
const MAX_EPOCH_MS = 4_102_444_800_000;
/** 严格 ISO 8601 UTC 文本：只接受带毫秒或秒、以 Z 结尾的形式。 */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/**
 * 把宿主事件时间规范成 ISO 8601 UTC。
 * 宿主 `SessionEvent.time` 是 epoch 毫秒数字；字符串只在本身已是严格 ISO 时接受。
 * 缺失、非有限数、负值、越界年代、秒级时间戳与无法解析的字符串一律返回 null，
 * 不用当前时间或估算值替代。
 */
export function toIsoTime(value: unknown): string | null {
  if (typeof value === "string") return ISO_UTC.test(value) ? value : null;
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value)) return null;
  if (value < MIN_EPOCH_MS || value >= MAX_EPOCH_MS) return null;
  return new Date(value).toISOString();
}
