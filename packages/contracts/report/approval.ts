/** 批准类别：计划批准与路线批准分开记，互不顶替。 */
export const APPROVAL_KINDS = ["plan", "route"] as const;
export type ApprovalKind = typeof APPROVAL_KINDS[number];

export const APPROVAL_DECISIONS = ["approved", "rejected"] as const;
export type ApprovalDecision = typeof APPROVAL_DECISIONS[number];

/** 记录来源：用户当场记录生效；从历史文件导入只待核，不自动有效。 */
export const RECORD_ORIGINS = ["user", "imported"] as const;
export type RecordOrigin = typeof RECORD_ORIGINS[number];

/** 一条批准记录；绑定确切对象版本、内容哈希与依据来源。 */
export interface Approval {
  readonly id: string;
  readonly projectId: string;
  readonly kind: ApprovalKind;
  readonly objectId: string;
  readonly objectVersion: string;
  readonly contentSha256: string;
  readonly decision: ApprovalDecision;
  readonly scope: string;
  readonly limits: string | null;
  readonly basisRef: string;
  readonly sourceRef: string;
  readonly origin: RecordOrigin;
  readonly effective: boolean;
  readonly entry: string;
  readonly createdAt: string;
}

/** 批准写入的业务输入；仅可信用户入口可调用。 */
export interface ApprovalInput {
  readonly projectId: string;
  readonly kind: ApprovalKind;
  readonly objectId: string;
  readonly objectVersion: string;
  readonly contentSha256: string;
  readonly decision: ApprovalDecision;
  readonly scope: string;
  readonly limits: string | null;
  readonly basisRef: string;
  readonly sourceRef: string;
  readonly origin: RecordOrigin;
}
