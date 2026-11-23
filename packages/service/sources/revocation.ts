import { recordChange } from "../audit/audit.js";
import type { SourceRow } from "../permissions/rows.js";
import { isProjectGrantValid } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { listSourceSlots, readCurrentRunPointerState, readProtectedConfig, readSourceRunPointerState,
  type ProtectedConfig } from "../../collectors/windows/config-store.js";
import { join } from "node:path";
import { disableSourceConfig, rememberSecret, type CollectorContext } from "../observations/config.js";
import { revokeIdentities } from "../observations/identity.js";

/** 一次复核的实际结果：本次停用的来源数与配置失效失败次数（0 或 1，配置根只有一个槽位）。 */
export interface RevocationReport {
  readonly revoked: number;
  readonly configFailures: number;
}

/** 来源当前的撤销相关状态：是否仍启用、还有几个有效身份。 */
interface RevocationState {
  readonly enabled: number;
  readonly activeIdentities: number;
}

/** 读取来源的启用状态与有效身份数，用于判断是否仍需执行撤销。 */
function readState(database: ServiceDatabase, sourceId: string): RevocationState {
  const row = database.get<{ enabled: number }>("SELECT enabled FROM source WHERE id = ?", [sourceId]);
  const identities = database.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM source_identity WHERE source_id = ? AND revoked_at IS NULL", [sourceId]);
  return { enabled: row?.enabled ?? 0, activeIdentities: identities?.n ?? 0 };
}

/** 是否还需要撤销：仍启用或仍有有效身份都算，已停用且无身份时不重复改修订与审计。 */
function needsRevocation(state: RevocationState): boolean {
  return state.enabled === 1 || state.activeIdentities > 0;
}

/** 停用单个来源并提交：撤销身份、置停用与不可用、写更改记录；各自独立事务，异常整体回滚本来源。 */
function revokeOne(database: ServiceDatabase, source: SourceRow, reason: string): void {
  const now = new Date().toISOString();
  const revision = source.revision + 1;
  database.transact(/** 一个来源的撤销要么整体生效，要么整体不生效。 */ () => {
    revokeIdentities(database, source.id, now);
    database.run("UPDATE source SET enabled = 0, connection_state = 'unavailable', revision = ? WHERE id = ?",
      [revision, source.id]);
    recordChange(database, { projectId: source.project_id, entry: "service.grantCheck", action: "source.grantRevoked",
      objectType: "source", objectId: source.id, fromRevision: source.revision, toRevision: revision, result: "succeeded",
      reason });
  });
  rememberSecret(source.id, null);
}

/** 判断磁盘上的受保护配置是否仍是有效采集许可：身份非空、所属来源启用且项目授权有效。 */
function configStillPermitted(database: ServiceDatabase, sourceId: string): boolean {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (source === undefined) return false;
  return source.enabled === 1 && isProjectGrantValid(database, source.project_id);
}

/** 本实例自己的来源槽位：只认指纹与本次实例一致的槽位，不按目录名猜最新。 */
function ownSlotConfig(collector: CollectorContext): ProtectedConfig | null {
  if (collector.fingerprint === undefined) return null;
  for (const sourceId of listSourceSlots(collector.roots.base)) {
    const slot = readSourceRunPointerState(collector.roots.base, sourceId);
    if (slot === null || slot.dataDirFingerprint !== collector.fingerprint) continue;
    try {
      return readProtectedConfig(collector.helperScript, { base: join(collector.roots.base, "slots", sourceId), run: slot.run });
    } catch {
      continue;
    }
  }
  return null;
}

/** 读取插件实际会用的配置：按旧单槽位（V06）定位；指针缺失、损坏或属于别的实例时退回本次上下文，
 *  再退到本实例指纹对应的来源槽位；读不到返回 null，由调用方按“未知”处理。 */
export function readPointedConfig(collector: CollectorContext): ProtectedConfig | null {
  const pointer = readCurrentRunPointerState(collector.roots.base);
  const foreign = pointer?.dataDirFingerprint !== null && pointer?.dataDirFingerprint !== undefined
    && collector.fingerprint !== undefined && pointer.dataDirFingerprint !== collector.fingerprint;
  const run = foreign ? collector.roots.run : pointer?.run ?? collector.roots.run;
  try {
    return readProtectedConfig(collector.helperScript, { base: collector.roots.base, run });
  } catch {
    return ownSlotConfig(collector);
  }
}

/** 让磁盘上的受保护配置失效（V03／V06）：按指针指向的实际运行目录核对，只处理仍指向
 *  已停用或已失去授权的来源的配置。返回真表示当前配置已不能当许可使用；
 *  写失败返回假并留审计，由调用方上报并在下一次入口补做。 */
export function invalidateStaleConfig(database: ServiceDatabase, collector: CollectorContext | null): boolean {
  if (collector === null) return true;
  const config = readPointedConfig(collector);
  if (config === null) return compensatePending(database, collector);
  if (config.sourceIdentity === "") return true;
  if (configStillPermitted(database, config.sourceId)) return true;
  return writeInvalidConfig(database, collector, config.sourceId, config.allowedRoot);
}

/** 补做已知失败的配置失效（V05）：数据库里标记了待补做的来源逐个重试，
 *  即使来源早已停用、也没有新的撤销动作，也会在这里收口。返回真表示没有遗留失败。 */
