export const OBSERVATION_KINDS = ["session_start", "tool_activity", "waiting_note", "unresolved"] as const;
export type ObservationKind = typeof OBSERVATION_KINDS[number];

/** 一条已保存的观察摘要；不含提示词、回答正文、工具参数或命令文本。 */
export interface ObservationSummary {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string | null;
  readonly runId: string | null;
  readonly bindingId: string | null;
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly kind: ObservationKind;
  readonly eventSequence: number | null;
  readonly occurredAt: string | null;
  readonly receivedAt: string;
  readonly summary: string;
  readonly pendingReview: boolean;
  readonly duplicateCount: number;
  readonly contentRevision: number;
  /** 最新归属账本的核对结果；未核对时为 null，不由原始行推断。 */
  readonly attributedTaskId: string | null;
  readonly attributedStageName: string | null;
  readonly attributedAssignmentId: string | null;
  readonly attributionReason: string | null;
}

export interface ObservationListInput {
  readonly projectId: string;
  readonly taskId: string | null;
  readonly runId: string | null;
  readonly limit: number;
}

/** 一页观察摘要；本期没有写入者，游标固定为空，不用假数据填充。 */
export interface ObservationPage {
  readonly items: readonly ObservationSummary[];
  readonly nextCursor: string | null;
}

/** 单条观察提交的最大字节数；超过即拒绝，不先把完整非法负载留在内存或磁盘。 */
export const OBSERVATION_MAX_BYTES = 64 * 1024;
export const OBSERVATION_SUMMARY_MAX = 500;
export const SESSION_REF_MAX = 200;
