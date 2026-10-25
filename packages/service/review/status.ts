/**
 * @file status.ts
 * @description 施工与验收状态的同一套查询：开工、交付、生效验收、身份核对与完成数都从这里取，
 *  首页、工序树与详情共用一个结果；没有生效验收数据时不给百分比，导入未生效的验收单独计数。
 */
import type { ApprovalDecision, ApprovalKind } from "../../contracts/report/approval.js";
import type { DeliveryState } from "../../contracts/report/report.js";
import type { ApprovalRef, CompletionCounts, CompletionStatus, ConstructionCounts,
  IdentityCounts, NodeStatus, ReviewCounts, SyncStatus } from "../../contracts/report/status.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 生效批准行；只有 effective=1 的记录参与状态。 */
interface ApprovalRow {
  readonly id: string;
  readonly kind: string;
  readonly object_id: string;
  readonly object_version: string;
  readonly content_sha256: string;
  readonly decision: string;
  readonly created_at: string;
}

/** 每条开工记录的最新交付状态行；旧版本不覆盖新交付。 */
interface LatestStateRow {
  readonly start_id: string;
  readonly node_id: string | null;
  readonly conclusion: string | null;
}

/** 只数最新交付上的有效通过验收；旧版本通过不算新交付通过。 */
const PASSED_LATEST_SQL = `SELECT COUNT(*) AS n FROM start_report sr
  WHERE sr.project_id = ? AND sr.scope_version = ?
  AND EXISTS (SELECT 1 FROM delivery d
    JOIN review r ON r.delivery_id = d.id AND r.effective = 1 AND r.conclusion = 'passed'
    WHERE d.start_report_id = sr.id
      AND d.version_number = (SELECT MAX(d2.version_number) FROM delivery d2 WHERE d2.start_report_id = sr.id))`;

/** 单值计数；没有行时按 0，不猜测其他数值。 */
function countOf(database: ServiceDatabase, sql: string, params: readonly unknown[]): number {
  const row = database.get<{ n: number }>(sql, params);
  return row?.n ?? 0;
}

/** 读取最近一条生效批准；计划批准与路线批准分开查询，不互相顶替。 */
function latestApproval(database: ServiceDatabase, projectId: string, kind: ApprovalKind): ApprovalRow | undefined {
  return database.get<ApprovalRow>(
    "SELECT * FROM approval WHERE project_id = ? AND kind = ? AND effective = 1 ORDER BY created_at DESC, id DESC LIMIT 1",
    [projectId, kind]);
}

/** 把批准行转成引用；没有生效批准时返回 null。 */
function approvalRef(row: ApprovalRow | undefined): ApprovalRef | null {
  if (row === undefined) return null;
  return { kind: row.kind as ApprovalKind, objectId: row.object_id, objectVersion: row.object_version,
    contentSha256: row.content_sha256, decision: row.decision as ApprovalDecision, recordedAt: row.created_at };
}

/** 开工与交付条数；不含任何自述完成。 */
function constructionOf(database: ServiceDatabase, projectId: string): ConstructionCounts {
  return {
    starts: countOf(database, "SELECT COUNT(*) AS n FROM start_report WHERE project_id = ?", [projectId]),
    deliveries: countOf(database, "SELECT COUNT(*) AS n FROM delivery WHERE project_id = ?", [projectId])
  };
}

/** 每条开工记录只看最新交付的验收结论；没有交付或没有生效验收的按待验收。 */
function latestStates(database: ServiceDatabase, projectId: string): LatestStateRow[] {
  return database.all<LatestStateRow>(
    `SELECT d.start_report_id AS start_id, sr.node_id AS node_id, r.conclusion AS conclusion
     FROM delivery d
     JOIN (SELECT start_report_id AS sid, MAX(version_number) AS v FROM delivery WHERE project_id = ?
           GROUP BY start_report_id) m ON m.sid = d.start_report_id AND m.v = d.version_number
     JOIN start_report sr ON sr.id = d.start_report_id
     LEFT JOIN review r ON r.delivery_id = d.id AND r.effective = 1
     WHERE d.project_id = ? ORDER BY d.start_report_id`, [projectId, projectId]);
}

/** 按最新交付汇总验收计数；没有生效验收的交付算待验收。 */
function countStates(rows: readonly LatestStateRow[]): { pending: number; passed: number; returned: number } {
  const counts = { pending: 0, passed: 0, returned: 0 };
  for (const row of rows) {
    if (row.conclusion === "passed") counts.passed += 1;
    else if (row.conclusion === "returned") counts.returned += 1;
    else counts.pending += 1;
  }
  return counts;
}

