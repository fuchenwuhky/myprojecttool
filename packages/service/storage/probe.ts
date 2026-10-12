import Database from 'better-sqlite3';
import { isRecord } from '../../contracts/common/protocol.js';
import { prepareDataDirectory } from './directory.js';

/** 单一业务进程持有的实际 SQLite 验证库；只保存无敏感探针，不提供任意 SQL 或业务假数据。 */
export class ProbeStore {
  private readonly database: Database;

  /** 打开已核验的隔离目录并实际写入探针；失败保留原库，不删除或重建未知数据。 */
  constructor(directory: string) {
    this.database = new Database(prepareDataDirectory(directory));
    try {
      const version = this.database.pragma('user_version', { simple: true });
      if (version !== 0 && version !== 1) throw new Error('DATABASE_VERSION_UNSUPPORTED');
      this.database.pragma('journal_mode = WAL');
      this.database.pragma('synchronous = FULL');
      this.initialize();
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  /** 在真实事务内保存本次启动探针及结构版本；异常回滚，不回复写入成功。 */
  private initialize(): void {
    const write = this.database.transaction(/** 创建并追加无敏感启动记录，更新结构版本。 */ () => {
      this.database.exec('CREATE TABLE IF NOT EXISTS startup_probe (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL)');
      this.database.prepare('INSERT INTO startup_probe (started_at) VALUES (?)').run(new Date().toISOString());
      this.database.pragma('user_version = 1');
    });
    write();
  }

  /** 读取实际引擎、结构和已提交探针历史；只有真实查询通过才返回可用数据。 */
  read(): { sqliteVersion: string; schemaVersion: number; savedProbeCount: number; oldestProbeTime: string } {
    const engine = this.database.prepare('SELECT sqlite_version() AS version').get();
    const history = this.database.prepare('SELECT COUNT(*) AS count, MIN(started_at) AS oldest FROM startup_probe').get();
    if (!isRecord(engine) || !isRecord(history)) throw new Error('DATABASE_RESULT_INVALID');
    if (typeof engine.version !== 'string' || typeof history.count !== 'number' || typeof history.oldest !== 'string') throw new Error('DATABASE_RESULT_INVALID');
    return { sqliteVersion: engine.version, schemaVersion: 1, savedProbeCount: history.count, oldestProbeTime: history.oldest };
  }

  /** 关闭本连接并完成 SQLite 正常收尾；不删除记录或其他程序文件。 */
  close(): void {
    this.database.close();
  }
}
