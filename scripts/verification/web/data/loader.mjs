/**
 * 大批量事实的测试装载器：观察事件、集中问答与通知按固定种子写入隔离库。
 * 只使用调用方已经按标记核过的服务连接，不另开数据库、不拼接 SQL 片段、不写真实库。
 */

import { randomUUID } from "node:crypto";
import { ACTIVE_UNTIL_MS, EMPTY_DAYS, RANGE_DAYS, dayAt, dayText, iso } from "./seed.mjs";

/** 观察事件的目标入库量；源候选与拒绝数另记，不与入库量混为一谈。 */
export const OBSERVATION_TARGET = 100000;
const SOURCE_CANDIDATES = 102000;
const REJECTED_CANDIDATES = 2000;
const DUPLICATE_MERGES = 1800;

/** 事件类型；覆盖进度、工具调用、失败、拒绝与迟到等反例。 */
const KINDS = Object.freeze(["task-progress", "tool-call", "file-edit", "command-run", "test-run",
  "git-commit", "doc-write", "failure", "rejection", "dialog"]);

/** 长摘要片段；用于检查列表与详情的换行和溢出。 */
const LONG_PATH = "D:/myprojecttool/worktrees/C02-BE/packages/service/projects/plans/plan.ts";

/** 观察事件的天数分布：跳过 3 个无数据日，剩余 27 天均摊到 10 万条。 */
function eventDays() {
  return [...Array(RANGE_DAYS).keys()].filter(/** 去掉无数据日。 */ (day) => !EMPTY_DAYS.includes(day));
}

/** 问答与通知的铺日：与事件同样跳过无数据日，保证空日期在日历上仍为灰。 */
function factDay(index) {
  const days = eventDays();
  return days[index % days.length];
}

/** 一条事件摘要；每 37 条带一次长路径，其余为普通中文叙事。 */
function summaryOf(seq, kind) {
  return seq % 37 === 0 ? `${kind} · 处理 ${LONG_PATH} 第 ${seq} 条合成事实`
    : `${kind} · 合成测试数据第 ${seq} 条：核对接入与复核结果`;
}

/** 插入一条观察事件；未知时间用 NULL，迟到与重复按计数规则给出。 */
function insertObservation(service, row) {
  service.deps.database.run(`INSERT INTO observation (id, project_id, task_id, run_id, binding_id, source_id,
    session_ref, kind, event_sequence, occurred_at, received_at, summary, pending_review, duplicate_count,
    content_key, content_revision) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1)`,
  [randomUUID(), row.projectId, row.taskId, row.sourceId, row.sessionRef, row.kind, row.seq, row.occurredAt,
    row.receivedAt, row.summary, row.pending, row.duplicates]);
}

/** 批量装载观察事件；整个装载在一个事务里，失败整体回滚，不留下半批数据。 */
export function seedObservations(service, input) {
  const days = eventDays();
  const perDay = Math.floor(OBSERVATION_TARGET / days.length);
  const extra = OBSERVATION_TARGET - perDay * days.length;
  const stats = { candidates: SOURCE_CANDIDATES, accepted: OBSERVATION_TARGET, inserted: 0,
    rejected: REJECTED_CANDIDATES, duplicateMerges: DUPLICATE_MERGES, unknownTime: 0, late: 0, pending: 0 };
  service.deps.database.transact(/** 一个事务写完整批事件。 */ () => {
    days.forEach(/** 逐天铺数据。 */ (day, dayIndex) => {
      const total = perDay + (dayIndex < extra ? 1 : 0);
      input.sources.forEach(/** 每个来源一天一个会话。 */ (source, sourceIndex) => {
        const share = Math.floor(total / input.sources.length) + (sourceIndex === 0 ? total % input.sources.length : 0);
        const sessionRef = `sess-${dayText(day)}-${sourceIndex}`;
        for (let seq = 0; seq < share; seq += 1) {
          insertObservation(service, eventRow({ input, day, seq, source, sessionRef, stats }));
          stats.inserted += 1;
        }
      });
    });
  });
  stats.visible = stats.inserted - stats.unknownTime;
  return stats;
}

