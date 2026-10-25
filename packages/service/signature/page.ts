/**
 * @file page.ts
 * @description 签名页：把开工、交付、观察、身份核对与旧签名放进同一次可按任职和交付版本筛选的只读查询，
 *  每条只引用自己的编号与状态；游标绑定项目与筛选，不同类型不互相顶替。
 */
import { encodeBoundCursor, decodeBoundCursor } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, readLimit, requireEnum, requireText } from "../../contracts/common/validate.js";
import type { SignatureEntry, SignatureKind, SignaturePage, SignatureQuery } from "../../contracts/report/signature.js";
import { SIGNATURE_KINDS } from "../../contracts/report/signature.js";
import type { ModelStatus } from "../../contracts/report/report.js";
import { requireProject } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** UNION 查询的一行；列顺序在所有分支中保持一致。 */
interface EntryRow {
  readonly kind: string;
  readonly id: string;
  readonly project_id: string;
  readonly assignment_id: string | null;
  readonly start_report_id: string | null;
  readonly delivery_id: string | null;
  readonly delivery_version: string | null;
  readonly agent: string | null;
  readonly tool: string | null;
  readonly model: string | null;
  readonly model_status: string | null;
  readonly state: string | null;
  readonly created_at: string;
}

/** 一类条目的固定查询片段；筛选条件只拼接这里的列名，不拼接调用方文本。 */
interface Branch {
  readonly select: string;
  readonly from: string;
  readonly project: string;
  readonly assignment: string;
  readonly version: string | null;
}

/** 五类条目的固定片段；字段缺失时为 NULL，保持相同列序。 */
const BRANCHES: Readonly<Record<SignatureKind, Branch>> = {
  start: {
    select: `'start' AS kind, sr.id AS id, sr.project_id, sr.assignment_id, sr.id AS start_report_id,
      NULL AS delivery_id, NULL AS delivery_version, sr.declared_agent AS agent, sr.declared_tool AS tool,
      sr.declared_model AS model, sr.model_status, NULL AS state, sr.created_at`,
    from: "FROM start_report sr", project: "sr.project_id", assignment: "sr.assignment_id", version: null
  },
  delivery: {
    select: `'delivery' AS kind, d.id AS id, d.project_id, d.assignment_id, d.start_report_id,
      d.id AS delivery_id, d.delivery_version, d.declared_agent AS agent, d.declared_tool AS tool,
      d.declared_model AS model, d.model_status, COALESCE(rv.conclusion, 'pending-review') AS state, d.created_at`,
    from: "FROM delivery d LEFT JOIN review rv ON rv.delivery_id = d.id AND rv.effective = 1",
    project: "d.project_id", assignment: "d.assignment_id", version: "d.delivery_version"
  },
  observation: {
    select: `'observation' AS kind, o.id AS id, o.project_id, rb.assignment_id AS assignment_id,
      NULL AS start_report_id, NULL AS delivery_id, NULL AS delivery_version,
      NULL AS agent, NULL AS tool, NULL AS model, NULL AS model_status,
      CASE WHEN o.pending_review = 1 THEN 'pending-review' ELSE 'recorded' END AS state, o.received_at AS created_at`,
    from: "FROM observation o LEFT JOIN run_binding rb ON rb.id = o.binding_id",
    project: "o.project_id", assignment: "rb.assignment_id", version: null
  },
  "identity-check": {
    select: `'identity-check' AS kind, ic.id AS id, ic.project_id, ic.assignment_id, ic.start_report_id,
      ic.delivery_id, dv.delivery_version, ic.claimed_agent AS agent, ic.claimed_tool AS tool,
      ic.claimed_model AS model, ic.claimed_model_status AS model_status, ic.result AS state, ic.created_at`,
    from: "FROM identity_check ic JOIN delivery dv ON dv.id = ic.delivery_id",
    project: "ic.project_id", assignment: "ic.assignment_id", version: "dv.delivery_version"
  },
  signature: {
    select: `'signature' AS kind, s.id AS id, s.project_id, s.assignment_id, s.start_report_id,
      s.delivery_id, NULL AS delivery_version, s.agent, s.tool, s.model,
      NULL AS model_status, s.auth_state AS state, s.created_at`,
    from: "FROM agent_signature s", project: "s.project_id", assignment: "s.assignment_id", version: null
  }
};

/** 本次要查的类别；按交付版本筛选时只查交付与它的身份核对。 */
function selectedKinds(query: SignatureQuery): readonly SignatureKind[] {
  if (query.kind !== null) {
    if (query.deliveryVersion !== null && BRANCHES[query.kind].version === null) fail("INVALID_INPUT");
    return [query.kind];
  }
  if (query.deliveryVersion !== null) return ["delivery", "identity-check"];
  return ["start", "delivery", "observation", "identity-check", "signature"];
}

