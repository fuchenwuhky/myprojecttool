import { test } from "node:test";
import assert from "node:assert/strict";
import type { Assignment, AssignmentPage, AssignmentView, Role, RolePage } from "../../../packages/contracts/identity/identity.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareAssignment, prepareProject, prepareRole,
  prepareTask } from "../harness.js";

/** 第二位执行者的登记资料；工具与模型只是登记信息，不代表已接通。 */
const successor = { displayName: "执行者乙", tool: "反重力", model: "Gemini3.8flash", environment: "Windows 本机" };

test("角色、执行者与任职登记后可读回", /** 验证角色、执行者与任职的真实保存、稳定编号与读回关系。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const view = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    assert.equal(view.role.name, "后端施工");
    assert.equal(view.role.enabled, true);
    assert.equal(view.actor.displayName, "执行者甲");
    assert.equal(view.actor.tool, "DeepSeek Harness");
    assert.equal(view.assignment.endsAt, null);
    assert.equal(view.assignment.predecessorId, null);
    const listed = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, taskId })).items;
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.assignment.id, view.assignment.id);
    assert.equal(listed[0]?.actor.id, view.actor.id);
    const roles = expectSuccess<RolePage>(call(harness.deps, "role.list", { projectId })).items;
    assert.equal(roles.length, 1);
    assert.equal(roles[0]?.id, roleId);
  } finally {
    closeHarness(harness);
  }
});

test("停用角色不能建立新任职且不影响现有任职", /** 验证停用只禁止新任职，不结束已有任职也不改写历史。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const existing = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const disabled = expectSuccess<Role>(call(harness.deps, "role.save", { projectId, roleId, name: "后端施工",
      description: "验证用角色", enabled: false }, { expectedRevision: 1 }));
    assert.equal(disabled.enabled, false);
    expectFailure(call(harness.deps, "assignment.save", { projectId, taskId, roleId, actor: successor,
      scope: "本任务后端范围", grantedBasis: "DEC-20261012-003", startsAt: "2001-01-01T00:00:00.000Z",
      endsAt: null, predecessorId: null }), "PERMISSION_DENIED");
    const listed = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, taskId })).items;
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.assignment.id, existing.assignment.id);
    assert.equal(listed[0]?.assignment.endsAt, null);
  } finally {
    closeHarness(harness);
  }
});

test("重叠任职被拒绝，结束后可替换执行者并保留历史", /** 验证同一任务同一角色不重叠，切换必须结束旧任职并留下前任引用。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const first = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const common = { projectId, taskId, roleId, actor: successor, scope: "本任务后端范围", grantedBasis: "DEC-20261012-003" };
    expectFailure(call(harness.deps, "assignment.save", { ...common, startsAt: "2001-01-01T00:00:00.000Z",
      endsAt: null, predecessorId: null }), "SCOPE_DENIED");
    const ended = expectSuccess<Assignment>(call(harness.deps, "assignment.end", { projectId,
      assignmentId: first.assignment.id, endedAt: "2001-01-01T00:00:00.000Z", reason: "交接给执行者乙" },
      { expectedRevision: 1 }));
    assert.equal(ended.endedAt, "2001-01-01T00:00:00.000Z");
    assert.equal(ended.endReason, "交接给执行者乙");
    expectFailure(call(harness.deps, "assignment.end", { projectId, assignmentId: first.assignment.id,
      endedAt: "2001-02-01T00:00:00.000Z", reason: "重复结束" }, { expectedRevision: 2 }), "CONFLICT_VERSION");
    const second = expectSuccess<AssignmentView>(call(harness.deps, "assignment.save", { ...common,
      startsAt: "2001-01-01T00:00:00.000Z", endsAt: null, predecessorId: first.assignment.id }));
    assert.equal(second.assignment.predecessorId, first.assignment.id);
    assert.equal(second.actor.displayName, "执行者乙");
    const listed = expectSuccess<AssignmentPage>(call(harness.deps, "assignment.list", { projectId, taskId })).items;
    assert.equal(listed.length, 2);
    assert.equal(listed[0]?.assignment.endedAt, "2001-01-01T00:00:00.000Z");
    assert.equal(listed[1]?.assignment.predecessorId, first.assignment.id);
  } finally {
    closeHarness(harness);
  }
});
