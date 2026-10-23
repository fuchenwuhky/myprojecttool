/**
 * @file sign.ts
 * @description 智能体签名：记录一次任务产出（智能体/模型/会话/任务/起止时间/产出文件哈希），
 *  计算 artifactsHash 与 signatureHash，重复签名拒绝；只追加不改写。
 */
import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { ServiceDatabase } from "../storage/database.js";

/** 产出文件条目。 */
export interface Artifact {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** 签名输入。 */
export interface SignatureInput {
  readonly projectId: string;
  readonly taskId: string | null;
  readonly assignmentId: string | null;
  readonly sourceId: string | null;
  readonly sessionRef: string | null;
  readonly agent: string;
  readonly tool: string;
  readonly model: string;
  readonly startedAt: string | null;
  readonly finishedAt: string;
  readonly artifacts: readonly Artifact[];
}

/** 签名结果。 */
export interface SignatureView extends SignatureInput {
  readonly id: string;
  readonly artifactsHash: string;
  readonly signatureHash: string;
  readonly createdAt: string;
}

/** 计算一段文本的 sha256。 */
function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 规范化产出清单：按 path 排序后序列化，保证同一产出哈希稳定。 */
function normalizeArtifacts(artifacts: readonly Artifact[]): string {
  const sorted = [...artifacts].sort(/** 按路径排序。 */ (a, b) => a.path.localeCompare(b.path));
  return JSON.stringify(sorted.map(/** 只保留稳定字段。 */ (item) => ({ path: item.path, bytes: item.bytes, sha256: item.sha256 })));
}

/** 生成签名并入库；同一签名重复写入抛错。 */
export function createSignature(database: ServiceDatabase, input: SignatureInput): SignatureView {
  const artifactsHash = sha256(normalizeArtifacts(input.artifacts));
  const payload = [input.projectId, input.taskId, input.assignmentId, input.sourceId, input.sessionRef,
    input.agent, input.tool, input.model, input.startedAt, input.finishedAt, artifactsHash].join("|");
  const signatureHash = sha256(payload);
  const exists = database.get<{ id: string }>("SELECT id FROM agent_signature WHERE signature_hash = ?", [signatureHash]);
  if (exists) throw new Error("CONFLICT");
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  database.run("INSERT INTO agent_signature (id, project_id, task_id, assignment_id, source_id, session_ref, agent, tool, model,"
    + " started_at, finished_at, artifacts_json, artifacts_hash, signature_hash, created_at)"
    + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, input.projectId, input.taskId, input.assignmentId, input.sourceId, input.sessionRef, input.agent, input.tool,
      input.model, input.startedAt, input.finishedAt, normalizeArtifacts(input.artifacts), artifactsHash, signatureHash, createdAt]);
  return { ...input, id, artifactsHash, signatureHash, createdAt };
}

/** 列出签名；可按任务过滤。 */
export function listSignatures(database: ServiceDatabase, projectId: string, taskId: string | null): readonly SignatureView[] {
  const rows = taskId === null
    ? database.all<Record<string, unknown>>("SELECT * FROM agent_signature WHERE project_id = ? ORDER BY created_at DESC LIMIT 200", [projectId])
    : database.all<Record<string, unknown>>("SELECT * FROM agent_signature WHERE project_id = ? AND task_id = ? ORDER BY created_at DESC LIMIT 200", [projectId, taskId]);
  return rows.map(/** 转成视图。 */ (row) => ({
    id: String(row.id), projectId: String(row.project_id), taskId: row.task_id === null ? null : String(row.task_id),
    assignmentId: row.assignment_id === null ? null : String(row.assignment_id),
    sourceId: row.source_id === null ? null : String(row.source_id),
    sessionRef: row.session_ref === null ? null : String(row.session_ref),
    agent: String(row.agent), tool: String(row.tool), model: String(row.model),
    startedAt: row.started_at === null ? null : String(row.started_at), finishedAt: String(row.finished_at),
    artifacts: JSON.parse(String(row.artifacts_json)), artifactsHash: String(row.artifacts_hash),
    signatureHash: String(row.signature_hash), createdAt: String(row.created_at)
  }));
}
