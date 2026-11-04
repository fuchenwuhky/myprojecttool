/**
 * @file renewal.ts
 * @description 采集配置续期与断链可见：临期前重写已启用来源的受保护配置，
 *  把插件健康里 `counters` 的 sent／dropped／byReason 与 lastError／refreshFailures 汇总成一条可查状态。
 *  两类定时器都 unref，不撑住进程退出；失败只留稳定原因，不抛出。
 */
import { existsSync, readFileSync } from "node:fs";
import { recordChange } from "../audit/audit.js";
import type { SourceRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";
import { CONFIG_VALIDITY_MS, lastIssuedAt, secretOf, writeSourceConfig,
  type CollectorContext } from "../observations/config.js";

/** 距到期还有多久开始续期；不改 12 小时有效期本身。 */
export const CONFIG_RENEW_BEFORE_MS = 6 * 60 * 60 * 1000;

/** 续期巡检周期。 */
const RENEW_INTERVAL_MS = 10 * 60 * 1000;

/** 插件健康汇总周期。 */
const HEALTH_INTERVAL_MS = 5 * 60 * 1000;

/** 配置类错误：出现即按断链处理，不要求 sent／dropped 同时满足。 */
const CONFIG_ERRORS: ReadonlySet<string> = new Set(["IDENTITY_MISSING", "CONFIG_EXPIRED", "CONFIG_UNAVAILABLE"]);

/** 一次续期巡检结果。 */
export interface RenewalOutcome {
  readonly renewed: readonly string[];
  readonly failed: readonly string[];
  readonly due: number;
}

/** 插件健康里本服务关心的值；缺项按 0／UNKNOWN 处理。 */
export interface HealthSummary {
  readonly sent: number;
  readonly dropped: number;
  readonly lastError: string;
  readonly refreshFailures: number;
  readonly byReasonConfig: number;
}

/** 写一条采集层失败记录；挂到可查项目，确实一个项目也没有时才留 null。 */
function recordFailure(database: ServiceDatabase, projectId: string | null, action: string, reason: string): void {
  recordChange(database, { projectId, entry: "service.collector", action, objectType: "source", objectId: "",
    fromRevision: null, toRevision: null, result: "failed", reason });
}

/** 任一项目的编号；优先启用来源所属项目，没有来源时退到任一项目，空库返回 null。 */
export function anyProject(database: ServiceDatabase): string | null {
  const enabled = database.get<{ project_id: string }>(
    "SELECT project_id FROM source WHERE enabled = 1 ORDER BY created_at LIMIT 1");
  if (enabled !== null && enabled !== undefined) return enabled.project_id;
  const any = database.get<{ id: string }>("SELECT id FROM project ORDER BY created_at LIMIT 1");
  return any?.id ?? null;
}

/** 该来源是否已到该续期的时点；本进程内从未写过配置的也按需要处理。 */
function isDue(sourceId: string, nowMs: number): boolean {
  const last = lastIssuedAt(sourceId);
  return last === null || nowMs - last >= CONFIG_VALIDITY_MS - CONFIG_RENEW_BEFORE_MS;
}

/** 对每个已启用来源检查临期并重写配置；失败留稳定原因，不影响下一轮。 */
export function renewDueConfigs(database: ServiceDatabase, collector: CollectorContext | null,
  nowMs = Date.now()): RenewalOutcome {
  const renewed: string[] = [];
  const failed: string[] = [];
  if (collector === null) return { renewed, failed, due: 0 };
  const sources = database.all<SourceRow>("SELECT * FROM source WHERE enabled = 1 ORDER BY created_at");
  let due = 0;
  for (const source of sources) {
    if (!isDue(source.id, nowMs)) continue;
    due += 1;
    const secret = secretOf(source.id);
    if (secret === null) {
      failed.push(source.id);
      recordFailure(database, source.project_id, "collector.renew", "CONFIG_RENEW_NO_IDENTITY");
      continue;
    }
    try {
      writeSourceConfig(collector, database, source, { secret, issuedAt: new Date(nowMs) });
      renewed.push(source.id);
    } catch {
      failed.push(source.id);
      database.run("UPDATE source SET config_invalidation_failed = 1 WHERE id = ?", [source.id]);
      recordFailure(database, source.project_id, "collector.renew", "CONFIG_RENEW_FAILED");
    }
  }
  return { renewed, failed, due };
}

/** 只收有限数字。 */
function finite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 取计数器：插件真实写在 `counters` 里；顶层旧形状也认，两处都缺按 0。 */
function countersOf(parsed: Record<string, unknown>): Record<string, unknown> {
  const counters = parsed.counters;
  return counters !== null && typeof counters === "object" ? counters as Record<string, unknown> : parsed;
}

/** 读取插件健康文件；按真实 `counters` 结构解析，缺失或不合规返回 null，不抛出。 */
export function readHealthSummary(path: string): HealthSummary | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    const counters = countersOf(parsed);
    const reasons = counters.byReason !== null && typeof counters.byReason === "object"
      ? counters.byReason as Record<string, unknown> : {};
    const error = typeof parsed.lastError === "string" && /^[A-Z_]{1,40}$/.test(parsed.lastError)
      ? parsed.lastError : "UNKNOWN";
    return { sent: finite(counters.sent), dropped: finite(counters.dropped), lastError: error,
      refreshFailures: finite(parsed.refreshFailures), byReasonConfig: finite(reasons.config) };
  } catch {
    return null;
  }
}

