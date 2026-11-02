import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { OBSERVATION_KINDS } from "../../../packages/contracts/observation/observation.js";
import type { ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { SourceReadResult } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import { readCurrentRunPointerStateAsync, readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { apply } from "../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, requestRefresh } from "../../../packages/collectors/dsh/plugin/runtime.js";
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

/** 直接向接收入口投递一条观察，返回状态码；用于验证服务端自己的门禁而不是插件侧过滤。 */
async function postObservation(port: number, identity: string, sourceId: string, sessionRef: string): Promise<number> {
  const response = await fetch(`http://127.0.0.1:${port}/v1/observation`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-c01-source-identity": identity },
    body: JSON.stringify({ protocolVersion: "C01/1", sourceId, kind: OBSERVATION_KINDS[1], eventSequence: 1,
      occurredAt: new Date().toISOString(), summary: "工具活动（类别 read）", sessionRef, bindingVersion: null })
  });
  return response.status;
}

/** 建立「已启用来源 + 已绑定会话」的真实现场，返回入口、身份与已确认会话编号。 */
async function openBoundSource(harness: ReturnType<typeof openHarness>): Promise<{ ingress: Ingress; deps: ServiceDeps;
  projectId: string; taskId: string; runRevision: number; sourceId: string; identity: string; confirmedSession: string;
  plan: ReturnType<typeof preparePlan>; assignment: ReturnType<typeof prepareAssignment>;
  roots: { base: string; run: string };
  runtime: ReturnType<typeof apply>; events: Map<string, (...args: unknown[]) => void> }> {
  const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
  const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
  const roleId = prepareRole(harness.deps, projectId, "后端施工");
  const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
  const plan = preparePlan(harness.deps, taskId);
  const ingress = await startIngress(harness.deps.database);
  const roots = harness.deps.collector?.roots;
  assert.ok(roots);
  const deps: ServiceDeps = { ...harness.deps,
    collector: { helperScript: helperScriptPath(), roots, ingressPort: ingress.port } };
  const source = expectSuccess<{ id: string }>(call(deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot: harness.workspace, discoverySeconds: 120 }));
  expectSuccess(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
  const events = new Map<string, (...args: unknown[]) => void>();
  const runtime = apply(stubContext(events), { configRef: roots.base, sourceId: source.id });
  await awaitRefresh(runtime);
  const header = { id: "会话-门禁", cwd: harness.workspace, createdAt: new Date().toISOString() };
  events.get("session/created")?.({ header });
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const page = expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId }));
    if (page.items.length > 0) break;
    await new Promise(/** 等待候选确认与首次观察落地。 */ (resolve) => setTimeout(resolve, 200));
  }
  const candidateDeadline = Date.now() + 12000;
  let candidates = 0;
  while (Date.now() < candidateDeadline && candidates === 0) {
    candidates = expectSuccess<SourceReadResult>(call(deps, "source.read", { projectId, sourceId: source.id }))
      .discovery.candidates.length;
    if (candidates === 0) await new Promise(/** 短暂等待候选送达。 */ (resolve) => setTimeout(resolve, 200));
  }
  assert.equal(candidates, 1, "候选应在发现窗口内送达");
  const bound = expectSuccess<RunView>(call(deps, "run.bind", { projectId, taskId, sourceId: source.id, sessionRef: header.id,
    planRevisionId: plan.revisionId, stageId: plan.stageIds[0] ?? "", assignmentId: assignment.assignment.id }));
  // 绑定会改写受保护配置，但插件快照仍处于成功缓存期内，必须强制刷新一次才能看到已确认集合。
  requestRefresh(runtime, { force: true });
  await awaitRefresh(runtime);
  const config = readProtectedConfig(helperScriptPath(), roots);
  return { ingress, deps, projectId, sourceId: source.id, identity: config.sourceIdentity,
    confirmedSession: header.id, runtime, events, taskId, runRevision: bound.run.revision, plan, assignment, roots };
}

