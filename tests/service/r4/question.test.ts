/**
 * @file question.test.ts
 * @description SAMP-10：授权来源提问、面板收到、可信用户答复、原任职回传全链一致；
 *  ACK 只表示收到，执行中、结果声明、失败与未知另记；过期、撤回、换任职与跨项目都不误授权。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { QuestionChanged } from "../../../packages/contracts/question/question.js";
import { call, callMain, expectFailure, expectSuccess, prepareAssignment } from "../harness.js";
import { closeScene, openScene, type Scene } from "../report/scene.js";
import { addProject, answerOf, ask, askRaw, countByStatus, detailOf, futureTime, noticesOf, questionsOf,
  receiveOf, relayParams, resultOf, revokeOf, type QuestionRef } from "./scene.js";

/** 组装答复参数；失败样本据此断言稳定编号。 */
function answerParams(scene: Scene, ref: QuestionRef, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { projectId: scene.projectId, questionId: ref.id, revision: ref.revision,
    objectVersion: ref.objectVersion, content: "按原计划继续。", scope: "仅本次提问范围", action: "继续",
    deadline: null, basis: "DEC-20261024-003", ...extra };
}

/** 直接读库取问题状态；用于区分读取派生与写入落库。 */
function storedStatus(scene: Scene, questionId: string): string | undefined {
  return scene.harness.deps.database.get<{ status: string }>("SELECT status FROM question WHERE id = ?",
    [questionId])?.status;
}

/** 把问题期限改到过去，模拟时间已经走完；只改隔离数据，代表期限到点。 */
function backdate(scene: Scene, questionId: string): void {
  scene.harness.deps.database.run("UPDATE question SET valid_until = ? WHERE id = ?",
    [new Date(Date.now() - 1000).toISOString(), questionId]);
}

/** 统计某问题的某类回传条数；回执不靠状态推断。 */
function receiptCount(scene: Scene, questionId: string, kind: string): number {
  return scene.harness.deps.database.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM question_receipt WHERE question_id = ? AND kind = ?", [questionId, kind])?.n ?? 0;
}

test("来源提问到用户答复全链一致，面板不必自报身份", /** 验证 R4-04 提问、范围与答复绑定。 */ () => {
  const scene = openScene();
  try {
    const created = ask(scene);
    assert.equal(created.deduplicated, false);
    assert.equal(created.question.taskId, scene.taskId);
    assert.equal(created.question.sourceId, scene.sourceId);
    assert.equal(created.question.assignmentId, scene.assignmentId);
    assert.equal(created.question.requestId, "RQ-1");
    assert.equal(created.question.attemptNumber, 1);
    assert.equal(created.question.status, "open");
    const notice = noticesOf(scene).items.find(/** 取待用户答复消息。 */ (item) => item.kind === "pending-user");
    assert.ok(notice !== undefined);
    assert.equal(notice.target.page, "questions");
    assert.equal(notice.target.questionId, created.question.id);
    assert.equal(countByStatus(scene, "open"), 1);
    expectFailure(call(scene.harness.deps, "question.answer",
      answerParams(scene, created.question)), "PERMISSION_DENIED");
    expectFailure(callMain(scene.harness.deps, "question.answer",
      answerParams(scene, created.question, { revision: 2 })), "CONFLICT_VERSION");
    expectFailure(callMain(scene.harness.deps, "question.answer",
      answerParams(scene, created.question, { objectVersion: "OBJ-旧" })), "CONFLICT_VERSION");
    const answered = answerOf(scene, created.question);
    assert.equal(answered.question.status, "answered");
    assert.equal(answered.question.revision, 2);
    assert.equal(answered.decision?.decidedBy, "main-process");
    assert.equal(answered.decision?.effective, true);
    assert.equal(answered.decision?.questionRevision, 1);
    const detail = detailOf(scene, created.question.id);
    assert.equal(detail.decision?.objectVersion, "OBJ-1");
    assert.equal(detail.question.channel, "manual");
  } finally {
    closeScene(scene);
  }
});

