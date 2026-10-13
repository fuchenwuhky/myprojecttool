/** better-sqlite3 实际使用的接口子集，声明类型而非实现；原生实现来自精确锁定的第三方包。 */
declare module 'better-sqlite3' {
  interface Statement {
    /** 根据绑定参数返回实际行；不存在行时为 undefined。 */
    get(...values: unknown[]): unknown;
    /** 根据绑定参数返回全部实际行；没有行时为空数组。 */
    all(...values: unknown[]): unknown[];
    /** 执行绑定写入；失败抛出，事务由实际数据库管理。 */
    run(...values: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  }
  export default class Database {
    /** 打开指定数据库文件；错误抛出，不自动删除文件。 */
    constructor(filename: string);
    /** 执行本程序固定 SQL；失败抛出。 */
    exec(sql: string): Database;
    /** 为固定 SQL 创建参数绑定语句。 */
    prepare(sql: string): Statement;
    /** 调用固定 pragma，返回实际查询结果。 */
    pragma(sql: string, options?: { simple: boolean }): unknown;
    /** 包装实际事务；异常会回滚，返回函数调用时才执行。 */
    transaction<T>(action: () => T): () => T;
    /** 用数据库自身的一致快照备份到目标文件；完成或失败都返回承诺。 */
    backup(destination: string): Promise<void>;
    /** 正常关闭本进程连接，不删除数据库文件。 */
    close(): void;
  }
}