export function compensatePending(database: ServiceDatabase, collector: CollectorContext | null): boolean {
  if (collector === null) return true;
  const pending = database.all<SourceRow>(
    "SELECT * FROM source WHERE config_invalidation_failed = 1 ORDER BY created_at");
  let ok = true;
  for (const source of pending) {
    if (!writeInvalidConfig(database, collector, source.id, source.allowed_root)) ok = false;
  }
  return ok;
}

/** 为已失效来源写入不可用配置并留审计；写入失败只记结果与待补做标记，不抛出，由调用方决定上报方式。 */
function writeInvalidConfig(database: ServiceDatabase, collector: CollectorContext, sourceId: string,
  allowedRoot: string | null): boolean {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  try {
    disableSourceConfig(collector, database, { id: sourceId, allowed_root: source?.allowed_root ?? allowedRoot });
  } catch {
    markConfigFailure(database, sourceId, source?.project_id ?? null);
    return false;
  }
  recordChange(database, { projectId: source?.project_id ?? null, entry: "service.grantCheck",
    action: "source.configInvalidated", objectType: "source", objectId: sourceId, fromRevision: null, toRevision: null,
    result: "succeeded", reason: "授权失效后清理采集配置" });
  return true;
}

/** 记录一次配置失效写入失败：写待补做标记并留失败审计，下一次入口据此重试（V05）。 */
export function markConfigFailure(database: ServiceDatabase, sourceId: string, projectId: string | null): void {
  database.run("UPDATE source SET config_invalidation_failed = 1 WHERE id = ?", [sourceId]);
  recordChange(database, { projectId, entry: "service.grantCheck", action: "source.configInvalidated",
    objectType: "source", objectId: sourceId, fromRevision: null, toRevision: null, result: "failed",
    reason: "CONFIG_WRITE_FAILED" });
}

/** 复核选项：forceConfigCheck 为真时即使本次没有撤销也检查磁盘配置是否仍指向失效来源，
 *  供启动恢复与接收入口这类“可能遗留陈旧配置”的路径使用。 */
export interface RevocationOptions {
  readonly forceConfigCheck?: boolean;
}

/** 让某个已撤销来源的配置失效（V03）：配置属于其它仍有效来源时不动它；读不到配置时仍尝试写不可用配置，
 *  这样写失败会以审计和返回值体现，而不是被“读不到就当已经失效”掩盖。返回真表示该来源已没有有效配置。 */
function invalidateForSource(database: ServiceDatabase, collector: CollectorContext, source: SourceRow): boolean {
  const config = readPointedConfig(collector);
  if (config !== null && config.sourceIdentity !== "" && config.sourceId !== source.id) return true;
  return writeInvalidConfig(database, collector, source.id, source.allowed_root);
}

/** 对一个失去授权的来源执行撤销并让它的配置失效；返回配置失效是否成功。 */
function revokeAndInvalidate(database: ServiceDatabase, collector: CollectorContext | null, source: SourceRow,
  reason: string): boolean {
  revokeOne(database, source, reason);
  if (collector === null) return true;
  return invalidateForSource(database, collector, source);
}

/** 判断是否存在旧版本遗留、没有失败标记的待补做状态（V05-L）：来源已停用、
 *  从未记录过配置失效成功，且此前是被撤销停用的（连接状态 unavailable）或已有失败标记。
 *  这类历史行不能因为“没有标记”就跳过；确认没有此类行时不额外读取受保护文件。 */
function hasLegacySuspects(database: ServiceDatabase): boolean {
  const row = database.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM source WHERE enabled = 0 AND config_invalidated_at IS NULL
      AND (config_invalidation_failed = 1 OR connection_state = 'unavailable')`);
  return (row?.n ?? 0) > 0;
}

/** 一轮撤销的收口：先补做此前失败的配置失效（V05），再处理旧版本遗留的无标记状态（V05-L），
 *  force 时另外按指针核对一次磁盘配置（V06）。返回真表示没有遗留失败；没有采集上下文时按无事可做处理。 */
function finishRevocation(database: ServiceDatabase, collector: CollectorContext | null,
  options: RevocationOptions): boolean {
  if (collector === null) return true;
  let ok = compensatePending(database, collector);
  if (hasLegacySuspects(database) && !invalidateStaleConfig(database, collector)) ok = false;
  if (options.forceConfigCheck === true && !invalidateStaleConfig(database, collector)) ok = false;
  return ok;
}

/** 复核并执行撤销（G01／V01～V03）：对所有失去有效授权的来源先提交停用与身份撤销，再让陈旧配置失效。
 *  数据库改动与文件写入分开：文件失败不回滚数据库，只计入 configFailures 并留下待补做标记，
 *  因此业务动作随后失败也不会出现“库仍启用、身份有效、配置已清空”的矛盾状态。
 *  每次调用都会补做此前失败的配置失效（V05）；forceConfigCheck 为真时再按指针核对一次磁盘配置（V06）。 */
export function revokeSourcesWithoutGrant(database: ServiceDatabase, collector: CollectorContext | null,
  reason: string, options: RevocationOptions = {}): RevocationReport {
  const sources = database.all<SourceRow>("SELECT * FROM source ORDER BY created_at");
  let revoked = 0;
  let failed = false;
  for (const source of sources) {
    if (isProjectGrantValid(database, source.project_id)) continue;
    if (!needsRevocation(readState(database, source.id))) continue;
    if (!revokeAndInvalidate(database, collector, source, reason)) failed = true;
    revoked += 1;
  }
  if (!finishRevocation(database, collector, options)) failed = true;
  return { revoked, configFailures: failed ? 1 : 0 };
}
