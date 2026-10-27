import Database from "better-sqlite3";
import { prepareDataDirectory } from "./directory.js";
import { migrate } from "./migrations/index.js";

/** 服务的数据库访问面：固定 SQL、真实事务与 pragma；页面拿不到任意 SQL 入口。 */
export interface ServiceDatabase {
  /** 执行固定写入语句并返回实际影响行数。 */
  run(sql: string, values?: readonly unknown[]): number;
  /** 读取一行并按调用方声明的行类型返回；不存在时为 undefined。 */
  get<T>(sql: string, values?: readonly unknown[]): T | undefined;
  /** 读取多行并按调用方声明的行类型返回。 */
  all<T>(sql: string, values?: readonly unknown[]): T[];
  /** 读取或设置 pragma；simple 为真时返回单值。 */
  pragma<T>(sql: string, simple: boolean): T;
  /** 在真实事务内执行；异常整体回滚，嵌套调用由数据库自身处理。 */
  transact<T>(action: () => T): T;
  /** 用数据库自身的一致快照把当前库备份到目标文件；不直接复制可能仍有未落盘内容的主文件。 */
  backup(destination: string): Promise<void>;
  /** 正常关闭连接，不删除数据库文件。 */
  close(): void;
}

/** 真实 SQLite 连接；单一写入者，不使用内存库替代落盘结果。 */
class SqliteDatabase implements ServiceDatabase {
  private readonly raw: Database;

  /** 同一条 SQL 只准备一次；避免每次读写都新建原生语句，造成内存堆积与退化解绑。 */
  private readonly statements = new Map<string, ReturnType<Database["prepare"]>>();

  /** 打开已核验的文件句柄；失败向上抛出，不自动删除或重建。 */
  constructor(file: string) {
    this.raw = new Database(file);
  }

  /** 取同一条 SQL 的复用语句；连接关闭时由数据库统一收尾。 */
  private statement(sql: string): ReturnType<Database["prepare"]> {
    const cached = this.statements.get(sql);
    if (cached !== undefined) return cached;
    const prepared = this.raw.prepare(sql);
    this.statements.set(sql, prepared);
    return prepared;
  }

  /** 执行固定写入语句并返回实际影响行数。 */
  run(sql: string, values: readonly unknown[] = []): number {
    return this.statement(sql).run(...values).changes;
  }

  /** 读取一行并按调用方声明的行类型返回。 */
  get<T>(sql: string, values: readonly unknown[] = []): T | undefined {
    return this.statement(sql).get(...values) as T | undefined;
  }

  /** 读取多行并按调用方声明的行类型返回。 */
  all<T>(sql: string, values: readonly unknown[] = []): T[] {
    return this.statement(sql).all(...values) as T[];
  }

  /** 读取或设置 pragma；结构版本与日志模式都经此读取实际值。 */
  pragma<T>(sql: string, simple: boolean): T {
    return this.raw.pragma(sql, { simple }) as T;
  }

  /** 在真实事务内执行；异常整体回滚，不留下半笔关系。 */
  transact<T>(action: () => T): T {
    return this.raw.transaction(action)();
  }

  /** 正常关闭连接，不删除数据库文件。 */
  close(): void {
    this.statements.clear();
    this.raw.close();
  }

  /** 用数据库自身的一致快照备份；目标已存在时由数据库按自身规则处理，不在此覆盖或删除。 */
  backup(destination: string): Promise<void> {
    return this.raw.backup(destination);
  }
}

/** 打开并迁移本应用专用数据库；目录归属或链接不安全时拒绝，失败不删除原库。 */
export function openDatabase(directory: string): ServiceDatabase {
  const database = new SqliteDatabase(prepareDataDirectory(directory));
  try {
    database.pragma("journal_mode = WAL", false);
    database.pragma("synchronous = FULL", false);
    database.pragma("foreign_keys = ON", false);
    migrate(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

/** 读取当前结构版本，供状态与证明登记实际值。 */
export function schemaVersion(database: ServiceDatabase): number {
  return Number(database.pragma<unknown>("user_version", true));
}
