export const BINDING_ORIGINS = ["manual", "verified"] as const;
export type BindingOrigin = typeof BINDING_ORIGINS[number];

export const SESSION_CHECKS = ["declared", "verified"] as const;
export type SessionCheck = typeof SESSION_CHECKS[number];

/** 一次运行；会话核对性质与运行身份分开记录，重新运行有新编号。 */
export interface Run {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly sessionCheck: SessionCheck;
  readonly createdAt: string;
  readonly revision: number;
}

/** 不可回写的绑定区间；切换阶段只关闭旧区间并追加新区间。 */
export interface RunBinding {
  readonly id: string;
  readonly runId: string;
  readonly planRevisionId: string;
  readonly stageId: string;
  readonly assignmentId: string;
  readonly origin: BindingOrigin;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly boundAt: string;
  readonly revision: number;
}

export interface RunBindInput {
  readonly projectId: string;
  readonly taskId: string;
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly planRevisionId: string;
  readonly stageId: string;
  readonly assignmentId: string;
}

export interface RunView {
  readonly run: Run;
  readonly bindings: readonly RunBinding[];
}
