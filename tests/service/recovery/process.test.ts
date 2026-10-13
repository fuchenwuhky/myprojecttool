import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../harness.js";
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
