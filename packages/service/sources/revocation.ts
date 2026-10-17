import { recordChange } from "../audit/audit.js";
import type { SourceRow } from "../permissions/rows.js";
import { isProjectGrantValid } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";
import { disableSourceConfig, rememberSecret, type CollectorContext } from "../observations/config.js";
import { revokeIdentities } from "../observations/identity.js";

/** 授权撤销联动（G01）：项目目录授权由有效变为撤销后，已启用来源必须立即失去采集许可，
 *  而不是继续用旧身份与已确认会话接收数据。对每个启用来源：撤销全部身份、写不可用配置、
 *  改为停用且连接状态 unavailable。只改变来源状态，不删除历史来源、绑定或观察；
 *  没有采集上下文时仍停用来源与撤销身份，只是不写配置；返回本次实际停用的来源数。 */
export function revokeSourcesWithoutGrant(database: ServiceDatabase, collector: CollectorContext | null,
  reason: string): number {
  const enabled = database.all<SourceRow>("SELECT * FROM source WHERE enabled = 1 ORDER BY created_at");
  let revoked = 0;
  for (const source of enabled) {
    if (isProjectGrantValid(database, source.project_id)) continue;
    revokeSource(database, source, collector, reason);
    revoked += 1;
  }
  return revoked;
}

/** 停用单个来源：撤销身份、写不可用配置并留更改记录；调用方负责确认项目授权确实无效。 */
function revokeSource(database: ServiceDatabase, source: SourceRow, collector: CollectorContext | null,
  reason: string): void {
  const now = new Date().toISOString();
  const revision = source.revision + 1;
  revokeIdentities(database, source.id, now);
  database.run("UPDATE source SET enabled = 0, connection_state = 'unavailable', revision = ? WHERE id = ?",
    [revision, source.id]);
  rememberSecret(source.id, null);
  const saved = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [source.id]);
  if (collector !== null && saved) disableSourceConfig(collector, database, saved);
  recordChange(database, { projectId: source.project_id, entry: "service.grantCheck", action: "source.grantRevoked",
    objectType: "source", objectId: source.id, fromRevision: source.revision, toRevision: revision, result: "succeeded",
    reason });
}