/** 组装一行事件；序号在会话内递增，未知时间与迟到/重复/待核对按固定步长产生。 */
function eventRow(context) {
  const { input, day, seq, source, sessionRef, stats } = context;
  const unknown = seq % 331 === 0;
  const late = seq % 197 === 0;
  const base = dayAt(day, 8 + (seq % 12), seq % 60);
  const interval = 60000;
  if (unknown) stats.unknownTime += 1;
  if (late) stats.late += 1;
  if (seq % 83 === 0) stats.pending += 1;
  return { projectId: input.projectId, taskId: input.tasks[(day + seq) % input.tasks.length].id,
    sourceId: source.id, sessionRef, kind: KINDS[seq % KINDS.length], seq,
    occurredAt: unknown ? null : iso(base),
    receivedAt: iso(base + (late ? 8 * 3600000 : interval)),
    summary: summaryOf(seq, KINDS[seq % KINDS.length]), pending: seq % 83 === 0 ? 1 : 0,
    duplicates: seq % 55 === 0 ? 1 : 0 };
}

/** 问答状态分布；合计 40 条，覆盖未答复到结果回传的全部状态。 */
const QUESTION_STATUS = Object.freeze([...Array(10).fill("open"), ...Array(8).fill("answered"),
  ...Array(6).fill("received"), ...Array(5).fill("acknowledged"), ...Array(5).fill("in-progress"),
  ...Array(3).fill("result-succeeded"), ...Array(1).fill("result-failed"), ...Array(2).fill("expired")]);

/** 每个状态对应的回传种类；未答复与过期没有回传。 */
const RECEIPTS = Object.freeze({ received: ["receive"], acknowledged: ["receive", "ack"],
  "in-progress": ["receive", "ack", "result"], "result-succeeded": ["receive", "ack", "result"],
  "result-failed": ["receive", "ack", "result"] });

/** 插入一条回传；结果的 outcome 按问题状态给出，ACK 不写成执行成功。 */
function insertReceipt(service, question, kind) {
  const outcome = kind === "result" ? question.outcome : null;
  service.deps.database.run(`INSERT INTO question_receipt (id, question_id, decision_id, project_id, assignment_id,
    source_id, kind, receipt_ref, outcome, summary, evidence_refs_json, reason, occurred_at, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', NULL, ?, ?)`,
  [randomUUID(), question.id, question.decisionId, question.projectId, question.assignmentId, question.sourceId,
    kind, `receipt-${question.index}-${kind}`, outcome, `合成测试数据：${kind} 回传`, question.updatedAt, question.updatedAt]);
}

/** 结果类状态对应的 outcome；其余状态没有结果。 */
const OUTCOMES = Object.freeze({ "result-succeeded": "succeeded", "result-failed": "failed", "in-progress": "in-progress" });

/** 造一条问答的事实行；状态决定是否有答复、结果与有效期。 */
function buildQuestion(status, index, input) {
  const task = input.tasks[index % input.tasks.length];
  const assignment = input.assignments.find(/** 取该任务的第一条任职。 */ (item) => item.taskId === task.id);
  const source = input.sources[index % input.sources.length];
  const created = dayAt(factDay(index), 10, index % 60);
  const answered = status !== "open" && status !== "expired";
  const active = status !== "expired" && !status.startsWith("result-");
  return { id: randomUUID(), index, projectId: input.projectId, taskId: task.id, assignmentId: assignment.id,
    sourceId: source.id, status, createdAt: iso(created), updatedAt: iso(created + 3600000),
    outcome: OUTCOMES[status] ?? null, answered, decisionId: answered ? randomUUID() : null,
    validUntil: iso(active ? ACTIVE_UNTIL_MS : created + 3 * 86400000) };
}

