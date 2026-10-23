import { test } from "node:test";
import assert from "node:assert/strict";
import { call, closeHarness, expectSuccess, openHarness, prepareAssignment, preparePlan, prepareProject,
  prepareRole, prepareSource, prepareTask } from "../harness.js";
import { storeObservation } from "../../../packages/service/observations/observation.js";

test("待核对记录归属到阶段后清掉待核对并写审计", /** 验证观察归属闭环。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const cycleId = (harness.deps.database.get("SELECT id FROM cycle WHERE project_id = ?", [projectId]) as { id: string }).id;
    const taskId = prepareTask(harness.deps, projectId, cycleId, "归属验证任务");
    const roleId = prepareRole(harness.deps, projectId, "归属验证角色");
    const plan = preparePlan(harness.deps, taskId);
    const assignmentView = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "验证人员" });
    const sourceId = prepareSource(harness.deps, projectId, null);
    const run = expectSuccess<{ run: { id: string } }>(call(harness.deps, "run.bind", {
      projectId, taskId, sourceId, sessionRef: "assign-session", planRevisionId: plan.revisionId,
      stageId: plan.stageIds[0], assignmentId: assignmentView.assignment.id }));
    const seeded = storeObservation(harness.deps.database, { sourceId, sessionRef: "assign-session",
      kind: "tool_activity", eventSequence: 1, occurredAt: "2026-10-23T08:00:00.000Z", summary: "seed", bindingVersion: null });
    assert.equal(seeded.pendingReview, true);
    const result = expectSuccess<{ bindingId: string; pendingReview: boolean }>(call(harness.deps, "observation.assign", {
      projectId, observationId: seeded.observationId, planRevisionId: plan.revisionId,
      stageId: plan.stageIds[0], assignmentId: assignmentView.assignment.id }));
    assert.equal(result.pendingReview, false);
    const row = harness.deps.database.get("SELECT pending_review, run_id, binding_id FROM observation WHERE id = ?",
      [seeded.observationId]) as { pending_review: number; run_id: string; binding_id: string };
    assert.equal(row.pending_review, 0);
    assert.equal(row.run_id, run.run.id);
    assert.equal(row.binding_id, result.bindingId);
    const audit = harness.deps.database.get("SELECT action FROM audit_record WHERE action = 'observation.assign'", []) as { action: string };
    assert.equal(audit.action, "observation.assign");
  } finally {
    closeHarness(harness);
  }
});
