/**
 * @file notification.ts
 * @description R4 消息合同：待验收、通过、退回、受阻、待用户处理五类分开；
 *  投递、显示、显示失败、已读与点击分别留痕，接口显示成功或平台回执都不等于用户已阅读。
 */

/** 消息类别；session_end 之类的会话结束不属于任何一类阶段通过。 */
export const NOTIFICATION_KINDS = ["pending-review", "passed", "returned", "blocked", "pending-user"] as const;
export type NotificationKind = typeof NOTIFICATION_KINDS[number];

/** 消息来源种类：交付、生效验收或问题状态；历史导入的验收不产生通过消息。 */
export const NOTICE_ORIGINS = ["delivery", "review", "question"] as const;
export type NoticeOrigin = typeof NOTICE_ORIGINS[number];

/** 点击目标页面类型；只记页面种类，不保存前端路由实现。 */
export const NOTICE_PAGES = ["raw-records", "questions"] as const;
export type NoticePage = typeof NOTICE_PAGES[number];

/** 点击目标：跨项目点击先按 projectId 切换上下文，再定位节点或问题。 */
export interface NotificationTarget {
  readonly projectId: string;
  readonly page: NoticePage;
  readonly nodeId: string | null;
  readonly questionId: string | null;
}

/** 一条消息；readAt 只由用户标记已读写入，显示或点击不会写这里。 */
export interface NotificationView {
  readonly id: string;
  readonly projectId: string;
  readonly kind: NotificationKind;
  readonly title: string;
  readonly body: string;
  readonly originKind: NoticeOrigin;
  readonly originId: string;
  readonly target: NotificationTarget;
  readonly createdAt: string;
  readonly readAt: string | null;
}

/** 消息分页：游标绑定项目、类别与未读筛选，换条件后旧游标失效。 */
export interface NotificationPage {
  readonly items: readonly NotificationView[];
  readonly nextCursor: string | null;
}

/** 投递回执事件；displayed 只说明尝试显示过，不代表用户看见或读过。 */
export const NOTICE_RECEIPT_EVENTS = ["displayed", "failed", "clicked"] as const;
export type NoticeReceiptEvent = typeof NOTICE_RECEIPT_EVENTS[number];

/** 系统通知失败原因：不支持、被抑制或其他错误都保留消息本体并写明原因。 */
export const NOTICE_FAILURE_REASONS = ["unsupported", "suppressed", "error"] as const;
export type NoticeFailureReason = typeof NOTICE_FAILURE_REASONS[number];

/** 一条投递回执；同一 attemptId 的同一事件只记一次。 */
export interface NotificationReceipt {
  readonly id: string;
  readonly notificationId: string;
  readonly projectId: string;
  readonly attemptId: string;
  readonly event: NoticeReceiptEvent;
  readonly reason: NoticeFailureReason | null;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

/** 回执写入后的返回：消息当前已读状态与点击目标一并给出，便于切项目后定位。 */
export interface NotificationReceiptView {
  readonly receipt: NotificationReceipt;
  readonly notification: NotificationView;
  readonly target: NotificationTarget;
  readonly deduplicated: boolean;
}
