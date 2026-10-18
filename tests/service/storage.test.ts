import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { openDatabase, schemaVersion } from "../../packages/service/storage/database.js";
import { prepareDataDirectory } from "../../packages/service/storage/directory.js";
import { latestVersion } from "../../packages/service/storage/migrations/index.js";
import { readProbeSummary, writeStartupProbe } from "../../packages/service/storage/probe.js";

const marker = "MYPROJECTTOOL-C01-S02-ISOLATED-DATA";
const databaseName = "C01 内部验证.sqlite";

/** 建立本次测试专用的隔离父目录；调用方负责清理，不使用用户真实数据目录。 */
function createWorkspace(): string {
  return mkdtempSync(join(tmpdir(), "c01-s03-"));
}

/** 断言真实实现抛出指定稳定错误编号，确认拒绝原因没有被其他故障掩盖。 */
function expectCode(run: () => unknown, code: string): void {
  assert.throws(run, /** 只接受错误消息等于预期稳定编号的结果。 */ (error: unknown) => error instanceof Error && error.message === code);
}

/** 读取固定探针表的行数、结构版本与实际日志模式，用于核对已提交事实。 */
function inspect(file: string): { count: number; version: number; journal: string } {
  const database = new Database(file);
  try {
    const row = database.prepare("SELECT COUNT(*) AS count FROM startup_probe").get() as { count: number };
    return { count: row.count, version: Number(database.pragma("user_version", { simple: true })),
      journal: String(database.pragma("journal_mode", { simple: true })) };
  } finally {
    database.close();
  }
}

test("隔离目录中的真实事务写入可跨连接重开读取", /** 验证实际 SQLite 保存两条已提交探针且最早时间不变。 */ () => {
  const workspace = createWorkspace();
  const directory = join(workspace, "隔离 数据");
  try {
    const first = openDatabase(directory);
    writeStartupProbe(first);
    const afterFirst = readProbeSummary(first);
    first.close();
    const second = openDatabase(directory);
    writeStartupProbe(second);
    const afterSecond = readProbeSummary(second);
    second.close();
    assert.equal(afterFirst.savedProbeCount, 1);
    assert.equal(afterSecond.savedProbeCount, 2);
    assert.equal(afterSecond.oldestProbeTime, afterFirst.oldestProbeTime);
    assert.match(afterSecond.sqliteVersion, /^\d+\.\d+/);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("新库迁移到最新结构版本并使用 WAL", /** 验证结构版本由迁移实际写入，不用内存库替代落盘结果。 */ () => {
  const workspace = createWorkspace();
  const directory = join(workspace, "隔离 数据");
  try {
    const database = openDatabase(directory);
    assert.equal(schemaVersion(database), latestVersion());
    writeStartupProbe(database);
    database.close();
    const facts = inspect(prepareDataDirectory(directory));
    assert.equal(facts.count, 1);
    assert.equal(facts.version, latestVersion());
    assert.equal(facts.journal, "wal");
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("写入失败时整笔事务回滚且不删除原库", /** 验证 NOT NULL 冲突使本次写入失败、没有半笔关系、结构版本不变。 */ () => {
  const workspace = createWorkspace();
  const directory = join(workspace, "隔离 数据");
  try {
    const file = prepareDataDirectory(directory);
    const seed = new Database(file);
    seed.exec("CREATE TABLE startup_probe (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, required TEXT NOT NULL)");
    seed.pragma("user_version = 1");
    seed.close();
    const database = openDatabase(directory);
    assert.throws(/** 真实约束冲突必须让写入失败，不回复成功。 */ () => writeStartupProbe(database));
    database.close();
    const facts = inspect(file);
    assert.equal(facts.count, 0);
    assert.equal(facts.version, latestVersion());
    assert.equal(existsSync(file), true);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("事务异常整体回滚且不改动已提交记录", /** 验证包装后的真实事务在异常时不留下半笔写入。 */ () => {
  const workspace = createWorkspace();
  const directory = join(workspace, "隔离 数据");
  try {
    const database = openDatabase(directory);
    writeStartupProbe(database);
    assert.throws(/** 事务内抛错必须整体回滚。 */ () => database.transact(/** 先写入一条记录再抛错。 */ () => {
      database.run("INSERT INTO startup_probe (started_at) VALUES (?)", ["2099-01-01T00:00:00.000Z"]);
      throw new Error("INTENTIONAL_ROLLBACK");
    }));
    assert.equal(readProbeSummary(database).savedProbeCount, 1);
    database.close();
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("不支持的结构版本明确拒绝且不改动原库", /** 验证更高版本库被拒绝打开，原有记录和版本保持原样。 */ () => {
  const workspace = createWorkspace();
  const directory = join(workspace, "隔离 数据");
  try {
    const file = prepareDataDirectory(directory);
    const seed = new Database(file);
    seed.exec("CREATE TABLE startup_probe (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL)");
    seed.prepare("INSERT INTO startup_probe (started_at) VALUES (?)").run("2000-01-01T00:00:00.000Z");
    seed.pragma(`user_version = ${latestVersion() + 1}`);
    seed.close();
    expectCode(/** 结构版本不认识时必须停止，不能按旧结构继续写入。 */ () => openDatabase(directory), "DATABASE_VERSION_UNSUPPORTED");
    const facts = inspect(file);
    assert.equal(facts.count, 1);
    assert.equal(facts.version, latestVersion() + 1);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("数据目录归属不明或为链接时拒绝使用", /** 验证未知标记、错误标记、链接目录、链接父目录和链接库文件五类拒绝。 */ () => {
  const workspace = createWorkspace();
  try {
    const unknown = join(workspace, "无标记");
    mkdirSync(unknown);
    expectCode(/** 没有本项目标记的目录不能当作自有数据目录。 */ () => prepareDataDirectory(unknown), "DATA_OWNERSHIP_UNKNOWN");
    const wrong = join(workspace, "标记不符");
    mkdirSync(wrong);
    writeFileSync(join(wrong, "OWNER.txt"), "OTHER-PROJECT", { encoding: "utf8" });
    expectCode(/** 标记内容不符时必须拒绝，不能覆盖他人目录。 */ () => prepareDataDirectory(wrong), "DATA_OWNERSHIP_UNKNOWN");
    const real = join(workspace, "真实目录");
    prepareDataDirectory(real);
    symlinkSync(real, join(workspace, "目录链接"), "junction");
    expectCode(/** 目录本身是链接时拒绝解析。 */ () => prepareDataDirectory(join(workspace, "目录链接")), "DATA_DIRECTORY_LINKED");
    const nested = join(real, "嵌套 子目录");
    prepareDataDirectory(nested);
    symlinkSync(real, join(workspace, "父链接"), "junction");
    expectCode(/** 父目录是链接时拒绝，避免跳出范围。 */ () => prepareDataDirectory(join(workspace, "父链接", "嵌套 子目录")), "DATA_PARENT_UNSAFE");
    mkdirSync(join(real, "链接目标"));
    symlinkSync(join(real, "链接目标"), join(real, databaseName), "junction");
    expectCode(/** 库文件是链接时拒绝打开。 */ () => prepareDataDirectory(real), "DATA_FILE_LINKED");
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("新建隔离目录写入的归属标记与实现约定一致", /** 验证新建目录写入的标记内容，避免归属核对形同虚设。 */ () => {
  const workspace = createWorkspace();
  try {
    const directory = join(workspace, "隔离 数据");
    prepareDataDirectory(directory);
    assert.equal(readFileSync(join(directory, "OWNER.txt"), "utf8"), marker);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});
