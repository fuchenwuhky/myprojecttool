import { readProtectedConfig, prepareConfigRoot, readCurrentRunPointerState, writeCurrentRunPointer, writeProtectedConfig, type ConfigRoots, type ProtectedConfig } from "../../collectors/windows/config-store.js";
import { join } from "node:path";
import type { RunBindingRow, RunRow, SourceRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 受保护配置的有效期；到期后插件按来源不可用处理，不延长也不匿名退化。 */
export const CONFIG_VALIDITY_MS = 12 * 60 * 60 * 1000;

/** 采集侧运行上下文：接收入口端口、固定助手与本次运行配置根；缺任一项时来源启停不可用。 */
export interface CollectorContext {
  readonly ingressPort: number;
  readonly helperScript: string;
  readonly roots: ConfigRoots;
  /** 本实例数据目录指纹；写入指针时带上，读侧据此拒绝别的实例的指针。 */
  readonly fingerprint?: string;
}

/** 本次进程内已签发的来源身份与最近写入时刻；只在内存里保留，数据库仍只保存加盐核验表示。 */
const issuedSecrets = new Map<string, string>();
const issuedAtBySource = new Map<string, number>();

/** 记住或清除某来源本次进程内签发的身份；停用时连同写入时刻一起清除。 */
export function rememberSecret(sourceId: string, secret: string | null): void {
  if (secret === null) {
    issuedSecrets.delete(sourceId);
    issuedAtBySource.delete(sourceId);
  } else {
    issuedSecrets.set(sourceId, secret);
  }
}

/** 取本次进程内该来源的身份；没有返回 null，续期失败据此给出稳定原因。 */
export function secretOf(sourceId: string): string | null {
  return issuedSecrets.get(sourceId) ?? null;
}

/** 取本次进程内该来源配置的最近写入时刻（毫秒）；没有写入记录返回 null。 */
export function lastIssuedAt(sourceId: string): number | null {
  return issuedAtBySource.get(sourceId) ?? null;
}

/** 绑定变化后按已签发身份重写受保护配置；没有身份时不改写，避免写出不可用配置。 */
export function refreshSourceConfig(context: CollectorContext, database: ServiceDatabase, sourceId: string): void {
  const secret = issuedSecrets.get(sourceId);
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (secret === undefined || source === undefined) return;
  writeSourceConfig(context, database, source, { secret });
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

/** 每个来源自己的配置槽位根；同一进程内按来源缓存，避免每次续期都新建运行目录。 */
const slotRootsBySource = new Map<string, ConfigRoots>();

/** 取（或首次建立）某来源的槽位根；槽位目录归属标记与旧运行目录同一套规则。 */
function slotRootsOf(context: CollectorContext, sourceId: string): ConfigRoots {
  const key = `${context.roots.base}\u0000${sourceId}`;
  const cached = slotRootsBySource.get(key);
  if (cached !== undefined) return cached;
  const roots = prepareConfigRoot(context.helperScript, join(context.roots.base, "slots", sourceId));
  slotRootsBySource.set(key, roots);
  return roots;
}

/** 主来源编号：首个启用来源；只有它继续写旧单槽位，保证盘上 0.2.8 仍能读到一份可用配置。 */
function primarySourceId(database: ServiceDatabase): string | null {
  const row = database.get<{ id: string }>("SELECT id FROM source WHERE enabled = 1 ORDER BY created_at LIMIT 1");
  return row?.id ?? null;
}

/** 配置对象：同一份内容写进来源槽位；主来源再额外写一份到旧运行目录。 */
function configFor(context: CollectorContext, database: ServiceDatabase, source: SourceRow,
  input: { readonly secret: string; readonly issuedAt: Date }): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: source.id, sourceIdentity: input.secret,
    port: context.ingressPort, allowedRoot: source.allowed_root,
    confirmedSessions: confirmedSessions(database, source.id), bindingVersions: bindingVersionsOf(database, source.id),
    issuedAt: input.issuedAt.toISOString(),
    expiresAt: new Date(input.issuedAt.getTime() + CONFIG_VALIDITY_MS).toISOString(),
    ...(context.fingerprint === undefined ? {} : { dataDirFingerprint: context.fingerprint }) };
}

