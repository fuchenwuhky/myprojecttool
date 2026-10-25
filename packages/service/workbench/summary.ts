/**
 * @file summary.ts
 * @description 工作台看板聚合：一次查询给出项目、记录、待核对、来源与今日活动，
 *  并附首页、工序树、详情共用的同源状态；数字全部来自库内真实数据，缺项目时由调用方先校验项目存在。
 */
import type { CompletionStatus } from "../../contracts/report/status.js";
import { completionStatus } from "../review/status.js";
import type { ServiceDatabase } from "../storage/database.js";
import { readSyncStatus } from "./sync.js";

/** 看板聚合结果；字段与 DES v1.1 P02 的看板一一对应，status 为同源状态查询结果。 */
export interface WorkbenchSummary {
  readonly projects: number;
  readonly records: number;
  readonly pending: number;
  readonly sourcesEnabled: number;
  readonly todayRecords: number;
  readonly lastRecordAt: string | null;
  readonly status: CompletionStatus;
}

/** 当天零点（本地时区）的 ISO 时间，用于“今天”口径。 */
function startOfToday(now: Date): string {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return start.toISOString();
}

/** 单项目计数；一次查询完成，避免看板 N 次往返。 */
function countOf(database: ServiceDatabase, sql: string, params: readonly unknown[]): number {
  const row = database.get<{ n: number }>(sql, params as unknown[]);
  return row?.n ?? 0;
}

/** 聚合看板数据与同源状态；项目根只用于只读检查仓库同步。 */
export function workbenchSummary(database: ServiceDatabase, projectId: string,
  options: { readonly root: string; readonly now?: Date }): WorkbenchSummary {
  const now = options.now ?? new Date();
  const last = database.get<{ last: string | null }>(
    "SELECT MAX(received_at) AS last FROM observation WHERE project_id = ?", [projectId]);
  return {
    projects: countOf(database, "SELECT COUNT(*) AS n FROM project", []),
    records: countOf(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ?", [projectId]),
    pending: countOf(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ? AND pending_review = 1", [projectId]),
    sourcesEnabled: countOf(database, "SELECT COUNT(*) AS n FROM source WHERE project_id = ? AND enabled = 1", [projectId]),
    todayRecords: countOf(database,
      "SELECT COUNT(*) AS n FROM observation WHERE project_id = ? AND received_at >= ?", [projectId, startOfToday(now)]),
    lastRecordAt: last?.last ?? null,
    status: completionStatus(database, projectId, readSyncStatus(options.root, now))
  };
}
