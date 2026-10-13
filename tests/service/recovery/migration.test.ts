import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { call, closeHarness, expectSuccess, openHarness, prepareProject, prepareTask } from "../harness.js";
import { openDatabase, schemaVersion } from "../../../packages/service/storage/database.js";
import { dataFilePath } from "../../../packages/service/storage/directory.js";
import type { ProjectSnapshot } from "../../../packages/contracts/project/project.js";

/** 用真实连接把结构版本改回旧值，让后续版本在已有表上重跑并真实失败。 */
function rewindVersion(file: string, version: number): void {
  const raw = new Database(file);
  try {
    raw.pragma(`user_version = ${version}`);
  } finally {
    raw.close();
  }
}

/** 用真实连接读取结构版本与一条记录数；只读，不改动文件。 */
function readFacts(file: string): { version: number; audits: number } {
  const raw = new Database(file);
  try {
    const version = Number(raw.pragma("user_version", { simple: true }));
    const row = raw.prepare("SELECT COUNT(*) AS count FROM audit_record").get() as { count: number };
    return { version, audits: row.count };
  } finally {
    raw.close();
  }
}

test("迁移失败不更新成功版本、不删除原库，且备份可恢复", /** 验证真实迁移失败后的版本、原数据与恢复路径。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const file = dataFilePath(harness.dataDirectory);
    const backupDirectory = join(harness.workspace, "迁移前快照");
    mkdirSync(backupDirectory);
    const backupFile = join(backupDirectory, "snapshot.db");
    const before = schemaVersion(harness.deps.database);
    await harness.deps.database.backup(backupFile);
    harness.deps.database.close();
    const facts = readFacts(file);
    assert.equal(facts.version, before);
    rewindVersion(file, 3);
    assert.throws(/** 在已有表上重跑旧版本必须真实失败。 */ () => openDatabase(harness.dataDirectory));
    const after = readFacts(file);
    assert.equal(after.version, 3);
    assert.equal(after.audits, facts.audits);
    assert.equal(existsSync(file), true);
    const restoredDirectory = join(harness.workspace, "恢复 目录");
    const prepared = openDatabase(restoredDirectory);
    prepared.close();
    copyFileSync(backupFile, dataFilePath(restoredDirectory));
    const restored = openDatabase(restoredDirectory);
    try {
      assert.equal(schemaVersion(restored), before);
      const project = expectSuccess<ProjectSnapshot>(call({ ...harness.deps, database: restored }, "project.read", {}));
      assert.equal(project.project.id, projectId);
      assert.equal(project.tasks[0]?.id, taskId);
    } finally {
      restored.close();
    }
    assert.throws(/** 未修复前保持拒绝打开，不自动删除或重建原库。 */ () => openDatabase(harness.dataDirectory));
  } finally {
    closeHarness(harness);
  }
});

test("不支持的更高结构版本同样拒绝且不删除原库", /** 验证未来版本被拒绝时文件、版本与记录数都不变。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const file = dataFilePath(harness.dataDirectory);
    harness.deps.database.close();
    const facts = readFacts(file);
    rewindVersion(file, facts.version + 40);
    assert.throws(/** 更高版本一律拒绝打开。 */ () => openDatabase(harness.dataDirectory));
    const after = readFacts(file);
    assert.equal(after.version, facts.version + 40);
    assert.equal(after.audits, facts.audits);
    assert.equal(existsSync(file), true);
    assert.equal(projectId.length > 0, true);
  } finally {
    closeHarness(harness);
  }
});
