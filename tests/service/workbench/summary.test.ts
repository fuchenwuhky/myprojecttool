import { test } from "node:test";
import assert from "node:assert/strict";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../harness.js";

test("看板聚合返回真实计数且无记录时为零", /** 验证空库下的看板数值。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const summary = expectSuccess<{ projects: number; records: number; pending: number; todayRecords: number }>(
      call(harness.deps, "workbench.summary", { projectId }));
    assert.equal(summary.projects, 1);
    assert.equal(summary.records, 0);
    assert.equal(summary.pending, 0);
    assert.equal(summary.todayRecords, 0);
  } finally {
    closeHarness(harness);
  }
});