/** 汇总文本：只有既有字段，不含路径与身份。 */
export function healthText(summary: HealthSummary): string {
  return `sent=${summary.sent};dropped=${summary.dropped};lastError=${summary.lastError}`
    + `;refreshFailures=${summary.refreshFailures};byReasonConfig=${summary.byReasonConfig}`;
}

/** 断链判据：配置类错误，或一条都没发出去且已有丢弃／配置丢弃。 */
export function isBroken(summary: HealthSummary): boolean {
  if (CONFIG_ERRORS.has(summary.lastError)) return true;
  return summary.sent === 0 && (summary.dropped > 0 || summary.byReasonConfig > 0);
}

/** 断链状态签名：只看"是否断链＋错误原因"，计数增长不重复写。 */
export function healthSignal(summary: HealthSummary): string {
  return `${isBroken(summary) ? "broken" : "healthy"}|${summary.lastError}`;
}

/** 状态变化时写一条审计；断链状态与原因都没变不重复写。返回是否新写。 */
export function recordCollectorHealth(database: ServiceDatabase, path: string,
  last: { signal: string | null }): boolean {
  const summary = readHealthSummary(path);
  if (summary === null) return false;
  const signal = healthSignal(summary);
  if (last.signal === signal) return false;
  last.signal = signal;
  recordChange(database, { projectId: anyProject(database), entry: "service.collector", action: "collector.health",
    objectType: "source", objectId: "", fromRevision: null, toRevision: null,
    result: isBroken(summary) ? "failed" : "succeeded", reason: healthText(summary) });
  return true;
}

/** 启动续期与健康汇总定时器；都 unref。没有采集上下文不起续期，避免无界堆记录。 */
export function startCollectorWatch(database: ServiceDatabase, collector: CollectorContext | null,
  healthPath: string | null): void {
  if (collector !== null) {
    const renewTimer = setInterval(/** 巡检临期并续期。 */ () => { renewDueConfigs(database, collector); }, RENEW_INTERVAL_MS);
    renewTimer.unref();
  }
  if (healthPath === null) return;
  const state: { signal: string | null } = { signal: null };
  const healthTimer = setInterval(/** 汇总插件健康。 */ () => { recordCollectorHealth(database, healthPath, state); }, HEALTH_INTERVAL_MS);
  healthTimer.unref();
}
