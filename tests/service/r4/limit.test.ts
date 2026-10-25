/**
 * @file limit.test.ts
 * @description R4 限额与容量：问题、影响、建议、答复、结果摘要与请求包按字节拒绝；
 *  待办满 1000 个拒绝新问题且不挤掉已收答复与终态，撤回释放后可按原号重试。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTION_ACTIVE_STATUSES, QUESTION_LIMITS, utf8Bytes }
  from "../../../packages/contracts/question/question.js";
import { call, callMain, expectFailure, expectSuccess } from "../harness.js";
import { closeScene, openScene, type Scene } from "../report/scene.js";
import { answerOf, ask, askParams, askRaw, detailOf, futureTime, relayParams, resultOf, revokeOf } from "./scene.js";

/** 生成指定字节数的 ASCII 文本；用于精确压在限额边界上。 */
function bytes(size: number): string {
  return "a".repeat(size);
}

/** 统计全库未终态且未过期的问题数；与容量判断同一口径。 */
function activeCount(scene: Scene): number {
  const marks = QUESTION_ACTIVE_STATUSES.map(/** 每个状态一个占位符。 */ () => "?").join(",");
  const row = scene.harness.deps.database.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM question WHERE status IN (${marks}) AND valid_until > ?`,
    [...QUESTION_ACTIVE_STATUSES, new Date().toISOString()]);
  return row?.n ?? 0;
}

/** 统计已登记问题总数；被拒问题不应出现在这里。 */
function totalCount(scene: Scene): number {
  return scene.harness.deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM question")?.n ?? 0;
}

test("问题、影响与建议按各自字节上限拒绝", /** 验证 R4-05 三段正文限额。 */ () => {
  const scene = openScene();
  try {
    const okQuestion = ask(scene, { requestRef: "RQ-边界-1", question: bytes(QUESTION_LIMITS.questionBytes) });
    assert.equal(utf8Bytes(okQuestion.question.question), QUESTION_LIMITS.questionBytes);
    expectFailure(askRaw(scene, { requestRef: "RQ-边界-2",
      question: bytes(QUESTION_LIMITS.questionBytes + 1) }), "TOO_LARGE");
    expectFailure(askRaw(scene, { requestRef: "RQ-边界-3", impact: bytes(QUESTION_LIMITS.impactBytes + 1) }),
      "TOO_LARGE");
    expectFailure(askRaw(scene, { requestRef: "RQ-边界-4",
      suggestion: bytes(QUESTION_LIMITS.suggestionBytes + 1) }), "TOO_LARGE");
    const single = bytes(QUESTION_LIMITS.contextRefBytes + 1);
    expectFailure(askRaw(scene, { requestRef: "RQ-边界-5", contextRefs: [single] }), "LIMIT_EXCEEDED");
  } finally {
    closeScene(scene);
  }
});

test("答复、结果摘要与请求包按上限拒绝，引用条数受限", /** 验证 R4-05 答复与回传限额。 */ () => {
  const scene = openScene();
  try {
    const created = ask(scene, { requestRef: "RQ-限额答复" });
    expectFailure(callMain(scene.harness.deps, "question.answer", { projectId: scene.projectId,
      questionId: created.question.id, revision: 1, objectVersion: "OBJ-1",
      content: bytes(QUESTION_LIMITS.answerBytes + 1), scope: "范围", action: "继续", basis: "依据" }), "TOO_LARGE");
    const answered = answerOf(scene, created.question);
    assert.equal(answered.question.status, "answered");
    expectSuccess(call(scene.harness.deps, "question.receive", relayParams(scene, created.question.id)));
    expectFailure(call(scene.harness.deps, "question.result", relayParams(scene, created.question.id,
      { outcome: "succeeded", summary: bytes(QUESTION_LIMITS.resultBytes + 1) })), "TOO_LARGE");
    const refs = Array.from({ length: 33 }, /** 每项都在单项上限内但条数超限。 */ (_item, index) => `ref-${index}`);
    expectFailure(call(scene.harness.deps, "question.result", relayParams(scene, created.question.id,
      { outcome: "succeeded", summary: "已推进", evidenceRefs: refs })), "LIMIT_EXCEEDED");
    resultOf(scene, created.question.id, { outcome: "succeeded", summary: bytes(QUESTION_LIMITS.resultBytes) });
  } finally {
    closeScene(scene);
  }
});

test("自动通路、非法期限与超限请求包都不登记问题", /** 验证 R4-05/R4-08 通路未验证与包上限。 */ () => {
  const scene = openScene();
  try {
    expectFailure(askRaw(scene, { requestRef: "RQ-自动", channel: "auto" }), "SOURCE_UNVERIFIED");
    expectFailure(askRaw(scene, { requestRef: "RQ-旧期限", validUntil: "2020-01-01T00:00:00.000Z" }),
      "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "question.create",
      { ...askParams(scene, { requestRef: "RQ-坏通路" }), channel: "自动" }), "INVALID_INPUT");
    expectFailure(askRaw(scene, { requestRef: "RQ-期限格式", validUntil: "2026-10-25" }), "INVALID_INPUT");
    const many = Array.from({ length: QUESTION_LIMITS.contextRefs + 1 }, /** 每项都短，条数超限。 */ (_item, index) => `r${index}`);
    expectFailure(askRaw(scene, { requestRef: "RQ-引用过多", contextRefs: many }), "LIMIT_EXCEEDED");
    const bulky = Array.from({ length: QUESTION_LIMITS.contextRefs }, /** 单项顶格，整包超过 64KiB。 */ () =>
      bytes(QUESTION_LIMITS.contextRefBytes));
    expectFailure(askRaw(scene, { requestRef: "RQ-包过大", contextRefs: bulky }), "TOO_LARGE");
    assert.equal(totalCount(scene), 0, "以上请求都没有登记问题");
  } finally {
    closeScene(scene);
  }
});

test("待办满 1000 个拒绝新问题，不挤掉已收答复，撤回后可再收", /** 验证 R4-05 容量饱和与释放。 */ () => {
  const scene = openScene();
  try {
    const first = ask(scene, { requestRef: "RQ-容量-1" });
    answerOf(scene, first.question);
    const second = ask(scene, { requestRef: "RQ-容量-2" });
    for (let index = 3; index <= QUESTION_LIMITS.openQuestions; index += 1) {
      ask(scene, { requestRef: `RQ-容量-${index}` });
    }
    assert.equal(activeCount(scene), QUESTION_LIMITS.openQuestions);
    expectFailure(askRaw(scene, { requestRef: "RQ-容量-溢出" }), "RESOURCE_LIMIT");
    assert.equal(totalCount(scene), QUESTION_LIMITS.openQuestions, "被拒问题没有登记");
    const kept = detailOf(scene, first.question.id);
    assert.equal(kept.question.status, "answered", "已收下的答复没有被挤掉");
    assert.equal(kept.decision?.effective, true);
    const reason = scene.harness.deps.database.get<{ reason: string }>(
      `SELECT reason FROM audit_record WHERE action = 'question.create' AND result = 'failed'
        ORDER BY created_at DESC, id DESC LIMIT 1`);
    assert.match(reason?.reason ?? "", /容量/);
    assert.doesNotMatch(reason?.reason ?? "", /是否按原计划继续/, "拒绝原因不含正文");
    revokeOf(scene, second.question);
    assert.equal(activeCount(scene), QUESTION_LIMITS.openQuestions - 1);
    const accepted = ask(scene, { requestRef: "RQ-容量-释放后" });
    assert.equal(accepted.deduplicated, false);
    assert.equal(activeCount(scene), QUESTION_LIMITS.openQuestions);
    const reserved = scene.harness.deps.database.get<{ sum: number }>(
      "SELECT COALESCE(SUM(reserved_bytes), 0) AS sum FROM question");
    assert.ok((reserved?.sum ?? 0) <= QUESTION_LIMITS.totalReservedBytes);
  } finally {
    closeScene(scene);
  }
});

test("原号在终态后重试保留新期限并释放旧预算", /** 验证 R4-05 预算释放与原号重试可核对。 */ () => {
  const scene = openScene();
  try {
    const created = ask(scene, { requestRef: "RQ-重试", validUntil: futureTime(60_000) });
    revokeOf(scene, created.question, "先撤回再重问");
    assert.equal(activeCount(scene), 0, "终态释放待办槽位");
    const again = ask(scene, { requestRef: "RQ-重试", validUntil: futureTime(1800_000) });
    assert.equal(again.question.attemptNumber, 2);
    assert.equal(again.question.retryOf, created.question.id);
    assert.equal(activeCount(scene), 1);
    assert.equal(again.question.validUntil > created.question.validUntil, true);
  } finally {
    closeScene(scene);
  }
});
