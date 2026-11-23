import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname } from "node:path";
import { join } from "node:path";
import type { Source, SourceReadResult } from "../../../packages/contracts/identity/source.js";
import type { RunView } from "../../../packages/contracts/observation/run.js";
import type { PlanRevision } from "../../../packages/contracts/project/plan.js";
import { readProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareAssignment, prepareProject,
  prepareRole, prepareTask, type Harness } from "../harness.js";

/** 计划三阶段的测试输入；只含项目专用测试文字。 */
const stages = [
  { name: "读取样例", sourceLocation: "验证计划原文 第 1 段", completionCondition: "样例文件被真实读取并留下结果" },
  { name: "核对阶段归属", sourceLocation: "验证计划原文 第 2 段", completionCondition: "阶段归属与来源一致且标出人工性质" },
  { name: "检查留存结果", sourceLocation: "验证计划原文 第 3 段", completionCondition: "留存结果可重开核对" }
];

/** 读取本次运行的受保护配置以取得观察身份；插件走的就是这条路径。 */
function readIdentity(harness: Harness): string {
  const roots = harness.deps.collector?.roots;
  if (!roots) throw new Error("CONFIG_ROOT_MISSING");
  return readProtectedConfig(helperScriptPath(), roots).sourceIdentity;
}

/** 一次候选会话提交的占位内容；只含最少元信息，不含会话正文。 */
function candidate(sourceId: string, sessionRef: string, details: { cwd: string; createdAt: string; origin?: string }): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, sessionRef, normalizedCwd: details.cwd, createdAt: details.createdAt,
    origin: details.origin ?? "created" };
}

/** 登记一个带发现窗口的来源并启用，返回来源编号与已授权目录。 */
function prepareDiscoveringSource(harness: Harness, projectId: string, seconds: number | null): { sourceId: string; allowedRoot: string } {
  const allowedRoot = join(harness.workspace, "验证 项目目录");
  mkdirSync(allowedRoot);
  const source = expectSuccess<Source>(call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness",
    toolVersion: "0.2.0-rc.2", entryKind: "desktop-plugin", allowedRoot, discoverySeconds: seconds }));
  expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return { sourceId: source.id, allowedRoot };
}

