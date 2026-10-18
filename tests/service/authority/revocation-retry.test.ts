import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import { prepareConfigRoot, readCurrentRunPointerState, readProtectedConfig,
  type ConfigRoots } from "../../../packages/collectors/windows/config-store.js";
import { restoreEnabledSources } from "../../../packages/service/sources/source.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, prepareProject,
  prepareRole, prepareTask, type Harness } from "../harness.js";

/** 现场：隔离数据库与真实受保护配置根。 */
interface Scene {
  readonly harness: Harness;
  readonly projectId: string;
  readonly taskId: string;
  readonly assignmentId: string;
  readonly plan: PlanRevision;
  readonly sourceId: string;
  readonly runRevision: number;
}

/** 建立“已启用来源 + 已绑定运行”的真实现场，供写入失败与恢复用例共用。 */
function openScene(name: string): Scene {
  const harness = openHarness();
  const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
  const taskId = prepareTask(harness.deps, projectId, cycleId, name);
  const roleId = prepareRole(harness.deps, projectId, "后端施工");
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
  const plan = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId, documentId: "PLN-H02J",
    versionLabel: "v0.1", content: "写入失败与恢复验证计划。", originNote: "手工录入", parentRevisionId: null,
    stages: [{ name: "第 1 段", sourceLocation: "第 1 段", completionCondition: "完成" },
      { name: "第 2 段", sourceLocation: "第 2 段", completionCondition: "完成" }] }));
  const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: 120 }));
  expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId: source.id,
    sessionRef: "会话-甲", planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "",
    assignmentId: assignment.assignment.id }));
  return { harness, projectId, taskId, assignmentId: assignment.assignment.id, plan, sourceId: source.id,
    runRevision: bound.run.revision };
}

/** 撤销项目目录授权：授权行保留，只写撤销时间。 */
function revokeGrant(scene: Scene): void {
  scene.harness.deps.database.run(
    "UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)",
    [new Date().toISOString(), scene.projectId]);
}

/** 读取当前受保护配置（按本次上下文），返回是否仍可当许可。 */
function configFacts(roots: ConfigRoots): { active: boolean; confirmed: number } {
  const config = readProtectedConfig(helperScriptPath(), roots);
  return { active: config.sourceIdentity.length > 0 && Date.parse(config.expiresAt) > Date.now(),
    confirmed: config.confirmedSessions.length };
}

/** 统计某类审计的结果条数，用于核对失败与成功是否如实记录。 */
function auditCount(scene: Scene, action: string, result: string): number {
  return scene.harness.deps.database.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM audit_record WHERE action = ? AND result = ?", [action, result])?.n ?? 0;
}

/** 用独立 PowerShell 子进程以只读共享打开合成配置：允许读取，禁止替换，直到标准输入结束。 */
async function lockSyntheticFile(file: string, workspace: string): Promise<ChildProcess> {
  const script = join(workspace, "hold-config.ps1");
  writeFileSync(script, "param([string]$Target)\n$handle=[IO.File]::Open($Target,[IO.FileMode]::Open," +
    "[IO.FileAccess]::Read,[IO.FileShare]::Read)\ntry { [Console]::WriteLine('READY'); [Console]::ReadLine() | Out-Null } " +
    "finally { $handle.Dispose() }\n", "utf8");
  const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", script, file],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  await new Promise<void>(/** 必须等到子进程报告已持锁才继续，超时即终止本用例自己的助手。 */ (resolve, reject) => {
    const timer = setTimeout(/** 持锁失败时不继续，直接失败。 */ () => { child.kill(); reject(new Error("LOCK_TIMEOUT")); }, 10000);
    child.stdout?.once("data", /** 只接受固定就绪标记。 */ (data: Buffer) => {
      clearTimeout(timer);
      if (data.toString().includes("READY")) resolve(); else reject(new Error("LOCK_NOT_READY"));
    });
    child.once("error", /** 子进程启动失败即失败。 */ (error) => { clearTimeout(timer); reject(error); });
  });
  return child;
}

