import { test } from "node:test";
import assert from "node:assert/strict";
import type { AssignmentView } from "../../../packages/contracts/identity/identity.js";
import type { SignaturePage } from "../../../packages/contracts/report/signature.js";
import { call, expectFailure, expectSuccess } from "../harness.js";
import { WORKER, closeScene, deliverOf, openScene, reviewOf, signatureOf, startOf, writeArtifact,
  type Scene } from "./scene.js";

/** 签名参数；与场景默认一致，用于重复与自称认证等失败样本。 */
function signatureParams(scene: Scene, startReportId: string,
  overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { projectId: scene.projectId, startReportId, deliveryId: null, sessionRef: "R3 会话 1",
    agent: WORKER.agent, tool: WORKER.tool, model: WORKER.model, startedAt: "2026-10-25T01:00:00.000Z",
    finishedAt: "2026-10-25T02:00:00.000Z", artifacts: [], ...overrides };
}

/** 读取签名页；筛选条件直接拼进参数。 */
function listPage(scene: Scene, params: Record<string, unknown> = {}): SignaturePage {
  return expectSuccess<SignaturePage>(call(scene.harness.deps, "signature.list", { projectId: scene.projectId, ...params }));
}

test("签名只能挂在开工记录上，不能自称已认证", /** 验证 R3-03 签名的认证状态与引用。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    const signature = signatureOf(scene, start.id);
    assert.equal(signature.authState, "declared");
    assert.equal(signature.assignmentId, scene.assignmentId);
    assert.equal(signature.sourceId, null);
    assert.match(signature.signatureHash, /^[0-9a-f]{64}$/);
    expectFailure(call(scene.harness.deps, "signature.create", signatureParams(scene, start.id)), "CONFLICT_VERSION");
    for (const key of ["authState", "authenticated", "identityVerified", "verified"]) {
      expectFailure(call(scene.harness.deps, "signature.create",
        signatureParams(scene, start.id, { [key]: true })), "INVALID_INPUT");
    }
    expectFailure(call(scene.harness.deps, "signature.create", signatureParams(scene, "不存在的开工")), "NOT_FOUND");
    const other = startOf(scene);
    const otherFile = writeArtifact(scene.root, "另一开工.md", "另一开工交付");
    const otherDelivery = deliverOf(scene, other.id, [{ path: otherFile.path, sha256: otherFile.sha256 }]);
    expectFailure(call(scene.harness.deps, "signature.create",
      signatureParams(scene, start.id, { deliveryId: otherDelivery.delivery.id })), "SCOPE_DENIED");
  } finally {
    closeScene(scene);
  }
});

test("签名页按类别与交付版本筛选，游标绑定条件", /** 验证 R3-03 同源分页与筛选。 */ () => {
  const scene = openScene();
  try {
    const manualStart = startOf(scene);
    const manualFile = writeArtifact(scene.root, "D1.md", "第一份交付");
    const d1 = deliverOf(scene, manualStart.id, [{ path: manualFile.path, sha256: manualFile.sha256 }],
      { deliveryVersion: "D1" });
    reviewOf(scene, d1.delivery.id);
    const sourceStart = startOf(scene, { origin: "source" });
    const sourceFile = writeArtifact(scene.root, "D2.md", "第二份交付");
    deliverOf(scene, sourceStart.id, [{ path: sourceFile.path, sha256: sourceFile.sha256 }], { deliveryVersion: "D2" });
    signatureOf(scene, manualStart.id);
    const all = listPage(scene);
    const kinds = new Set(all.items.map(/** 收集出现过的类别。 */ (item) => item.kind));
    assert.deepEqual([...kinds].sort(), ["delivery", "identity-check", "signature", "start"]);
    const deliveries = listPage(scene, { kind: "delivery" });
    assert.ok(deliveries.items.every(/** 只保留交付条目。 */ (item) => item.kind === "delivery"));
    assert.equal(deliveries.items.find(/** 找到第一份交付。 */ (item) => item.deliveryVersion === "D1")?.state, "passed");
    assert.equal(deliveries.items.find(/** 找到第二份交付。 */ (item) => item.deliveryVersion === "D2")?.state,
      "pending-review");
    const versioned = listPage(scene, { deliveryVersion: "D2" });
    assert.deepEqual([...new Set(versioned.items.map(/** 收集类别。 */ (item) => item.kind))].sort(),
      ["delivery", "identity-check"]);
    assert.ok(versioned.items.every(/** 版本必须一致。 */ (item) => item.deliveryVersion === "D2"));
    expectFailure(call(scene.harness.deps, "signature.list",
      { projectId: scene.projectId, kind: "start", deliveryVersion: "D1" }), "INVALID_INPUT");
    const unmatched = listPage(scene, { assignmentId: "不存在的任职" });
    assert.equal(unmatched.items.length, 0);
    assert.equal(all.items.length, listPage(scene, { assignmentId: scene.assignmentId }).items.length);
  } finally {
    closeScene(scene);
  }
});

