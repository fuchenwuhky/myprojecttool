import type { ServiceDatabase } from "../database.js";
import { MIGRATIONS } from "./schema.js";

/** 读取当前结构版本；缺失或不是安全整数时按 0 处理，不猜测。 */
export function readVersion(database: ServiceDatabase): number {
  const value = database.pragma<unknown>("user_version", true);
  return Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0;
}

/** 本实现支持的最新结构版本；不认识的更高版本一律拒绝打开。 */
export function latestVersion(): number {
  return MIGRATIONS.reduce(/** 取最大版本号，语句顺序不参与判断。 */ (highest, item) => Math.max(highest, item.version), 0);
}

/** 按顺序应用尚未执行的结构版本；每个版本整体成功或整体回滚，不删除原库。 */
export function migrate(database: ServiceDatabase): number {
  const latest = latestVersion();
  let current = readVersion(database);
  if (current > latest) throw new Error("DATABASE_VERSION_UNSUPPORTED");
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    database.transact(/** 单个版本的结构变化与版本号写入在同一事务内完成。 */ () => {
      for (const statement of migration.statements) database.run(statement);
      database.pragma(`user_version = ${migration.version}`, false);
    });
    current = migration.version;
  }
  return current;
}
