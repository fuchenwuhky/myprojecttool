import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Task } from "../../../packages/contracts/project/project.js";
import { readProjectDependencies } from "../../../packages/service/nodes/dependencies.js";
import { treeWithStatus } from "../../../packages/service/nodes/status.js";
import { call, closeHarness, expectSuccess, openHarness, prepareProject, prepareTask, type Harness } from "../harness.js";

/** 项目与周期编号：保存任务时一起带上，避免同一函数里散着传。 */
type ProjectRef = { readonly projectId: string; readonly cycleId: string };

/** 通过真实入口保存一个带依赖的任务，返回任务编号。 */
function saveDependentTask(harness: Harness, project: ProjectRef, name: string,
  dependsOnTaskIds: readonly string[]): string {
  return expectSuccess<Task>(call(harness.deps, "task.save", { projectId: project.projectId,
    cycleId: project.cycleId, name, taskType: "feature", scope: "后端验证范围", dependsOnTaskIds })).id;
}

test("任务依赖事实按项目一次带出，方向为下游指向所依赖任务", /** 验证两条依赖各一行、排序稳定、项目外查不到，整树读取随附同一批事实。 */ () => {
  const harness = openHarness();
  try {
    const project = prepareProject(harness.deps, harness.workspace);
    const { projectId, cycleId } = project;
    const first = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const second = saveDependentTask(harness, project, "任务乙", [first]);
    const third = saveDependentTask(harness, project, "任务丙", [first, second]);
    const facts = readProjectDependencies(harness.deps.database, projectId);
    assert.deepEqual(facts, [
      { taskId: second, dependsOnTaskId: first },
      { taskId: third, dependsOnTaskId: first },
      { taskId: third, dependsOnTaskId: second }
    ].sort(/** 按查询顺序重排：任务编号升序，同任务内依赖编号升序。 */ (a, b) =>
      a.taskId === b.taskId ? a.dependsOnTaskId.localeCompare(b.dependsOnTaskId) : a.taskId.localeCompare(b.taskId)));
    assert.deepEqual(readProjectDependencies(harness.deps.database, "no-such-project"), []);
    const root = mkdtempSync(join(tmpdir(), "c02-deps-"));
    try {
      const tree = treeWithStatus(harness.deps.database, projectId, root);
      assert.deepEqual(tree.dependencies, facts);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  } finally {
    closeHarness(harness);
  }
});
