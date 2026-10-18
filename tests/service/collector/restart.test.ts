import { test } from "node:test";
import assert from "node:assert/strict";
import { readProtectedConfig, prepareConfigRoot } from "../../../packages/collectors/windows/config-store.js";
import { restoreEnabledSources } from "../../../packages/service/sources/source.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { closeHarness, helperScriptPath, openHarness, prepareProject, prepareSource } from "../harness.js";

/** 一条观察提交的占位内容；只含白名单字段，不含任何宿主原始内容。 */
function submission(sourceId: string): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, kind: "tool_activity", eventSequence: 1,
    occurredAt: "2026-10-14T00:00:00.000Z", summary: "工具活动（类别 read）", sessionRef: "会话-占位", bindingVersion: null };
}

test("服务重启后启用来源在新运行目录重写配置并轮换身份", /** 验证重启后插件仍读到配置，且旧身份立即失效。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId);
    const base = harness.deps.collector?.roots.base;
    assert.ok(base);
    const firstRoots = harness.deps.collector?.roots;
    assert.ok(firstRoots);
    const firstIdentity = readProtectedConfig(helperScriptPath(), firstRoots).sourceIdentity;
    await new Promise(/** 让新运行目录与旧目录的时间戳不同。 */ (resolve) => setTimeout(resolve, 20));
    const secondRoots = prepareConfigRoot(helperScriptPath(), base);
    assert.notEqual(secondRoots.run, firstRoots.run);
    const restored = restoreEnabledSources(harness.deps.database,
      { helperScript: helperScriptPath(), roots: secondRoots, ingressPort: 0 });
    assert.equal(restored, 1);
    const secondConfig = readProtectedConfig(helperScriptPath(), secondRoots);
    assert.equal(secondConfig.sourceId, sourceId);
    assert.notEqual(secondConfig.sourceIdentity, firstIdentity);
    ingress = await startIngress(harness.deps.database);
    const url = `http://127.0.0.1:${ingress.port}/v1/observation`;
    const oldIdentity = await fetch(url, { method: "POST",
      headers: { "content-type": "application/json", "x-c01-source-identity": firstIdentity },
      body: JSON.stringify(submission(sourceId)) });
    assert.equal(oldIdentity.status, 403);
    const newIdentity = await fetch(url, { method: "POST",
      headers: { "content-type": "application/json", "x-c01-source-identity": secondConfig.sourceIdentity },
      body: JSON.stringify(submission(sourceId)) });
    assert.equal(newIdentity.status, 200);
    assert.equal((await newIdentity.json() as { pendingReview: boolean }).pendingReview, true);
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});
