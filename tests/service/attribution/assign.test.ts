import { test } from "node:test";
import assert from "node:assert/strict";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import { call, closeHarness, expectSuccess, openHarness, prepareAssignment, preparePlan, prepareProject,
  prepareRole, prepareSource, prepareTask } from "../harness.js";
import { storeObservation } from "../../../packages/service/observations/observation.js";

test("待核对记录归属后只追加账本，原观察行保持不变", /** 验证复核追加、范围校验与阶段名称。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const cycleId = (harness.deps.database.get("SELECT id FROM cycle WHERE project_id = ?", [projectId]) as { id: string }).id;
    const taskId = prepareTask(harness.deps, projectId, cycleId, "归属验证任务");
    const roleId = prepareRole(harness.deps, projectId, "归属验证角色");
    const plan = preparePlan(harness.deps, taskId);
    const assignmentView = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "验证人员" });
    const sourceId = prepareSource(harness.deps, projectId, null);
    const seeded = storeObservation(harness.deps.database, { sourceId, sessionRef: "assign-session",
      kind: "tool_activity", eventSequence: 1, occurredAt: "2026-10-23T08:00:00.000Z", summary: "seed", bindingVersion: null });
    assert.equal(seeded.pendingReview, true);
    const result = expectSuccess<{ attributionId: string; stageName: string; taskId: string }>(
      call(harness.deps, "observation.assign", { projectId, observationId: seeded.observationId,
        planRevisionId: plan.revisionId, stageId: plan.stageIds[0], assignmentId: assignmentView.assignment.id }));
    assert.equal(result.stageName, "读取样例");
    assert.equal(result.taskId, taskId);
    const row = harness.deps.database.get("SELECT pending_review, run_id, binding_id, task_id, summary FROM observation WHERE id = ?",
      [seeded.observationId]) as { pending_review: number; run_id: string | null; binding_id: string | null;
        task_id: string | null; summary: string };
    assert.equal(row.pending_review, 1);
    assert.equal(row.run_id, null);
    assert.equal(row.binding_id, null);
    assert.equal(row.task_id, null);
    assert.equal(row.summary, "seed");
    const ledger = harness.deps.database.get("SELECT task_id, stage_name, assignment_id FROM observation_attribution WHERE id = ?",
      [result.attributionId]) as { task_id: string; stage_name: string; assignment_id: string };
    assert.equal(ledger.task_id, taskId);
    assert.equal(ledger.stage_name, "读取样例");
    assert.equal(ledger.assignment_id, assignmentView.assignment.id);
    const audit = harness.deps.database.get("SELECT action FROM audit_record WHERE action = 'observation.assign'", []) as { action: string };
    assert.equal(audit.action, "observation.assign");
  } finally {
    closeHarness(harness);
  }
});

test("改归属只追加新账本，原记录和首条归属都保持", /** 验证复核式更正不改原始行、只追加核对与审计。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const cycleId = (harness.deps.database.get("SELECT id FROM cycle WHERE project_id = ?", [projectId]) as { id: string }).id;
    const taskId = prepareTask(harness.deps, projectId, cycleId, "改归属验证任务");
    const roleId = prepareRole(harness.deps, projectId, "改归属验证角色");
    const plan = preparePlan(harness.deps, taskId);
    const assignmentView = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "改归属人员" });
    const sourceId = prepareSource(harness.deps, projectId, null);
    const seeded = storeObservation(harness.deps.database, { sourceId, sessionRef: "revise-session",
      kind: "tool_activity", eventSequence: 5, occurredAt: "2026-10-23T08:00:00.000Z", summary: "原始摘要",
      bindingVersion: null });
    const base = { projectId, observationId: seeded.observationId, planRevisionId: plan.revisionId,
      assignmentId: assignmentView.assignment.id };
    const first = expectSuccess<{ attributionId: string }>(call(harness.deps, "observation.assign",
      { ...base, stageId: plan.stageIds[0] }));
    const columns = "SELECT summary, occurred_at, received_at, duplicate_count, content_revision, pending_review,"
      + " run_id, binding_id, task_id FROM observation WHERE id = ?";
    const before = harness.deps.database.get(columns, [seeded.observationId]);
    const second = expectSuccess<{ attributionId: string; stageName: string }>(call(harness.deps, "observation.assign",
      { ...base, stageId: plan.stageIds[1], reason: "阶段判断修正" }));
    assert.equal(second.stageName, "核对阶段归属");
    assert.notEqual(second.attributionId, first.attributionId);
    assert.deepEqual(harness.deps.database.get(columns, [seeded.observationId]), before);
    const ledger = harness.deps.database.all("SELECT stage_name, reason FROM observation_attribution WHERE observation_id = ?"
      + " ORDER BY created_at", [seeded.observationId]) as { stage_name: string; reason: string }[];
    assert.deepEqual(ledger.map(/** 取阶段名称。 */ (row) => row.stage_name), ["读取样例", "核对阶段归属"]);
    assert.equal(ledger[1]?.reason, "阶段判断修正");
    const audits = harness.deps.database.all("SELECT action FROM audit_record WHERE action = 'observation.assign'",
      []) as { action: string }[];
    assert.equal(audits.length, 2);
    const listed = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(listed.items[0]?.attributedStageName, "核对阶段归属");
    assert.equal(listed.items[0]?.summary, "原始摘要");
    const pending = expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId, pendingOnly: true }));
    assert.equal(pending.items.length, 0);
  } finally {
    closeHarness(harness);
  }
});
