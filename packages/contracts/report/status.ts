import type { ApprovalKind, ApprovalDecision } from "./approval.js";

/** 生效批准引用；计划批准与路线批准分开返回。 */
export interface ApprovalRef {
  readonly kind: ApprovalKind;
  readonly objectId: string;
  readonly objectVersion: string;
  readonly contentSha256: string;
  readonly decision: ApprovalDecision;
  readonly recordedAt: string;
}

/** 施工计数：开工与交付条数，不含自述完成。 */
export interface ConstructionCounts {
  readonly starts: number;
  readonly deliveries: number;
}

/** 验收计数；导入未生效的单独列出，不混入通过数。 */
export interface ReviewCounts {
  readonly pending: number;
  readonly passed: number;
  readonly returned: number;
  readonly importedPending: number;
}

/** 身份核对计数；未知与冲突分开，未知不补历史型号。 */
export interface IdentityCounts {
  readonly match: number;
  readonly unknown: number;
  readonly conflict: number;
}

/** 同步状态：读取项目仓库的真实提交关系，不作为完成依据。 */
export interface SyncStatus {
  readonly state: "in-sync" | "ahead" | "behind" | "diverged" | "unknown" | "not-repo";
  readonly ahead: number;
  readonly behind: number;
  readonly dirtyFiles: number;
  readonly basis: "git";
  readonly checkedAt: string;
}

/** 完成数：分子只数最新交付上的有效通过验收，分母可按范围版本核对。 */
export interface CompletionCounts {
  readonly numerator: number;
  readonly denominator: number;
  readonly percentage: number | null;
  readonly reason: "NO_SCOPE_VERSION" | "NO_REVIEW_DATA" | "EMPTY_SCOPE" | null;
}

/** 同一套同源状态：首页、工序树与详情共用一个查询结果。 */
export interface CompletionStatus {
  readonly scopeVersion: string | null;
  readonly planApproval: ApprovalRef | null;
  readonly routeApproval: ApprovalRef | null;
  readonly construction: ConstructionCounts;
  readonly review: ReviewCounts;
  readonly identityCheck: IdentityCounts;
  readonly sync: SyncStatus;
  readonly completion: CompletionCounts;
}

/** 单节点状态：工序树与详情共用，字段与项目状态同口径。 */
export interface NodeStatus {
  readonly starts: number;
  readonly deliveries: number;
  readonly pending: number;
  readonly passed: number;
  readonly returned: number;
  readonly identity: IdentityCounts;
}
