/**
 * @file runs.ts
 * @description 初始化运行账本：每次执行前先落一行 running，逐文件记录创建/跳过/冲突，
 *  失败保留失败路径与稳定编号；查询按项目根取最近一次，不覆盖历史。
 */
import { randomUUID } from "node:crypto";
import type { InitRunSummary, InitWarning } from "../../contracts/project/init.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 运行行；JSON 列在读取时解析，坏数据按空数组处理。 */
interface InitRunRow {
  readonly id: string;
  readonly project_id: string | null;
  readonly root_path: string;
  readonly kind: string;
  readonly name: string;
  readonly params_hash: string;
  readonly preview_hash: string;
  readonly state: "running" | "succeeded" | "failed";
  readonly created_json: string;
  readonly skipped_json: string;
  readonly conflicts_json: string;
  readonly warnings_json: string;
  readonly failure_path: string | null;
  readonly error_code: string | null;
  readonly started_at: string;
  readonly finished_at: string | null;
}

/** 开始一次运行所需字段；调用方先完成预演哈希重核。 */
export interface InitRunStart {
  readonly projectId: string | null;
  readonly rootPath: string;
  readonly kind: string;
  readonly name: string;
  readonly paramsHash: string;
  readonly previewHash: string;
  readonly warnings: readonly InitWarning[];
}

/** 解析 JSON 数组；坏数据返回空数组，不猜测内容。 */
function readList(raw: string): readonly string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(/** 只留文本。 */ (item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** 解析警告数组；坏数据按无警告处理。 */
function readWarnings(raw: string): readonly InitWarning[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(/** 形状不符的项丢弃。 */ (item): item is InitWarning =>
      typeof item === "object" && item !== null && typeof (item as InitWarning).code === "string"
      && typeof (item as InitWarning).detail === "string");
  } catch {
    return [];
  }
}

/** 写入一条 running 记录，先提交，确保失败后仍可查。 */
export function startRun(database: ServiceDatabase, start: InitRunStart, startedAt: string): string {
  const id = randomUUID();
  database.run(`INSERT INTO init_run
    (id, project_id, root_path, kind, name, params_hash, preview_hash, state, warnings_json, started_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)`,
    [id, start.projectId, start.rootPath, start.kind, start.name, start.paramsHash, start.previewHash,
      JSON.stringify(start.warnings), startedAt]);
  return id;
}

/** 逐文件推进时更新三类清单；每次提交让中断后仍能核对已完成部分。 */
export function updateRunProgress(database: ServiceDatabase, runId: string,
  progress: { readonly created: readonly string[]; readonly skipped: readonly string[];
    readonly conflicts: readonly string[] }): void {
  database.run("UPDATE init_run SET created_json = ?, skipped_json = ?, conflicts_json = ? WHERE id = ?",
    [JSON.stringify(progress.created), JSON.stringify(progress.skipped), JSON.stringify(progress.conflicts), runId]);
}

/** 结束运行；失败时记录首个失败路径与稳定编号，不删除已完成清单。 */
export function finishRun(database: ServiceDatabase, runId: string, state: "succeeded" | "failed",
  options: { readonly resultJson?: string; readonly failurePath?: string; readonly errorCode?: string } = {}): void {
  database.run(`UPDATE init_run SET state = ?, finished_at = ?, result_json = ?, failure_path = ?, error_code = ?
    WHERE id = ?`, [state, new Date().toISOString(), options.resultJson ?? null, options.failurePath ?? null,
    options.errorCode ?? null, runId]);
}

/** 运行行转对外摘要；列表 JSON 只保留文本路径。 */
function summaryOf(row: InitRunRow): InitRunSummary {
  return { runId: row.id, kind: row.kind, state: row.state, created: readList(row.created_json),
    skipped: readList(row.skipped_json), conflicts: readList(row.conflicts_json),
    failurePath: row.failure_path, errorCode: row.error_code, startedAt: row.started_at, finishedAt: row.finished_at };
}

/** 最近一次运行；没有记录返回 null，供预演展示上次结果。 */
export function latestRunForRoot(database: ServiceDatabase, rootPath: string): InitRunSummary | null {
  const row = database.get<InitRunRow>("SELECT * FROM init_run WHERE root_path = ? ORDER BY started_at DESC, id DESC LIMIT 1",
    [rootPath]);
  return row === undefined ? null : summaryOf(row);
}

/** 读取指定运行；不存在返回 null。 */
export function readRun(database: ServiceDatabase, runId: string): InitRunSummary | null {
  const row = database.get<InitRunRow>("SELECT * FROM init_run WHERE id = ?", [runId]);
  return row === undefined ? null : summaryOf(row);
}