test("接收、确认收到与结果声明分开记，收到不等于已执行", /** 验证 R4-04/R4-05 ACK 与结果分离。 */ () => {
  const scene = openScene();
  try {
    const created = ask(scene);
    answerOf(scene, created.question);
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, created.question.id, { assignmentId: "别人的任职" })), "SCOPE_DENIED");
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, created.question.id, { sourceId: "别人的来源" })), "SCOPE_DENIED");
    const requestId = randomUUID();
    const received = expectSuccess<QuestionChanged>(
      call(scene.harness.deps, "question.receive", relayParams(scene, created.question.id), { requestId }));
    assert.equal(received.question.status, "received");
    assert.equal(received.question.result, null, "收到不等于已执行");
    expectSuccess(call(scene.harness.deps, "question.receive", relayParams(scene, created.question.id), { requestId }));
    assert.equal(receiptCount(scene, created.question.id, "receive"), 1, "同一请求编号不重复接收");
    const receiptId = received.receipt?.id;
    assert.ok(receiptId !== undefined);
    expectFailure(call(scene.harness.deps, "question.ack",
      relayParams(scene, created.question.id, { receiptId: "不存在的回执" })), "NOT_FOUND");
    const acked = expectSuccess<QuestionChanged>(
      call(scene.harness.deps, "question.ack", relayParams(scene, created.question.id, { receiptId })));
    assert.equal(acked.question.status, "acknowledged");
    assert.equal(acked.question.result, null, "ACK 不是执行结果");
    const running = resultOf(scene, created.question.id, { outcome: "in-progress", summary: "已开始处理" });
    assert.equal(running.question.status, "in-progress");
    const done = resultOf(scene, created.question.id, { outcome: "succeeded", summary: "已按答复推进",
      evidenceRefs: ["本会话记录"] });
    assert.equal(done.question.status, "result-succeeded");
    assert.equal(done.question.result?.outcome, "succeeded");
    assert.equal(done.question.result?.verified, false, "来源声明不是独立验收");
    const detail = detailOf(scene, created.question.id);
    assert.deepEqual(detail.receipts.map(/** 取回传类别。 */ (item) => item.kind), ["receive", "ack", "result", "result"]);
    assert.equal(detail.decision?.effective, false, "终态后例外不再生效");
  } finally {
    closeScene(scene);
  }
});

test("未答复、撤回与断路都不擅自执行，未知结果不重放", /** 验证 R4-05/R4-06 断路与未知结果。 */ () => {
  const scene = openScene();
  try {
    const unanswered = ask(scene, { requestRef: "RQ-未答" });
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, unanswered.question.id)), "NOT_FOUND");
    const revoked = ask(scene, { requestRef: "RQ-撤回" });
    const revokedView = revokeOf(scene, revoked.question);
    assert.equal(revokedView.question.status, "revoked");
    assert.equal(revokedView.question.revokeReason, "现场情况变化");
    expectFailure(callMain(scene.harness.deps, "question.answer",
      answerParams(scene, revokedView.question)), "CONFLICT_VERSION");
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, revoked.question.id)), "NOT_FOUND");
    const broken = ask(scene, { requestRef: "RQ-断路" });
    answerOf(scene, broken.question);
    expectSuccess(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId: scene.sourceId, enabled: false }, { expectedRevision: 2 }));
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, broken.question.id)), "SOURCE_UNAVAILABLE");
    assert.equal(storedStatus(scene, broken.question.id), "answered", "未送达不推进状态");
    assert.equal(receiptCount(scene, broken.question.id, "delivery-failed"), 1);
    const blocked = noticesOf(scene).items.filter(/** 取回传受阻消息。 */ (item) => item.kind === "blocked");
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0]?.target.questionId, broken.question.id);
    expectSuccess(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId: scene.sourceId, enabled: true }, { expectedRevision: 3 }));
    expectSuccess(call(scene.harness.deps, "question.receive", relayParams(scene, broken.question.id)));
    const unknown = resultOf(scene, broken.question.id, { outcome: "unknown", summary: "未确定是否生效" });
    assert.equal(unknown.question.status, "result-unknown");
    expectFailure(call(scene.harness.deps, "question.result",
      relayParams(scene, broken.question.id, { outcome: "succeeded", summary: "自动重放" })), "CONFLICT_VERSION");
  } finally {
    closeScene(scene);
  }
});

