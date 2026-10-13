import { decodeCursor, encodeCursor, type CursorPage } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import type { ServiceDatabase } from "./database.js";

/** 可参与分页的存储行：只需要编号；时间列按查询给定的列名读取。 */
export interface KeyedRow {
  readonly id: string | number;
}

/** 一页读取的查询描述：表名、条件与列名都由调用方以字面量给出，不拼接任何用户输入。 */
export interface PageQuery {
  readonly table: string;
  readonly where: string;
  readonly params: readonly unknown[];
  readonly limit: number;
  readonly cursor: string | null;
  readonly order: "asc" | "desc";
  readonly timeColumn: string;
}

/** 组装分页条件与排序：表名与列名都由调用方以字面量给出，不拼接用户输入。 */
function pageSql(query: PageQuery, keys: readonly string[] | null): string {
  const direction = query.order === "asc" ? ">" : "<";
  const suffix = query.order === "asc" ? "ASC" : "DESC";
  const filter = keys === null ? "" : ` AND (${query.timeColumn}, id) ${direction} (?, ?)`;
  return `SELECT * FROM ${query.table} WHERE ${query.where}${filter} ORDER BY ${query.timeColumn} ${suffix}, id ${suffix} LIMIT ?`;
}

/** 组装分页参数：没有游标时只多取一条，有游标时附加排序键条件。 */
function pageArgs(query: PageQuery, keys: readonly string[] | null): unknown[] {
  return keys === null ? [...query.params, query.limit + 1] : [...query.params, keys[0], keys[1], query.limit + 1];
}

/** 读取一页列表：按时间列与编号排序取 limit+1 条，多出的一条只用于判断是否还有下一页。 */
export function readKeyedPage<T extends KeyedRow>(database: ServiceDatabase, query: PageQuery): CursorPage<T> {
  const keys = query.cursor === null ? null : decodeCursor(query.cursor, 2);
  if (query.cursor !== null && keys === null) fail("INVALID_INPUT");
  const rows = database.all<T>(pageSql(query, keys), pageArgs(query, keys));
  const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
  const time = last === undefined ? null : (last as unknown as Record<string, unknown>)[query.timeColumn];
  return { items: rows.slice(0, query.limit),
    nextCursor: last !== undefined && typeof time === "string" ? encodeCursor([time, String(last.id)]) : null };
}
