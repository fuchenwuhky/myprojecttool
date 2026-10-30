import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import { readStageFacts, type NodeStageFact } from "../../../packages/service/nodes/stages.js";
import { treeWithStatus } from "../../../packages/service/nodes/status.js";
import { call, closeHarness, expectSuccess, openHarness, prepareProject, prepareTask, type Harness } from "../harness.js";

/** 三个阶段的测试输入；只含项目专用测试文字。 */
const stages = [
  { name: "读取样例", sourceLocation: "计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "计划原文 第 2 段", completionCondition: "阶段归属与来源一致" },
  { name: "检查留存结果", sourceLocation: "计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

/** 通过真实入口保存一个任务的一版计划；阶段与原文都来自测试输入。 */
function savePlan(harness: Harness, taskId: string, versionLabel: string, parentRevisionId: string | null): PlanRevision {
  return expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-C02-STAGES",
    versionLabel, content: `阶段用例计划 ${versionLabel}`, originNote: "测试录入", parentRevisionId, stages }));
}

/** 按任务分组阶段事实；同组内保持读取顺序，便于核对序号。 */
function factsByTask(facts: readonly NodeStageFact[]): Map<string, NodeStageFact[]> {
  const grouped = new Map<string, NodeStageFact[]>();
  for (const fact of facts) {
    const list = grouped.get(fact.taskId) ?? [];
    list.push(fact);
    grouped.set(fact.taskId, list);
  }
  return grouped;
}

/** 取一组阶段事实的序号；用于逐值核对链条顺序。 */
function ordinalsOf(facts: readonly NodeStageFact[]): number[] {
  return facts.map(/** 取序号。 */ (fact) => fact.ordinal);
}

test("阶段事实按任务分组带出真实序号与计划版本", /** 验证两个任务各三阶段，序号与版本编号一一对应，项目外查不到。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const second = prepareTask(harness.deps, projectId, cycleId, "任务乙");
    const firstPlan = savePlan(harness, first, "v0.1", null);
    const secondPlan = savePlan(harness, second, "v0.1", null);
    const facts = readStageFacts(harness.deps.database, projectId);
    assert.equal(facts.length, 6);
    const grouped = factsByTask(facts);
    const firstFacts = grouped.get(first) ?? [];
    const secondFacts = grouped.get(second) ?? [];
    assert.deepEqual(ordinalsOf(firstFacts), [1, 2, 3]);
    assert.deepEqual(ordinalsOf(secondFacts), [1, 2, 3]);
    assert.deepEqual(firstFacts.map(/** 取阶段名。 */ (fact) => fact.name), ["读取样例", "核对阶段归属", "检查留存结果"]);
    assert.ok(firstFacts.every(/** 同一任务同一版本。 */ (fact) => fact.revisionId === firstPlan.id));
    assert.ok(secondFacts.every(/** 同一任务同一版本。 */ (fact) => fact.revisionId === secondPlan.id));
    assert.deepEqual(firstFacts.map(/** 取节点编号。 */ (fact) => fact.nodeId), firstPlan.stages.map(/** 取阶段编号。 */ (stage) => stage.id));
    assert.ok(firstFacts.every(/** 任务名与版本号取自同一条批量查询。 */ (fact) => fact.taskName === "任务甲"
      && fact.revisionNumber === 1));
    assert.ok(secondFacts.every(/** 另一任务的阶段带自己的任务名。 */ (fact) => fact.taskName === "任务乙"));
    assert.deepEqual(readStageFacts(harness.deps.database, "no-such-project"), []);
  } finally {
    closeHarness(harness);
  }
});

test("同一任务的第二个计划版本独立成链，不与上一版混排", /** 验证追加版本后两版阶段并存，版本编号不同而序号各自从 1 开始。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const firstPlan = savePlan(harness, taskId, "v0.1", null);
    const secondPlan = savePlan(harness, taskId, "v0.2", firstPlan.id);
    const facts = readStageFacts(harness.deps.database, projectId);
    assert.equal(facts.length, 6);
    const revisions = new Set(facts.map(/** 收集版本编号。 */ (fact) => fact.revisionId));
    assert.equal(revisions.size, 2);
    assert.ok(revisions.has(firstPlan.id) && revisions.has(secondPlan.id));
    for (const revisionId of revisions) {
      const list = facts.filter(/** 取同一版本的阶段。 */ (fact) => fact.revisionId === revisionId);
      assert.deepEqual(ordinalsOf(list), [1, 2, 3]);
    }
    assert.deepEqual(facts.filter(/** 取第一版的阶段。 */ (fact) => fact.revisionId === firstPlan.id)
      .map(/** 取版本号。 */ (fact) => fact.revisionNumber), [1, 1, 1]);
    assert.deepEqual(facts.filter(/** 取第二版的阶段。 */ (fact) => fact.revisionId === secondPlan.id)
      .map(/** 取版本号。 */ (fact) => fact.revisionNumber), [2, 2, 2]);
  } finally {
    closeHarness(harness);
  }
});

test("节点树读取随附阶段事实且与阶段编号同源", /** 验证 node.tree 回归的阶段一览与节点编号一一对应，没有阶段问题时问题清单为空。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const plan = savePlan(harness, taskId, "v0.1", null);
    const root = mkdtempSync(join(tmpdir(), "c02-stages-"));
    try {
      mkdirSync(join(root, ".c01"), { recursive: true });
      writeFileSync(join(root, ".c01", "nodes.json"), JSON.stringify({ specVersion: 2, nodes: [
        { id: plan.stages[0]?.id ?? "", name: "读取样例", status: "进行中", ownerRoleId: null, updatedAt: "2026-10-30T08:00:00.000Z" }
      ] }), "utf8");
      const tree = treeWithStatus(harness.deps.database, projectId, root);
      assert.equal(tree.nodes.length, 1);
      assert.equal(tree.nodes[0]?.id, plan.stages[0]?.id);
      assert.equal(tree.stages.length, 3);
      assert.equal(tree.stages[0]?.nodeId, plan.stages[0]?.id);
      assert.deepEqual(ordinalsOf(tree.stages), [1, 2, 3]);
      assert.deepEqual(tree.issues.filter(/** 只看节点树自身的问题。 */ (issue) => issue.includes("nodes.json")), []);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  } finally {
    closeHarness(harness);
  }
});