test("过期先落库再拒绝，已答例外到期后原边界恢复", /** 验证 R4-06/R4-07 有界例外与期限。 */ () => {
  const scene = openScene();
  try {
    const open = ask(scene, { requestRef: "RQ-过期未答", validUntil: futureTime(120_000) });
    backdate(scene, open.question.id);
    const derived = detailOf(scene, open.question.id);
    assert.equal(derived.question.status, "expired", "读接口按期限派生过期");
    assert.equal(storedStatus(scene, open.question.id), "open", "读取不改写库内状态");
    expectFailure(callMain(scene.harness.deps, "question.answer",
      answerParams(scene, open.question)), "CONFLICT_VERSION");
    assert.equal(storedStatus(scene, open.question.id), "expired", "写接口先把到期未终态落库");
    const audited = scene.harness.deps.database.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM audit_record WHERE action = 'question.expire' AND object_id = ?",
      [open.question.id]);
    assert.equal(audited?.n, 1);
    const bounded = ask(scene, { requestRef: "RQ-过期已答", validUntil: futureTime(120_000) });
    answerOf(scene, bounded.question);
    backdate(scene, bounded.question.id);
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, bounded.question.id)), "CONFLICT_VERSION");
    const after = detailOf(scene, bounded.question.id);
    assert.equal(after.question.status, "expired");
    assert.equal(after.decision?.effective, false, "到期后答复不再生效");
  } finally {
    closeScene(scene);
  }
});

test("换任职、跨项目与重复请求都不误授权", /** 验证 R4-06 任职与项目边界。 */ () => {
  const scene = openScene();
  try {
    const other = addProject(scene, "丙项目");
    const created = ask(scene, { requestRef: "RQ-任职" });
    answerOf(scene, created.question);
    expectSuccess(call(scene.harness.deps, "assignment.end", { projectId: scene.projectId,
      assignmentId: scene.assignmentId, endedAt: "2000-01-01T00:00:00.000Z", reason: "换人交接" },
      { expectedRevision: 1 }));
    const successor = prepareAssignment(scene.harness.deps, scene.projectId,
      { taskId: scene.taskId, roleId: scene.roleId, displayName: "接班者丙" }).assignment.id;
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, created.question.id)), "STALE_BINDING");
    expectFailure(call(scene.harness.deps, "question.receive",
      relayParams(scene, created.question.id, { assignmentId: successor })), "SCOPE_DENIED");
    expectFailure(call(scene.harness.deps, "question.receive",
      { ...relayParams(scene, created.question.id), projectId: other.projectId }), "NOT_FOUND");
    expectFailure(askRaw(scene, { requestRef: "RQ-跨任务", taskId: other.taskId }), "SCOPE_DENIED");
    expectFailure(askRaw(scene, { requestRef: "RQ-跨任职", assignmentId: other.assignmentId }), "SCOPE_DENIED");
    expectFailure(askRaw(scene, { requestRef: "RQ-无来源", sourceId: "不存在的来源" }), "NOT_FOUND");
  } finally {
    closeScene(scene);
  }
});

