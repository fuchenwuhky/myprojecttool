import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareProject } from "../harness.js";
import { openDatabase, schemaVersion } from "../../../packages/service/storage/database.js";
import { dataFilePath } from "../../../packages/service/storage/directory.js";
import type { ProjectSnapshot, Task } from "../../../packages/contracts/project/project.js";

/** 子进程代码：打开真实库、开启写事务并写入一条记录，然后挂起等待被强制结束。 */
const childCode = `
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
const db = new Database(process.env.C01_DB_FILE);
db.pragma("journal_mode = WAL");
db.exec("BEGIN IMMEDIATE");
db.prepare("INSERT INTO audit_record (project_id, entry, action, object_type, object_id, from_revision, to_revision, result, reason, created_at) VALUES (?, '半条写入', 'half.write', 'task', 'half-row', NULL, NULL, 'succeeded', NULL, ?)")
  .run(process.env.C01_PROJECT, new Date().toISOString());
writeFileSync(process.env.C01_MARKER, "ready");
setInterval(() => {}, 1000);
`;

/** 业务进程入口在编译产物中的位置；从测试自身位置推导，不写死绝对路径。 */
const entryPath = new URL("../../../packages/service/runtime/entry.js", import.meta.url).href;

/** 子进程代码：装一个只记录消息的父端口，再加载真实业务进程入口。 */
const entryCode = `
import { writeFileSync } from "node:fs";
process.parentPort = { postMessage: (message) => writeFileSync(process.env.C01_MARKER, JSON.stringify(message)), on: () => {} };
await import(process.env.C01_ENTRY);
`;

/** 启动真实业务进程入口；按真实宿主布局让数据目录落在 argv[2]，助手路径落在 argv[3]。 */
function spawnEntry(dataDirectory: string, marker: string): ChildProcess {
  return spawn(process.execPath, ["--input-type=module", "-e", entryCode, "占位参数", dataDirectory, helperScriptPath()], {
    cwd: process.cwd(), stdio: "ignore", windowsHide: true,
    env: { ...process.env, C01_ENTRY: entryPath, C01_MARKER: marker }
  });
}

/** 等待子进程写出就绪标记；超时即失败，不无限等待。 */
async function waitForFile(path: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path)) return;
    await new Promise(/** 短暂等待后重试，避免空转。 */ (resolve) => setTimeout(resolve, 100));
  }
  throw new Error("CHILD_MARKER_TIMEOUT");
}

/** 结束子进程并等待其真正退出；已退出时不重复等待。 */
async function killChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>(/** 等待子进程真正退出后再继续。 */ (resolve) => {
    child.once("exit", /** 退出事件到达即完成等待。 */ () => resolve());
  });
  child.kill();
  await exited;
}

test("进程被强制结束时已提交数据保留、未提交写入不留下半条", /** 验证强制结束后的持久化边界与重开后可用性。 */ async () => {
  const harness = openHarness();
  let child: ChildProcess | undefined;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const saved = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.read", {}));
    assert.equal(saved.project.id, projectId);
    const versionBefore = schemaVersion(harness.deps.database);
    harness.deps.database.close();
    const marker = join(harness.workspace, "子进程就绪.txt");
    child = spawn(process.execPath, ["--input-type=module", "-e", childCode], {
      cwd: process.cwd(), stdio: "ignore", windowsHide: true,
      env: { ...process.env, C01_DB_FILE: dataFilePath(harness.dataDirectory), C01_PROJECT: projectId,
        C01_MARKER: marker }
    });
    await waitForFile(marker, 30000);
    await killChild(child);
    const reopened = openDatabase(harness.dataDirectory);
    try {
      assert.equal(schemaVersion(reopened), versionBefore);
      const project = expectSuccess<ProjectSnapshot>(call({ ...harness.deps, database: reopened }, "project.read", {}));
      assert.equal(project.project.id, projectId);
      const half = reopened.get<{ count: number }>("SELECT COUNT(*) AS count FROM audit_record WHERE entry = '半条写入'");
      assert.equal(half?.count, 0);
      const healthy = reopened.get<{ count: number }>("SELECT COUNT(*) AS count FROM audit_record");
      assert.equal((healthy?.count ?? 0) > 0, true);
      const written = expectSuccess<Task>(call({ ...harness.deps, database: reopened }, "task.save",
        { projectId, cycleId: saved.cycles[0]?.id ?? "", name: "重开后写入", taskType: "feature",
          scope: "后端验证范围", dependsOnTaskIds: [] }));
      assert.equal(written.name, "重开后写入");
    } finally {
      reopened.close();
    }
  } finally {
    if (child) await killChild(child);
    closeHarness(harness);
  }
});
test("业务进程入口在库不可用时只报稳定故障", /** 验证入口失败只发稳定分类，不回显异常正文也不报告就绪。 */ async () => {
  const harness = openHarness();
  let child: ChildProcess | undefined;
  try {
    // 父目录缺失已不再是失败：prepareDataDirectory 会为 Linux 首启补建父目录。本用例同时校验
    // 「已存在但没有 OWNER.txt 的无归属目录」与「父级被文件占用」两种不可用场景均只报稳定故障。
    const marker1 = join(harness.workspace, "入口消息-不可用.json");
    const unknown = join(harness.workspace, "无归属目录");
    mkdirSync(unknown);
    child = spawnEntry(unknown, marker1);
    await waitForFile(marker1, 60000);
    const message1 = JSON.parse(readFileSync(marker1, "utf8")) as { kind: string; error?: string };
    assert.equal(message1.kind, "unavailable");
    assert.equal(message1.error, "STORAGE_UNAVAILABLE");
    assert.equal(JSON.stringify(message1).includes("DATA_PARENT_UNSAFE"), false);
    await killChild(child);

    const marker2 = join(harness.workspace, "入口消息-父级占用.json");
    const blocker = join(harness.workspace, "占用中的父级");
    writeFileSync(blocker, "不是目录", "utf8");
    child = spawnEntry(join(blocker, "数据"), marker2);
    await waitForFile(marker2, 60000);
    const message2 = JSON.parse(readFileSync(marker2, "utf8")) as { kind: string; error?: string };
    assert.equal(message2.kind, "unavailable");
    assert.equal(message2.error, "STORAGE_UNAVAILABLE");
    assert.equal(JSON.stringify(message2).includes("DATA_PARENT_UNSAFE"), false);
  } finally {
    if (child) await killChild(child);
    closeHarness(harness);
  }
});

test("业务进程入口在库可用时报告就绪与真实端口", /** 验证入口用真实库与真实助手启动后报告实际接收入口端口。 */ async () => {
  const harness = openHarness();
  let child: ChildProcess | undefined;
  try {
    const marker = join(harness.workspace, "入口消息-就绪.json");
    child = spawnEntry(harness.dataDirectory, marker);
    await waitForFile(marker, 60000);
    const message = JSON.parse(readFileSync(marker, "utf8")) as { kind: string; ingressPort?: number };
    assert.equal(message.kind, "ready");
    assert.equal((message.ingressPort ?? 0) > 0, true);
  } finally {
    if (child) await killChild(child);
    closeHarness(harness);
  }
});
