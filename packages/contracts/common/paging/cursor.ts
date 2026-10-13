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

/** 判断是否还有下一页：多读一条即可判定，不猜测总数。 */
export function hasMore<T>(rows: readonly T[], limit: number): boolean {
  return rows.length > limit;
}