/** 拼接单类查询；任职与交付版本只按固定列名过滤。 */
function branchSql(kind: SignatureKind, query: SignatureQuery): { sql: string; params: unknown[] } {
  const branch = BRANCHES[kind];
  const params: unknown[] = [query.projectId];
  let sql = `SELECT ${branch.select} ${branch.from} WHERE ${branch.project} = ?`;
  if (query.assignmentId !== null) {
    sql += ` AND ${branch.assignment} = ?`;
    params.push(query.assignmentId);
  }
  if (query.deliveryVersion !== null && branch.version !== null) {
    sql += ` AND ${branch.version} = ?`;
    params.push(query.deliveryVersion);
  }
  return { sql, params };
}

/** 把游标内的排序键拆成三段；格式不符按非法输入拒绝。 */
function readAfter(after: string | null): readonly [string, string, string] | null {
  if (after === null) return null;
  const parts = after.split("\u0001");
  const at = parts[0];
  const kind = parts[1];
  const id = parts[2];
  if (parts.length !== 3 || at === undefined || kind === undefined || id === undefined
    || at.length === 0 || kind.length === 0 || id.length === 0) fail("INVALID_INPUT");
  return [at, kind, id];
}

/** 读取游标之后的一页；多读一条用于判断是否还有下一页。 */
function queryRows(database: ServiceDatabase, kinds: readonly SignatureKind[], query: SignatureQuery,
  paging: { readonly after: string | null; readonly limit: number }): EntryRow[] {
  const parts = kinds.map(/** 每类各自拼接固定条件。 */ (kind) => branchSql(kind, query));
  const params = parts.flatMap(/** 参数顺序与分支一致。 */ (part) => part.params);
  const after = readAfter(paging.after);
  let sql = `SELECT * FROM (${parts.map(/** 合成一次 UNION 查询。 */ (part) => part.sql).join(" UNION ALL ")})`;
  if (after !== null) {
    sql += " WHERE created_at > ? OR (created_at = ? AND (kind > ? OR (kind = ? AND id > ?)))";
    params.push(after[0], after[0], after[1], after[1], after[2]);
  }
  sql += " ORDER BY created_at, kind, id LIMIT ?";
  params.push(paging.limit + 1);
  return database.all<EntryRow>(sql, params);
}

/** 行转条目；缺的引用保持 null，不补别的类型内容。 */
function toEntry(row: EntryRow): SignatureEntry {
  return { kind: row.kind as SignatureKind, id: row.id, projectId: row.project_id,
    assignmentId: row.assignment_id, startReportId: row.start_report_id, deliveryId: row.delivery_id,
    deliveryVersion: row.delivery_version, agent: row.agent, tool: row.tool, model: row.model,
    modelStatus: row.model_status as ModelStatus | null, state: row.state, createdAt: row.created_at };
}

/** 条目的排序键；与查询中的排序字段一致。 */
function keyOfEntry(row: EntryRow): string {
  return `${row.created_at}\u0001${row.kind}\u0001${row.id}`;
}

/** 读取签名页；游标绑定项目、类别、任职与交付版本，换条件后旧游标不能继续用。 */
export function signaturePage(database: ServiceDatabase, query: SignatureQuery,
  paging: { readonly limit: number; readonly cursor: string | null }): SignaturePage {
  const scope = `signature.list|${query.projectId}|${query.kind ?? "*"}|${query.deliveryVersion ?? "*"}|${query.assignmentId ?? "*"}`;
  const after = decodeBoundCursor(paging.cursor, scope);
  if (after === undefined) fail("INVALID_INPUT");
  const rows = queryRows(database, selectedKinds(query), query, { after, limit: paging.limit });
  const items = rows.slice(0, paging.limit);
  const last = items[items.length - 1];
  const more = rows.length > paging.limit;
  return { items: items.map(toEntry),
    nextCursor: more && last !== undefined ? encodeBoundCursor(scope, keyOfEntry(last)) : null };
}

/** 从请求参数读取签名页：类别、任职与交付版本都按白名单校验，项目必须已登记。 */
export function signaturePageFromRequest(database: ServiceDatabase,
  params: Record<string, unknown>): SignaturePage {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const rawKind = params.kind;
  const kind = rawKind === undefined || rawKind === null ? null : requireEnum(rawKind, SIGNATURE_KINDS);
  return signaturePage(database, { projectId, assignmentId: optionalText(params.assignmentId, 64),
    deliveryVersion: optionalText(params.deliveryVersion, 100), kind },
    { limit: readLimit(params.limit), cursor: optionalText(params.cursor, 512) });
}