/** 插入一条问答；已答复的 revision 为 2，未答复为 1。 */
function insertQuestion(service, question) {
  service.deps.database.run(`INSERT INTO question (id, project_id, task_id, node_id, assignment_id, source_id, run_id,
    request_id, attempt_number, retry_of, object_version, action, body, impact, suggestion, context_refs_json,
    valid_until, channel, status, revision, reserved_bytes, result_outcome, result_summary, result_refs_json,
    result_recorded_at, created_at, updated_at, revoked_at, revoke_reason)
    VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, 1, NULL, ?, ?, ?, ?, NULL, '[]', ?, 'manual', ?, ?, ?, ?, ?, '[]',
    ?, ?, ?, NULL, NULL)`,
  [question.id, question.projectId, question.taskId, question.assignmentId, question.sourceId,
    `req-${question.index}`, `v${question.index + 1}`, "确认接入范围", `合成测试问题 ${question.index}：这一步能否进入联调？`,
    "影响合成测试数据里的复核结论", question.validUntil, question.status, question.answered ? 2 : 1, 4096,
    question.outcome, question.outcome === null ? null : "合成测试数据：结果回传",
    question.outcome === null ? null : question.updatedAt, question.createdAt, question.updatedAt]);
}

/** 插入一条答复；答复人写成合成角色，不冒充真实人员。 */
function insertDecision(service, question) {
  service.deps.database.run(`INSERT INTO question_decision (id, question_id, project_id, question_revision,
    object_version, content, scope, action, deadline, basis, decided_by, created_at)
    VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [question.decisionId, question.id, question.projectId, `v${question.index + 1}`, `合成答复 ${question.index}：可以进入联调`,
    "仅本任务", "确认", iso(Date.parse(question.createdAt) + 86400000), "合成测试数据：批准依据",
    "计划与验收（合成）", question.updatedAt]);
}

/** 插入问答、答复与回传；一条问答的全部记录在同一事务内写完。 */
export function seedQuestions(service, input) {
  const ids = [];
  service.deps.database.transact(/** 40 条问答一次写完。 */ () => {
    QUESTION_STATUS.forEach(/** 逐条生成问答。 */ (status, index) => {
      const question = buildQuestion(status, index, input);
      insertQuestion(service, question);
      if (question.answered) insertDecision(service, question);
      for (const kind of RECEIPTS[status] ?? []) insertReceipt(service, question, kind);
      ids.push(question.id);
    });
  });
  return ids;
}

/** 通知种类与标题；覆盖待验收、通过、退回、阻塞与待用户答复。 */
const NOTICE_KINDS = Object.freeze(["pending-review", "passed", "returned", "blocked", "pending-user"]);

/** 插入 60 条通知；其中一部分由问答产生，其余由交付与复核产生。 */
export function seedNotices(service, input) {
  service.deps.database.transact(/** 通知与已读状态一次写完。 */ () => {
    for (let index = 0; index < 60; index += 1) {
      const kind = NOTICE_KINDS[index % NOTICE_KINDS.length];
      const questionId = kind === "pending-user" ? input.questionIds[index % input.questionIds.length] : null;
      const created = dayAt(factDay(index), 9, index % 60);
      const readAt = index % 5 < 2 ? iso(created + 7200000) : null;
      service.deps.database.run(`INSERT INTO notice (id, project_id, kind, event_key, origin_kind, origin_id,
        node_id, question_id, title, body, created_at, read_at, revision, closed_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 1, NULL)`,
      [randomUUID(), input.projectId, kind, `synthetic-${index}`, questionId === null ? "delivery" : "question",
        questionId ?? `delivery-${index}`, questionId, `合成通知 ${index} · ${kind}`,
        `合成测试数据：第 ${index} 条通知正文，含中文与较长的说明文本。`, iso(created), readAt]);
    }
  });
  return 60;
}
