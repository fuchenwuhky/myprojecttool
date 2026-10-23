import { test } from "node:test";
import assert from "node:assert/strict";
import { closeHarness, envelope, openHarness, prepareProject, prepareSource } from "../harness.js";
import { listObservations, storeObservation } from "../../../packages/service/observations/observation.js";

/** 造一条未绑定观察（默认进待核对）。 */
function seed(harness: ReturnType<typeof openHarness>, sourceId: string, seq: number): void {
  storeObservation(harness.deps.database, { sourceId, sessionRef: "s-1", kind: "tool_activity",
    eventSequence: seq, occurredAt: "2026-10-23T08:00:00.000Z", summary: "seed", bindingVersion: null });
}

test("来源过滤、待核对过滤与 since 过滤生效", /** 验证新增过滤条件。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId, null);
    seed(harness, sourceId, 1);
    seed(harness, sourceId, 2);
    const all = listObservations(harness.deps.database, envelope("observation.list", { projectId, sourceId, limit: 50 }));
    assert.equal(all.items.length, 2);
    const pending = listObservations(harness.deps.database, envelope("observation.list", { projectId, pendingOnly: true }));
    assert.equal(pending.items.length, 2);
    const future = listObservations(harness.deps.database, envelope("observation.list", { projectId, since: "2099-01-01T00:00:00.000Z" }));
    assert.equal(future.items.length, 0);
    const other = listObservations(harness.deps.database, envelope("observation.list", { projectId, sourceId: "missing" }));
    assert.equal(other.items.length, 0);
  } finally {
    closeHarness(harness);
  }
});
