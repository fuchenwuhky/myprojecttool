export const OBSERVATION_KINDS = ["session_start", "tool_activity", "waiting_note", "unresolved"] as const;
export type ObservationKind = typeof OBSERVATION_KINDS[number];

/** 一条已保存的观察摘要；不含提示词、回答正文、工具参数或命令文本。 */
export interface ObservationSummary {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly runId: string | null;
  readonly bindingId: string | null;
  readonly sourceId: string;
  readonly kind: ObservationKind;
  readonly eventSequence: number | null;
  readonly occurredAt: string | null;
  readonly receivedAt: string;
  readonly summary: string;
  readonly pendingReview: boolean;
  readonly duplicateCount: number;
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
