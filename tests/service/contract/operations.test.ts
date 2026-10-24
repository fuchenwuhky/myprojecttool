import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { SystemStatus } from "../../../packages/contracts/common/status.js";
import type { Assignment, AssignmentPage, AssignmentView, Role, RolePage } from "../../../packages/contracts/identity/identity.js";
import type { Source, SourceReadResult } from "../../../packages/contracts/identity/source.js";
import type { AuditPage } from "../../../packages/contracts/observation/audit.js";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { ProjectSnapshot, Task, TaskPage } from "../../../packages/contracts/project/project.js";
import { DIAGNOSTIC_CAPABILITIES } from "../../../packages/contracts/identity/capabilities.js";
import { dispatch } from "../../../packages/service/runtime/dispatch.js";
import { call, closeHarness, context, envelope, expectFailure, expectSuccess, openHarness, prepareAssignment,
  preparePlan, prepareProject, prepareRole, prepareSource, prepareTask, type Harness } from "../harness.js";

/** 一次项目保存的合法输入；远程仓库按不适用登记，目录授权来自受信入口。 */
function projectParams(grantId: string, name: string): Record<string, unknown> {
  return { name, remoteKind: "none", remoteUrl: null, directoryGrantId: grantId, cycleLabel: "第一周期" };
}

/** 通过真实入口取得目录授权编号；与安装验证使用同一条受信入口。 */
function grantId(harness: Harness): string {
  const chosen = dispatch(harness.deps, envelope("system.chooseProjectDirectory", { purpose: "project-directory" }),
    { entry: "diagnostic-window", nativeDirectoryChoice: harness.workspace, capabilities: DIAGNOSTIC_CAPABILITIES });
  return expectSuccess<{ grant: { id: string } }>(chosen).grant.id;
}

test("系统与结果查询操作都有正例与失败例", /** 验证状态读取、目录取消、结果查询与同编号不同内容拒绝。 */ () => {
  const harness = openHarness();
  try {
    const status = expectSuccess<SystemStatus>(call(harness.deps, "system.getStatus", {}));
    assert.equal(status.schemaVersion >= 1, true);
    assert.equal(call(harness.deps, "system.chooseProjectDirectory", {}).ok, true);
    const cancelled = dispatch(harness.deps, envelope("system.chooseProjectDirectory", { purpose: "project-directory" }), context);
    assert.equal(cancelled.ok, true);
    const grant = grantId(harness);
    const requestId = randomUUID();
    const first = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.save", projectParams(grant, "验证项目"), { requestId }));
    const repeated = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.save", projectParams(grant, "验证项目"), { requestId }));
    assert.equal(repeated.project.id, first.project.id);
    expectFailure(call(harness.deps, "project.save", projectParams(grant, "另一内容"), { requestId }), "CONFLICT_REQUEST");
    const stored = expectSuccess<ProjectSnapshot>(call(harness.deps, "operation.getResult", { requestId }));
    assert.equal(stored.project.id, first.project.id);
    expectFailure(call(harness.deps, "operation.getResult", { requestId: randomUUID() }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});

test("项目与任务操作都有正例与失败例", /** 验证保存、读取、列表、版本冲突与非法任务类型拒绝。 */ () => {
  const harness = openHarness();
  const empty = openHarness();
  try {
    expectFailure(call(empty.deps, "project.read", {}), "NOT_FOUND");
    expectFailure(call(empty.deps, "task.list", { projectId: randomUUID() }), "NOT_FOUND");
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const read = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.read", {}));
    assert.equal(read.project.id, projectId);
    const first = expectSuccess<Task>(call(harness.deps, "task.save", { projectId, cycleId, name: "任务甲",
      taskType: "feature", scope: "后端验证范围", dependsOnTaskIds: [] }));
    const second = expectSuccess<Task>(call(harness.deps, "task.save", { projectId, cycleId, name: "任务乙",
      taskType: "review", scope: "后端验证范围", dependsOnTaskIds: [first.id] }));
    assert.equal(second.dependsOnTaskIds[0], first.id);
    const listed = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId }));
    assert.equal(listed.items.length, 2);
    expectFailure(call(harness.deps, "task.save", { projectId, cycleId, name: "任务丙", taskType: "feature",
      scope: "后端验证范围", dependsOnTaskIds: [] }, { expectedRevision: 1, requestId: randomUUID() }), "CONFLICT_VERSION");
    expectFailure(call(harness.deps, "task.save", { projectId, cycleId, name: "任务丁", taskType: "不存在的类型",
      scope: "后端验证范围", dependsOnTaskIds: [] }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "task.list", { projectId, limit: 101 }), "LIMIT_EXCEEDED");
  } finally {
    closeHarness(harness);
    closeHarness(empty);
  }
});

