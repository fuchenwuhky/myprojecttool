import { test } from "node:test";
import assert from "node:assert/strict";
import { DIAGNOSTIC_CAPABILITIES } from "../../../packages/contracts/identity/capabilities.js";
import { APPROVED_SCALE, runScaleMeasurement, type ScaleConfig } from "../../../packages/service/verification/scale.js";
import type { TaskPage } from "../../../packages/contracts/project/project.js";
import { call, closeHarness, expectSuccess, openHarness } from "../harness.js";

/** 缩小规模用于自测：保持四类查询与取法不变，只减少条数以便快速运行。 */
const smallScale: ScaleConfig = { tasks: 3, stagesPerTask: 2, observations: 60, samplesPerCategory: 12,
  warmupPerCategory: 2 };

test("批准规模参数与取法符合路线要求", /** 验证默认规模与四类查询的样本下限、分位取法参数。 */ () => {
  assert.equal(APPROVED_SCALE.tasks, 100);
  assert.equal(APPROVED_SCALE.stagesPerTask * APPROVED_SCALE.tasks, 1000);
  assert.equal(APPROVED_SCALE.observations, 100000);
  assert.equal(APPROVED_SCALE.samplesPerCategory >= 100, true);
  assert.equal(APPROVED_SCALE.warmupPerCategory > 0, true);
});

test("规模测量建立有效样本并给出四类查询的分位结果", /** 验证样本事实、四类结果、失败单列与预热记录。 */ () => {
  const harness = openHarness();
  try {
    const report = runScaleMeasurement(harness.deps, { entry: "diagnostic-window",
      nativeDirectoryChoice: harness.workspace, capabilities: DIAGNOSTIC_CAPABILITIES }, smallScale);
    assert.equal(report.facts.tasks, 3);
    assert.equal(report.facts.stages, 6);
    assert.equal(report.facts.observations, 61);
    assert.equal(report.facts.runs, 3);
    assert.equal(report.facts.schemaVersion >= 1, true);
    assert.equal(report.categories.length, 4);
    for (const category of report.categories) {
      assert.equal(category.samples, smallScale.samplesPerCategory);
      assert.equal(category.failures, 0);
      assert.equal(category.warmupMs.length, smallScale.warmupPerCategory);
      assert.equal(category.p95Ms >= category.minMs, true);
      assert.equal(category.p95Ms <= category.maxMs, true);
      assert.equal(category.meanMs > 0, true);
    }
    assert.equal(report.categories.map(/** 四类与界面统一。 */ (item) => item.method).join(","),
      "task.list,plan.read,observation.list,audit.list");
    assert.equal(report.ingest.accepted, true);
    assert.equal(report.ingest.persistMs >= 0, true);
    const listed = expectSuccess<TaskPage>(call(harness.deps, "task.list", { projectId:
      report.categories.length > 0 ? readProjectId(harness) : "" }));
    assert.equal(listed.items.length, 3);
  } finally {
    closeHarness(harness);
  }
});

/** 读取当前唯一项目编号；规模样本只建立一个项目。 */
function readProjectId(harness: ReturnType<typeof openHarness>): string {
  return expectSuccess<{ project: { id: string } }>(call(harness.deps, "project.read", {})).project.id;
}
