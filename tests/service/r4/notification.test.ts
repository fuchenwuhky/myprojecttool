/**
 * @file notification.test.ts
 * @description SAMP-09：消息从已落盘事件增量派生，不靠打开消息页；五类分开，重复与历史导入不制造通过；
 *  投递、显示、失败、已读与点击分别留痕，平台回执不等于用户已读，跨项目不串读。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NotificationPage, NotificationReceiptView } from "../../../packages/contracts/notification/notification.js";
import { call, callMain, closeHarness, expectFailure, expectSuccess, reopenHarness } from "../harness.js";
import { closeScene, deliverOf, openScene, reviewOf, startOf, writeArtifact, type Scene } from "../report/scene.js";
import { addProject, deliverIn, noticeRows, noticesOf, startIn } from "./scene.js";

/** 一次回执尝试：编号、事件与尝试号，失败事件另带原因。 */
interface ReceiptAttempt {
  readonly id: string;
  readonly event: string;
  readonly attempt: string;
  readonly reason?: string;
}

/** 组装回执参数；原因只在失败事件出现时附带。 */
function receiptParams(scene: Scene, attempted: ReceiptAttempt): Record<string, unknown> {
  const params: Record<string, unknown> = { projectId: scene.projectId, notificationId: attempted.id,
    attemptId: attempted.attempt, event: attempted.event };
  if (attempted.reason !== undefined) params.reason = attempted.reason;
  return params;
}

/** 记一次交付并返回交付编号；产物内容随名称变化。 */
function deliverNamed(scene: Scene, startReportId: string, name: string): string {
  const file = writeArtifact(scene.root, `${name}.md`, `交付内容 ${name}`);
  return deliverOf(scene, startReportId, [{ path: file.path, sha256: file.sha256 }], { deliveryVersion: name }).delivery.id;
}

test("消息在写入时从持久状态派生，重复派生不新增，重开后仍在", /** 验证 R4-01 不依赖打开消息页。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    assert.deepEqual(noticeRows(scene), [], "开工既不是待验收也不是通过");
    const deliveryId = deliverNamed(scene, start.id, "R4-交付-1");
    const rows = noticeRows(scene);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.kind, "pending-review");
    assert.equal(rows[0]?.event_key, `delivery:${deliveryId}:pending-review`);
    const page = noticesOf(scene);
    assert.equal(page.items[0]?.target.projectId, scene.projectId);
    assert.equal(page.items[0]?.target.page, "raw-records");
    assert.equal(page.items[0]?.target.nodeId, scene.nodeId);
    assert.equal(expectSuccess<{ created: number }>(call(scene.harness.deps, "notifications.sync",
      { projectId: scene.projectId })).created, 0);
    assert.equal(noticeRows(scene).length, 1);
    const reopened = reopenHarness(scene.harness);
    try {
      const after = expectSuccess<NotificationPage>(call(reopened.deps, "notifications.list",
        { projectId: scene.projectId }));
      assert.equal(after.items.length, 1);
      assert.equal(after.items[0]?.readAt, null);
    } finally {
      closeHarness(reopened);
    }
  } finally {
    closeScene(scene);
  }
});

test("通过、退回分开派生，导入验收与重复事件不制造新通过", /** 验证 R4-01/R4-02 阶段通过只来自生效验收。 */ () => {
  const scene = openScene();
  const imported = openScene();
  try {
    const start = startOf(scene);
    const first = deliverNamed(scene, start.id, "R4-验收通过");
    reviewOf(scene, first);
    const kinds = noticeRows(scene).map(/** 取消息类别。 */ (row) => row.kind);
    assert.deepEqual(kinds.sort(), ["passed", "pending-review"]);
    assert.equal(expectSuccess<{ created: number }>(call(scene.harness.deps, "notifications.sync",
      { projectId: scene.projectId })).created, 0);
    const second = deliverNamed(scene, start.id, "R4-验收退回");
    reviewOf(scene, second, { conclusion: "returned" });
    const after = noticeRows(scene).map(/** 取消息类别。 */ (row) => row.kind);
    assert.deepEqual(after.sort(), ["passed", "pending-review", "pending-review", "returned"]);

    const importedStart = startOf(imported);
    const importedDelivery = deliverNamed(imported, importedStart.id, "R4-导入验收");
    reviewOf(imported, importedDelivery, { origin: "imported" });
    const importedKinds = noticeRows(imported).map(/** 取消息类别。 */ (row) => row.kind);
    assert.deepEqual(importedKinds, ["pending-review"], "导入但未生效的验收不能生成通过消息");
  } finally {
    closeScene(scene);
    closeScene(imported);
  }
});

