import type { ServiceDatabase } from "./database.js";
import { schemaVersion } from "./database.js";

/** 无敏感探针统计：真实引擎版本、结构版本与已提交记录，供安装诊断核对。 */
export interface ProbeSummary {
  readonly sqliteVersion: string;
  readonly schemaVersion: number;
  readonly savedProbeCount: number;
  readonly oldestProbeTime: string;
}

/** 在真实事务内追加一条无敏感启动探针；异常整体回滚，不回复写入成功。 */
export function writeStartupProbe(database: ServiceDatabase): void {
  database.transact(/** 只追加一条启动记录，建表已由结构版本完成。 */ () => {
    database.run("INSERT INTO startup_probe (started_at) VALUES (?)", [new Date().toISOString()]);
  });
}

/** 读取实际引擎与已提交探针历史；只有真实查询通过才返回可用数据。 */
export function readProbeSummary(database: ServiceDatabase): ProbeSummary {
  const engine = database.get<{ version: string }>("SELECT sqlite_version() AS version");
  const history = database.get<{ count: number; oldest: string | null }>(
    "SELECT COUNT(*) AS count, MIN(started_at) AS oldest FROM startup_probe");
  if (!engine || !history || typeof engine.version !== "string" || typeof history.count !== "number") {
    throw new Error("DATABASE_RESULT_INVALID");
  }
  return { sqliteVersion: engine.version, schemaVersion: schemaVersion(database),
    savedProbeCount: history.count, oldestProbeTime: history.oldest ?? "" };
}
