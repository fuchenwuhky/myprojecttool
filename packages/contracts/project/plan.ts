/** 计划中的一个小阶段；顺序由 ordinal 决定，原文位置与完成条件都必须登记。 */
export interface PlanStage {
  readonly id: string;
  readonly ordinal: number;
  readonly name: string;
  readonly sourceLocation: string;
  readonly completionCondition: string;
}

/** 不可覆盖的计划版本；内容校验值对应实际保存的核对文本快照。 */
export interface PlanRevision {
  readonly id: string;
  readonly taskId: string;
  readonly documentId: string;
  readonly versionLabel: string;
  readonly revisionNumber: number;
  readonly parentRevisionId: string | null;
  readonly content: string;
  readonly contentHash: string;
  readonly contentBytes: number;
  readonly originNote: string;
  readonly createdAt: string;
  readonly stages: readonly PlanStage[];
}

export interface PlanStageInput {
  readonly name: string;
  readonly sourceLocation: string;
  readonly completionCondition: string;
}

export interface PlanSaveInput {
  readonly taskId: string;
  readonly documentId: string;
  readonly versionLabel: string;
  readonly content: string;
  readonly originNote: string;
  readonly parentRevisionId: string | null;
  readonly stages: readonly PlanStageInput[];
}

export interface PlanReadInput {
  readonly taskId: string;
  readonly documentId: string | null;
  readonly revisionId: string | null;
}

/** 计划核对文本的 UTF-8 字节上限；超限必须拒绝，不能截断后冒称保存了全文。 */
export const PLAN_CONTENT_MAX_BYTES = 2 * 1024 * 1024;
export const PLAN_STAGE_MAX_COUNT = 50;
