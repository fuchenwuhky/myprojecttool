import { test } from "node:test";
import assert from "node:assert/strict";
import type { Assignment, AssignmentPage, AssignmentView, Role, RolePage } from "../../../packages/contracts/identity/identity.js";
import type { AuditPage } from "../../../packages/contracts/observation/audit.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import type { ProjectSnapshot, Task } from "../../../packages/contracts/project/project.js";
import { call, closeHarness, expectSuccess, openHarness, prepareAssignment, preparePlan, prepareProject, prepareTask,
  reopenHarness, type Harness } from "../harness.js";

/** 建立一条在既有任职结束之后开始的新任职，避免区间重叠。 */
function replacementParams(projectId: string, taskId: string, roleId: string, predecessorId: string): Record<string, unknown> {
  return { projectId, taskId, roleId,
    actor: { displayName: "执行者乙", tool: "DeepSeek Harness", model: "deepseekv4.1flash", environment: "Windows 本机" },
    scope: "本任务后端范围", grantedBasis: "DEC-20261012-003 已批准路线",
    startsAt: "2026-10-14T00:00:00.000Z", endsAt: null, predecessorId };
}

test("角色更名、任职变化与计划版本在重开数据库后仍正确", /** 验证重开后编号保持、历史保留且最新状态可读。 */ () => {
  const first = openHarness();
  let harness: Harness = first;
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const role = expectSuccess<Role>(call(harness.deps, "role.save",
      { projectId, name: "后端施工", description: "验证用角色", enabled: true }));
    const renamed = expectSuccess<Role>(call(harness.deps, "role.save",
      { projectId, roleId: role.id, name: "后端施工（改名）", description: "验证用角色", enabled: true },
      { expectedRevision: role.revision }));
    assert.equal(renamed.id, role.id);
    const plan = preparePlan(harness.deps, taskId);
    const stages = [
      { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
      { name: "核对阶段归属", sourceLocation: "验证计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
      { name: "检查留存结果", sourceLocation: "验证计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
    ];
    const second = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId,
      documentId: "PLN-C01-VERIFY", versionLabel: "v0.2", content: "验证用计划核对文本第二版。",
      originNote: "本会话手工核对录入", parentRevisionId: plan.revisionId, stages }));
    const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId: role.id, displayName: "执行者甲" });
    const ended = expectSuccess<Assignment>(call(harness.deps, "assignment.end", { projectId,
      assignmentId: assignment.assignment.id, endedAt: "2026-10-13T00:00:00.000Z", reason: "验证用结束" },
      { expectedRevision: assignment.assignment.revision }));
    assert.equal(ended.endedAt, "2026-10-13T00:00:00.000Z");
    const replacement = expectSuccess<AssignmentView>(call(harness.deps, "assignment.save",
      replacementParams(projectId, taskId, role.id, assignment.assignment.id)));
    harness = reopenHarness(first);
    const roles = expectSuccess<RolePage>(call(harness.deps, "role.list", { projectId }));
    assert.equal(roles.items.length, 1);
    assert.equal(roles.items[0]?.id, role.id);
    assert.equal(roles.items[0]?.name, "后端施工（改名）");
    const assignments = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, taskId }));
    assert.equal(assignments.items.length, 2);
    const endedAfter = assignments.items.find(/** 定位已结束的任职。 */ (item) => item.assignment.id === assignment.assignment.id);
    assert.equal(endedAfter?.assignment.endedAt, "2026-10-13T00:00:00.000Z");
    const replacementAfter = assignments.items.find(/** 定位替换后的任职。 */ (item) => item.assignment.id === replacement.assignment.id);
    assert.equal(replacementAfter?.assignment.endsAt, null);
    assert.equal(replacementAfter?.assignment.predecessorId, assignment.assignment.id);
    assert.equal(replacementAfter?.actor.displayName, "执行者乙");
    const firstVersion = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, revisionId: plan.revisionId }));
    assert.equal(firstVersion.contentHash.length, 64);
    const latest = expectSuccess<PlanRevision>(call(harness.deps, "plan.read", { taskId, documentId: "PLN-C01-VERIFY" }));
    assert.equal(latest.id, second.id);
    const snapshot = expectSuccess<ProjectSnapshot>(call(harness.deps, "project.read", {}));
    assert.equal(snapshot.tasks.length, 1);
    assert.equal(snapshot.tasks[0]?.id, taskId);
    const tasks = expectSuccess<{ items: readonly Task[] }>(call(harness.deps, "task.list", { projectId }));
    assert.equal(tasks.items[0]?.taskType, "feature");
    const audit = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId }));
    assert.equal(audit.items.length > 0, true);
  } finally {
    closeHarness(harness);
  }
});

test("来源启停在重开数据库后仍保持实际状态", /** 验证停用来源重开后仍是停用且历史保留。 */ () => {
  const first = openHarness();
  let harness: Harness = first;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const source = expectSuccess<{ id: string }>(call(harness.deps, "source.register", { projectId,
      toolName: "DeepSeek Harness", toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin",
      allowedRoot: harness.workspace, discoverySeconds: null }));
    expectSuccess(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
      { expectedRevision: 1 }));
    harness = reopenHarness(first);
    const enabled = expectSuccess<{ sources: readonly { id: string; enabled: boolean }[] }>(
      call(harness.deps, "source.read", { projectId, sourceId: source.id }));
    assert.equal(enabled.sources[0]?.enabled, true);
    expectSuccess(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: false },
      { expectedRevision: 2 }));
    harness = reopenHarness(harness);
    const disabled = expectSuccess<{ sources: readonly { id: string; enabled: boolean; connectionState: string }[] }>(
      call(harness.deps, "source.read", { projectId, sourceId: source.id }));
    assert.equal(disabled.sources[0]?.enabled, false);
    assert.equal(disabled.sources[0]?.connectionState, "disabled");
    const audit = expectSuccess<AuditPage>(call(harness.deps, "audit.list", { projectId }));
    assert.equal(audit.items.some(/** 停用仍留下历史记录。 */ (item) => item.action === "source.setEnabled"), true);
  } finally {
    closeHarness(harness);
  }
});
