import type { RecordOrigin } from "./approval.js";

/** 验收结论：通过或退回；退回后必须交新版本重新验收。 */
export const REVIEW_CONCLUSIONS = ["passed", "returned"] as const;
export type ReviewConclusion = typeof REVIEW_CONCLUSIONS[number];

/** 一条验收记录；绑定确切交付版本与内容哈希，复核者必须独立于被验交付。 */
export interface Review {
  readonly id: string;
  readonly projectId: string;
  readonly deliveryId: string;
  readonly startReportId: string;
  readonly objectVersion: string;
  readonly contentSha256: string;
  readonly conclusion: ReviewConclusion;
  readonly scope: string;
  readonly limits: string | null;
  readonly basisRefs: readonly string[];
  readonly reviewer: string;
  readonly reviewerSourceId: string | null;
  readonly reviewerAssignmentId: string | null;
  readonly origin: RecordOrigin;
  readonly effective: boolean;
  readonly entry: string;
  readonly createdAt: string;
}

/** 验收写入的业务输入；contentSha256 必须与交付实算哈希一致。 */
export interface ReviewInput {
  readonly projectId: string;
  readonly deliveryId: string;
  readonly contentSha256: string;
  readonly conclusion: ReviewConclusion;
  readonly scope: string;
  readonly limits: string | null;
  readonly basisRefs: readonly string[];
  readonly reviewer: string;
  readonly reviewerSourceId: string | null;
  readonly reviewerAssignmentId: string | null;
  readonly origin: RecordOrigin;
}