/** 写入受保护配置：先写该来源自己的槽位与槽位指针；仅主来源同时写旧单槽位，其余来源不抢旧指针。
 *  写成功后清除“配置已失效／待补做”状态，表示当前配置有效。 */
export function writeSourceConfig(context: CollectorContext, database: ServiceDatabase, source: SourceRow,
  input: { readonly secret: string; readonly issuedAt?: Date }): void {
  const issuedAt = input.issuedAt ?? new Date();
  const config = configFor(context, database, source, { secret: input.secret, issuedAt });
  const slotRoots = slotRootsOf(context, source.id);
  // 先写旧单槽位（主来源）：锁文件等写失败必须在这里就抛出，保持 V03／V04／V06 既有语义。
  if (primarySourceId(database) === source.id) {
    writeProtectedConfig(context.helperScript, context.roots, config);
    writeCurrentRunPointer(context.roots.base, context.roots.run, context.fingerprint);
    legacyOwnerByBase.set(context.roots.base, source.id);
  }
  writeProtectedConfig(context.helperScript, slotRoots, config, { writePointer: false });
  writeCurrentRunPointer(context.roots.base, slotRoots.run, context.fingerprint, source.id);
  issuedAtBySource.set(source.id, issuedAt.getTime());
  database.run("UPDATE source SET config_invalidated_at = NULL, config_invalidation_failed = 0 WHERE id = ?", [source.id]);
}

/** 每个配置根当前由哪个来源占用旧单槽位；写入时记下，停用时据此决定是否改写旧槽位。 */
const legacyOwnerByBase = new Map<string, string>();

/** 旧单槽位当前是否就代表这个来源：优先查本进程记录；没有记录时指针或配置无法判定就按“是”处理，
 *  保持旧行为（写入不可用配置）；能读到配置则按来源编号精确判断，避免误伤别的来源。 */
function legacyHoldsSource(context: CollectorContext, sourceId: string): boolean {
  const owner = legacyOwnerByBase.get(context.roots.base);
  if (owner !== undefined) return owner === sourceId;
  const pointer = readCurrentRunPointerState(context.roots.base);
  if (pointer === null) return true;
  try {
    return readProtectedConfig(context.helperScript, { base: context.roots.base, run: pointer.run }).sourceId === sourceId;
  } catch {
    return true;
  }
}

/** 停用来源时写入不可用配置：身份置空且立即到期，插件按来源不可用处理而不匿名退化。
 *  只有旧单槽位当前正代表这个来源时才改写旧槽位；否则只失效该来源自己的槽位，不误伤主来源。
 *  target 只要求编号与目录：来源行已被删除时也要能把该来源的槽位写成不可用。 */
export function disableSourceConfig(context: CollectorContext, database: ServiceDatabase,
  target: { readonly id: string; readonly allowed_root: string | null }): void {
  const now = new Date().toISOString();
  const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: target.id, sourceIdentity: "",
    port: context.ingressPort, allowedRoot: target.allowed_root, confirmedSessions: [],
    bindingVersions: bindingVersionsOf(database, target.id), issuedAt: now, expiresAt: now,
    ...(context.fingerprint === undefined ? {} : { dataDirFingerprint: context.fingerprint }) };
  if (legacyHoldsSource(context, target.id)) {
    writeProtectedConfig(context.helperScript, context.roots, config);
    writeCurrentRunPointer(context.roots.base, context.roots.run, context.fingerprint);
    legacyOwnerByBase.delete(context.roots.base);
  }
  const slotRoots = slotRootsOf(context, target.id);
  writeProtectedConfig(context.helperScript, slotRoots, config, { writePointer: false });
  writeCurrentRunPointer(context.roots.base, slotRoots.run, context.fingerprint, target.id);
  rememberSecret(target.id, null);
  database.run("UPDATE source SET config_invalidated_at = ?, config_invalidation_failed = 0 WHERE id = ?",
    [now, target.id]);
}

/** 重新读取当前受保护配置；供绑定变化后核对与证明登记使用。 */
export function readSourceConfig(context: CollectorContext): ProtectedConfig {
  return readProtectedConfig(context.helperScript, context.roots);
}
