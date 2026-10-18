import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { protectToFile, hardenDirectory } from "../../../packages/collectors/windows/config-protection.js";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { AssignmentView } from "../../../packages/contracts/identity/identity.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { Task, TaskPage } from "../../../packages/contracts/project/project.js";
import type { Source } from "../../../packages/contracts/identity/source.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { acceptCandidate } from "../../../packages/service/observations/discovery.js";
import { openDatabase, schemaVersion } from "../../../packages/service/storage/database.js";
import { dataFilePath } from "../../../packages/service/storage/directory.js";
import { readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, preparePlan,
  prepareProject, prepareRole, prepareSource, prepareTask, reopenHarness, type Harness } from "../harness.js";

/** 一条观察提交的占位内容；只含白名单字段，不含任何宿主原始内容。 */
function submission(sourceId: string, sequence: number, binding: { runId: string; bindingId: string } | null): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, kind: "tool_activity", eventSequence: sequence,
    occurredAt: "2026-10-13T00:00:00.000Z", summary: "工具活动（类别 read）", sessionRef: "会话-甲", bindingVersion: binding };
}

/** 读取本次运行的观察身份；插件走的就是这条路径。 */
function readIdentity(harness: Harness): string {
  const roots = harness.deps.collector?.roots;
  if (!roots) throw new Error("CONFIG_ROOT_MISSING");
  return readProtectedConfig(helperScriptPath(), roots).sourceIdentity;
}

test("写入失败不回复成功，已确认结果仍可按原请求编号取回", /** 验证连接不可用时不给成功，重开后没有半条记录。 */ () => {
  let harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const requestId = randomUUID();
    const saved = expectSuccess<Task>(call(harness.deps, "task.save", { projectId, cycleId, name: "任务乙",
      taskType: "feature", scope: "后端验证范围", dependsOnTaskIds: [] }, { requestId }));
    const stored = expectSuccess<Task>(call(harness.deps, "operation.getResult", { requestId }));
    assert.equal(stored.id, saved.id);
    harness.deps.database.close();
    const failed = call(harness.deps, "task.save", { projectId, cycleId, name: "任务丙", taskType: "feature",
      scope: "后端验证范围", dependsOnTaskIds: [] });
    assert.equal(failed.ok, false);
    assert.equal(failed.ok ? "" : failed.error, "STORAGE_UNAVAILABLE");
    const known = call(harness.deps, "operation.getResult", { requestId });
    assert.equal(known.ok, false);
    harness = reopenHarness(harness);
    const tasks = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId }));
    assert.equal(tasks.items.length, 2);
    assert.equal(tasks.items.some(/** 失败写入不得留下半条记录。 */ (item) => item.name === "任务丙"), false);
  } finally {
    closeHarness(harness);
  }
});

/** 结束执行者甲的任职并改用执行者乙，再以所见修订重新绑定会话-甲；返回新任职编号与切换后的最新绑定。
 *  传入的 harness 必须是本次用例打开的真实环境，deps 用于走真实派发入口。 */
function switchAssignment(harness: Harness, scope: { projectId: string; taskId: string; roleId: string; sourceId: string;
  planRevisionId: string; stageId: string; firstAssignmentId: string; firstRevision: number; runRevision: number }): {
  assignmentId: string; latestId: string | undefined } {
  const { projectId, taskId, roleId, sourceId, planRevisionId, stageId } = scope;
  expectSuccess(call(harness.deps, "assignment.end", { projectId, assignmentId: scope.firstAssignmentId,
    endedAt: "2026-10-13T00:00:00.000Z", reason: "验证用结束" }, { expectedRevision: scope.firstRevision }));
  const second = expectSuccess<AssignmentView>(call(harness.deps, "assignment.save", { projectId, taskId, roleId,
    actor: { displayName: "执行者乙", tool: "DeepSeek Harness", model: "deepseekv4.1flash", environment: "Windows 本机" },
    scope: "本任务后端范围", grantedBasis: "DEC-20261012-003 已批准路线", startsAt: "2026-10-13T01:00:00.000Z",
    endsAt: null, predecessorId: scope.firstAssignmentId }));
  // 新契约：换任职后的重新绑定同样必须携带所见修订。
  const rebound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId,
    sessionRef: "会话-甲", planRevisionId, stageId, assignmentId: second.assignment.id },
    { expectedRevision: scope.runRevision }));
  const latest = rebound.bindings.find(/** 取切换后的当前绑定。 */ (item) => item.effectiveTo === null);
  return { assignmentId: second.assignment.id, latestId: latest?.id };
}