test("发现窗口内的新会话成为候选，人工确认后绑定为已核对会话", /** 验证候选接收、重复提交、多候选与确认升级。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    const taskId = prepareTask(harness.deps, projectId, cycleId, "任务甲");
    const roleId = prepareRole(harness.deps, projectId, "后端施工");
    const assignment = prepareAssignment(harness.deps, projectId, { taskId, roleId, displayName: "执行者甲" });
    const plan = expectSuccess<PlanRevision>(call(harness.deps, "plan.saveRevision", { taskId,
      documentId: "PLN-C01-VERIFY", versionLabel: "v0.1", content: "验证用计划核对文本。", originNote: "手工录入",
      parentRevisionId: null, stages }));
    const prepared = prepareDiscoveringSource(harness, projectId, 120);
    ingress = await startIngress(harness.deps.database);
    const url = `http://127.0.0.1:${ingress.port}/v1/session-candidate`;
    const headers = { "content-type": "application/json", "x-c01-source-identity": readIdentity(harness) };
    const createdAt = new Date().toISOString();
    const first = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(candidate(prepared.sourceId, "会话-甲", { cwd: prepared.allowedRoot, createdAt })) });
    assert.equal(first.status, 200);
    const firstId = (await first.json() as { candidateId: string }).candidateId;
    const again = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(candidate(prepared.sourceId, "会话-甲", { cwd: prepared.allowedRoot, createdAt })) });
    assert.equal((await again.json() as { candidateId: string }).candidateId, firstId);
    const second = await fetch(url, { method: "POST", headers,
      body: JSON.stringify(candidate(prepared.sourceId, "会话-乙", { cwd: prepared.allowedRoot, createdAt })) });
    assert.equal(second.status, 200);
    const discovered = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    assert.equal(discovered.discovery.windowExpiresAt !== null, true);
    assert.equal(discovered.discovery.candidates.length, 2);
    assert.equal(discovered.discovery.candidates.every(/** 确认前都是未确认候选。 */ (item) => item.confirmedAt === null), true);
    const bound = expectSuccess<RunView>(call(harness.deps, "run.bind", { projectId, taskId, sourceId: prepared.sourceId,
      sessionRef: "会话-甲", planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "",
      assignmentId: assignment.assignment.id }));
    assert.equal(bound.run.sessionCheck, "verified");
    const confirmed = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    const confirmedCandidate = confirmed.discovery.candidates.find(/** 定位已确认候选。 */ (item) => item.sessionRef === "会话-甲");
    assert.equal(confirmedCandidate?.confirmedAt !== null, true);
    harness.deps.database.run("UPDATE source SET discovery_expires_at = ? WHERE id = ?", ["2000-01-01T00:00:00.000Z", prepared.sourceId]);
    const afterExpiry = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    assert.equal(afterExpiry.discovery.candidates.length, 1);
    assert.equal(afterExpiry.discovery.candidates[0]?.sessionRef, "会话-甲");
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("错误目录、旧会话与窗口外候选都被拒绝", /** 验证目录不符、来源不是新会话与窗口外候选各自返回稳定编号。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const prepared = prepareDiscoveringSource(harness, projectId, 120);
    ingress = await startIngress(harness.deps.database);
    const url = `http://127.0.0.1:${ingress.port}/v1/session-candidate`;
    const headers = { "content-type": "application/json", "x-c01-source-identity": readIdentity(harness) };
    const createdAt = new Date().toISOString();
    const wrongCwd = await fetch(url, { method: "POST", headers, body: JSON.stringify(candidate(prepared.sourceId, "会话-丙",
      { cwd: join(harness.workspace, "其他目录"), createdAt })) });
    assert.equal(wrongCwd.status, 403);
    assert.equal((await wrongCwd.json() as { error: string }).error, "SCOPE_DENIED");
    const resumed = await fetch(url, { method: "POST", headers, body: JSON.stringify(candidate(prepared.sourceId, "会话-丁",
      { cwd: prepared.allowedRoot, createdAt, origin: "resumed" })) });
    assert.equal(resumed.status, 400);
    const subsession = await fetch(url, { method: "POST", headers, body: JSON.stringify(candidate(prepared.sourceId, "会话-庚",
      { cwd: prepared.allowedRoot, createdAt, origin: "subsession" })) });
    assert.equal(subsession.status, 400);
    const oldSession = await fetch(url, { method: "POST", headers, body: JSON.stringify(candidate(prepared.sourceId, "会话-戊",
      { cwd: prepared.allowedRoot, createdAt: "2020-01-01T00:00:00.000Z" })) });
    assert.equal(oldSession.status, 403);
    assert.equal((await oldSession.json() as { error: string }).error, "SOURCE_UNVERIFIED");
    const extraField = await fetch(url, { method: "POST", headers, body: JSON.stringify({ ...candidate(prepared.sourceId,
      "会话-辛", { cwd: prepared.allowedRoot, createdAt }), transcript: "占位正文" }) });
    assert.equal(extraField.status, 400);
    const discovered = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    assert.equal(discovered.discovery.candidates.length, 0);
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("没有发现窗口时候选被拒绝", /** 验证未登记窗口的来源不接受任何候选会话。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const prepared = prepareDiscoveringSource(harness, projectId, null);
    const initial = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    assert.notEqual(initial.discovery.windowExpiresAt, null, "启用时按已批准默认值打开发现窗口");
    // d8bf786 起「启用来源即默认开 120 秒窗」，登记时不给 seconds 也会开窗；本用例要测的仍是
    // 「没有窗口时候选被拒绝」，因此先校验默认开窗有效，再显式清掉窗口字段，验证无有效窗口时仍拒绝候选。
    harness.deps.database.run("UPDATE source SET discovery_started_at = NULL, discovery_expires_at = NULL WHERE id = ?",
      [prepared.sourceId]);
    const source = expectSuccess<SourceReadResult>(call(harness.deps, "source.read", { projectId, sourceId: prepared.sourceId }));
    assert.equal(source.discovery.windowExpiresAt, null);
    ingress = await startIngress(harness.deps.database);
    const response = await fetch(`http://127.0.0.1:${ingress.port}/v1/session-candidate`, { method: "POST",
      headers: { "content-type": "application/json", "x-c01-source-identity": readIdentity(harness) },
      body: JSON.stringify(candidate(prepared.sourceId, "会话-己", { cwd: prepared.allowedRoot,
        createdAt: new Date().toISOString() })) });
    assert.equal(response.status, 403);
    assert.equal((await response.json() as { error: string }).error, "SOURCE_UNVERIFIED");
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});

test("来源目录必须位于项目授权目录之内", /** 验证 F04a 的路径边界：授权内子目录通过；授权外、父目录越界、目录连接与不存在目录都拒绝。
 *  本用例**不覆盖**授权行已撤销的情形，撤销与授权失效联动见 tests/service/authority/grant-chain.test.ts。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const granted = join(harness.workspace, "验证 项目目录");
    mkdirSync(granted);
    const countSources = /** 统计本项目当前来源条数，用于核对拒绝后不留残留。 */ (): number =>
      harness.deps.database.all<{ id: string }>("SELECT id FROM source WHERE project_id = ?", [projectId]).length;
    const register = /** 以给定目录登记一个来源。 */ (allowedRoot: string) =>
      call(harness.deps, "source.register", { projectId, toolName: "DeepSeek Harness", toolVersion: "0.2.0-rc.2",
        entryKind: "desktop-plugin", allowedRoot, discoverySeconds: 60 });
    const before = countSources();
    const inside = register(join(granted, "子目录-合法"));
    mkdirSync(join(granted, "子目录-合法"));
    const insideOk = register(join(granted, "子目录-合法"));
    assert.equal(insideOk.ok, true, `授权目录内的子目录应可登记：${insideOk.ok === true ? "" : insideOk.error}`);
    const outside = mkdtempSync(join(tmpdir(), "c01-outside-"));
    const outsideResult = register(outside);
    assert.equal(outsideResult.ok, false, "授权目录之外不得登记");
    const parentResult = register(dirname(harness.workspace));
    assert.equal(parentResult.ok, false, "授权目录的父目录不得登记");
    const junction = join(harness.workspace, "链接-来源");
    symlinkSync(granted, junction, "junction");
    const junctionResult = register(junction);
    assert.equal(junctionResult.ok, false, "目录连接不得作为来源目录");
    assert.equal(countSources(), before + 1, "拒绝后不得留下越界来源");
    assert.equal(inside.ok, false, "不存在的目录不得登记");
  } finally {
    closeHarness(harness);
  }
});