import { test } from "node:test";
import assert from "node:assert/strict";
import { call, callMain, expectFailure } from "../harness.js";
import { WORKER, approvalOf, closeScene, deliverOf, detailOf, openScene, reviewOf, sha256Text, signatureOf,
  startOf, statusOf, treeOf, writeArtifact, type Scene } from "./scene.js";

/** 批准参数；权限与冲突样本直接走派发入口。 */
function approvalParams(scene: Scene, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { projectId: scene.projectId, kind: "plan", objectId: "PLN-plan", objectVersion: "R3-1",
    contentSha256: sha256Text("批准内容"), decision: "approved", scope: "本次隔离验证范围", limits: null,
    basisRef: "STA-20261025-001", sourceRef: "本会话测试输入", origin: "user", ...overrides };
}

/** 验收参数；用于复核者独立性与哈希绑定的失败样本。 */
function reviewParams(scene: Scene, deliveryId: string, hash: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { projectId: scene.projectId, deliveryId, contentSha256: hash, conclusion: "passed",
    scope: "本次隔离验证范围", limits: null, basisRefs: ["STA-20261025-001 §1"], reviewer: "复核者乙",
    origin: "user", ...overrides };
}

test("计划批准与路线批准分开记录，导入记录不自动生效", /** 验证 R3-04 批准类别、哈希与来源。 */ () => {
  const scene = openScene();
  try {
    const empty = statusOf(scene);
    assert.equal(empty.planApproval, null);
    assert.equal(empty.routeApproval, null);
    assert.equal(empty.completion.reason, "NO_SCOPE_VERSION");
    const plan = approvalOf(scene, { objectVersion: "R3-1" });
    assert.equal(plan.effective, true);
    assert.equal(plan.entry, "main-process");
    const route = approvalOf(scene, { kind: "route", objectId: "RMP-C02", objectVersion: "RMP-3" });
    assert.equal(route.effective, true);
    const status = statusOf(scene);
    assert.equal(status.scopeVersion, "R3-1");
    assert.equal(status.planApproval?.objectId, "PLN-plan");
    assert.equal(status.routeApproval?.objectId, "RMP-C02");
    assert.equal(status.planApproval?.contentSha256, plan.contentSha256);
    const imported = approvalOf(scene, { objectVersion: "R3-1", origin: "imported" });
    assert.equal(imported.effective, false);
    const importedNewer = approvalOf(scene, { objectVersion: "R3-9", origin: "imported" });
    assert.equal(importedNewer.effective, false);
    assert.equal(statusOf(scene).planApproval?.objectVersion, "R3-1");
    expectFailure(call(scene.harness.deps, "approval.record", approvalParams(scene)), "PERMISSION_DENIED");
    expectFailure(callMain(scene.harness.deps, "approval.record",
      approvalParams(scene, { contentSha256: "短哈希" })), "INVALID_INPUT");
    expectFailure(callMain(scene.harness.deps, "approval.record", approvalParams(scene)), "CONFLICT_VERSION");
  } finally {
    closeScene(scene);
  }
});