test("重复事件只保留一项有效观察，迟到事件不改新绑定", /** 验证去重只累加计数，旧绑定版本的事件进入待核对区。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const first = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const plan = preparePlan(harness.deps, taskId);
    const sourceId = prepareSource(harness.deps, projectId, 120);
    // 已确认会话需要先经发现产生候选再人工确认；未确认的绑定是声明式运行，接收端不会归属（G02）。
    const now = new Date();
    acceptCandidate(harness.deps.database, { sourceId, sessionRef: "会话-甲", normalizedCwd: harness.workspace,
      createdAt: now.toISOString(), origin: "created" }, now);
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId,
      sessionRef: "会话-甲", planRevisionId: plan.revisionId, stageId: plan.stageIds[0] ?? "",
      assignmentId: first.assignment.id }));
    assert.equal(bound.run.sessionCheck, "verified");
    const current = bound.bindings.find(/** 取当前生效绑定。 */ (item) => item.effectiveTo === null);
    assert.ok(current);
    ingress = await startIngress(harness.deps.database);
    const headers = { "content-type": "application/json", "x-c01-source-identity": readIdentity(harness) };
    const url = `http://127.0.0.1:${ingress.port}/v1/observation`;
    const binding = { runId: bound.run.id, bindingId: current.id };
    const accepted = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 1, binding)) });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json() as { pendingReview: boolean }).pendingReview, false);
    const repeated = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 1, binding)) });
    assert.equal((await repeated.json() as { duplicate: boolean }).duplicate, true);
    const one = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(one.items.length, 1);
    assert.equal(one.items[0]?.duplicateCount, 1);
    const switched = switchAssignment(harness, { projectId, taskId, roleId, sourceId, planRevisionId: plan.revisionId,
      stageId: plan.stageIds[0] ?? "", firstAssignmentId: first.assignment.id, firstRevision: first.assignment.revision,
      runRevision: bound.run.revision });
    const latestId = switched.latestId;
    assert.notEqual(latestId, current.id);
    const late = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 2, binding)) });
    assert.equal(late.status, 200);
    assert.equal((await late.json() as { pendingReview: boolean }).pendingReview, true);
    const listed = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(listed.items.length, 2);
    const lateRow = listed.items.find(/** 定位迟到事件。 */ (item) => item.eventSequence === 2);
    assert.equal(lateRow?.pendingReview, true);
    assert.equal(lateRow?.bindingId, null);
    assert.equal(lateRow?.taskId, null);
    const afterBind = expectSuccess<RunView>(call(harness.deps, "run.read", { projectId, runId: bound.run.id }));
    const stillCurrent = afterBind.bindings.find(/** 新绑定未被迟到事件改写。 */ (item) => item.effectiveTo === null);
    assert.equal(stillCurrent?.id, latestId);
    assert.equal(stillCurrent?.assignmentId, switched.assignmentId);
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("目录连接逃逸与越界路径都被拒绝", /** 验证父链中的目录连接与越界目标都不被接受。 */ () => {
  const harness = openHarness();
  try {
    const allowedRoot = join(harness.workspace, "验证 目录");
    const outside = join(harness.workspace, "外部 目录");
    mkdirSync(allowedRoot);
    mkdirSync(outside);
    const link = join(allowedRoot, "escape");
    symlinkSync(outside, link, "junction");
    const helper = helperScriptPath();
    assert.equal(hardenDirectory(helper, allowedRoot, link).ok, false);
    const throughLink = protectToFile(helper, allowedRoot, join(link, "配置.dat"), "占位内容");
    assert.equal(throughLink.ok, false);
    const escaped = protectToFile(helper, allowedRoot, join(outside, "配置.dat"), "占位内容");
    assert.equal(escaped.ok, false);
    const wildcard = protectToFile(helper, allowedRoot, join(allowedRoot, "*.dat"), "占位内容");
    assert.equal(wildcard.ok, false);
    const normal = protectToFile(helper, allowedRoot, join(allowedRoot, "配置.dat"), "占位内容");
    assert.equal(normal.ok, true);
    assert.equal(existsSync(join(outside, "配置.dat")), false);
  } finally {
    closeHarness(harness);
  }
});

