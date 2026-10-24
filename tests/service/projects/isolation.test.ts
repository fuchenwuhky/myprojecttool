import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AssignmentView } from "../../../packages/contracts/identity/identity.js";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { Project } from "../../../packages/contracts/project/project.js";
import type { Task } from "../../../packages/contracts/project/project.js";
import type { ScanListResult } from "../../../packages/contracts/scan/scan.js";
import { call, closeHarness, expectFailure, expectSuccess, openHarness, prepareAssignment, preparePlan,
  prepareRole, prepareSource, prepareTask } from "../harness.js";
import { storeObservation } from "../../../packages/service/observations/observation.js";

/** 一个同名项目及其任务、计划、任职、来源与日志目录。 */
interface ProjectCase {
  readonly projectId: string;
  readonly taskId: string;
  readonly revisionId: string;
  readonly stageIds: readonly string[];
  readonly assignmentId: string;
  readonly sourceId: string;
  readonly logRoot: string;
  readonly observationId: string;
}

/** 在一个独立目录登记同名项目，并备齐任务、计划、任职与一条待核对记录。 */
function prepareSameNameProject(harness: ReturnType<typeof openHarness>, dirName: string): ProjectCase {
  const logRoot = join(harness.workspace, dirName);
  mkdirSync(logRoot, { recursive: true });
  mkdirSync(join(logRoot, "工程"), { recursive: true });
  writeFileSync(join(logRoot, "s.jsonl"),
    `${JSON.stringify({ ts: "2026-10-22T21:50:37.381+08:00", type: "tool.call", seq: 1, data: { phase: "alpha" } })}\n`, "utf8");
  const registered = expectSuccess<{ project: Project }>(call(harness.deps, "project.register",
    { name: "同名项目", rootPath: join(logRoot, "工程") }));
  const projectId = registered.project.id;
  const cycleId = (harness.deps.database.get("SELECT id FROM cycle WHERE project_id = ?", [projectId]) as { id: string }).id;
  const taskId = prepareTask(harness.deps, projectId, cycleId, "同名任务");
  const roleId = prepareRole(harness.deps, projectId, "同名角色");
  const plan = preparePlan(harness.deps, taskId);
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: `成员-${dirName}` }).assignment;
  const sourceId = prepareSource(harness.deps, projectId, null);
  const observation = storeObservation(harness.deps.database, { sourceId, sessionRef: "shared-session",
    kind: "tool_activity", eventSequence: 1, occurredAt: "2026-10-23T08:00:00.000Z", summary: `记录-${dirName}`,
    bindingVersion: null });
  return { projectId, taskId, revisionId: plan.revisionId, stageIds: plan.stageIds,
    assignmentId: assignment.id, sourceId, logRoot, observationId: observation.observationId };
}

/** 两个同名项目共用一个隔离数据库。 */
function twoProjects(): { harness: ReturnType<typeof openHarness>; left: ProjectCase; right: ProjectCase } {
  const harness = openHarness();
  const left = prepareSameNameProject(harness, "alpha");
  const right = prepareSameNameProject(harness, "beta");
  return { harness, left, right };
}

test("不同目录的同名项目互不串任务、任职与旧记录", /** 验证项目范围过滤覆盖任务、任职、记录与扫描账本。 */ () => {
  const { harness, left, right } = twoProjects();
  try {
    const leftTasks = expectSuccess<{ items: Task[] }>(call(harness.deps, "task.list", { projectId: left.projectId }));
    assert.deepEqual(leftTasks.items.map(/** 取任务编号。 */ (item) => item.id), [left.taskId]);
    const rightTasks = expectSuccess<{ items: Task[] }>(call(harness.deps, "task.list", { projectId: right.projectId }));
    assert.deepEqual(rightTasks.items.map(/** 取任务编号。 */ (item) => item.id), [right.taskId]);
    const leftAssignments = expectSuccess<{ items: AssignmentView[] }>(call(harness.deps, "assignment.list",
      { projectId: left.projectId }));
    assert.deepEqual(leftAssignments.items.map(/** 取任职编号。 */ (item) => item.assignment.id), [left.assignmentId]);
    const leftRecords = expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId: left.projectId, pendingOnly: true }));
    assert.deepEqual(leftRecords.items.map(/** 取记录编号。 */ (item) => item.id), [left.observationId]);
    assert.equal(leftRecords.items[0]?.sourceId, left.sourceId);
    const rightRecords = expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId: right.projectId, pendingOnly: true }));
    assert.deepEqual(rightRecords.items.map(/** 取记录编号。 */ (item) => item.id), [right.observationId]);
    const sessions = harness.deps.database.all("SELECT project_id, session_ref FROM observation ORDER BY project_id",
      []) as { project_id: string; session_ref: string }[];
    assert.equal(sessions.length, 2);
    assert.ok(sessions.every(/** 同名会话分属各自项目。 */ (row) => row.session_ref === "shared-session"));
    assert.deepEqual(new Set(sessions.map(/** 取项目。 */ (row) => row.project_id)), new Set([left.projectId, right.projectId]));
  } finally {
    closeHarness(harness);
  }
});

test("跨项目归属与扫描按范围拒绝，未知归属留在本项目待核对", /** 验证归属、任务、阶段、任职和扫描批次都不能跨项目借用。 */ () => {
  const { harness, left, right } = twoProjects();
  try {
    expectFailure(call(harness.deps, "observation.assign", { projectId: right.projectId,
      observationId: left.observationId, planRevisionId: right.revisionId, stageId: right.stageIds[0],
      assignmentId: right.assignmentId }), "SCOPE_DENIED");
    expectFailure(call(harness.deps, "observation.assign", { projectId: left.projectId,
      observationId: left.observationId, planRevisionId: right.revisionId, stageId: right.stageIds[0],
      assignmentId: left.assignmentId }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "observation.assign", { projectId: left.projectId,
      observationId: left.observationId, planRevisionId: left.revisionId, stageId: left.stageIds[0],
      assignmentId: right.assignmentId }), "INVALID_INPUT");
    expectFailure(call(harness.deps, "agent.scanQoder", { projectId: left.projectId, sourceId: right.sourceId,
      rootDir: right.logRoot }), "SCOPE_DENIED");
    const scanned = expectSuccess<{ batchId: string }>(call(harness.deps, "agent.scanQoder",
      { projectId: left.projectId, sourceId: left.sourceId, rootDir: left.logRoot }));
    expectFailure(call(harness.deps, "scan.list", { projectId: right.projectId, batchId: scanned.batchId }), "NOT_FOUND");
    const rightBatches = expectSuccess<ScanListResult>(call(harness.deps, "scan.list", { projectId: right.projectId }));
    assert.equal(rightBatches.batches.length, 0);
    const pending = expectSuccess<ObservationPage>(call(harness.deps, "observation.list",
      { projectId: left.projectId, pendingOnly: true }));
    assert.ok(pending.items.some(/** 失败归属不消耗待核对记录。 */ (item) => item.id === left.observationId));
    const attribution = harness.deps.database.get("SELECT COUNT(*) AS n FROM observation_attribution", []) as { n: number };
    assert.equal(attribution.n, 0);
  } finally {
    closeHarness(harness);
  }
});
