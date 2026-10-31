import { test } from "node:test";
import assert from "node:assert/strict";
import type { ObservationPage, ObservationSummary } from "../../../packages/contracts/observation/observation.js";
import { storeObservation } from "../../../packages/service/observations/observation.js";
import { call, closeHarness, expectSuccess, openHarness, prepareAssignment, preparePlan, prepareProject,
  prepareRole, prepareSource, prepareTask } from "../harness.js";

/** 建一个项目、任务、计划、任职与来源，供待核对读法共用。 */
function prepared(): { harness: ReturnType<typeof openHarness>; projectId: string; plan: ReturnType<typeof preparePlan>;
  assignmentId: string; sourceId: string } {
  const harness = openHarness();
  const { projectId } = prepareProject(harness.deps, harness.workspace);
  const cycleId = (harness.deps.database.get("SELECT id FROM cycle WHERE project_id = ?", [projectId]) as { id: string }).id;
  const taskId = prepareTask(harness.deps, projectId, cycleId, "待核对口径任务");
  const roleId = prepareRole(harness.deps, projectId, "待核对口径角色");
  const plan = preparePlan(harness.deps, taskId);
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "待核对人员" });
  const sourceId = prepareSource(harness.deps, projectId, null);
  return { harness, projectId, plan, assignmentId: assignment.assignment.id, sourceId };
}

/** 读一页待核对；固定上限，避免默认条数影响比较。 */
function pendingPage(projectId: string, deps: ReturnType<typeof openHarness>["deps"]): ObservationPage {
  return expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId, pendingOnly: true, limit: 100 }));
}

test("待核对计数、列表与前几条同一口径，最多五条且顺序一致", /** 验证 B1/B2 的返回关系。 */ () => {
  const { harness, projectId, plan, assignmentId, sourceId } = prepared();
  try {
    const seeded: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      const stored = storeObservation(harness.deps.database, { sourceId, sessionRef: `pending-${index}`,
        kind: "tool_activity", eventSequence: index + 1, occurredAt: `2026-10-23T08:00:0${index}.000Z`,
        summary: `待核对 ${index}`, bindingVersion: null });
      seeded.push(stored.observationId);
    }
    const first = expectSuccess<{ pending: number; pendingItems: ObservationSummary[] }>(
      call(harness.deps, "workbench.summary", { projectId }));
    const firstPage = pendingPage(projectId, harness.deps);
    assert.equal(first.pending, 7);
    assert.equal(first.pendingItems.length, 5);
    assert.equal(first.pending, firstPage.items.length);
    assert.equal(first.pendingItems[0]?.id, firstPage.items[0]?.id);
    for (const key of ["id", "projectId", "kind", "summary", "pendingReview", "receivedAt", "attributedTaskId"] as const) {
      assert.equal(Object.hasOwn(first.pendingItems[0] ?? {}, key), true);
    }

    expectSuccess(call(harness.deps, "observation.assign", { projectId, observationId: seeded[0],
      planRevisionId: plan.revisionId, stageId: plan.stageIds[0], assignmentId }));
    const second = expectSuccess<{ pending: number; pendingItems: ObservationSummary[] }>(
      call(harness.deps, "workbench.summary", { projectId }));
    const secondPage = pendingPage(projectId, harness.deps);
    assert.equal(second.pending, 6);
    assert.equal(second.pending, secondPage.items.length);
    assert.equal(second.pendingItems[0]?.id, secondPage.items[0]?.id);
    const assigned = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId, limit: 100 }))
      .items.find(/** 按编号找原记录。 */ (item) => item.id === seeded[0]);
    assert.equal(assigned?.pendingReview, false);
    const row = harness.deps.database.get("SELECT pending_review FROM observation WHERE id = ?", [seeded[0]]) as { pending_review: number };
    assert.equal(row.pending_review, 1);
  } finally {
    closeHarness(harness);
  }
});
