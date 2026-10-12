import { isRecord } from "./protocol.js";
import { fail } from "./result.js";
import { LIST_DEFAULT_LIMIT, LIST_MAX_LIMIT } from "../observation/audit.js";

/** 要求值是布尔值；字符串 "true"、1 等都不接受，避免页面用文本冒充状态。 */
export function requireBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") fail("INVALID_INPUT");
  return value;
}

/** 读取列表条数：缺省 50、上限 100，0 或超限按规模超限拒绝。 */
export function readLimit(value: unknown): number {
  if (value === undefined || value === null) return LIST_DEFAULT_LIMIT;
  const limit = requireCount(value);
  if (limit === 0 || limit > LIST_MAX_LIMIT) fail("LIMIT_EXCEEDED");
  return limit;
}

/** 要求值是长度在 1～maxLength 之间的字符串；空串与错误类型都按非法输入处理。 */
export function requireText(value: unknown, maxLength: number): string {
  if (typeof value !== "string" || value.length === 0) fail("INVALID_INPUT");
  if (value.length > maxLength) fail("LIMIT_EXCEEDED");
  return value;
}

/** 要求值是已登记枚举之一；不接受大小写或空格变体。 */
export function requireEnum<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) fail("INVALID_INPUT");
  return value as T;
}

/** 要求值是非负安全整数；浮点、负数、字符串数字都不接受。 */
export function requireCount(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail("INVALID_INPUT");
  return value as number;
}

/** 可选文本：缺失或 null 返回 null，其余按 requireText 校验。 */
export function optionalText(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null) return null;
  return requireText(value, maxLength);
}

/** 校验 ISO 8601 UTC 时间字符串；不接受本地化文字、空值或只写日期。 */
export function requireTimestamp(value: unknown): string {
  const text = requireText(value, 40);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(text)) fail("INVALID_INPUT");
  return text;
}

/** 可选时间戳：缺失或 null 返回 null，其余按 requireTimestamp 校验。 */
export function optionalTimestamp(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return requireTimestamp(value);
}

/** 要求值是字符串数组；逐项校验长度并拒绝重复项，超过条目上限按规模超限处理。 */
export function requireTextList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) fail("INVALID_INPUT");
  if (value.length > maxItems) fail("LIMIT_EXCEEDED");
  const items = value.map(/** 逐项按同一规则校验，不跳过不合法项。 */ (item) => requireText(item, maxLength));
  if (new Set(items).size !== items.length) fail("INVALID_INPUT");
  return items;
}

/** 要求值是普通记录；用于逐字段读取嵌套输入，不建立任何调用身份。 */
export function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) fail("INVALID_INPUT");
  return value;
}

/** 要求值是对象数组并逐项交给调用方校验；超过条目上限按规模超限处理。 */
export function requireRecordList(value: unknown, maxItems: number): Record<string, unknown>[] {
  if (!Array.isArray(value)) fail("INVALID_INPUT");
  if (value.length > maxItems) fail("LIMIT_EXCEEDED");
  return value.map(/** 逐项要求是普通记录，字段含义由调用方校验。 */ (item) => requireRecord(item));
}
