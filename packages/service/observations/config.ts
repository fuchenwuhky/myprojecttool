import { readProtectedConfig, writeProtectedConfig, type ConfigRoots, type ProtectedConfig } from "../../collectors/windows/config-store.js";
import type { RunBindingRow, RunRow, SourceRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 受保护配置的有效期；到期后插件按来源不可用处理，不延长也不匿名退化。 */
const validityMs = 12 * 60 * 60 * 1000;

/** 采集侧运行上下文：接收入口端口、固定助手与本次运行配置根；缺任一项时来源启停不可用。 */
export interface CollectorContext {
  readonly ingressPort: number;
  readonly helperScript: string;
  readonly roots: ConfigRoots;
}

/** 本次进程内已签发的来源身份；只在内存里保留，数据库仍只保存加盐核验表示。 */
const issuedSecrets = new Map<string, string>();

/** 记住或清除某来源本次进程内签发的身份；停用时清除，避免停用后还能改写配置。 */
export function rememberSecret(sourceId: string, secret: string | null): void {
  if (secret === null) issuedSecrets.delete(sourceId);
  else issuedSecrets.set(sourceId, secret);
}

/** 绑定变化后按已签发身份重写受保护配置；没有身份时不改写，避免写出不可用配置。 */
export function refreshSourceConfig(context: CollectorContext, database: ServiceDatabase, sourceId: string): void {
  const secret = issuedSecrets.get(sourceId);
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (secret === undefined || source === undefined) return;
  writeSourceConfig(context, database, source, secret);
}

/** 读取某来源已确认的会话编号，按登记顺序返回；用于写入受保护配置。 */
function confirmedSessions(database: ServiceDatabase, sourceId: string): string[] {
  // F04b：只导出人工确认过的会话；声明式运行不得进入已确认采集集合。
  return database.all<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_check = 'verified' ORDER BY created_at", [sourceId])
    .map(/** 只取会话引用，不返回其他列。 */ (run) => run.session_ref);
}

/** 读取某来源每个会话当前仍生效的绑定版本；没有生效绑定的会话不出现在结果里。 */
function bindingVersionsOf(database: ServiceDatabase, sourceId: string): Record<string, { runId: string; bindingId: string }> {
  const versions: Record<string, { runId: string; bindingId: string }> = {};
  // F04b：绑定版本同样只对已核对会话下发，避免未确认对象获得已确认通道。
  const runs = database.all<RunRow>("SELECT * FROM run WHERE source_id = ? AND session_check = 'verified' ORDER BY created_at", [sourceId]);
  for (const run of runs) {
    const binding = database.get<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [run.id]);
    if (binding) versions[run.session_ref] = { runId: run.id, bindingId: binding.id };
  }
  return versions;
}

/** 写入受保护配置：端口、来源、有效期、目录许可、已确认会话、绑定版本与加密身份。
 *  写成功后清除“配置已失效／待补做”状态，表示当前配置有效。 */
export function writeSourceConfig(context: CollectorContext, database: ServiceDatabase, source: SourceRow, secret: string): void {
  const issuedAt = new Date();
  const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: source.id, sourceIdentity: secret,
    port: context.ingressPort, allowedRoot: source.allowed_root,
    confirmedSessions: confirmedSessions(database, source.id), bindingVersions: bindingVersionsOf(database, source.id),
    issuedAt: issuedAt.toISOString(), expiresAt: new Date(issuedAt.getTime() + validityMs).toISOString() };
  writeProtectedConfig(context.helperScript, context.roots, config);
  database.run("UPDATE source SET config_invalidated_at = NULL, config_invalidation_failed = 0 WHERE id = ?", [source.id]);
}

/** 停用来源时写入不可用配置：身份置空且立即到期，插件按来源不可用处理而不匿名退化。
 *  target 只要求编号与目录：来源行已被删除时也要能按配置里记录的来源编号清理。 */
export function disableSourceConfig(context: CollectorContext, database: ServiceDatabase,
  target: { readonly id: string; readonly allowed_root: string | null }): void {
  const now = new Date().toISOString();
  const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: target.id, sourceIdentity: "",
    port: context.ingressPort, allowedRoot: target.allowed_root, confirmedSessions: [],
    bindingVersions: bindingVersionsOf(database, target.id), issuedAt: now, expiresAt: now };
  writeProtectedConfig(context.helperScript, context.roots, config);
  database.run("UPDATE source SET config_invalidated_at = ?, config_invalidation_failed = 0 WHERE id = ?",
    [now, target.id]);
}

/** 重新读取当前受保护配置；供绑定变化后核对与证明登记使用。 */
export function readSourceConfig(context: CollectorContext): ProtectedConfig {
  return readProtectedConfig(context.helperScript, context.roots);
}
