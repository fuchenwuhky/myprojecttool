import { recordChange } from "../audit/audit.js";
import type { SourceRow } from "../permissions/rows.js";
import { isProjectGrantValid } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { disableSourceConfig, readSourceConfig, rememberSecret, type CollectorContext } from "../observations/config.js";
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

/** 让磁盘上的受保护配置失效（V03）：只处理仍指向已停用或已失去授权的来源的配置。
 *  返回真表示当前配置已不能当许可使用（本来已失效或已成功失效）；写失败返回假并留审计，供调用方上报。 */
export function invalidateStaleConfig(database: ServiceDatabase, collector: CollectorContext | null): boolean {
  if (collector === null) return true;
  let config;
  try {
    config = readSourceConfig(collector);
  } catch {
    // 读不到就无法当作许可使用；插件侧同样按不可用处理，不需要再写。
    return true;
  }
  if (config.sourceIdentity === "") return true;
  if (configStillPermitted(database, config.sourceId)) return true;
  return writeInvalidConfig(database, collector, config.sourceId, config.allowedRoot);
}

/** 为已失效来源写入不可用配置并留审计；写入失败只记结果，不抛出，由调用方决定上报方式。 */
function writeInvalidConfig(database: ServiceDatabase, collector: CollectorContext, sourceId: string,
  allowedRoot: string | null): boolean {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  try {
    disableSourceConfig(collector, database, { id: sourceId, allowed_root: source?.allowed_root ?? allowedRoot });
  } catch {
    recordChange(database, { projectId: source?.project_id ?? null, entry: "service.grantCheck",
      action: "source.configInvalidated", objectType: "source", objectId: sourceId, fromRevision: null, toRevision: null,
      result: "failed", reason: "CONFIG_WRITE_FAILED" });
    return false;
  }
  recordChange(database, { projectId: source?.project_id ?? null, entry: "service.grantCheck",
    action: "source.configInvalidated", objectType: "source", objectId: sourceId, fromRevision: null, toRevision: null,
    result: "succeeded", reason: "授权失效后清理采集配置" });
  return true;
}

/** 复核选项：forceConfigCheck 为真时即使本次没有撤销也检查磁盘配置是否仍指向失效来源，
 *  供启动恢复与接收入口这类“可能遗留陈旧配置”的路径使用。 */
export interface RevocationOptions {
  readonly forceConfigCheck?: boolean;
}

/** 让某个已撤销来源的配置失效（V03）：配置属于其它仍有效来源时不动它；读不到配置时仍尝试写不可用配置，
 *  这样写失败会以审计和返回值体现，而不是被“读不到就当已经失效”掩盖。返回真表示该来源已没有有效配置。 */
function invalidateForSource(database: ServiceDatabase, collector: CollectorContext, source: SourceRow): boolean {
  let config = null;
  try {
    config = readSourceConfig(collector);
  } catch {
    config = null;
  }
  if (config !== null && config.sourceIdentity !== "" && config.sourceId !== source.id) return true;
  return writeInvalidConfig(database, collector, source.id, source.allowed_root);
}

/** 复核并执行撤销（G01／V01～V03）：对所有失去有效授权的来源先提交停用与身份撤销，再让陈旧配置失效。
 *  数据库改动与文件写入分开：文件失败不回滚数据库，只计入 configFailures 并留下失败审计，
 *  因此业务动作随后失败也不会出现“库仍启用、身份有效、配置已清空”的矛盾状态。
 *  forceConfigCheck 为真时即使本次没有撤销也检查磁盘配置是否仍指向失效来源（启动恢复、接收入口）。 */
export function revokeSourcesWithoutGrant(database: ServiceDatabase, collector: CollectorContext | null,
  reason: string, options: RevocationOptions = {}): RevocationReport {
  const sources = database.all<SourceRow>("SELECT * FROM source ORDER BY created_at");
  let revoked = 0;
  let failed = false;
  for (const source of sources) {
    if (isProjectGrantValid(database, source.project_id)) continue;
    if (!needsRevocation(readState(database, source.id))) continue;
    revokeOne(database, source, reason);
    revoked += 1;
    if (collector !== null && !invalidateForSource(database, collector, source)) failed = true;
  }
  if (options.forceConfigCheck === true && collector !== null && !invalidateStaleConfig(database, collector)) failed = true;
  return { revoked, configFailures: failed ? 1 : 0 };
}
