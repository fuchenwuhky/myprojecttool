import { createHash } from "node:crypto";

/** 列表读取默认条数与上限；超过上限直接拒绝，不截断后冒称已返回全部。 */
export const LIST_DEFAULT_LIMIT = 50;
export const LIST_MAX_LIMIT = 100;

/** 一页读取结果：本页条目与下一页游标；没有下一页时游标为 null。 */
export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** 把排序键编成不透明游标；只含排序键本身，不含任何业务内容或秘密。 */
export function encodeCursor(keys: readonly string[]): string {
  return Buffer.from(keys.join("\u0000"), "utf8").toString("base64url");
}

/** 解出游标内的排序键；格式不符或键数不对都返回 null，由调用方按未找到处理。 */
export function decodeCursor(value: unknown, keyCount: number): string[] | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const keys = decoded.split("\u0000");
  if (keys.length !== keyCount) return null;
  return keys.every(/** 每个键都必须是非空文本。 */ (key) => key.length > 0) ? keys : null;
}

/** 游标作用域指纹：项目、筛选与排序共同参与，换条件后旧游标不能继续用。 */
function scopeKey(scope: string): string {
  return createHash("sha256").update(scope, "utf8").digest("hex").slice(0, 16);
}

/** 把作用域与最后一个排序键编成绑定游标；不包含业务正文。 */
export function encodeBoundCursor(scope: string, key: string): string {
  return encodeCursor([scopeKey(scope), key]);
}

/** 解出绑定游标里的排序键；缺失返回 null，格式或作用域不符返回 undefined 由调用方拒绝。 */
export function decodeBoundCursor(value: string | null, scope: string): string | null | undefined {
  if (value === null) return null;
  const keys = decodeCursor(value, 2);
  if (keys === null) return undefined;
  if (keys[0] !== scopeKey(scope)) return undefined;
  return keys[1] ?? undefined;
}

/** 一页的切分条件：条数、上一页游标与作用域；三者必须同源，避免旧游标串用。 */
export interface PageRequest {
  readonly limit: number;
  readonly after: string | null;
  readonly scope: string;
}

/** 按稳定排序键切一页；items 必须已按 keyOf 升序排列，游标绑定同一作用域。 */
export function pageByKey<T>(items: readonly T[], keyOf: (item: T) => string, request: PageRequest): CursorPage<T> {
  const after = request.after;
  const start = after === null ? 0 : items.findIndex(/** 跳过已读过的键。 */ (item) => keyOf(item) > after);
  const from = start < 0 ? items.length : start;
  const page = items.slice(from, from + request.limit);
  const last = page[page.length - 1];
  const more = from + page.length < items.length;
  return { items: page, nextCursor: more && last !== undefined ? encodeBoundCursor(request.scope, keyOf(last)) : null };
}
