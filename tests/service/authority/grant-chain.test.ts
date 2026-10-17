import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import { OBSERVATION_KINDS, type ObservationPage } from "../../../packages/contracts/observation/observation.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { acceptCandidate } from "../../../packages/service/observations/discovery.js";
import { readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, prepareProject,
  prepareRole, prepareTask, type Harness } from "../harness.js";

/** 读取本次运行的观察身份；插件走的就是这条路径。 */
function readIdentity(harness: Harness): string {
  const roots = harness.deps.collector?.roots;
  if (!roots) throw new Error("CONFIG_ROOT_MISSING");
  return readProtectedConfig(helperScriptPath(), roots).sourceIdentity;
}

/** 一条观察提交的占位内容；只含白名单字段与已确认绑定编号。 */
function submission(sourceId: string, sequence: number, sessionRef: string,
  binding: { runId: string; bindingId: string } | null): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, kind: OBSERVATION_KINDS[1], eventSequence: sequence,
    occurredAt: new Date().toISOString(), summary: "工具活动（类别 read）", sessionRef, bindingVersion: binding };
}

/** 建立“已启用来源 + 一个任务 + 计划 + 任职”的真实现场，返回各编号与已授权目录。 */
function openScene(name: string): { harness: Harness; projectId: string; taskId: string; assignmentId: string;
  plan: PlanRevision; roots: { base: string } } {
  const harness = openHarness();
  const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
  const taskId = prepareTask(harness.deps, projectId, cycleId, name);
  const roleId = prepareRole(harness.deps, projectId, "后端施工");
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
  const plan = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-H02H",
    versionLabel: "v0.1", content: "授权链验证计划。", originNote: "手工录入", parentRevisionId: null,
    stages: [{ name: "第 1 段", sourceLocation: "第 1 段", completionCondition: "完成" },
      { name: "第 2 段", sourceLocation: "第 2 段", completionCondition: "完成" }] }));
  return { harness, projectId, taskId, assignmentId: assignment.assignment.id, plan, roots: harness.deps.collector!.roots };
}

/** 通过真实入口登记并启用带发现窗口的来源；目录必须等于项目已授权目录。 */
function enableSource(harness: Harness, projectId: string, root: string): string {
  const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: root, discoverySeconds: 120 }));
  expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 把项目目录授权标记为已撤销；行仍保留，只写撤销时间。 */
function revokeGrant(harness: Harness, projectId: string): void {
  harness.deps.database.run("UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)",
    [new Date().toISOString(), projectId]);
}

/** 直接把来源目录窗口与候选窗口都设为过去；不调用 source.read，避免靠列表清理掩盖确认入口校验。 */
function expireWindows(harness: Harness, sourceId: string): void {
  harness.deps.database.run("UPDATE source SET discovery_expires_at = ? WHERE id = ?", ["2000-01-01T00:00:00.000Z", sourceId]);
  harness.deps.database.run("UPDATE ingress_session_candidate SET window_expires_at = ? WHERE source_id = ?",
    ["2000-01-01T00:00:00.000Z", sourceId]);
}

/** 读取来源当前的启用状态、修订与连接状态，用于核对撤销后的实际数据库结果。 */
function sourceRow(harness: Harness, sourceId: string): { enabled: number; revision: number; connection_state: string } | undefined {
  return harness.deps.database.get<{ enabled: number; revision: number; connection_state: string }>(
    "SELECT enabled, revision, connection_state FROM source WHERE id = ?", [sourceId]);
}

/** 给可调用对象补一条说明，满足“每个内部回调必须有说明”的检查；返回原函数。 */
function describeCallback<T>(target: T): T {
  return target;
}

/** 生成“统计本项目来源条数”的函数，用于核对拒绝后没有留下来源。 */
function countSources(harness: Harness, projectId: string) {
  const count = describeCallback(/** 统计本项目来源条数。 */ (): number => harness.deps.database.all<{ id: string }>(
    "SELECT id FROM source WHERE project_id = ?", [projectId]).length);
  return count;
}

/** 生成“以给定目录走真实登记入口”的函数，供授权正反例复用。 */
function registerInto(harness: Harness, projectId: string) {
  const register = describeCallback(/** 以给定目录走一次真实登记。 */ (allowedRoot: string) => call(harness.deps,
    "source.register", { projectId, toolName: "DeepSeek Harness", toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin",
      allowedRoot }));
  return register;
}

test("撤销的目录授权不能登记来源，授权内子目录仍可登记", /** 验证 G01：授权行存在但已撤销时拒绝且不留来源。 */ () => {
  const { harness, projectId } = openScene("G01-撤销登记");
  try {
    const granted = join(harness.workspace, "授权目录");
    mkdirSync(granted);
    const child = join(granted, "子目录");
    mkdirSync(child);
    const count = countSources(harness, projectId);
    const register = registerInto(harness, projectId);
    expectSuccess(register(child));
    revokeGrant(harness, projectId);
    const before = count();
    const rejected = register(child);
    assert.equal(rejected.ok, false, "撤销的授权行不得再放行登记");
    assert.equal(rejected.ok ? "" : rejected.error, "SCOPE_DENIED");
    assert.equal(count(), before, "拒绝后不得留下来源");
  } finally {
    closeHarness(harness);
  }
});

