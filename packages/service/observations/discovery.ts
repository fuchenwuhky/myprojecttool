import { randomBytes } from "node:crypto";
import { fail } from "../../contracts/common/result.js";
import { DISCOVERY_MAX_SECONDS, type SessionCandidate } from "../../contracts/identity/source.js";
import type { SessionCandidateRow, SourceRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 待接收的候选会话输入；只含最少元信息，不含会话正文或日志。 */
export interface CandidateInput {
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly normalizedCwd: string;
  readonly createdAt: string;
  readonly origin: string;
}

/** 文本规范化路径：统一分隔符、去掉末尾分隔符并按 Windows 习惯忽略大小写。 */
export function normalizePathText(path: string): string {
  return path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
}

/** 把存储行映射成共用候选类型。 */
function toCandidate(row: SessionCandidateRow): SessionCandidate {
  return { id: row.id, sourceId: row.source_id, sessionRef: row.session_ref, normalizedCwd: row.normalized_cwd,
    createdAt: row.created_at, confirmedAt: row.confirmed_at };
}

/** 打开一次发现窗口：登记开始与到期时间，来源仍是待验证；超过上限或非正数都拒绝。 */
export function openDiscoveryWindow(database: ServiceDatabase, sourceId: string, seconds: number, at: Date): string {
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > DISCOVERY_MAX_SECONDS) fail("LIMIT_EXCEEDED");
  const expiresAt = new Date(at.getTime() + seconds * 1000).toISOString();
  database.run("UPDATE source SET discovery_started_at = ?, discovery_expires_at = ? WHERE id = ?",
    [at.toISOString(), expiresAt, sourceId]);
  return expiresAt;
}

/** 清理未确认候选：窗口已关闭或已到期时删除，已确认历史一律保留。 */
export function cleanupExpired(database: ServiceDatabase, sourceId: string, at: Date): void {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  const expiresAt = source?.discovery_expires_at ?? null;
  if (expiresAt !== null && at.toISOString() <= expiresAt) return;
  database.run("DELETE FROM ingress_session_candidate WHERE source_id = ? AND confirmed_at IS NULL", [sourceId]);
}

/** 列出当前未确认的候选，按登记顺序返回；多候选不自动择一。 */
export function listCandidates(database: ServiceDatabase, sourceId: string, at: Date): SessionCandidate[] {
  cleanupExpired(database, sourceId, at);
  return database.all<SessionCandidateRow>("SELECT * FROM ingress_session_candidate WHERE source_id = ? ORDER BY created_at",
    [sourceId]).map(toCandidate);
}

/** 核验发现窗口：必须已登记、未到期，且候选创建时间落在窗口内；返回窗口到期时间。 */
function assertWindowOpen(source: SourceRow, createdAt: string, at: Date): string {
  const startedAt = source.discovery_started_at;
  const expiresAt = source.discovery_expires_at;
  if (startedAt === null || expiresAt === null) fail("SOURCE_UNVERIFIED");
  if (at.toISOString() > expiresAt) fail("SOURCE_UNVERIFIED");
  if (createdAt < startedAt || createdAt > expiresAt) fail("SOURCE_UNVERIFIED");
  return expiresAt;
}

/** 接收一个候选会话：窗口必须仍有效、目录必须等于已授权目录、来源必须是新会话。 */
export function acceptCandidate(database: ServiceDatabase, input: CandidateInput, at: Date): string {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [input.sourceId]);
  if (!source) fail("SOURCE_UNAVAILABLE");
  if (input.origin !== "created") fail("INVALID_INPUT");
  if (source.allowed_root === null) fail("SCOPE_DENIED");
  const expiresAt = assertWindowOpen(source, input.createdAt, at);
  if (normalizePathText(input.normalizedCwd) !== normalizePathText(source.allowed_root)) fail("SCOPE_DENIED");
  const existing = database.get<SessionCandidateRow>(
    "SELECT * FROM ingress_session_candidate WHERE source_id = ? AND session_ref = ?", [input.sourceId, input.sessionRef]);
  if (existing) return existing.id;
  cleanupExpired(database, input.sourceId, at);
  const id = randomBytes(16).toString("hex");
  database.run(`INSERT INTO ingress_session_candidate
    (id, source_id, session_ref, normalized_cwd, created_at, window_expires_at, confirmed_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    [id, input.sourceId, input.sessionRef, input.normalizedCwd, input.createdAt, expiresAt]);
  return id;
}

/** 判断候选此刻是否仍有效（G03）：确认时不得依赖先打开列表触发清理。来源必须有发现窗口、
 *  窗口未到期，且候选自身的窗口到期时间晚于确认时刻；任一不满足即视为过期，不得补认。 */
function isCandidateEffective(database: ServiceDatabase, sourceId: string, sessionRef: string, at: Date): boolean {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  const expiresAt = source?.discovery_expires_at ?? null;
  const startedAt = source?.discovery_started_at ?? null;
  if (startedAt === null || expiresAt === null) return false;
  const candidate = database.get<{ window_expires_at: string }>(
    "SELECT window_expires_at FROM ingress_session_candidate WHERE source_id = ? AND session_ref = ?", [sourceId, sessionRef]);
  if (!candidate) return false;
  const now = at.toISOString();
  return now <= expiresAt && now <= candidate.window_expires_at;
}

/** 确认一个候选会话：确认入口自身核对有效窗口（G03），命中未确认且仍在有效期内的候选时
 *  写入确认时间并返回真；过期候选不写确认、不升级，已确认历史不受影响。 */
export function confirmCandidate(database: ServiceDatabase, sourceId: string, sessionRef: string, at: Date): boolean {
  if (!isCandidateEffective(database, sourceId, sessionRef, at)) return false;
  const changed = database.run(
    "UPDATE ingress_session_candidate SET confirmed_at = ? WHERE source_id = ? AND session_ref = ? AND confirmed_at IS NULL",
    [at.toISOString(), sourceId, sessionRef]);
  return changed > 0;
}

/** 读取来源当前的发现状态：窗口到期时间与未确认候选。 */
export function discoveryOf(database: ServiceDatabase, source: SourceRow, at: Date): { windowExpiresAt: string | null; candidates: SessionCandidate[] } {
  return { windowExpiresAt: source.discovery_expires_at, candidates: listCandidates(database, source.id, at) };
}
