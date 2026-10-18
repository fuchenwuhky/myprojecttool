import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { SourceReadResult } from "../../../packages/contracts/identity/source.js";
import { apply } from "../../../packages/collectors/dsh/plugin/entry.js";
import { waitForSnapshot } from "../../collector/refresh-ready.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, preparePlan,
  prepareProject, prepareRole, prepareTask } from "../harness.js";
import type { ServiceDeps } from "../../../packages/service/runtime/dispatch.js";

/** 受控插件上下文：只记录事件监听器，不接触真实宿主。 */
function stubContext(events: Map<string, (...args: unknown[]) => void>) {
  return { on: /** 记录事件名与监听器供测试直接触发。 */ (event: string, listener: (...args: unknown[]) => void) => {
    events.set(event, listener);
  } };
}

/** 把随包助手放到编译后的插件入口旁，复现打包版布局；超时即失败，不无限等待。 */
async function waitForObservation(deps: ServiceDeps, projectId: string): Promise<ObservationPage> {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const page = expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId }));
    if (page.items.length > 0) return page;
    await new Promise(/** 短暂等待后重试。 */ (resolve) => setTimeout(resolve, 200));
  }
  throw new Error("OBSERVATION_TIMEOUT");
}

/** 换一个未在已确认集合中的会话编号发送事件，断言观察数不变（未确认会话不得上报）。 */
async function expectUnconfirmedSessionIgnored(events: Map<string, (...args: unknown[]) => void>, deps: ServiceDeps,
  projectId: string, allowedRoot: string): Promise<void> {
  events.get("session/event")?.({ header: { id: "会话-未确认", cwd: allowedRoot, createdAt: new Date().toISOString() } },
    { type: "tool/call", seq: 8, time: "2026-10-14T00:00:01.000Z", data: { name: "read" } });
  await new Promise(/** 让可能的异步发送有机会发生。 */ (resolve) => setTimeout(resolve, 300));
  const after = expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId }));
  assert.equal(after.items.length, 1);
}

test("插件本体对真实服务跑通候选与观察两条路径", /** 验证投影、队列与传输把白名单摘要真正送达并正确归属。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const plan = preparePlan(harness.deps, taskId);
    ingress = await startIngress(harness.deps.database);
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const deps: ServiceDeps = { ...harness.deps,
      collector: { helperScript: helperScriptPath(), roots, ingressPort: ingress.port } };
    const allowedRoot = harness.workspace;
    const source = expectSuccess<{ id: string }>(call(deps, "source.register", { projectId, toolName: "DeepSeek Harness",
      toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot, discoverySeconds: 120 }));
    expectSuccess(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
    const events = new Map<string, (...args: unknown[]) => void>();
    const runtime = apply(stubContext(events), { configRef: roots.base, sourceId: source.id });
    // 首次刷新在并行负载下可能因助手未就绪而失败：有界重试并越过失败退避，再进入候选与观察两条路径。
    await waitForSnapshot(runtime);
    const header = { id: "会话-插件", cwd: allowedRoot, createdAt: new Date().toISOString() };
    events.get("session/created")?.({ header });
    const deadline = Date.now() + 8000;
    let candidates = 0;
    while (Date.now() < deadline && candidates === 0) {
      const read = expectSuccess<SourceReadResult>(call(deps, "source.read", { projectId, sourceId: source.id }));
      candidates = read.discovery.candidates.length;
      if (candidates === 0) await new Promise(/** 短暂等待候选送达。 */ (resolve) => setTimeout(resolve, 200));
    }
    assert.equal(candidates, 1);
    const bound = expectSuccess<RunView>(call(deps, "run.bind", { projectId, taskId, sourceId: source.id,
      sessionRef: "会话-插件", planRevisionId: plan.revisionId, stageId: plan.stageIds[0] ?? "",
      assignmentId: assignment.assignment.id }));
    await waitForSnapshot(runtime, { force: true, until: /** 快照已包含刚绑定的会话。 */ (item) =>
      item.confirmedSessions.includes("会话-插件") });
    events.get("session/event")?.({ header }, { type: "tool/call", seq: 7, time: "2026-10-14T00:00:00.000Z",
      data: { name: "read" } });
    const page = await waitForObservation(deps, projectId);
    assert.equal(page.items.length, 1);
    const item = page.items[0];
    assert.equal(item?.kind, "tool_activity");
    assert.equal(item?.eventSequence, 7);
    assert.equal(item?.sessionRef, "会话-插件");
    assert.equal(item?.summary, "工具活动（类别 read）");
    assert.equal(item?.pendingReview, false);
    assert.equal(item?.bindingId, bound.bindings[0]?.id);
    assert.equal(item?.taskId, taskId);
    await expectUnconfirmedSessionIgnored(events, deps, projectId, allowedRoot);
  } finally {
    await ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});