/** 释放本用例持有的锁并等待子进程退出。 */
async function unlock(child: ChildProcess): Promise<void> {
  child.stdin?.end("\n");
  await new Promise<void>(/** 只等待本子进程退出。 */ (resolve) => {
    child.once("close", /** 子进程退出后结束等待。 */ () => resolve());
  });
}

test("真实文件占用时替换失败可见且数据库撤销保留", /** V04：锁住配置时撤销必须报失败、记失败审计，不得记成功。 */ async () => {
  const scene = openScene("V04-占用失败");
  let locker: ChildProcess | undefined;
  try {
    const roots = scene.harness.deps.collector!.roots;
    locker = await lockSyntheticFile(join(roots.run, "plugin-config.dat"), scene.harness.workspace);
    revokeGrant(scene);
    const rejected = call(scene.harness.deps, "run.bind", { projectId: scene.projectId, taskId: scene.taskId,
      sourceId: scene.sourceId, sessionRef: "会话-甲", planRevisionId: scene.plan.id,
      stageId: scene.plan.stages[1]?.id ?? "", assignmentId: scene.assignmentId },
      { expectedRevision: scene.runRevision });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.ok ? "" : rejected.error, "SERVICE_UNAVAILABLE", "写失败必须可见");
    const row = scene.harness.deps.database.get<{ enabled: number; config_invalidation_failed: number }>(
      "SELECT enabled, config_invalidation_failed FROM source WHERE id = ?", [scene.sourceId]);
    assert.equal(row?.enabled, 0, "数据库撤销保持");
    assert.equal(row?.config_invalidation_failed, 1, "待补做状态要落库");
    assert.equal(auditCount(scene, "source.configInvalidated", "failed") >= 1, true, "失败必须有审计");
    assert.equal(auditCount(scene, "source.configInvalidated", "succeeded"), 0, "不得记成功");
    assert.equal(configFacts(roots).active, true, "锁住期间配置确实没被替换");
    await unlock(locker);
    locker = undefined;
  } finally {
    if (locker) await unlock(locker);
    closeHarness(scene.harness);
  }
});

test("释放占用后普通写请求补做失效配置", /** V05：锁解除后新的绑定请求即可补做，不需要特殊入口。 */ async () => {
  const scene = openScene("V05-补做");
  let locker: ChildProcess | undefined;
  try {
    const roots = scene.harness.deps.collector!.roots;
    locker = await lockSyntheticFile(join(roots.run, "plugin-config.dat"), scene.harness.workspace);
    revokeGrant(scene);
    const request = { projectId: scene.projectId, taskId: scene.taskId, sourceId: scene.sourceId,
      sessionRef: "会话-甲", planRevisionId: scene.plan.id, stageId: scene.plan.stages[1]?.id ?? "",
      assignmentId: scene.assignmentId };
    assert.equal(call(scene.harness.deps, "run.bind", request, { expectedRevision: scene.runRevision }).ok, false);
    await unlock(locker);
    locker = undefined;
    call(scene.harness.deps, "run.bind", request, { expectedRevision: scene.runRevision });
    const after = configFacts(roots);
    assert.equal(after.active, false, "普通写请求应补做配置失效");
    assert.equal(after.confirmed, 0);
    const row = scene.harness.deps.database.get<{ config_invalidation_failed: number; config_invalidated_at: string | null }>(
      "SELECT config_invalidation_failed, config_invalidated_at FROM source WHERE id = ?", [scene.sourceId]);
    assert.equal(row?.config_invalidation_failed, 0, "补做成功后清除待补做标记");
    assert.equal(typeof row?.config_invalidated_at, "string");
  } finally {
    if (locker) await unlock(locker);
    closeHarness(scene.harness);
  }
});