test("同号去重、换内容拒绝与终态后原号重试可核对", /** 验证 R4-05/R4-06 去重、预算释放与重试。 */ () => {
  const scene = openScene();
  try {
    const first = ask(scene, { requestRef: "RQ-同号" });
    const again = ask(scene, { requestRef: "RQ-同号" });
    assert.equal(again.deduplicated, true);
    assert.equal(again.question.id, first.question.id);
    assert.equal(again.question.attemptNumber, 1);
    expectFailure(askRaw(scene, { requestRef: "RQ-同号", question: "换了问题内容" }), "CONFLICT_REQUEST");
    answerOf(scene, first.question);
    const received = receiveOf(scene, first.question.id);
    const receiptId = received.receipt?.id;
    assert.ok(receiptId !== undefined);
    expectSuccess(call(scene.harness.deps, "question.ack",
      relayParams(scene, first.question.id, { receiptId })));
    const failed = resultOf(scene, first.question.id, { outcome: "failed", summary: "未能继续" });
    assert.equal(failed.question.status, "result-failed");
    const retried = ask(scene, { requestRef: "RQ-同号", validUntil: futureTime(1800_000) });
    assert.equal(retried.deduplicated, false);
    assert.equal(retried.question.attemptNumber, 2);
    assert.equal(retried.question.retryOf, first.question.id);
    assert.notEqual(retried.question.id, first.question.id);
    const page = questionsOf(scene, { limit: 1 });
    assert.equal(page.items.length, 1);
    assert.ok(page.nextCursor !== null);
    const next = questionsOf(scene, { limit: 1, cursor: page.nextCursor });
    assert.equal(next.items.length, 1);
    assert.notEqual(next.items[0]?.id, page.items[0]?.id);
    expectFailure(call(scene.harness.deps, "question.list",
      { projectId: scene.projectId, status: "open", cursor: page.nextCursor }), "INVALID_INPUT");
  } finally {
    closeScene(scene);
  }
});

test("答复后待你答复退出待办，回传失败只算受阻", /** 验证 R4-01/R4-04 旧待答复随答复收回，收回不写成已读。 */ () => {
  const scene = openScene();
  try {
    const created = ask(scene, { requestRef: "RQ-答复收回" });
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 1, "答复前有一条待你答复");
    answerOf(scene, created.question);
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 0, "答复后不再算待你答复");
    const stored = scene.harness.deps.database.get<{ closed_at: string | null; read_at: string | null }>(
      "SELECT closed_at, read_at FROM notice WHERE question_id = ? AND kind = 'pending-user'",
      [created.question.id]);
    assert.notEqual(stored?.closed_at, null, "旧消息记收回时间，行仍保留");
    assert.equal(stored?.read_at, null, "收回不写成已读");
    expectSuccess(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId: scene.sourceId, enabled: false }, { expectedRevision: 2 }));
    expectFailure(call(scene.harness.deps, "question.receive", relayParams(scene, created.question.id)),
      "SOURCE_UNAVAILABLE");
    assert.deepEqual(noticesOf(scene).items.map(/** 取消息类别。 */ (item) => item.kind), ["blocked"],
      "答复后回传失败只算受阻");
    assert.equal(expectSuccess<{ created: number }>(call(scene.harness.deps, "notifications.sync",
      { projectId: scene.projectId })).created, 0);
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 0, "重复派生不复活已收回的待答复");
    expectSuccess(call(scene.harness.deps, "source.setEnabled",
      { projectId: scene.projectId, sourceId: scene.sourceId, enabled: true }, { expectedRevision: 3 }));

    const revoked = ask(scene, { requestRef: "RQ-撤回退出待办" });
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 1);
    revokeOf(scene, revoked.question);
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 0, "撤回后不再算待你答复");

    const expiring = ask(scene, { requestRef: "RQ-过期退出待办", validUntil: futureTime(120_000) });
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 1);
    backdate(scene, expiring.question.id);
    assert.equal(noticesOf(scene, { kind: "pending-user" }).items.length, 0, "过期后不再算待你答复");
  } finally {
    closeScene(scene);
  }
});