test("授权撤销后已启用来源被停用，接收端按不可用拒绝", /** 验证 G01 联动：撤销后身份失效、登记复核停用来源、观察不再入库。 */ async () => {
  const { harness, projectId, taskId, assignmentId, plan } = openScene("G01-撤销联动");
  let ingress: Ingress | undefined;
  try {
    const sourceId = enableSource(harness, projectId, harness.workspace);
    const now = new Date();
    acceptCandidate(harness.deps.database, { sourceId, sessionRef: "会话-甲", normalizedCwd: harness.workspace,
      createdAt: now.toISOString(), origin: "created" }, now);
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId, sessionRef: "会话-甲",
      planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "", assignmentId }));
    const binding = bound.bindings.find(/** 取当前生效绑定。 */ (item) => item.effectiveTo === null);
    assert.ok(binding);
    const identity = readIdentity(harness);
    ingress = await startIngress(harness.deps.database);
    const url = `http://127.0.0.1:${ingress.port}/v1/observation`;
    const headers = { "content-type": "application/json", "x-c01-source-identity": identity };
    const first = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(submission(sourceId, 1, "会话-甲", { runId: bound.run.id, bindingId: binding.id })) });
    assert.equal(first.status, 200, "授权有效时合法提交应被受理");
    revokeGrant(harness, projectId);
    const before = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    const rejected = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(submission(sourceId, 2, "会话-甲", { runId: bound.run.id, bindingId: binding.id })) });
    assert.equal(rejected.status, 403);
    // 撤销授权即撤销来源身份；入口先报来源不可用，效果同样是立即拒绝（G01）。
    assert.equal((await rejected.json() as { error: string }).error, "SOURCE_UNAVAILABLE");
    const after = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(after.items.length, before.items.length, "授权撤销后不得再入库");
    const again = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(submission(sourceId, 3, "会话-甲", null)) });
    assert.equal(again.status, 403);
    assert.equal((await again.json() as { error: string }).error, "SOURCE_UNAVAILABLE");
    assert.equal(sourceRow(harness, sourceId)?.enabled, 0, "接收复核应停用失去许可的来源");
    assert.equal(sourceRow(harness, sourceId)?.connection_state, "unavailable");
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("两个到期字段都已过期时，不打开列表也不能补认候选", /** 验证 G03：确认入口自身核对窗口，过期候选不升级、不导出。 */ () => {
  const { harness, projectId, taskId, assignmentId, plan } = openScene("G03-过期候选");
  try {
    const sourceId = enableSource(harness, projectId, harness.workspace);
    const now = new Date();
    acceptCandidate(harness.deps.database, { sourceId, sessionRef: "会话-过期", normalizedCwd: harness.workspace,
      createdAt: now.toISOString(), origin: "created" }, now);
    expireWindows(harness, sourceId);
    const before = harness.deps.database.get<{ confirmed_at: string | null }>(
      "SELECT confirmed_at FROM ingress_session_candidate WHERE source_id = ?", [sourceId]);
    assert.equal(before?.confirmed_at, null);
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId, sessionRef: "会话-过期",
      planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "", assignmentId }));
    const row = harness.deps.database.get<{ confirmed_at: string | null; session_check: string }>(
      `SELECT c.confirmed_at, r.session_check FROM ingress_session_candidate c JOIN run r
        ON r.source_id = c.source_id AND r.session_ref = c.session_ref WHERE c.source_id = ?`, [sourceId]);
    assert.equal(row?.confirmed_at, null, "过期候选不得写入确认时间");
    assert.equal(bound.run.sessionCheck, "declared", "过期候选不得升级成已核对");
    assert.equal(row?.session_check, "declared");
    assert.equal(readProtectedConfig(helperScriptPath(), harness.deps.collector!.roots).confirmedSessions.includes("会话-过期"),
      false, "过期候选不得进入已确认采集集合");
  } finally {
    closeHarness(harness);
  }
});

test("声明式运行带当前绑定编号也不能获得归属", /** 验证 G02：编号与任职都合法、仅会话未核对时，接收端仍按无归属待核对处理。 */ async () => {
  const { harness, projectId, taskId, assignmentId, plan } = openScene("G02-接收核对");
  let ingress: Ingress | undefined;
  try {
    const sourceId = enableSource(harness, projectId, harness.workspace);
    const declared = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId,
      sessionRef: "会话-声明", planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "", assignmentId }));
    assert.equal(declared.run.sessionCheck, "declared");
    ingress = await startIngress(harness.deps.database);
    const identity = readIdentity(harness);
    const url = `http://127.0.0.1:${ingress.port}/v1/observation`;
    const headers = { "content-type": "application/json", "x-c01-source-identity": identity };
    // 用当前生效绑定：编号与任职都合法，唯一不满足的是“会话未核对”，因此只能由 G02 的核对拦住归属。
    const current = declared.bindings.find(/** 取当前生效绑定。 */ (item) => item.effectiveTo === null);
    assert.ok(current);
    const sent = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(submission(sourceId, 1, "会话-声明", { runId: declared.run.id, bindingId: current.id })) });
    assert.equal(sent.status, 200);
    assert.equal((await sent.json() as { pendingReview: boolean }).pendingReview, true, "声明式运行不得获得归属");
    const stored = harness.deps.database.get<{ task_id: string | null; binding_id: string | null; pending_review: number }>(
      "SELECT task_id, binding_id, pending_review FROM observation WHERE source_id = ? AND event_sequence = 1", [sourceId]);
    assert.equal(stored?.task_id, null);
    assert.equal(stored?.binding_id, null);
    assert.equal(stored?.pending_review, 1);
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});