test("计划操作都有正例与失败例", /** 验证追加版本、读取、超限、疑似凭证与缺阶段拒绝。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const plan = preparePlan(harness.deps, taskId);
    const stages = [
      { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
      { name: "核对阶段归属", sourceLocation: "验证计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
      { name: "检查留存结果", sourceLocation: "验证计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
    ];
    const base = { taskId, documentId: "PLN-C01-VERIFY", originNote: "本会话手工核对录入", stages };
    const second = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { ...base, versionLabel: "v0.2",
      content: "验证用计划核对文本第二版。", parentRevisionId: plan.revisionId }));
    assert.equal(second.parentRevisionId, plan.revisionId);
    const read = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, revisionId: plan.revisionId }));
    assert.equal(read.contentBytes > 0, true);
    expectFailure(call(harness.deps, "plan.saveRevision", { ...base, versionLabel: "v0.3",
      content: "x".repeat(2 * 1024 * 1024 + 1), parentRevisionId: null }), "LIMIT_EXCEEDED");
    expectFailure(call(harness.deps, "plan.saveRevision", { ...base, versionLabel: "v0.3",
      content: "连接串 postgres://user:pa55w0rd@host/db", parentRevisionId: null }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "plan.saveRevision", { ...base, versionLabel: "v0.3", content: "占位",
      parentRevisionId: null, stages: [] }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-NONE" }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});

test("身份操作都有正例与失败例", /** 验证角色保存与更名、任职建立与结束、重叠与冲突拒绝。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const role = expectSuccess<Role>(call(harness.deps, "role.save",
      { projectId, name: "后端施工", description: "验证用角色", enabled: true }));
    const renamed = expectSuccess<Role>(call(harness.deps, "role.save",
      { projectId, roleId: role.id, name: "后端施工（改名）", description: "验证用角色", enabled: true },
      { expectedRevision: role.revision }));
    assert.equal(renamed.id, role.id);
    const roles = expectSuccess<RolePage>(call(harness.deps, "role.list", { projectId }));
    assert.equal(roles.items.length, 1);
    expectFailure(call(harness.deps, "role.save", { projectId, roleId: role.id, name: "再次改名", description: "验证用角色",
      enabled: true }, { expectedRevision: role.revision }), "CONFLICT_VERSION");
    expectFailure(call(harness.deps, "role.list", { projectId: randomUUID() }), "NOT_FOUND");
    const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId: role.id, displayName: "执行者甲" });
    expectFailure(call(harness.deps, "assignment.save", { projectId, taskId, roleId: role.id,
      actor: { displayName: "执行者乙", tool: "DeepSeek Harness", model: "deepseekv4.1flash", environment: "Windows 本机" },
      scope: "本任务后端范围", grantedBasis: "DEC-20261012-003 已批准路线", startsAt: "2000-01-01T00:00:00.000Z",
      endsAt: null, predecessorId: null }), "SCOPE_DENIED");
    const endParams = { projectId, assignmentId: assignment.assignment.id,
      endedAt: "2026-10-13T00:00:00.000Z", reason: "验证用结束" };
    const ended = expectSuccess<Assignment>(call(harness.deps, "assignment.end", endParams,
      { expectedRevision: assignment.assignment.revision }));
    assert.equal(ended.endedAt !== null, true);
    assert.equal(call(harness.deps, "assignment.end", endParams, { expectedRevision: ended.revision }).ok, false);
    const assignments = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, taskId }));
    assert.equal(assignments.items.length, 1);
    expectFailure(call(harness.deps, "assignment.list", { projectId, cursor: "不是游标" }), "INVALID_INPUT");
  } finally {
    closeHarness(harness);
  }
});

test("来源、运行与观察操作都有正例与失败例", /** 验证来源登记与启停、绑定、读取、观察与更改历史。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const plan = preparePlan(harness.deps, taskId);
    const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
      toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: null }));
    assert.equal(source.connectionState, "unconfigured");
    expectFailure(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness", toolVersion: "0.2.0-rc.2",
      entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: 121 }), "LIMIT_EXCEEDED");
    const enabled = expectSuccess<Source>(call(harness.deps, "source.setEnabled",
      { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
    assert.equal(enabled.enabled, true);
    expectFailure(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: false },
      { expectedRevision: 1 }), "CONFLICT_VERSION");
    const readSources = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: source.id }));
    assert.equal(readSources.sources.length, 1);
    expectFailure(call(harness.deps, "source.read", { projectId, sourceId: randomUUID() }), "NOT_FOUND");
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId: source.id,
      sessionRef: "会话-甲", planRevisionId: plan.revisionId, stageId: plan.stageIds[0] ?? "",
      assignmentId: assignment.assignment.id }));
    assert.equal(bound.run.sessionCheck, "declared");
    expectFailure(call(harness.deps, "run.bind", { projectId, taskId, sourceId: source.id, sessionRef: "会话-乙",
      planRevisionId: plan.revisionId, stageId: randomUUID(), assignmentId: assignment.assignment.id }), "NOT_FOUND");
    const readRun = expectSuccess<RunView>(call(harness.deps, "run.read", { projectId, runId: bound.run.id }));
    assert.equal(readRun.run.id, bound.run.id);
    expectFailure(call(harness.deps, "run.read", { projectId, runId: randomUUID() }), "NOT_FOUND");
    const observations = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(observations.items.length, 0);
    assert.equal(expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId, runId: randomUUID() })).items.length, 0);
    const audit = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId }));
    assert.equal(audit.items.length > 0, true);
    expectFailure(call(harness.deps, "audit.list", { projectId, limit: 101 }), "LIMIT_EXCEEDED");
  } finally {
    closeHarness(harness);
  }
});

test("未登记的桥方法与旧协议版本都被拒绝", /** 验证白名单之外的入口与协议版本不一致都返回稳定编号。 */ () => {
  const harness = openHarness();
  try {
    const unknown = dispatch(harness.deps, { ...envelope("system.getStatus", {}), method: "task.delete" as never }, context);
    assert.equal(unknown.ok, false);
    assert.equal(unknown.ok ? "" : unknown.error, "UNSUPPORTED_VERSION");
    expectFailure(call(harness.deps, "project.save", {}), "INVALID_INPUT");
    const oldProtocol = dispatch(harness.deps, { ...envelope("system.getStatus", {}), protocolVersion: "C00/1" as never }, context);
    assert.equal(oldProtocol.ok, false);
    assert.equal(oldProtocol.ok ? "" : oldProtocol.error, "UNSUPPORTED_VERSION");
  } finally {
    closeHarness(harness);
  }
});