test("未确认会话的观察被受理但不归属任何绑定", /** 验证已定方向 A：候选会话的观察入库、不进入任务或绑定归属。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const before = expectSuccess<ObservationPage>(call(opened.deps, "observation.list",
      { projectId: opened.projectId }));
    const status = await postObservation(opened.ingress.port, opened.identity, opened.sourceId, "会话-从未确认");
    assert.equal(status, 200, `按已定方向 A：未确认会话的观察应被受理，实际状态码 ${status}`);
    const after = expectSuccess<ObservationPage>(call(opened.deps, "observation.list",
      { projectId: opened.projectId }));
    assert.equal(after.items.length, before.items.length + 1, "按已定方向 A：观察应入库");
    const stored = after.items.find(/** 取刚入库的那条观察。 */ (item) => item.sessionRef === "会话-从未确认");
    assert.equal(stored?.taskId, null, "未确认会话的观察不得归属任务");
    assert.equal(stored?.bindingId, null, "未确认会话的观察不得归属绑定");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("来源停用后旧身份与旧会话都被入口拒绝", /** 验证停用来源后旧身份不能继续投递。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const projectId = opened.projectId;
    const allowed = await postObservation(opened.ingress.port, opened.identity, opened.sourceId, opened.confirmedSession);
    assert.equal(allowed < 400, true, `已确认会话在启用状态下应可投递，实际状态码 ${allowed}`);
    expectSuccess(call(opened.deps, "source.setEnabled", { projectId, sourceId: opened.sourceId, enabled: false },
      { expectedRevision: 2 }));
    const denied = await postObservation(opened.ingress.port, opened.identity, opened.sourceId, opened.confirmedSession);
    assert.ok(denied >= 400, `停用后旧身份应被拒绝，实际状态码 ${denied}`);
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("接收端离线时事件保留在队列，不立即计缺口也不计已发送", /** 验证停应用后事件留在队列等待补送，而不是几秒内被丢弃。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const sentBefore = opened.runtime.counters.sent;
    opened.ingress.close();
    ingress = undefined;
    opened.events.get("session/event")?.({ header: { id: opened.confirmedSession, cwd: harness.workspace,
      createdAt: new Date().toISOString() } },
      { type: "tool/call", seq: 21, time: new Date().toISOString(), data: { name: "read" } });
    const deadline = Date.now() + 12000;
    let items = 0;
    while (Date.now() < deadline) {
      items = (opened.runtime.health.queue as { items?: number } | undefined)?.items ?? 0;
      if (items >= 1) break;
      await new Promise(/** 等待事件进入待发队列。 */ (resolve) => setTimeout(resolve, 200));
    }
    assert.ok(items >= 1, `离线事件应保留在队列：${JSON.stringify(opened.runtime.health)}`);
    assert.equal((opened.runtime.health.queue as { gaps?: number } | undefined)?.gaps ?? 0, 0,
      "离线时间短于重试窗口时不应计缺口");
    assert.equal(opened.runtime.counters.sent, sentBefore, "离线期间不应计入已发送");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

/** 轮询到观察条数达到期望值；超时即失败，不无限等待。 */
async function waitForCount(deps: ServiceDeps, projectId: string, expected: number): Promise<ObservationPage> {
  const deadline = Date.now() + 12000;
  let page = expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId }));
  while (Date.now() < deadline && page.items.length < expected) {
    await new Promise(/** 短暂等待后重试。 */ (resolve) => setTimeout(resolve, 200));
    page = expectSuccess<ObservationPage>(call(deps, "observation.list", { projectId }));
  }
  return page;
}

