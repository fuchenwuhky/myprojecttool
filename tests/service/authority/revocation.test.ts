import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import type { Source } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import { OBSERVATION_KINDS } from "../../../packages/contracts/observation/observation.js";
import { readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { restoreEnabledSources } from "../../../packages/service/sources/source.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, prepareProject,
  prepareRole, prepareTask, type Harness } from "../harness.js";

/** 一次撤销相关的事实：只保留状态、数量与布尔值，不含身份原文。 */
interface Facts {
  readonly enabled: boolean;
  readonly revision: number;
  readonly connection: string;
  readonly activeIdentities: number;
  readonly configActive: boolean;
  readonly confirmedCount: number;
}

/** 现场：隔离数据库、真实派发入口、真实受保护文件。 */
interface Scene {
  readonly harness: Harness;
  readonly projectId: string;
  readonly taskId: string;
  readonly assignmentId: string;
  readonly plan: PlanRevision;
}

/** 建立“已启用来源 + 任务 + 计划 + 任职”的真实现场，供撤销流程各入口共用。 */
function openScene(name: string): Scene {
  const harness = openHarness();
  const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
  const taskId = prepareTask(harness.deps, projectId, cycleId, name);
  const roleId = prepareRole(harness.deps, projectId, "后端施工");
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
  const plan = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-H02I",
    versionLabel: "v0.1", content: "撤销流程验证计划。", originNote: "手工录入", parentRevisionId: null,
    stages: [{ name: "第 1 段", sourceLocation: "第 1 段", completionCondition: "完成" },
      { name: "第 2 段", sourceLocation: "第 2 段", completionCondition: "完成" }] }));
  return { harness, projectId, taskId, assignmentId: assignment.assignment.id, plan };
}

/** 通过真实入口登记并启用带发现窗口的来源，返回来源编号。 */
function enableSource(scene: Scene): string {
  const { harness, projectId } = scene;
  const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: 120 }));
  expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 把项目目录授权标记为已撤销；授权行保留，只写撤销时间。 */
function revokeGrant(scene: Scene): void {
  scene.harness.deps.database.run(
    "UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)",
    [new Date().toISOString(), scene.projectId]);
}

/** 读取撤销相关事实：数据库状态、有效身份数、受保护配置是否仍可当许可。 */
function facts(scene: Scene, sourceId: string): Facts {
  const row = scene.harness.deps.database.get<{ enabled: number; revision: number; connection_state: string }>(
    "SELECT enabled, revision, connection_state FROM source WHERE id = ?", [sourceId]);
  const identities = scene.harness.deps.database.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM source_identity WHERE source_id = ? AND revoked_at IS NULL", [sourceId]);
  const config = readProtectedConfig(helperScriptPath(), scene.harness.deps.collector!.roots);
  return { enabled: row?.enabled === 1, revision: row?.revision ?? 0, connection: row?.connection_state ?? "",
    activeIdentities: identities?.n ?? 0,
    configActive: config.sourceIdentity.length > 0 && Date.parse(config.expiresAt) > Date.now(),
    confirmedCount: config.confirmedSessions.length };
}

/** 统计某动作的审计条数，用于核对撤销是否真的持久化。 */
function auditCount(scene: Scene, action: string): number {
  return scene.harness.deps.database.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM audit_record WHERE action = ?", [action])?.n ?? 0;
}

test("正常停用与重新启用保持可用", /** 正例：授权有效时停用使配置失效，再启用恢复身份与配置。 */ () => {
  const scene = openScene("V01-正常启停");
  try {
    const sourceId = enableSource(scene);
    const off = expectSuccess<Source>(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId, enabled: false }, { expectedRevision: 2 }));
    const disabled = facts(scene, sourceId);
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.activeIdentities, 0);
    assert.equal(disabled.configActive, false);
    const on = expectSuccess<Source>(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId, enabled: true }, { expectedRevision: off.revision }));
    const enabledFacts = facts(scene, sourceId);
    assert.equal(on.enabled, true);
    assert.equal(enabledFacts.activeIdentities, 1);
    assert.equal(enabledFacts.configActive, true);
  } finally {
    closeHarness(scene.harness);
  }
});

test("撤销授权后不能用正确修订重新启用来源", /** V01：启用目标自身核对授权，拒绝时不签发身份、不写有效配置。 */ () => {
  const scene = openScene("V01-撤销后启用");
  try {
    const sourceId = enableSource(scene);
    const off = expectSuccess<Source>(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId, enabled: false }, { expectedRevision: 2 }));
    revokeGrant(scene);
    const rejected = call(scene.harness.deps, "source.setEnabled", { projectId: scene.projectId, sourceId, enabled: true },
      { expectedRevision: off.revision });
    assert.equal(rejected.ok, false, "撤销授权后不得重新启用");
    assert.equal(rejected.ok ? "" : rejected.error, "SCOPE_DENIED");
    const after = facts(scene, sourceId);
    assert.equal(after.enabled, false);
    assert.equal(after.activeIdentities, 0, "被拒的启用不得签发身份");
    assert.equal(after.configActive, false, "被拒的启用不得写有效配置");
    assert.equal(after.confirmedCount, 0);
  } finally {
    closeHarness(scene.harness);
  }
});