test("结构版本不支持时拒绝且不改动原库，一致快照可在另一目录恢复", /** 验证迁移失败不更新版本不删原库，备份副本可读且原件未损。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const plan = preparePlan(harness.deps, taskId);
    const before = schemaVersion(harness.deps.database);
    const backupDirectory = join(harness.workspace, "一致快照");
    const restoredDirectory = join(harness.workspace, "恢复 副本");
    mkdirSync(backupDirectory);
    const backupFile = join(backupDirectory, "backup.db");
    await harness.deps.database.backup(backupFile);
    const prepared = openDatabase(restoredDirectory);
    prepared.close();
    copyFileSync(backupFile, dataFilePath(restoredDirectory));
    const restored = openDatabase(restoredDirectory);
    try {
      const tasks = expectSuccess<TaskPage>(call({ ...harness.deps, database: restored }, "task.list", { projectId }));
      assert.equal(tasks.items.length, 1);
      assert.equal(tasks.items[0]?.id, taskId);
      const restoredPlan = expectSuccess<PlanRevision>(call({ ...harness.deps, database: restored }, "plan.read",
        { taskId, revisionId: plan.revisionId }));
      assert.equal(restoredPlan.contentHash.length, 64);
      assert.equal(schemaVersion(restored), before);
    } finally {
      restored.close();
    }
    const futureDirectory = join(harness.workspace, "未来版本");
    const future = openDatabase(futureDirectory);
    future.pragma("user_version = 99", false);
    const futureFile = dataFilePath(futureDirectory);
    assert.equal(existsSync(futureFile), true);
    future.close();
    assert.throws(/** 不支持的结构版本必须拒绝打开。 */ () => openDatabase(futureDirectory));
    const recheck = openDatabase(restoredDirectory);
    try {
      assert.equal(schemaVersion(recheck), before);
    } finally {
      recheck.close();
    }
    assert.equal(existsSync(futureFile), true);
    assert.equal(readFileSync(futureFile).length > 0, true);
    const stillOpen = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId }));
    assert.equal(stillOpen.items.length, 1);
  } finally {
    closeHarness(harness);
  }
});

test("失败返回不泄露输入内容", /** 验证疑似凭证与超限被拒时返回体只含稳定说明，不回显输入。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const stages = [
      { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" }
    ];
    const secretText = "连接串 postgres://user:pa55w0rd@host/db";
    const rejected = call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.1", content: secretText, originNote: "本会话手工核对录入", parentRevisionId: null, stages });
    assert.equal(rejected.ok, false);
    const serialized = JSON.stringify(rejected);
    assert.equal(serialized.includes("pa55w0rd"), false);
    assert.equal(serialized.includes(secretText), false);
    const oversized = call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.1", content: "x".repeat(2 * 1024 * 1024 + 1), originNote: "本会话手工核对录入",
      parentRevisionId: null, stages });
    assert.equal(oversized.ok, false);
    assert.equal(JSON.stringify(oversized).includes("xxxx"), false);
    const unknownSource = call(harness.deps, "source.read", { projectId, sourceId: randomUUID() });
    assert.equal(unknownSource.ok, false);
    assert.equal(JSON.stringify(unknownSource).includes(randomUUID()), false);
    const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
      toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: null }));
    assert.equal(source.connectionState, "unconfigured");
  } finally {
    closeHarness(harness);
  }
});
test("相对数据目录被拒绝", /** 验证数据目录必须是绝对路径，避免在进程工作目录下误建目录。 */ () => {
  assert.throws(/** 相对路径不得当作数据目录。 */ () => openDatabase("--"), /DATA_DIRECTORY_NOT_ABSOLUTE/);
  assert.throws(/** 空字符串同样拒绝。 */ () => openDatabase(""), /DATA_DIRECTORY_NOT_ABSOLUTE/);
});
