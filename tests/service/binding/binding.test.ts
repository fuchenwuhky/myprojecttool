import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Assignment, AssignmentPage, AssignmentView } from "../../../packages/contracts/identity/identity.js";
import type { Source, SourceReadResult } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { Task, TaskPage } from "../../../packages/contracts/project/project.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareAssignment, preparePlan, prepareProject,
  prepareRole, prepareSource, prepareTask } from "../harness.js";

/** 计划三阶段的测试输入；只含项目专用测试文字。 */
const stages = [
  { name: "读取样例", sourceLocation: "计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
  { name: "检查留存结果", sourceLocation: "计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

/** 建立一套可绑定的最小对象，返回绑定所需编号；全部经真实入口创建。 */
function prepareBinding(deps: Parameters<typeof prepareProject>[0], workspace: string) {
  const { projectId, cycleId } = prepareProject(deps, workspace);
  const taskId = prepareTask(deps, projectId, cycleId, "任务甲");
  const roleId = prepareRole(deps, projectId, "后端施工");
  const assignment = prepareAssignment(deps, projectId, { taskId, roleId, displayName: "执行者甲" });
  const plan = preparePlan(deps, taskId);
  const sourceId = prepareSource(deps, projectId);
  return { projectId, taskId, roleId, assignmentId: assignment.assignment.id, plan, sourceId };
}

test("来源登记为未配置、启用后仍是待验证", /** 验证注册不等于接通，能力项保持待验证或未知。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const registered = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
      toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: null }));
    assert.equal(registered.connectionState, "unconfigured");
    assert.equal(registered.enabled, false);
    assert.equal(registered.capabilities.eventIdentity, "unverified");
    assert.equal(registered.capabilities.backfill, "unknown");
    assert.equal(registered.lastVerifiedAt, null);
    const enabled = expectSuccess<Source>(call(harness.deps, "source.setEnabled",
      { projectId, sourceId: registered.id, enabled: true }, { expectedRevision: 1 }));
    assert.equal(enabled.connectionState, "unverified");
    assert.equal(enabled.enabled, true);
    const listed = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId }));
    assert.equal(listed.sources.length, 1);
    assert.equal(listed.sources[0]?.connectionState, "unverified");
    assert.equal(listed.discovery.windowExpiresAt, null);
    assert.equal(listed.discovery.candidates.length, 0);
  } finally {
    closeHarness(harness);
  }
});

test("缺少任务、任职、计划版本或阶段时绑定失败", /** 验证绑定逐项核验来源、任务、计划版本、阶段与有效任职。 */ () => {
  const harness = openHarness();
  try {
    const prepared = prepareBinding(harness.deps, harness.workspace);
    const stage = prepared.plan.stageIds[0] ?? "";
    const base = { projectId: prepared.projectId, taskId: prepared.taskId, sourceId: prepared.sourceId,
      sessionRef: "会话-验证-001", planRevisionId: prepared.plan.revisionId, assignmentId: prepared.assignmentId };
    expectFailure(call(harness.deps, "run.bind", { ...base, stageId: "不存在的阶段" }), "NOT_FOUND");
    expectFailure(call(harness.deps, "run.bind", { ...base, taskId: "不存在的任务", stageId: stage }), "NOT_FOUND");
    expectFailure(call(harness.deps, "run.bind", { ...base, planRevisionId: "不存在的版本", stageId: stage }), "NOT_FOUND");
    expectFailure(call(harness.deps, "run.bind", { ...base, assignmentId: "不存在的任职", stageId: stage }), "NOT_FOUND");
    expectFailure(call(harness.deps, "run.bind", { ...base, sessionRef: "", stageId: stage }), "INVALID_INPUT");
    expectSuccess<Assignment>(call(harness.deps, "assignment.end", { projectId: prepared.projectId,
      assignmentId: prepared.assignmentId, endedAt: "2001-01-01T00:00:00.000Z", reason: "验证过期绑定" }, { expectedRevision: 1 }));
    expectFailure(call(harness.deps, "run.bind", { ...base, stageId: stage }), "STALE_BINDING");
  } finally {
    closeHarness(harness);
  }
});

test("绑定产生运行与区间，重复绑定只关闭旧区间并追加新区间", /** 验证不可回写的绑定区间与人工绑定性质。 */ () => {
  const harness = openHarness();
  try {
    const prepared = prepareBinding(harness.deps, harness.workspace);
    const base = { projectId: prepared.projectId, taskId: prepared.taskId, sourceId: prepared.sourceId,
      sessionRef: "会话-验证-001", planRevisionId: prepared.plan.revisionId, assignmentId: prepared.assignmentId };
    const first = expectSuccess<RunView>(call(harness.deps, "run.bind", { ...base, stageId: prepared.plan.stageIds[0] ?? "" }));
    assert.equal(first.run.sessionCheck, "declared");
    assert.equal(first.bindings.length, 1);
    assert.equal(first.bindings[0]?.origin, "manual");
    assert.equal(first.bindings[0]?.stageId, prepared.plan.stageIds[0]);
    assert.equal(first.bindings[0]?.effectiveTo, null);
    // 新契约：切换必须携带所见修订；旧修订必须被拒绝，且修订要原子递增。
    expectFailure(call(harness.deps, "run.bind", { ...base, stageId: prepared.plan.stageIds[1] ?? "" }, { expectedRevision: first.run.revision + 5 }), "CONFLICT_VERSION");
    const second = expectSuccess<RunView>(call(harness.deps, "run.bind", { ...base, stageId: prepared.plan.stageIds[1] ?? "" }, { expectedRevision: first.run.revision }));
    assert.equal(second.run.id, first.run.id);
    assert.equal(second.bindings.length, 2);
    assert.notEqual(second.bindings[0]?.effectiveTo, null);
    assert.equal(second.bindings[1]?.stageId, prepared.plan.stageIds[1]);
    assert.equal(second.bindings[1]?.effectiveTo, null);
    const repeat = expectSuccess<RunView>(call(harness.deps, "run.bind", { ...base, stageId: prepared.plan.stageIds[1] ?? "" }, { expectedRevision: second.run.revision }));
    assert.equal(repeat.bindings.length, 2);
    const read = expectSuccess<RunView>(call(harness.deps, "run.read", { projectId: prepared.projectId, runId: first.run.id }));
    assert.equal(read.bindings.length, 2);
    expectFailure(call(harness.deps, "run.read", { projectId: "其他项目", runId: first.run.id }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});

test("来源停用后绑定失败且历史保留", /** 验证停用撤销采集身份，不删除既有运行与绑定。 */ () => {
  const harness = openHarness();
  try {
    const prepared = prepareBinding(harness.deps, harness.workspace);
    const base = { projectId: prepared.projectId, taskId: prepared.taskId, sourceId: prepared.sourceId,
      sessionRef: "会话-验证-001", planRevisionId: prepared.plan.revisionId, assignmentId: prepared.assignmentId };
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { ...base, stageId: prepared.plan.stageIds[0] ?? "" }));
    const disabled = expectSuccess<Source>(call(harness.deps, "source.setEnabled",
      { projectId: prepared.projectId, sourceId: prepared.sourceId, enabled: false }, { expectedRevision: 2 }));
    assert.equal(disabled.connectionState, "disabled");
    expectFailure(call(harness.deps, "run.bind", { ...base, sessionRef: "会话-验证-002", stageId: prepared.plan.stageIds[0] ?? "" }),
      "SOURCE_UNAVAILABLE");
    const read = expectSuccess<RunView>(call(harness.deps, "run.read", { projectId: prepared.projectId, runId: bound.run.id }));
    assert.equal(read.bindings.length, 1);
  } finally {
    closeHarness(harness);
  }
});

test("同请求编号重复发送不新建对象，不同内容被拒绝", /** 验证请求去重、内容冲突与旧成功结果查询不重新执行写入。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const requestId = randomUUID();
    const params = { projectId, cycleId, name: "任务甲", taskType: "feature", scope: "后端验证范围", dependsOnTaskIds: [] };
    const first = expectSuccess<Task>(call(harness.deps, "task.save", params, { requestId }));
    const replay = expectSuccess<Task>(call(harness.deps, "task.save", params, { requestId }));
    assert.equal(replay.id, first.id);
    assert.equal(expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId })).items.length, 1);
    expectFailure(call(harness.deps, "task.save", { ...params, name: "另一个任务" }, { requestId }), "CONFLICT_REQUEST");
    const stored = expectSuccess<Task>(call(harness.deps, "operation.getResult", { requestId }));
    assert.equal(stored.id, first.id);
    assert.equal(expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId })).items.length, 1);
    expectFailure(call(harness.deps, "operation.getResult", { requestId: randomUUID() }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});

test("失败操作保存稳定编号且未写入任何对象", /** 验证失败结果可查询、查询不重新执行，未找到不等于未执行。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const requestId = randomUUID();
    expectFailure(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY", versionLabel: "v0.1",
      content: "甲".repeat(700_000), originNote: "超限样例", parentRevisionId: null, stages }, { requestId }), "LIMIT_EXCEEDED");
    expectFailure(call(harness.deps, "operation.getResult", { requestId }), "LIMIT_EXCEEDED");
    expectFailure(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-VERIFY" }), "NOT_FOUND");
    const audited = expectSuccess<{ items: readonly { action: string }[] }>(call(harness.deps, "audit.list", { projectId }));
    assert.equal(audited.items.some(/** 失败写入不应留下成功记录。 */ (item) => item.action === "plan.saveRevision"), false);
  } finally {
    closeHarness(harness);
  }
});