test("撤销后绑定被拒但停用状态保持提交", /** V02：撤销在独立事务内提交，业务拒绝不回滚停用、身份与审计。 */ () => {
  const scene = openScene("V02-拒绝不回滚");
  try {
    const sourceId = enableSource(scene);
    const bound = expectSuccess<RunView>(call(scene.harness.deps, "run.bind", { projectId: scene.projectId,
      taskId: scene.taskId, sourceId, sessionRef: "会话-甲", planRevisionId: scene.plan.id,
      stageId: scene.plan.stages[0]?.id ?? "", assignmentId: scene.assignmentId }));
    revokeGrant(scene);
    const rejected = call(scene.harness.deps, "run.bind", { projectId: scene.projectId, taskId: scene.taskId, sourceId,
      sessionRef: "会话-甲", planRevisionId: scene.plan.id, stageId: scene.plan.stages[1]?.id ?? "",
      assignmentId: scene.assignmentId }, { expectedRevision: bound.run.revision });
    assert.equal(rejected.ok, false);
    const after = facts(scene, sourceId);
    assert.equal(after.enabled, false, "业务拒绝不得把停用回滚成启用");
    assert.equal(after.activeIdentities, 0);
    assert.equal(after.configActive, false);
    assert.equal(auditCount(scene, "source.grantRevoked"), 1, "撤销必须有审计记录");
  } finally {
    closeHarness(scene.harness);
  }
});

test("HTTP 撤销同一次处理内失效采集配置", /** V03：接收端拒绝后配置立即失效，插件不能继续把旧配置当许可。 */ async () => {
  const scene = openScene("V03-接收失效");
  let ingress: Ingress | undefined;
  try {
    const sourceId = enableSource(scene);
    const bound = expectSuccess<RunView>(call(scene.harness.deps, "run.bind", { projectId: scene.projectId,
      taskId: scene.taskId, sourceId, sessionRef: "会话-乙", planRevisionId: scene.plan.id,
      stageId: scene.plan.stages[0]?.id ?? "", assignmentId: scene.assignmentId }));
    const identity = readProtectedConfig(helperScriptPath(), scene.harness.deps.collector!.roots).sourceIdentity;
    ingress = await startIngress(scene.harness.deps.database);
    revokeGrant(scene);
    const response = await fetch(`http://127.0.0.1:${ingress.port}/v1/observation`, { method: "POST",
      headers: { "content-type": "application/json", "x-c01-source-identity": identity },
      body: JSON.stringify({ protocolVersion: "C01/1", sourceId, kind: OBSERVATION_KINDS[1], eventSequence: 1,
        occurredAt: new Date().toISOString(), summary: "工具活动（类别 read）", sessionRef: "会话-乙",
        bindingVersion: { runId: bound.run.id, bindingId: bound.bindings[0]?.id } }) });
    assert.equal(response.status, 403, "撤销授权后必须拒收");
    const after = facts(scene, sourceId);
    assert.equal(after.enabled, false);
    assert.equal(after.activeIdentities, 0);
    assert.equal(after.configActive, false, "同一次处理内配置必须失效");
    assert.equal(after.confirmedCount, 0);
    assert.equal(auditCount(scene, "source.configInvalidated") >= 1, true, "配置失效应有审计");
  } finally {
    await ingress?.close();
    closeHarness(scene.harness);
  }
});

test("启动恢复收口已停用来源的陈旧配置", /** V03：恢复函数不只遍历启用来源，已停用项也要完成配置失效。 */ () => {
  const scene = openScene("V03-恢复收口");
  try {
    const sourceId = enableSource(scene);
    revokeGrant(scene);
    // 模拟旧版本留下的状态：库中已停用、身份撤销，但磁盘配置仍有效。
    scene.harness.deps.database.run("UPDATE source_identity SET revoked_at = ? WHERE source_id = ?",
      [new Date().toISOString(), sourceId]);
    scene.harness.deps.database.run("UPDATE source SET enabled = 0, connection_state = 'unavailable' WHERE id = ?", [sourceId]);
    const before = facts(scene, sourceId);
    assert.equal(before.configActive, true, "前提：磁盘配置仍有效");
    const restored = restoreEnabledSources(scene.harness.deps.database, scene.harness.deps.collector);
    const after = facts(scene, sourceId);
    assert.equal(restored, 0, "没有启用来源可恢复");
    assert.equal(after.enabled, false);
    assert.equal(after.configActive, false, "恢复时要收口已停用来源的陈旧配置");
    assert.equal(after.confirmedCount, 0);
  } finally {
    closeHarness(scene.harness);
  }
});

test("配置写入失败时数据库仍停用且审计可见", /** V03 边界：写配置失败不回滚停用，失败留下可查记录。 */ () => {
  const scene = openScene("V03-写失败");
  try {
    const sourceId = enableSource(scene);
    const brokenCollector = { ...scene.harness.deps.collector!,
      roots: { base: join(scene.harness.workspace, "缺失根"), run: join(scene.harness.workspace, "缺失根", "run") } };
    const deps = { ...scene.harness.deps, collector: brokenCollector };
    revokeGrant(scene);
    const rejected = call(deps, "run.bind", { projectId: scene.projectId, taskId: scene.taskId, sourceId,
      sessionRef: "会话-丙", planRevisionId: scene.plan.id, stageId: scene.plan.stages[0]?.id ?? "",
      assignmentId: scene.assignmentId });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.ok ? "" : rejected.error, "SERVICE_UNAVAILABLE", "配置写失败必须可见");
    const row = scene.harness.deps.database.get<{ enabled: number }>("SELECT enabled FROM source WHERE id = ?", [sourceId]);
    assert.equal(row?.enabled, 0, "写失败不得回滚停用");
    const failures = scene.harness.deps.database.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM audit_record WHERE action = 'source.configInvalidated' AND result = 'failed'");
    assert.equal((failures?.n ?? 0) >= 1, true, "写失败要留下审计");
  } finally {
    closeHarness(scene.harness);
  }
});
