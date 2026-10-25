/**
 * @file receipt.ts
 * @description 投递回执：只允许可信主进程登记显示、显示失败与点击；同一尝试的同一事件只记一次，
 *  平台或接口回执不等于用户已读，也不改写消息的已读时间。
 */
import { randomUUID } from "node:crypto";
import { fail } from "../../contracts/common/result.js";
import { optionalText, optionalTimestamp, requireEnum, requireText } from "../../contracts/common/validate.js";
import type { NotificationReceipt, NotificationReceiptView,
  NoticeFailureReason, NoticeReceiptEvent } from "../../contracts/notification/notification.js";
import { NOTICE_FAILURE_REASONS, NOTICE_RECEIPT_EVENTS } from "../../contracts/notification/notification.js";
import type { TrustedContext } from "../permissions/context.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { noticeTarget, toNoticeView, type NoticeRow } from "./notify.js";

/** 回执行；事件与原因分开，displayed 不带原因。 */
interface ReceiptRow {
  readonly id: string;
  readonly notice_id: string;
  readonly project_id: string;
  readonly attempt_id: string;
  readonly event: string;
  readonly reason: string | null;
  readonly occurred_at: string;
  readonly recorded_at: string;
}

/** 回执输入；原因只在失败事件里出现，其他事件带原因按非法输入拒绝。 */
interface ReceiptInput {
  readonly projectId: string;
  readonly notificationId: string;
  readonly attemptId: string;
  readonly event: NoticeReceiptEvent;
  readonly reason: NoticeFailureReason | null;
  readonly occurredAt: string;
}

/** 读取并校验回执输入：失败必须有登记原因，成功显示与点击不得附带原因。 */
function readReceiptInput(params: Record<string, unknown>): ReceiptInput {
  const event = requireEnum(params.event, NOTICE_RECEIPT_EVENTS);
  const rawReason = optionalText(params.reason, 20);
  if (event === "failed" && rawReason === null) fail("INVALID_INPUT");
  if (event !== "failed" && rawReason !== null) fail("INVALID_INPUT");
  return { projectId: requireText(params.projectId, 64), notificationId: requireText(params.notificationId, 64),
    attemptId: requireText(params.attemptId, 128), event,
    reason: rawReason === null ? null : requireEnum(rawReason, NOTICE_FAILURE_REASONS),
    occurredAt: optionalTimestamp(params.occurredAt) ?? new Date().toISOString() };
}

/** 读取本项目内的消息；跨项目编号按未找到拒绝，不透露其他项目是否存在。 */
function requireNotice(database: ServiceDatabase, projectId: string, notificationId: string): NoticeRow {
  const row = database.get<NoticeRow>("SELECT * FROM notice WHERE id = ? AND project_id = ?",
    [notificationId, projectId]);
  if (!row) fail("NOT_FOUND");
  return row;
}

/** 把回执行映射成合同类型；原因缺失保持 null。 */
function toReceipt(row: ReceiptRow): NotificationReceipt {
  return { id: row.id, notificationId: row.notice_id, projectId: row.project_id, attemptId: row.attempt_id,
    event: row.event as NoticeReceiptEvent, reason: row.reason as NoticeFailureReason | null,
    occurredAt: row.occurred_at, recordedAt: row.recorded_at };
}

/** 查找同一尝试的同一事件；已经记过时返回原回执，不重复写入。 */
function findSame(database: ServiceDatabase, input: ReceiptInput): ReceiptRow | undefined {
  return database.get<ReceiptRow>(
    "SELECT * FROM notice_receipt WHERE notice_id = ? AND attempt_id = ? AND event = ?",
    [input.notificationId, input.attemptId, input.event]);
}

/** 登记一条投递回执；只可信主进程可调用，重复尝试返回原回执并标明已去重。 */
export function recordReceipt(database: ServiceDatabase, params: Record<string, unknown>,
  context: TrustedContext): NotificationReceiptView {
  if (context.entry !== "main-process") fail("PERMISSION_DENIED");
  const input = readReceiptInput(params);
  requireProject(database, input.projectId);
  const notice = requireNotice(database, input.projectId, input.notificationId);
  const existing = findSame(database, input);
  const row = existing ?? insertReceipt(database, input);
  return { receipt: toReceipt(row), notification: toNoticeView(notice), target: noticeTarget(notice),
    deduplicated: existing !== undefined };
}

/** 写入一条新回执；不触碰 notice.read_at，显示过不等于用户已读。 */
function insertReceipt(database: ServiceDatabase, input: ReceiptInput): ReceiptRow {
  const id = randomUUID();
  const recordedAt = new Date().toISOString();
  database.run(`INSERT INTO notice_receipt
    (id, notice_id, project_id, attempt_id, event, reason, occurred_at, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.notificationId, input.projectId, input.attemptId, input.event, input.reason, input.occurredAt, recordedAt]);
  const row = database.get<ReceiptRow>("SELECT * FROM notice_receipt WHERE id = ?", [id]);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return row;
}