test("显示、失败与点击分开记，平台回执不写已读", /** 验证 R4-02/R4-03 回执与已读分离。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    deliverNamed(scene, start.id, "R4-回执");
    const notice = noticesOf(scene).items[0];
    assert.ok(notice !== undefined);
    const shown = expectSuccess<NotificationReceiptView>(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "displayed", attempt: "try-1" })));
    assert.equal(shown.deduplicated, false);
    assert.equal(shown.notification.readAt, null);
    assert.equal(shown.target.page, "raw-records");
    const repeated = expectSuccess<NotificationReceiptView>(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "displayed", attempt: "try-1" })));
    assert.equal(repeated.deduplicated, true);
    assert.equal(repeated.receipt.id, shown.receipt.id);
    expectSuccess(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "clicked", attempt: "try-1" })));
    expectSuccess(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "failed", attempt: "try-2", reason: "suppressed" })));
    expectFailure(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "failed", attempt: "try-3" })), "INVALID_INPUT");
    expectFailure(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "displayed", attempt: "try-3", reason: "suppressed" })), "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: notice.id, event: "clicked", attempt: "try-4" })), "PERMISSION_DENIED");
    const receipts = scene.harness.deps.database.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM notice_receipt WHERE notice_id = ?", [notice.id]);
    assert.equal(receipts?.n, 3);
    const unread = noticesOf(scene).items[0];
    assert.equal(unread?.readAt, null, "显示、点击、失败都不等于用户已读");
    assert.equal(expectSuccess<{ read: number }>(call(scene.harness.deps, "notifications.read",
      { projectId: scene.projectId, id: notice.id })).read, 1);
    assert.equal(noticesOf(scene, { unreadOnly: true }).items.length, 0);
    assert.equal(expectSuccess<{ read: number }>(call(scene.harness.deps, "notifications.read",
      { projectId: scene.projectId, id: notice.id })).read, 0);
  } finally {
    closeScene(scene);
  }
});

test("跨项目消息不串读，标记本项目已读不覆盖别的项目", /** 验证 R4-03 点击归属与已读范围。 */ () => {
  const scene = openScene();
  try {
    const other = addProject(scene, "乙项目");
    const firstStart = startOf(scene);
    deliverNamed(scene, firstStart.id, "R4-甲项目");
    const otherDelivery = deliverIn(scene, other, startIn(scene, other).id, "R4-乙项目");
    const mine = noticesOf(scene);
    const theirs = expectSuccess<NotificationPage>(call(scene.harness.deps, "notifications.list",
      { projectId: other.projectId }));
    assert.equal(mine.items.length, 1);
    assert.equal(mine.items[0]?.target.projectId, scene.projectId);
    assert.equal(theirs.items.length, 1);
    assert.equal(theirs.items[0]?.target.projectId, other.projectId);
    assert.equal(theirs.items[0]?.originId, otherDelivery.delivery.id);
    const otherNoticeId = theirs.items[0]?.id;
    assert.ok(otherNoticeId !== undefined);
    assert.notEqual(otherNoticeId, mine.items[0]?.id);
    expectFailure(call(scene.harness.deps, "notifications.read",
      { projectId: scene.projectId, id: otherNoticeId }), "NOT_FOUND");
    expectFailure(callMain(scene.harness.deps, "notifications.receipt",
      receiptParams(scene, { id: otherNoticeId, event: "displayed", attempt: "try-1" })), "NOT_FOUND");
    expectSuccess<{ read: number }>(call(scene.harness.deps, "notifications.read",
      { projectId: scene.projectId, id: null }));
    const stillUnread = expectSuccess<NotificationPage>(call(scene.harness.deps, "notifications.list",
      { projectId: other.projectId, unreadOnly: true }));
    assert.equal(stillUnread.items.length, 1, "旧项目标记已读不覆盖另一个项目");
  } finally {
    closeScene(scene);
  }
});

test("消息分页游标绑定项目与筛选，换筛选后旧游标失效", /** 验证 R4-02 分页不跨筛选串用。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    deliverNamed(scene, start.id, "R4-分页-1");
    deliverNamed(scene, start.id, "R4-分页-2");
    deliverNamed(scene, start.id, "R4-分页-3");
    const first = noticesOf(scene, { limit: 2 });
    assert.equal(first.items.length, 2);
    assert.ok(first.nextCursor !== null);
    const second = noticesOf(scene, { limit: 2, cursor: first.nextCursor });
    assert.equal(second.items.length, 1);
    assert.equal(second.nextCursor, null);
    const ids = [...first.items, ...second.items].map(/** 取编号。 */ (item) => item.id);
    assert.equal(new Set(ids).size, 3);
    expectFailure(call(scene.harness.deps, "notifications.list",
      { projectId: scene.projectId, kind: "passed", cursor: first.nextCursor }), "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "notifications.list",
      { projectId: scene.projectId, unreadOnly: true, cursor: first.nextCursor }), "INVALID_INPUT");
    assert.equal(noticesOf(scene, { kind: "passed" }).items.length, 0);
  } finally {
    closeScene(scene);
  }
});
