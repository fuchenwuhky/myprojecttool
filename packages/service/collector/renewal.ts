/**
 * @file renewal.ts
 * @description 采集配置续期与断链可见：临期前重写已启用来源的受保护配置，
 *  把插件健康里已有的 sent／dropped／lastError／refreshFailures 汇总成审计里一条可查状态。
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

/** 一次续期巡检结果。 */
export interface RenewalOutcome {
  readonly renewed: readonly string[];
  readonly failed: readonly string[];
  readonly due: number;
}

/** 插件健康里本服务关心的四个值；缺项按 0／空处理。 */
export interface HealthSummary {
  readonly sent: number;
  readonly dropped: number;
  readonly lastError: string;
  readonly refreshFailures: number;
}

/** 写一条采集层失败记录；挂到来源所属项目，便于用既有 audit.list 查询。 */
function recordFailure(database: ServiceDatabase, projectId: string | null, action: string, reason: string): void {
  recordChange(database, { projectId, entry: "service.collector", action, objectType: "source", objectId: "",
    fromRevision: null, toRevision: null, result: "failed", reason });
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
  if (collector === null) {
    recordFailure(database, null, "collector.renew", "COLLECTOR_CONTEXT_MISSING");
    return { renewed, failed, due: 0 };
  }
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

/** 读取插件健康文件；缺失或格式不合规返回 null，不抛出、不回显正文。 */
export function readHealthSummary(path: string): HealthSummary | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    const number = /** 只收有限数字。 */ (value: unknown): number =>
      typeof value === "number" && Number.isFinite(value) ? value : 0;
    const lastError = typeof parsed.lastError === "string" && /^[A-Z_]{1,40}$/.test(parsed.lastError)
      ? parsed.lastError : "UNKNOWN";
    return { sent: number(parsed.sent), dropped: number(parsed.dropped),
      lastError, refreshFailures: number(parsed.refreshFailures) };
  } catch {
    return null;
  }
}

/** 汇总文本：只有四个既有字段，不含路径与身份。 */
export function healthText(summary: HealthSummary): string {
  return `sent=${summary.sent};dropped=${summary.dropped};lastError=${summary.lastError};refreshFailures=${summary.refreshFailures}`;
}

/** 首次启用来源的项目编号；没有来源时返回 null。 */
function anyProject(database: ServiceDatabase): string | null {
  const row = database.get<{ project_id: string }>("SELECT project_id FROM source WHERE enabled = 1 ORDER BY created_at LIMIT 1");
  return row?.project_id ?? null;
}

/** 健康值变化时写一条审计；数值没变不重复写。返回是否新写。 */
export function recordCollectorHealth(database: ServiceDatabase, path: string, last: { value: string | null }): boolean {
  const summary = readHealthSummary(path);
  if (summary === null) return false;
  const text = healthText(summary);
  if (last.value === text) return false;
  last.value = text;
  const broken = summary.sent === 0 && summary.dropped > 0;
  recordChange(database, { projectId: anyProject(database), entry: "service.collector", action: "collector.health",
    objectType: "source", objectId: "", fromRevision: null, toRevision: null,
    result: broken ? "failed" : "succeeded", reason: text });
  return true;
}

/** 启动续期与健康汇总两个定时器；都 unref，退出不被撑住。健康路径缺失时只跑续期。 */
export function startCollectorWatch(database: ServiceDatabase, collector: CollectorContext | null,
  healthPath: string | null): void {
  const renewTimer = setInterval(/** 巡检临期并续期。 */ () => { renewDueConfigs(database, collector); }, RENEW_INTERVAL_MS);
  renewTimer.unref();
  if (healthPath === null) return;
  const state: { value: string | null } = { value: null };
  const healthTimer = setInterval(/** 汇总插件健康。 */ () => { recordCollectorHealth(database, healthPath, state); }, HEALTH_INTERVAL_MS);
  healthTimer.unref();
}
