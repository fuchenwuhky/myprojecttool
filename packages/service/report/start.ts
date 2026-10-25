/**
 * @file start.ts
 * @description 开工记账：来源自报必须附本来源的运行与有效任职；页面人工代录单独标成人工，
 *  不附来源也不允许伪装成来源上报。开工记录只追加，不改写旧任职或旧签名。
 */
import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText } from "../../contracts/common/validate.js";
import { REPORT_ORIGINS, type DeclaredIdentity, type ReportOrigin, type StartReport } from "../../contracts/report/report.js";
import { recordChange } from "../audit/audit.js";
import type { OperationOutcome } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import type { RunRow } from "../permissions/rows.js";
import { requireEffectiveAssignment, requireProject, requireSource, requireTask } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { readDeclaredIdentity } from "./identity.js";
import { findStartReport, toStartReport } from "./rows.js";

/** 已核验的开工目标；每个编号都由服务重新核对，页面自报不产生权限。 */
interface StartTarget {
  readonly projectId: string;
  readonly taskId: string;
  readonly assignmentId: string;
  readonly origin: ReportOrigin;
  readonly sourceId: string | null;
  readonly runId: string | null;
  readonly nodeId: string | null;
  readonly declared: DeclaredIdentity;
  readonly sourceRef: string;
  readonly scopeVersion: string;
}

/** 来源与任职范围：来源上报必须与运行当前绑定和来源登记一致。 */
interface ReportScope {
  readonly origin: ReportOrigin;
  readonly projectId: string;
  readonly taskId: string;
}

/** 人工代录的引用：不得附来源，任职必须在本次写入时仍有效。 */
function manualRefs(database: ServiceDatabase, assignmentId: string,
  taskId: string): { assignmentId: string; sourceId: null; runId: null } {
  requireEffectiveAssignment(database, assignmentId, taskId, new Date().toISOString());
  return { assignmentId, sourceId: null, runId: null };
}

/** 来源自报的引用：运行、来源、当前绑定与任职必须一致且仍有效，不顶用别的来源或任职。 */
function sourceRefs(database: ServiceDatabase, scope: ReportScope,
  refs: { readonly assignmentId: string; readonly sourceId: string; readonly runId: string }):
{ assignmentId: string; sourceId: string; runId: string } {
  const run = database.get<RunRow>("SELECT * FROM run WHERE id = ?", [refs.runId]);
  if (!run) fail("NOT_FOUND");
  if (run.project_id !== scope.projectId || run.task_id !== scope.taskId || run.source_id !== refs.sourceId) {
    fail("SCOPE_DENIED");
  }
  const source = requireSource(database, scope.projectId, refs.sourceId);
  if (source.enabled !== 1) fail("SOURCE_UNAVAILABLE");
  const binding = database.get<{ assignment_id: string }>(
    "SELECT assignment_id FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [refs.runId]);
  if (!binding || binding.assignment_id !== refs.assignmentId) fail("SCOPE_DENIED");
  requireEffectiveAssignment(database, refs.assignmentId, scope.taskId, new Date().toISOString());
  return { assignmentId: refs.assignmentId, sourceId: refs.sourceId, runId: refs.runId };
}

/** 读取任职与来源引用：人工代录不得带来源；来源上报不得跨来源或顶用别的任职。 */
function readSourceRefs(database: ServiceDatabase, scope: ReportScope, params: Record<string, unknown>):
{ assignmentId: string; sourceId: string | null; runId: string | null } {
  const assignmentId = requireText(params.assignmentId, 64);
  if (scope.origin === "manual") {
    if (params.sourceId != null || params.runId != null) fail("INVALID_INPUT");
    return manualRefs(database, assignmentId, scope.taskId);
  }
  return sourceRefs(database, scope, { assignmentId, sourceId: requireText(params.sourceId, 64),
    runId: requireText(params.runId, 64) });
}

/** 读取并核验开工输入；来源自报与人工代录共用同一校验入口。 */
function readStartTarget(database: ServiceDatabase, params: Record<string, unknown>): StartTarget {
  const projectId = requireText(params.projectId, 64);
  requireProject(database, projectId);
  const taskId = requireText(params.taskId, 64);
  requireTask(database, projectId, taskId);
  const origin = requireEnum(params.origin, REPORT_ORIGINS);
  const refs = readSourceRefs(database, { origin, projectId, taskId }, params);
  return { projectId, taskId, assignmentId: refs.assignmentId, origin, sourceId: refs.sourceId,
    runId: refs.runId, nodeId: optionalText(params.nodeId, 64), declared: readDeclaredIdentity(params),
    sourceRef: requireText(params.sourceRef, 300), scopeVersion: requireText(params.scopeVersion, 200) };
}

/** 写入开工记录：只追加，并在同一事务内留下更改记录。 */
export function startReport(database: ServiceDatabase, request: RequestEnvelope,
  context: TrustedContext): OperationOutcome<StartReport> {
  const target = readStartTarget(database, request.params);
  const id = randomUUID();
  database.run(`INSERT INTO start_report
    (id, project_id, task_id, node_id, assignment_id, run_id, source_id, origin, entry, declared_agent,
     declared_tool, declared_model, model_status, source_ref, scope_version, created_at, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [id, target.projectId, target.taskId, target.nodeId, target.assignmentId, target.runId, target.sourceId,
      target.origin, context.entry, target.declared.agent, target.declared.tool, target.declared.model,
      target.declared.modelStatus, target.sourceRef, target.scopeVersion, new Date().toISOString()]);
  recordChange(database, { projectId: target.projectId, entry: context.entry, action: "report.start",
    objectType: "start_report", objectId: id, fromRevision: null, toRevision: 1, result: "succeeded",
    reason: target.origin === "manual" ? "页面人工代录" : "来源上报" });
  const row = findStartReport(database, id);
  if (!row) fail("STORAGE_UNAVAILABLE");
  return { objectId: id, revision: 1, data: toStartReport(row) };
}