test("验收绑定交付实算哈希，复核者必须独立", /** 验证 R3-05 验收哈希与独立性。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene, { origin: "source" });
    const file = writeArtifact(scene.root, "验收.md", "验收交付");
    const delivered = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }]);
    const hash = delivered.delivery.artifactsHash;
    expectFailure(callMain(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, sha256Text("别的交付"))), "CONFLICT_VERSION");
    expectFailure(callMain(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, hash, { reviewer: WORKER.agent })), "SCOPE_DENIED");
    expectFailure(callMain(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, hash, { reviewerAssignmentId: scene.assignmentId })), "SCOPE_DENIED");
    expectFailure(callMain(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, hash, { reviewerSourceId: scene.sourceId })), "SCOPE_DENIED");
    expectFailure(call(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, hash)), "PERMISSION_DENIED");
    const review = reviewOf(scene, delivered.delivery.id);
    assert.equal(review.contentSha256, hash);
    assert.equal(review.effective, true);
    assert.equal(review.entry, "main-process");
    expectFailure(callMain(scene.harness.deps, "review.record",
      reviewParams(scene, delivered.delivery.id, hash)), "CONFLICT_VERSION");
    const imported = reviewOf(scene, delivered.delivery.id, { origin: "imported", conclusion: "returned" });
    assert.equal(imported.effective, false);
  } finally {
    closeScene(scene);
  }
});

test("完成数只数最新交付上的有效通过", /** 验证旧版本通过不覆盖新交付，退回后交新版本。 */ () => {
  const scene = openScene();
  try {
    approvalOf(scene, { objectVersion: "R3-1" });
    const start = startOf(scene);
    const file = writeArtifact(scene.root, "完成数.md", "完成数内容");
    const v1 = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }], { deliveryVersion: "v1" });
    const fresh = statusOf(scene);
    assert.equal(fresh.completion.reason, "NO_REVIEW_DATA");
    assert.equal(fresh.completion.denominator, 1);
    assert.equal(fresh.completion.percentage, null);
    reviewOf(scene, v1.delivery.id);
    const passed = statusOf(scene);
    assert.equal(passed.completion.numerator, 1);
    assert.equal(passed.completion.percentage, 100);
    assert.equal(passed.review.passed, 1);
    const v2 = deliverOf(scene, start.id, [{ path: file.path, sha256: null }], { deliveryVersion: "v2" });
    const reopened = statusOf(scene);
    assert.equal(reopened.review.passed, 0);
    assert.equal(reopened.review.pending, 1);
    assert.equal(reopened.completion.percentage, 0);
    assert.equal(reopened.completion.reason, null);
    reviewOf(scene, v2.delivery.id, { conclusion: "returned" });
    assert.equal(statusOf(scene).review.returned, 1);
    const v3 = deliverOf(scene, start.id, [{ path: file.path, sha256: null }], { deliveryVersion: "v3" });
    reviewOf(scene, v3.delivery.id);
    const recovered = statusOf(scene);
    assert.equal(recovered.review.passed, 1);
    assert.equal(recovered.review.returned, 0);
    assert.equal(recovered.completion.percentage, 100);
  } finally {
    closeScene(scene);
  }
});

test("自测、签名和完成字样都不提高完成率", /** 验证完成数只来自有效验收。 */ () => {
  const scene = openScene();
  try {
    approvalOf(scene, { objectVersion: "R3-1" });
    const start = startOf(scene, { sourceRef: "自测通过，全部完成" });
    const file = writeArtifact(scene.root, "完成词.md", "自测通过");
    const delivered = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }],
      { deliveryVersion: "最终版-已完成" });
    signatureOf(scene, start.id);
    reviewOf(scene, delivered.delivery.id, { origin: "imported" });
    const status = statusOf(scene);
    assert.equal(status.construction.starts, 1);
    assert.equal(status.construction.deliveries, 1);
    assert.equal(status.review.passed, 0);
    assert.equal(status.review.importedPending, 1);
    assert.equal(status.completion.numerator, 0);
    assert.equal(status.completion.percentage, null);
    assert.equal(status.completion.reason, "NO_REVIEW_DATA");
    assert.equal(status.identityCheck.match, 0);
  } finally {
    closeScene(scene);
  }
});

test("首页、工序树与详情取同一套状态", /** 验证 R3-06 三处查询同源。 */ () => {
  const scene = openScene();
  try {
    approvalOf(scene, { objectVersion: "R3-1" });
    const startA = startOf(scene);
    const fileA = writeArtifact(scene.root, "同源甲.md", "甲");
    const deliveryA = deliverOf(scene, startA.id, [{ path: fileA.path, sha256: fileA.sha256 }]);
    reviewOf(scene, deliveryA.delivery.id);
    const startB = startOf(scene);
    const fileB = writeArtifact(scene.root, "同源乙.md", "乙");
    const deliveryB = deliverOf(scene, startB.id, [{ path: fileB.path, sha256: fileB.sha256 }]);
    reviewOf(scene, deliveryB.delivery.id, { conclusion: "returned" });
    const status = statusOf(scene);
    const node = treeOf(scene).nodes.find(/** 定位本次节点。 */ (item) => item.id === scene.nodeId);
    assert.ok(node);
    assert.equal(node.work.starts, status.construction.starts);
    assert.equal(node.work.deliveries, status.construction.deliveries);
    assert.equal(node.work.passed, status.review.passed);
    assert.equal(node.work.returned, status.review.returned);
    assert.equal(node.work.pending, status.review.pending);
    assert.deepEqual(node.work.identity, status.identityCheck);
    assert.equal(status.completion.percentage, 50);
    const detail = detailOf(scene, scene.nodeId);
    assert.deepEqual(detail.node.work, node.work);
    expectFailure(call(scene.harness.deps, "node.detail", { projectId: scene.projectId, nodeId: "缺失节点" }),
      "NOT_FOUND");
  } finally {
    closeScene(scene);
  }
});