/** 验收计数；导入未生效的验收单独列出，不混入通过数。 */
function reviewCountsOf(database: ServiceDatabase, projectId: string, rows: readonly LatestStateRow[]): ReviewCounts {
  return { ...countStates(rows),
    importedPending: countOf(database, "SELECT COUNT(*) AS n FROM review WHERE project_id = ? AND effective = 0", [projectId]) };
}

/** 身份核对计数；节点为空时统计整个项目，未知与冲突分开。 */
function identityCountsOf(database: ServiceDatabase, projectId: string, nodeId: string | null): IdentityCounts {
  const rows = nodeId === null
    ? database.all<{ result: string; n: number }>(
      "SELECT result, COUNT(*) AS n FROM identity_check WHERE project_id = ? GROUP BY result", [projectId])
    : database.all<{ result: string; n: number }>(
      `SELECT ic.result AS result, COUNT(*) AS n FROM identity_check ic
       JOIN start_report sr ON sr.id = ic.start_report_id
       WHERE ic.project_id = ? AND sr.node_id = ? GROUP BY ic.result`, [projectId, nodeId]);
  const counts = { match: 0, unknown: 0, conflict: 0 };
  for (const row of rows) {
    if (row.result === "match") counts.match += row.n;
    else if (row.result === "unknown") counts.unknown += row.n;
    else if (row.result === "conflict") counts.conflict += row.n;
  }
  return counts;
}

/** 完成数：范围版本取最近生效计划批准，分母只数该范围的开工记录，没有验收数据不给百分比。 */
function completionOf(database: ServiceDatabase, projectId: string, scopeVersion: string | null): CompletionCounts {
  if (scopeVersion === null) return { numerator: 0, denominator: 0, percentage: null, reason: "NO_SCOPE_VERSION" };
  const denominator = countOf(database,
    "SELECT COUNT(*) AS n FROM start_report WHERE project_id = ? AND scope_version = ?", [projectId, scopeVersion]);
  if (denominator === 0) return { numerator: 0, denominator: 0, percentage: null, reason: "EMPTY_SCOPE" };
  const reviewed = countOf(database,
    `SELECT COUNT(*) AS n FROM review r JOIN start_report sr ON sr.id = r.start_report_id
     WHERE sr.project_id = ? AND sr.scope_version = ? AND r.effective = 1`, [projectId, scopeVersion]);
  if (reviewed === 0) return { numerator: 0, denominator, percentage: null, reason: "NO_REVIEW_DATA" };
  const numerator = countOf(database, PASSED_LATEST_SQL, [projectId, scopeVersion]);
  return { numerator, denominator, percentage: Math.round((numerator / denominator) * 100), reason: null };
}

/** 交付的当前状态；只由生效验收派生，施工自测、完成字样与签名都不参与。 */
export function deliveryState(database: ServiceDatabase, deliveryId: string): DeliveryState {
  const row = database.get<{ conclusion: string }>(
    "SELECT conclusion FROM review WHERE delivery_id = ? AND effective = 1 ORDER BY created_at DESC LIMIT 1", [deliveryId]);
  if (row === undefined) return "pending-review";
  return row.conclusion === "passed" ? "passed" : "returned";
}

/** 项目级同源状态；施工、验收、身份核对与同步分开返回，完成数带分子分母和范围版本。 */
export function completionStatus(database: ServiceDatabase, projectId: string, sync: SyncStatus): CompletionStatus {
  const plan = latestApproval(database, projectId, "plan");
  const states = latestStates(database, projectId);
  const scopeVersion = plan?.object_version ?? null;
  return {
    scopeVersion,
    planApproval: approvalRef(plan),
    routeApproval: approvalRef(latestApproval(database, projectId, "route")),
    construction: constructionOf(database, projectId),
    review: reviewCountsOf(database, projectId, states),
    identityCheck: identityCountsOf(database, projectId, null),
    sync,
    completion: completionOf(database, projectId, scopeVersion)
  };
}

/** 单节点状态；与项目状态同口径，只数该节点下每条开工的最新交付。 */
export function nodeStatusOf(database: ServiceDatabase, projectId: string, nodeId: string): NodeStatus {
  const states = latestStates(database, projectId).filter(/** 只保留该节点。 */ (row) => row.node_id === nodeId);
  return {
    starts: countOf(database, "SELECT COUNT(*) AS n FROM start_report WHERE project_id = ? AND node_id = ?",
      [projectId, nodeId]),
    deliveries: countOf(database,
      `SELECT COUNT(*) AS n FROM delivery d JOIN start_report sr ON sr.id = d.start_report_id
       WHERE d.project_id = ? AND sr.node_id = ?`, [projectId, nodeId]),
    ...countStates(states),
    identity: identityCountsOf(database, projectId, nodeId)
  };
}