test("明确失败后恢复正常上下文即可补做失效", /** V05：上下文故障解除后，普通请求补做成功并清除待补做标记。 */ () => {
  const scene = openScene("V05-故障解除");
  try {
    const roots = scene.harness.deps.collector!.roots;
    revokeGrant(scene);
    const broken = { ...scene.harness.deps, collector: { ...scene.harness.deps.collector!,
      roots: { base: join(scene.harness.workspace, "缺失根"), run: join(scene.harness.workspace, "缺失根", "run") } } };
    const request = { projectId: scene.projectId, taskId: scene.taskId, sourceId: scene.sourceId,
      sessionRef: "会话-甲", planRevisionId: scene.plan.id, stageId: scene.plan.stages[1]?.id ?? "",
      assignmentId: scene.assignmentId };
    const failed = call(broken, "run.bind", request, { expectedRevision: scene.runRevision });
    assert.equal(failed.ok ? "" : failed.error, "SERVICE_UNAVAILABLE");
    assert.equal(configFacts(roots).active, true, "上下文故障期间旧配置仍在");
    call(scene.harness.deps, "run.bind", request, { expectedRevision: scene.runRevision });
    assert.equal(configFacts(roots).active, false, "恢复正确上下文后应补做成功");
    assert.equal(configFacts(roots).confirmed, 0);
  } finally {
    closeHarness(scene.harness);
  }
});

test("新运行目录恢复时按指针失效旧配置", /** V06：模拟旧版本遗留状态——库已撤销、无待补做标记、指针仍指向有效旧配置，
 *  启动先建新运行目录后，恢复必须按 current-run 指针让旧许可失效，不能因新目录为空就当成已收口。 */ () => {
  const scene = openScene("V06-新目录恢复");
  try {
    const collector = scene.harness.deps.collector!;
    revokeGrant(scene);
    // 旧版本遗留：撤销已落库、身份已撤销、配置仍有效，但没有待补做标记。
    scene.harness.deps.database.run("UPDATE source_identity SET revoked_at = ? WHERE source_id = ?",
      [new Date().toISOString(), scene.sourceId]);
    scene.harness.deps.database.run(
      "UPDATE source SET enabled = 0, connection_state = 'unavailable', config_invalidation_failed = 0 WHERE id = ?",
      [scene.sourceId]);
    assert.equal(configFacts(collector.roots).active, true, "前提：旧配置仍有效");
    const nextRoots = prepareConfigRoot(collector.helperScript, collector.roots.base);
    assert.notEqual(nextRoots.run, collector.roots.run, "启动会创建新的运行目录");
    restoreEnabledSources(scene.harness.deps.database, { ...collector, roots: nextRoots });
    const pointer = readCurrentRunPointerState(collector.roots.base);
    assert.ok(pointer, "指针必须可读");
    const pointed = readProtectedConfig(collector.helperScript, { base: collector.roots.base, run: pointer.run });
    const active = pointed.sourceIdentity.length > 0 && Date.parse(pointed.expiresAt) > Date.now();
    assert.equal(active, false, "按指针读取到的配置必须已失效");
    assert.equal(pointed.confirmedSessions.length, 0);
  } finally {
    closeHarness(scene.harness);
  }
});

test("正常启停后配置保持有效", /** 正例：授权有效时启停不受补偿逻辑影响，配置在启用后仍有效。 */ () => {
  const scene = openScene("V05-正例");
  try {
    const roots = scene.harness.deps.collector!.roots;
    const off = expectSuccess<Source>(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId: scene.sourceId, enabled: false },
      { expectedRevision: scene.harness.deps.database.get<{ revision: number }>(
        "SELECT revision FROM source WHERE id = ?", [scene.sourceId])!.revision }));
    assert.equal(configFacts(roots).active, false, "停用后配置失效");
    expectSuccess<Source>(call(scene.harness.deps, "source.setEnabled", { projectId: scene.projectId,
      sourceId: scene.sourceId, enabled: true }, { expectedRevision: off.revision }));
    assert.equal(configFacts(roots).active, true, "重新启用后配置有效");
    const row = scene.harness.deps.database.get<{ config_invalidated_at: string | null;
      config_invalidation_failed: number }>("SELECT config_invalidated_at, config_invalidation_failed FROM source WHERE id = ?",
      [scene.sourceId]);
    assert.equal(row?.config_invalidation_failed, 0);
    assert.equal(row?.config_invalidated_at, null, "写回有效配置后清除失效时间");
  } finally {
    closeHarness(scene.harness);
  }
});