test("计划版本与阶段读取按编号与最新版本区分", /** 验证按编号读取历史版本与按文档读取最新版本互不混淆。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const first = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.1", content: "第一版核对文本。", originNote: "手工录入", parentRevisionId: null, stages }));
    const second = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C01-VERIFY",
      versionLabel: "v0.2", content: "第二版核对文本。", originNote: "手工录入", parentRevisionId: first.id, stages }));
    const latest = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-VERIFY" }));
    assert.equal(latest.id, second.id);
    assert.equal(latest.revisionNumber, 2);
    const history = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, revisionId: first.id }));
    assert.equal(history.id, first.id);
    assert.equal(history.revisionNumber, 1);
    expectFailure(call(harness.deps, "plan.read", { taskId: "其他任务", revisionId: first.id }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});

test("同一来源同一会话跨任务复用被拒绝，且不留下矛盾归属", /** 验证 F03：同会话换任务必须 SCOPE_DENIED，运行仍归属原任务。 */ () => {
  const harness = openHarness();
  try {
    const prepared = prepareBinding(harness.deps, harness.workspace);
    const base = { projectId: prepared.projectId, taskId: prepared.taskId, sourceId: prepared.sourceId,
      sessionRef: "会话-跨任务", planRevisionId: prepared.plan.revisionId, stageId: prepared.plan.stageIds[0] ?? "",
      assignmentId: prepared.assignmentId };
    const first = expectSuccess<RunView>(call(harness.deps, "run.bind", base));
    const cycleId = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId: prepared.projectId }))
      .items[0]?.cycleId ?? "";
    const otherTaskId = prepareTask(harness.deps, prepared.projectId, cycleId, "任务乙");
    const otherPlan = preparePlan(harness.deps, otherTaskId);
    const otherAssignment = prepareAssignment(harness.deps, prepared.projectId,
      { taskId: otherTaskId, roleId: prepared.roleId, displayName: "执行者乙" });
    expectFailure(call(harness.deps, "run.bind", { ...base, taskId: otherTaskId, planRevisionId: otherPlan.revisionId,
      stageId: otherPlan.stageIds[0] ?? "", assignmentId: otherAssignment.assignment.id },
    { expectedRevision: first.run.revision }), "SCOPE_DENIED");
    const read = expectSuccess<RunView>(call(harness.deps, "run.read", { projectId: prepared.projectId, runId: first.run.id }));
    assert.equal(read.run.taskId, prepared.taskId);
    assert.equal(read.bindings.length, 1);
  } finally {
    closeHarness(harness);
  }
});