test("签名页分页不重不漏，换条件后旧游标失效", /** 验证 R3-03 游标绑定筛选条件。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    const file = writeArtifact(scene.root, "分页.md", "分页交付");
    deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }], { deliveryVersion: "P1" });
    signatureOf(scene, start.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    let stale: string | null = null;
    for (let round = 0; round < 10; round += 1) {
      const page = listPage(scene, cursor === null ? { limit: 2 } : { limit: 2, cursor });
      seen.push(...page.items.map(/** 用类别与编号组成唯一键。 */ (item) => `${item.kind}:${item.id}`));
      if (page.nextCursor === null) break;
      stale = page.nextCursor;
      cursor = page.nextCursor;
    }
    assert.equal(seen.length, 4);
    assert.equal(new Set(seen).size, 4);
    assert.ok(stale !== null);
    expectFailure(call(scene.harness.deps, "signature.list",
      { projectId: scene.projectId, kind: "start", cursor: stale }), "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "signature.list",
      { projectId: scene.projectId, kind: "notice" }), "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "signature.list", { projectId: scene.projectId, limit: 0 }),
      "LIMIT_EXCEEDED");
    expectFailure(call(scene.harness.deps, "signature.list", { projectId: scene.projectId, cursor: "乱码" }),
      "INVALID_INPUT");
  } finally {
    closeScene(scene);
  }
});

test("换人换模型新建任职，旧记录不改名", /** 验证 R3-03 任职更替与历史保留。 */ () => {
  const scene = openScene();
  try {
    const oldStart = startOf(scene);
    const oldSignature = signatureOf(scene, oldStart.id);
    expectSuccess(call(scene.harness.deps, "assignment.end", { projectId: scene.projectId,
      assignmentId: scene.assignmentId, endedAt: "2026-01-01T00:00:00.000Z", reason: "换人交接" }, { expectedRevision: 1 }));
    const next = expectSuccess<AssignmentView>(call(scene.harness.deps, "assignment.save", {
      projectId: scene.projectId, taskId: scene.taskId, roleId: scene.roleId,
      actor: { displayName: "施工者乙", tool: "Qoder Desktop", model: "grok-4.7", environment: "Windows 本机" },
      scope: "本任务后端范围", grantedBasis: "STA-20261025-001", startsAt: "2026-01-02T00:00:00.000Z",
      endsAt: null, predecessorId: scene.assignmentId }));
    const NEW = { agent: "施工者乙", tool: "Qoder Desktop", model: "grok-4.7", modelStatus: "declared" as const };
    const newStart = startOf(scene, { assignmentId: next.assignment.id, declared: NEW });
    const oldFile = writeArtifact(scene.root, "旧任职.md", "旧任职内容");
    expectFailure(call(scene.harness.deps, "report.deliver", { projectId: scene.projectId,
      startReportId: oldStart.id, deliveryVersion: "迟到交付", agent: WORKER.agent, tool: WORKER.tool,
      model: WORKER.model, modelStatus: WORKER.modelStatus,
      artifacts: [{ path: oldFile.path, sha256: null }] }), "STALE_BINDING");
    const newFile = writeArtifact(scene.root, "新任职.md", "新任职内容");
    const delivered = deliverOf(scene, newStart.id, [{ path: newFile.path, sha256: newFile.sha256 }], { declared: NEW });
    reviewOf(scene, delivered.delivery.id);
    const newSignature = signatureOf(scene, newStart.id, { deliveryId: delivered.delivery.id, declared: NEW });
    assert.equal(newSignature.assignmentId, next.assignment.id);
    assert.equal(newSignature.model, "grok-4.7");
    assert.equal(oldSignature.assignmentId, scene.assignmentId);
    assert.equal(oldSignature.model, WORKER.model);
    const oldRow = scene.harness.deps.database.get<{ declared_agent: string; declared_model: string }>(
      "SELECT declared_agent, declared_model FROM start_report WHERE id = ?", [oldStart.id]);
    assert.deepEqual(oldRow, { declared_agent: "施工者甲", declared_model: "deepseekv4.1flash" });
    const oldSig = scene.harness.deps.database.get<{ assignment_id: string; model: string }>(
      "SELECT assignment_id, model FROM agent_signature WHERE id = ?", [oldSignature.id]);
    assert.deepEqual(oldSig, { assignment_id: scene.assignmentId, model: WORKER.model });
    const unknown = { ...NEW, model: "未知", modelStatus: "unknown" as const };
    const unknownStart = startOf(scene, { assignmentId: next.assignment.id, declared: unknown });
    const unknownFile = writeArtifact(scene.root, "未知任职.md", "未知模型内容");
    deliverOf(scene, unknownStart.id, [{ path: unknownFile.path, sha256: unknownFile.sha256 }], { declared: unknown });
    const unknownSignature = signatureOf(scene, unknownStart.id, { declared: unknown });
    assert.equal(unknownSignature.model, "未知");
    const page = listPage(scene, { kind: "start" });
    assert.equal(page.items.find(/** 旧开工条目。 */ (item) => item.id === oldStart.id)?.model, "deepseekv4.1flash");
    assert.equal(page.items.find(/** 未知模型条目。 */ (item) => item.id === unknownStart.id)?.modelStatus, "unknown");
    assert.equal(page.items.find(/** 新任职条目。 */ (item) => item.id === newStart.id)?.assignmentId, next.assignment.id);
  } finally {
    closeScene(scene);
  }
});