test("同一任务内切换阶段后新观察归属新绑定，旧观察不被改写", /** 验证阶段切换的观察归属矩阵。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const header = { id: opened.confirmedSession, cwd: harness.workspace, createdAt: new Date().toISOString() };
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 41, time: new Date().toISOString(),
      data: { name: "read" } });
    const first = await waitForCount(opened.deps, opened.projectId, 1);
    const bindingBefore = first.items.find(/** 取切换前的事件。 */ (item) => item.eventSequence === 41)?.bindingId ?? null;
    assert.ok(bindingBefore, "切换前应有绑定");
    const nextStage = opened.plan.stageIds[1] ?? opened.plan.stageIds[0] ?? "";
    const switched = call(opened.deps, "run.bind", { projectId: opened.projectId, taskId: opened.taskId,
      sourceId: opened.sourceId, sessionRef: opened.confirmedSession, planRevisionId: opened.plan.revisionId,
      stageId: nextStage, assignmentId: opened.assignment.assignment.id },
      { expectedRevision: opened.runRevision });
    assert.equal(switched.ok, true, `同一任务内切换阶段应被接受：${switched.ok === true ? "" : switched.error}`);
    requestRefresh(opened.runtime, { force: true });
    await awaitRefresh(opened.runtime);
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 42, time: new Date().toISOString(),
      data: { name: "read" } });
    const both = await waitForCount(opened.deps, opened.projectId, 2);
    const latest = both.items.find(/** 取切换后的事件。 */ (item) => item.eventSequence === 42);
    const earlier = both.items.find(/** 取切换前的事件。 */ (item) => item.eventSequence === 41);
    assert.equal(latest?.taskId, opened.taskId, "切换后仍应归属同一任务");
    assert.notEqual(latest?.bindingId, bindingBefore, "切换后的观察应归属新绑定");
    assert.equal(earlier?.bindingId, bindingBefore, "切换前的观察不应被改写");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("接收端恢复后补送离线事件且不重复", /** 验证恢复后按原事件身份补送，接收端去重不新增观察。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    const header = { id: opened.confirmedSession, cwd: harness.workspace, createdAt: new Date().toISOString() };
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 51, time: new Date().toISOString(),
      data: { name: "read" } });
    const first = await waitForCount(opened.deps, opened.projectId, 1);
    assert.equal(first.items.length >= 1, true, "恢复前应已有一次送达");
    opened.ingress.close();
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 52, time: new Date().toISOString(),
      data: { name: "read" } });
    const queuedDeadline = Date.now() + 12000;
    while (Date.now() < queuedDeadline
      && ((opened.runtime.health.queue as { items?: number } | undefined)?.items ?? 0) < 1) {
      await new Promise(/** 等待离线事件进入队列。 */ (resolve) => setTimeout(resolve, 200));
    }
    assert.ok(((opened.runtime.health.queue as { items?: number } | undefined)?.items ?? 0) >= 1, "离线事件应保留");
    assert.equal((opened.runtime.health.queue as { gaps?: number } | undefined)?.gaps ?? 0, 0, "短时离线不计缺口");
    // 恢复：在新端口重启接收端，重新启用来源以改写配置（含新端口），再强制刷新插件快照。
    ingress = await startIngress(harness.deps.database);
    const deps: ServiceDeps = { ...opened.deps,
      collector: { helperScript: helperScriptPath(), roots: opened.roots, ingressPort: ingress.port } };
    expectSuccess(call(deps, "source.setEnabled", { projectId: opened.projectId, sourceId: opened.sourceId,
      enabled: false }, { expectedRevision: 2 }));
    expectSuccess(call(deps, "source.setEnabled", { projectId: opened.projectId, sourceId: opened.sourceId,
      enabled: true }, { expectedRevision: 3 }));
    requestRefresh(opened.runtime, { force: true });
    await awaitRefresh(opened.runtime);
    const recovered = await waitForCount(deps, opened.projectId, 2);
    assert.equal(recovered.items.length >= 2, true, "恢复后应补送离线事件");
    assert.equal((opened.runtime.health.queue as { gaps?: number } | undefined)?.gaps ?? 0, 0, "补送成功不计缺口");
    const duplicate = recovered.items.filter(/** 找重复计数的观察。 */ (item) => item.duplicateCount > 0);
    assert.equal(duplicate.length, 0, "补送不应产生重复计数");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("观察摘要不含事件参数或正文内容", /** 验证内容边界：只落白名单摘要，不复制参数、命令或正文。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const secret = "正文内容应被丢弃-9f3a";
    const header = { id: opened.confirmedSession, cwd: harness.workspace, createdAt: new Date().toISOString() };
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 61, time: new Date().toISOString(),
      data: { name: "read", content: secret, command: `type ${secret}`, output: secret } });
    const page = await waitForCount(opened.deps, opened.projectId, 1);
    const item = page.items.find(/** 取本次事件。 */ (entry) => entry.eventSequence === 61);
    assert.equal(item?.summary, "工具活动（类别 read）", "摘要应为白名单格式");
    assert.equal(JSON.stringify(page.items).includes(secret), false, "入库内容不得包含事件正文");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("离线期间的多次失败不丢事件，恢复后全部送达且不重复", /** 验证离线多事件全部补送，数量准确且无重复计数。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    const header = { id: opened.confirmedSession, cwd: harness.workspace, createdAt: new Date().toISOString() };
    opened.events.get("session/event")?.({ header }, { type: "tool/call", seq: 71, time: new Date().toISOString(),
      data: { name: "read" } });
    const before = await waitForCount(opened.deps, opened.projectId, 1);
    opened.ingress.close();
    for (const seq of [72, 73, 74]) {
      opened.events.get("session/event")?.({ header }, { type: "tool/call", seq, time: new Date().toISOString(),
        data: { name: "read" } });
    }
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline
      && ((opened.runtime.health.queue as { items?: number } | undefined)?.items ?? 0) < 3) {
      await new Promise(/** 等待三条离线事件进入队列。 */ (resolve) => setTimeout(resolve, 200));
    }
    const health = opened.runtime.health.queue as { items?: number; gaps?: number } | undefined;
    assert.ok((health?.items ?? 0) >= 3, `三条离线事件都应保留，实际 ${health?.items ?? 0}`);
    assert.equal(health?.gaps ?? 0, 0, "离线期间不应计缺口");
    const offline = expectSuccess<ObservationPage>(call(opened.deps, "observation.list", { projectId: opened.projectId }));
    assert.equal(offline.items.length, before.items.length, "离线期间不应有观察入库");
    ingress = await startIngress(harness.deps.database);
    const deps: ServiceDeps = { ...opened.deps,
      collector: { helperScript: helperScriptPath(), roots: opened.roots, ingressPort: ingress.port } };
    expectSuccess(call(deps, "source.setEnabled", { projectId: opened.projectId, sourceId: opened.sourceId,
      enabled: false }, { expectedRevision: 2 }));
    expectSuccess(call(deps, "source.setEnabled", { projectId: opened.projectId, sourceId: opened.sourceId,
      enabled: true }, { expectedRevision: 3 }));
    requestRefresh(opened.runtime, { force: true });
    await awaitRefresh(opened.runtime);
    const after = await waitForCount(deps, opened.projectId, 4);
    assert.equal(after.items.length, 4, "恢复后应恰好四条观察");
    const duplicate = after.items.filter(/** 找重复计数的观察。 */ (item) => item.duplicateCount > 0);
    assert.equal(duplicate.length, 0, "补送不应产生重复计数");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("接收端拒绝非白名单摘要，且不入库", /** 验证接收端自己检查内容：自由文本摘要被拒。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const before = expectSuccess<ObservationPage>(call(opened.deps, "observation.list", { projectId: opened.projectId }));
    const response = await fetch(`http://127.0.0.1:${opened.ingress.port}/v1/observation`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-c01-source-identity": opened.identity },
      body: JSON.stringify({ protocolVersion: "C01/1", sourceId: opened.sourceId, kind: OBSERVATION_KINDS[1],
        eventSequence: 91, occurredAt: new Date().toISOString(), summary: "原始正文片段-应被拒绝",
        sessionRef: opened.confirmedSession, bindingVersion: null })
    });
    assert.equal(response.status, 400, `非白名单摘要应被拒绝，实际状态码 ${response.status}`);
    const after = expectSuccess<ObservationPage>(call(opened.deps, "observation.list", { projectId: opened.projectId }));
    assert.equal(after.items.length, before.items.length, "非白名单摘要不得入库");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("已确认会话切换阶段后仍保持已核对", /** 验证 F05：确认事实是持久记录，合法阶段切换不得降级为未核对。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const nextStage = opened.plan.stageIds[1] ?? opened.plan.stageIds[0] ?? "";
    const switched = call(opened.deps, "run.bind", { projectId: opened.projectId, taskId: opened.taskId,
      sourceId: opened.sourceId, sessionRef: opened.confirmedSession, planRevisionId: opened.plan.revisionId,
      stageId: nextStage, assignmentId: opened.assignment.assignment.id },
      { expectedRevision: opened.runRevision });
    assert.equal(switched.ok, true, `阶段切换应被接受：${switched.ok === true ? "" : switched.error}`);
    const row = harness.deps.database.get<{ session_check: string }>(
      "SELECT session_check FROM run WHERE source_id = ? AND session_ref = ?",
      [opened.sourceId, opened.confirmedSession]);
    assert.equal(row?.session_check, "verified", "阶段切换后已确认会话应保持 verified");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});

test("从未被发现的会话不得进入已确认采集集合", /** 验证 F04b：绑定未发现会话只产生声明式运行，不获得已确认通道。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    const neverDiscovered = "会话-从未发现";
    const bound = call(opened.deps, "run.bind", { projectId: opened.projectId, taskId: opened.taskId,
      sourceId: opened.sourceId, sessionRef: neverDiscovered, planRevisionId: opened.plan.revisionId,
      stageId: opened.plan.stageIds[0] ?? "", assignmentId: opened.assignment.assignment.id });
    const row = harness.deps.database.get<{ session_check: string }>(
      "SELECT session_check FROM run WHERE source_id = ? AND session_ref = ?", [opened.sourceId, neverDiscovered]);
    const pointer = await readCurrentRunPointerStateAsync(opened.roots.base);
    const config = pointer === null ? null
      : readProtectedConfig(helperScriptPath(), { base: opened.roots.base, run: pointer.run });
    process.stdout.write(`F04B_DIAG ${JSON.stringify({ bindOk: bound.ok === true,
      bindError: bound.ok === true ? null : bound.error, sessionCheck: row?.session_check ?? null,
      confirmed: config === null ? null : config.confirmedSessions })}\n`);
    assert.equal(row?.session_check, "declared", "未发现会话的运行应为声明式");
    assert.equal(config?.confirmedSessions.includes(neverDiscovered) ?? false, false, "声明式运行不得进入已确认集合");
    assert.equal(config?.confirmedSessions.includes(opened.confirmedSession) ?? false, true, "已核对会话应在集合内");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});
test("数字事件时间被转成 ISO 并写入 occurred_at", /** 验证宿主 epoch 毫秒经插件转换后入库为 ISO，且与取得时间同量级。 */ async () => {
  const harness = openHarness();
  const packagedHelper = fileURLToPath(new URL("../../../../tests/packages/collectors/dsh/plugin/protect.ps1", import.meta.url));
  copyFileSync(helperScriptPath(), packagedHelper);
  let ingress: Ingress | undefined;
  try {
    const opened = await openBoundSource(harness);
    ingress = opened.ingress;
    // 数字时间用「一分钟前」而不是写死的旧日期：断言仍核「同一时刻的 ISO」与「与取得时间同量级」，
    // 不随运行日期漂移（旧写法 Date.UTC(2026,9,19) 在 24 小时后必然失败）。
    const fixed = Date.now() - 60_000;
    opened.events.get("session/event")?.({ header: { id: opened.confirmedSession, cwd: harness.workspace,
      createdAt: new Date().toISOString() } },
      { type: "tool/call", seq: 901, time: fixed, data: { name: "read" } });
    const page = await waitForCount(opened.deps, opened.projectId, 1);
    const row = page.items.find(/** 取这条按数字时间上报的观察。 */ (item) => item.eventSequence === 901);
    assert.equal(row?.occurredAt, new Date(fixed).toISOString(), "occurred_at 应为同一时刻的 ISO");
    const receivedAt = row?.receivedAt ? new Date(row.receivedAt).getTime() : 0;
    assert.equal(Math.abs(receivedAt - fixed) < 24 * 60 * 60 * 1000, true, "事件时间应与取得时间同量级");
  } finally {
    ingress?.close();
    closeHarness(harness);
    rmSync(packagedHelper, { force: true });
  }
});