test("提前结束限期任职后计划到期与实际结束分别保留", /** 验证 F08：list 读取时 endsAt 保持计划值、endedAt 为实际结束、原因写入。 */ () => {
  const harness = openHarness();
  try {
    const prepared = prepareBinding(harness.deps, harness.workspace);
    expectSuccess<AssignmentView>(call(harness.deps, "assignment.end", { projectId: prepared.projectId,
      assignmentId: prepared.assignmentId, endedAt: "2026-10-13T00:00:00.000Z", reason: "换人" },
    { expectedRevision: 1 }));
    const fixed = expectSuccess<AssignmentView>(call(harness.deps, "assignment.save", {
      projectId: prepared.projectId, taskId: prepared.taskId, roleId: prepared.roleId,
      actor: { displayName: "执行者丙", tool: "DeepSeek Harness", model: "deepseekv4.1flash", environment: "Windows 本机" },
      scope: "本任务后端范围", grantedBasis: "DEC-20261012-003 已批准路线",
      startsAt: "2098-01-01T00:00:00.000Z", endsAt: "2099-01-01T00:00:00.000Z", predecessorId: prepared.assignmentId }));
    expectSuccess<AssignmentView>(call(harness.deps, "assignment.end", { projectId: prepared.projectId,
      assignmentId: fixed.assignment.id, endedAt: "2098-06-01T00:00:00.000Z", reason: "提前换人" },
    { expectedRevision: fixed.assignment.revision }));
    const listed = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list",
      { projectId: prepared.projectId, taskId: prepared.taskId })).items;
    const target = listed.find(/** 定位被提前结束的限期任职。 */ (item) => item.assignment.id === fixed.assignment.id);
    assert.equal(target?.assignment.endsAt, "2099-01-01T00:00:00.000Z");
    assert.equal(target?.assignment.endedAt, "2098-06-01T00:00:00.000Z");
    assert.equal(target?.assignment.endReason, "提前换人");
  } finally {
    closeHarness(harness);
  }
});