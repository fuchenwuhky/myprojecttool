/**
 * 计数清单：按源候选、接收、入库、去重、可见、索引六种口径分别取数，
 * 并列出各表实际行数；摘要取数值事实的规范化 JSON，同一种子重跑应得到同一摘要。
 */

import { createHash } from "node:crypto";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { branchNames, commitCount } from "./writers/git.mjs";

/** 单值计数；没有行时按 0。 */
function count(database, sql, params = []) {
  return database.get(sql, params)?.n ?? 0;
}

/** 数据表行数；只取计数，不读正文，也不改任何记录。 */
function tableCounts(database, projectId) {
  const scope = [projectId];
  return {
    tasks: count(database, "SELECT COUNT(*) AS n FROM task WHERE project_id = ?", scope),
    planRevisions: count(database, "SELECT COUNT(*) AS n FROM plan_revision pr JOIN task t ON t.id = pr.task_id"
      + " WHERE t.project_id = ?", scope),
    planStages: count(database, "SELECT COUNT(*) AS n FROM plan_stage ps JOIN plan_revision pr ON pr.id = ps.plan_revision_id"
      + " JOIN task t ON t.id = pr.task_id WHERE t.project_id = ?", scope),
    roles: count(database, "SELECT COUNT(*) AS n FROM role WHERE project_id = ?", scope),
    actors: count(database, "SELECT COUNT(*) AS n FROM actor WHERE project_id = ?", scope),
    assignments: count(database, "SELECT COUNT(*) AS n FROM assignment WHERE project_id = ?", scope),
    endedAssignments: count(database, "SELECT COUNT(*) AS n FROM assignment WHERE project_id = ? AND end_reason IS NOT NULL",
      scope),
    sources: count(database, "SELECT COUNT(*) AS n FROM source WHERE project_id = ?", scope),
    questions: count(database, "SELECT COUNT(*) AS n FROM question WHERE project_id = ?", scope),
    decisions: count(database, "SELECT COUNT(*) AS n FROM question_decision WHERE project_id = ?", scope),
    receipts: count(database, "SELECT COUNT(*) AS n FROM question_receipt WHERE project_id = ?", scope),
    notices: count(database, "SELECT COUNT(*) AS n FROM notice WHERE project_id = ?", scope),
    unreadNotices: count(database, "SELECT COUNT(*) AS n FROM notice WHERE project_id = ? AND read_at IS NULL", scope),
    scanBatches: count(database, "SELECT COUNT(*) AS n FROM scan_batch WHERE project_id = ?", scope),
    scanEntries: count(database, "SELECT COUNT(*) AS n FROM scan_entry WHERE project_id = ?", scope),
    docVersions: count(database, "SELECT COUNT(*) AS n FROM doc_version WHERE project_id = ?", scope),
    auditRecords: count(database, "SELECT COUNT(*) AS n FROM audit_record WHERE project_id = ?", scope)
  };
}

/** 观察事件口径：入库、去重、未知时间、待核对与迟到分别计数，不互相顶替。 */
function observationCounts(database, projectId) {
  const scope = [projectId];
  return {
    inserted: count(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ?", scope),
    unknownTime: count(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ? AND occurred_at IS NULL", scope),
    pendingReview: count(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ? AND pending_review = 1", scope),
    duplicated: count(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ? AND duplicate_count > 0", scope),
    duplicateMerged: count(database, "SELECT SUM(duplicate_count) AS n FROM observation WHERE project_id = ?", scope),
    late: count(database, "SELECT COUNT(*) AS n FROM observation WHERE project_id = ?"
      + " AND occurred_at IS NOT NULL AND (julianday(received_at) - julianday(occurred_at)) * 24 > 1", scope),
    earliestReceived: database.get("SELECT MIN(received_at) AS n FROM observation WHERE project_id = ?", scope)?.n ?? null,
    latestReceived: database.get("SELECT MAX(received_at) AS n FROM observation WHERE project_id = ?", scope)?.n ?? null
  };
}

/** 计算结果摘要：只取数值与排序后的路径清单，排除随机编号，保证同种子可复现。 */
function digestOf(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** 证据文件计数：遍历证据根，只数文件，不读内容。 */
function evidenceCount(paths) {
  let files = 0;
  for (const entry of readdirSync(paths.evidence, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(paths.evidence, entry.name);
    files += readdirSync(dir).filter(/** 只数文件。 */ (name) => statSync(join(dir, name)).isFile()).length;
  }
  return files;
}

/** 组装完整清单并返回；docIndex 由调用方按服务读取结果传入。 */
export function collectCounts(snapshot) {
  const database = snapshot.service.deps.database;
  const observed = observationCounts(database, snapshot.projectId);
  const branches = branchNames(snapshot.paths.project).map(/** 取分支提交数。 */ (name) => ({ name,
    commits: Number(commitCount(snapshot.paths.project, name)) }));
  const counts = {
    range: snapshot.range,
    generator: snapshot.generator,
    seed: snapshot.seed,
    project: { projectId: snapshot.projectId, root: snapshot.paths.project, dataDirectory: snapshot.paths.data,
      userVersion: database.pragma("user_version", true), schemaVersion: database.pragma("user_version", true) },
    scale: {
      sourceCandidates: snapshot.observations.candidates,
      accepted: snapshot.observations.accepted,
      rejected: snapshot.observations.rejected,
      inserted: observed.inserted,
      duplicateMerged: observed.duplicateMerged,
      visible: observed.inserted - observed.unknownTime
    },
    observations: observed,
    tables: tableCounts(database, snapshot.projectId),
    files: { nodeFiles: snapshot.nodes, docFiles: snapshot.docs.length, evidenceFiles: evidenceCount(snapshot.paths),
      docIndexEntries: snapshot.docIndexEntries },
    git: { branches, commits: branches.reduce(/** 各分支提交合计（含共享祖先）。 */ (sum, item) => sum + item.commits, 0) },
    alt: snapshot.alt
  };
  counts.digest = digestOf({ scale: counts.scale, observations: counts.observations, tables: counts.tables,
    files: counts.files, git: counts.git.branches.map(/** 只取分支名与提交数。 */ (item) => [item.name, item.commits]),
    alt: { nodes: counts.alt.nodes, docs: counts.alt.docs },
    docs: snapshot.docs.map(/** 只取路径。 */ (record) => record.path).sort() });
  return counts;
}

/** 把清单写到工作目录；同名文件覆盖，便于复核直接读取最近一次生成结果。 */
export function writeCounts(paths, counts) {
  const file = join(paths.workspace, "c02-web-test-counts.json");
  writeFileSync(file, `${JSON.stringify(counts, null, 2)}\n`, "utf8");
  return file;
}
