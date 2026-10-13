import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { ProjectSnapshot, Task, TaskPage } from "../../../packages/contracts/project/project.js";
import { openDatabase } from "../../../packages/service/storage/database.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareProject, prepareTask } from "../harness.js";

/** 计划三阶段的测试输入；只含项目专用测试文字，不含真实材料。 */
const stages = [
  { name: "读取样例", sourceLocation: "计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
  { name: "检查留存结果", sourceLocation: "计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

test("项目、周期与任务保存后重开可读回完整关系", /** 验证真实数据库保存后从新连接读回项目、周期、任务与依赖。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const second = expectSuccess<Task>(call(harness.deps, "task.save", { projectId, cycleId, name: "任务乙",
      taskType: "research", scope: "调研范围", dependsOnTaskIds: [first] }));
    harness.deps.database.close();
    const reopened = openDatabase(harness.dataDirectory);
    const snapshot = expectSuccess<ProjectSnapshot>(call({ ...harness.deps, database: reopened }, "project.read", {}));
    reopened.close();
    assert.equal(snapshot.project.name, "验证项目");
    assert.equal(snapshot.project.remoteKind, "none");
    assert.equal(snapshot.project.enterpriseState, "not_applicable");
    assert.equal(snapshot.cycles.length, 1);
    assert.equal(snapshot.tasks.length, 2);
    assert.deepEqual(snapshot.tasks.find(/** 定位第二个任务以核对依赖。 */ (task) => task.id === second.id)?.dependsOnTaskIds, [first]);
  } finally {
    closeHarness(harness);
  }
});

test("自依赖与循环依赖被拒绝且不改动已有依赖", /** 验证依赖校验拒绝自身依赖和回环，失败后原依赖保持原样。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const base = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const update = { projectId, cycleId, taskId: base, name: "任务甲", taskType: "feature", scope: "后端验证范围" };
    expectFailure(call(harness.deps, "task.save", { ...update, dependsOnTaskIds: [base] }, { expectedRevision: 1 }), "INVALID_INPUT");
    const dependent = expectSuccess<Task>(call(harness.deps, "task.save", { projectId, cycleId, name: "任务乙",
      taskType: "research", scope: "调研范围", dependsOnTaskIds: [base] })).id;
    expectFailure(call(harness.deps, "task.save", { ...update, dependsOnTaskIds: [dependent] }, { expectedRevision: 1 }), "INVALID_INPUT");
    const tasks = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId })).items;
    assert.equal(tasks.length, 2);
    assert.deepEqual(tasks.find(/** 核对起点任务仍无依赖。 */ (task) => task.id === base)?.dependsOnTaskIds, []);
  } finally {
    closeHarness(harness);
  }
});

test("旧修订不能覆盖新结果", /** 验证项目保存按修订核对，旧修订返回冲突且不覆盖新结果。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const snapshot = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.read", {}));
    const grantId = snapshot.project.directoryGrantId;
    expectFailure(call(harness.deps, "project.save", { name: "旧页面提交", remoteKind: "none", remoteUrl: null,
      directoryGrantId: grantId, cycleLabel: "第一周期" }, { expectedRevision: 0 }), "CONFLICT_VERSION");
    const updated = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.save", { name: "核对后项目", remoteKind: "none",
      remoteUrl: null, directoryGrantId: grantId, cycleLabel: "第一周期" }, { expectedRevision: 1 }));
    assert.equal(updated.project.revision, 2);
    const reread = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.read", {}));
    assert.equal(reread.project.name, "核对后项目");
    assert.equal(reread.project.id, projectId);
  } finally {
    closeHarness(harness);
  }
});

test("计划三阶段、内容哈希与版本冲突", /** 验证计划版本追加、阶段登记、校验值与旧版本冲突拒绝。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const content = "验证用计划核对文本，只含项目专用测试文字。";
    const first = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.1", content, originNote: "本会话手工核对录入", parentRevisionId: null, stages }));
    assert.equal(first.revisionNumber, 1);
    assert.equal(first.stages.length, 3);
    assert.equal(first.contentBytes, Buffer.byteLength(content, "utf8"));
    assert.match(first.contentHash, /^[0-9a-f]{64}$/);
    const reread = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-VERIFY" }));
    assert.equal(reread.contentHash, first.contentHash);
    const second = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.2", content: `${content}补充一段核对说明。`, originNote: "本会话手工核对录入", parentRevisionId: first.id, stages }));
    assert.equal(second.revisionNumber, 2);
    assert.equal(second.parentRevisionId, first.id);
    expectFailure(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY", versionLabel: "v0.3",
      content, originNote: "旧页面提交", parentRevisionId: first.id, stages }), "CONFLICT_VERSION");
    expectFailure(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY", versionLabel: "v0.4",
      content, originNote: "缺少父版本", parentRevisionId: null, stages }), "CONFLICT_VERSION");
    const history = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, revisionId: first.id }));
    assert.equal(history.revisionNumber, 1);
  } finally {
    closeHarness(harness);
  }
});

test("计划原文超过规模上限被拒绝", /** 验证超过 2 MiB 的核对文本按规模超限拒绝，不截断保存。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const oversized = "甲".repeat(700_000);
    expectFailure(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY", versionLabel: "v0.1",
      content: oversized, originNote: "超限样例", parentRevisionId: null, stages }), "LIMIT_EXCEEDED");
    expectFailure(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-VERIFY" }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});
