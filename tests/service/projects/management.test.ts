import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import type { AuditPage } from "../../../packages/contracts/observation/audit.js";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { AssignmentPage, RolePage } from "../../../packages/contracts/identity/identity.js";
import type { TaskPage } from "../../../packages/contracts/project/project.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { call, closeHarness, expectFailure, expectSuccess, helperScriptPath, openHarness, prepareAssignment,
  preparePlan, prepareProject, prepareRole, prepareSource, prepareTask } from "../harness.js";

/** 计划三阶段的测试输入；只含项目专用测试文字。 */
const stages = [
  { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "验证计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
  { name: "检查留存结果", sourceLocation: "验证计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

/** 一条观察提交的占位内容；只含白名单字段，不含任何宿主原始内容。 */
function submission(sourceId: string, sequence: number): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, kind: "tool_activity", eventSequence: sequence,
    occurredAt: "2026-10-13T00:00:00.000Z", summary: `占位观察摘要 ${sequence}`, sessionRef: "会话-占位",
    bindingVersion: null };
}

test("计划原文含疑似凭证被拒绝且不保存", /** 验证疑似秘密命中即拒绝，正常原文仍可保存。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const params = { taskId, documentId: "PLN-C01-VERIFY", versionLabel: "v0.1", originNote: "手工录入",
      parentRevisionId: null, stages };
    expectFailure(call(harness.deps, "plan.saveRevision", { ...params, content: "连接串 postgres://user:pa55w0rd@host/db" }),
      "INVALID_INPUT");
    expectFailure(call(harness.deps, "plan.saveRevision", { ...params, content: "api_key = sk-live-000000000000" }),
      "INVALID_INPUT");
    const privateKeyMarker = ["-----BEGIN", "RSA", "PRIVATE KEY-----"].join(" ");
    expectFailure(call(harness.deps, "plan.saveRevision", { ...params, content: privateKeyMarker }), "INVALID_INPUT");
    const saved = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision",
      { ...params, content: "验证用计划核对文本，只含项目专用文字。" }));
    assert.equal(saved.contentBytes > 0, true);
    const listed = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId, limit: 20 }));
    assert.equal(listed.items.some(/** 被拒绝的两次保存不留更改记录。 */ (item) => item.result === "failed"), false);
  } finally {
    closeHarness(harness);
  }
});

test("列表条数超过上限被拒绝", /** 验证默认 50、上限 100，超限直接拒绝而不是截断。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    expectFailure(call(harness.deps, "task.list", { projectId, limit: 101 }), "LIMIT_EXCEEDED");
    expectFailure(call(harness.deps, "task.list", { projectId, limit: 0 }), "LIMIT_EXCEEDED");
    const listed = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId }));
    assert.equal(listed.items.length, 0);
    assert.equal(listed.nextCursor, null);
  } finally {
    closeHarness(harness);
  }
});

test("更改历史与观察列表按不透明游标翻页且不重复", /** 验证两页拼接无重复、无遗漏，游标格式不符被拒绝。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    prepareTask(harness.deps, projectId, cycleId, "任务甲");
    prepareTask(harness.deps, projectId, cycleId, "任务乙");
    const first = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId, limit: 1 }));
    assert.equal(first.items.length, 1);
    assert.equal(first.nextCursor !== null, true);
    const second = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId, limit: 1, cursor: first.nextCursor }));
    assert.equal(second.items.length, 1);
    assert.notEqual(second.items[0]?.id, first.items[0]?.id);
    expectFailure(call(harness.deps, "audit.list", { projectId, limit: 1, cursor: "不是游标" }), "INVALID_INPUT");
    const sourceId = prepareSource(harness.deps, projectId);
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const identity = readProtectedConfig(helperScriptPath(), roots).sourceIdentity;
    const started = await startIngress(harness.deps.database);
    ingress = started;
    const headers = { "content-type": "application/json", "x-c01-source-identity": identity };
    for (const sequence of [1, 2]) {
      const response = await fetch(`http://127.0.0.1:${started.port}/v1/observation`, { method: "POST", headers,
        body: JSON.stringify(submission(sourceId, sequence)) });
      assert.equal(response.status, 200);
    }
    const observations = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId, limit: 1 }));
    assert.equal(observations.items.length, 1);
    assert.equal(observations.nextCursor !== null, true);
    const rest = expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId, limit: 1, cursor: observations.nextCursor }));
    assert.equal(rest.items.length, 1);
    assert.notEqual(rest.items[0]?.id, observations.items[0]?.id);
    assert.equal(rest.nextCursor, null);
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("计划读取与任务读取在对象不存在时给稳定编号", /** 验证未找到与范围外都按稳定编号返回，不伪装空数据。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const plan = preparePlan(harness.deps, taskId);
    expectFailure(call(harness.deps, "plan.read", { taskId, revisionId: "00000000-0000-4000-8000-000000000000" }), "NOT_FOUND");
    expectFailure(call(harness.deps, "task.list", { projectId: "00000000-0000-4000-8000-000000000000" }), "NOT_FOUND");
    assert.equal(plan.stageIds.length, 3);
  } finally {
    closeHarness(harness);
  }
});

test("任务、角色与任职列表同样按游标翻页", /** 验证三个列表的页形状、游标续读与游标格式拒绝。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    prepareTask(harness.deps, projectId, cycleId, "任务乙");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const tasks = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId, limit: 1 }));
    assert.equal(tasks.items.length, 1);
    assert.equal(tasks.nextCursor !== null, true);
    const moreTasks = expectSuccess<TaskPage>(call(harness.deps, "task.list",
      { projectId, limit: 1, cursor: tasks.nextCursor }));
    assert.equal(moreTasks.items.length, 1);
    assert.notEqual(moreTasks.items[0]?.id, tasks.items[0]?.id);
    const roles = expectSuccess<RolePage>(call(harness.deps, "role.list", { projectId, limit: 1 }));
    assert.equal(roles.items.length, 1);
    assert.equal(roles.nextCursor, null);
    const assignments = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, limit: 1 }));
    assert.equal(assignments.items.length, 1);
    assert.equal(assignments.nextCursor, null);
    expectFailure(call(harness.deps, "assignment.list", { projectId, cursor: "不是游标" }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "role.list", { projectId, limit: 101 }), "LIMIT_EXCEEDED");
  } finally {
    closeHarness(harness);
  }
});