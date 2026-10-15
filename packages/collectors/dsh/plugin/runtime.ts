import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { currentRunPointerMtimeMs, type ProtectedConfig } from "../../windows/config-store.js";
import { loadCollectorConfigWithinDeadline, type ConfigLoadResult, type ConfigScanLimits } from "../config/read.js";

/** 刷新与健康记录的固定预算：成功缓存、失败退避、写入限频与文件上限。 */
export interface RuntimeLimits {
  readonly successTtlMs: number;
  readonly failureBackoffMs: number;
  readonly maxFailureBackoffMs: number;
  readonly healthMinIntervalMs: number;
  readonly healthMaxBytes: number;
  readonly scan: ConfigScanLimits;
}

/** 事件计数：只累计数量与稳定原因，不保存任何事件内容。 */
export interface EventCounters {
  seen: number;
  dropped: number;
  sent: number;
  queued: number;
  byReason: Record<string, number>;
}

/** 插件运行时状态：内存快照、刷新记账、事件计数与健康记录内容。 */
export interface PluginRuntime {
  readonly limits: RuntimeLimits;
  readonly helperScript: string;
  readonly configRef: string;
  snapshot: ProtectedConfig | null;
  snapshotAt: number;
  pointerMtimeMs: number | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  refreshing: Promise<void> | null;
  attempts: number;
  failures: number;
  consecutiveFailures: number;
  nextAttemptAt: number;
  counters: EventCounters;
  health: Record<string, unknown>;
  healthDirty: boolean;
  healthWrittenAt: number;
  disposed: boolean;
}

/** 健康记录文件路径；只写本机应用目录，不含身份或正文。 */
export function healthFilePath(): string {
  return join(process.env.LOCALAPPDATA ?? ".", "myprojecttool", "C01", "plugin-health.json");
}

/** 建立运行时状态；初始快照为空，首次事件只触发后台刷新而不阻塞。 */
export function createRuntime(helperScript: string, configRef: string, limits: RuntimeLimits): PluginRuntime {
  return { limits, helperScript, configRef, snapshot: null, snapshotAt: 0, pointerMtimeMs: null, lastSuccessAt: null,
    lastError: null, lastErrorAt: null, refreshing: null, attempts: 0, failures: 0, consecutiveFailures: 0,
    nextAttemptAt: 0, counters: { seen: 0, dropped: 0, sent: 0, queued: 0, byReason: {} }, health: {},
    healthDirty: false, healthWrittenAt: 0, disposed: false };
}

/** 取当前可用配置：只用内存快照，且绝不超过配置自身的绝对到期时间。 */
export function currentConfig(runtime: PluginRuntime): ProtectedConfig | null {
  const config = runtime.snapshot;
  if (config === null) return null;
  return config.expiresAt <= new Date().toISOString() ? null : config;
}

/** 记一次事件处理结果；只改内存计数，不做任何磁盘或进程操作。 */
export function noteEvent(runtime: PluginRuntime, outcome: "sent" | "dropped" | "queued", reason?: string): void {
  runtime.counters.seen += 1;
  if (outcome === "sent") runtime.counters.sent += 1;
  if (outcome === "queued") runtime.counters.queued += 1;
  if (outcome === "dropped") {
    runtime.counters.dropped += 1;
    const key = reason ?? "unknown";
    runtime.counters.byReason[key] = (runtime.counters.byReason[key] ?? 0) + 1;
  }
}

/** 把一段诊断信息并入内存健康记录；实际落盘由限频的 flushHealth 负责。 */
export function noteHealth(runtime: PluginRuntime, patch: Record<string, unknown>): void {
  runtime.health = { ...runtime.health, ...patch };
  runtime.healthDirty = true;
}

/** 判断内存快照是否可能已过期：无快照、超过成功缓存期，或当前运行指针已被业务进程改写。
 *  只做一次轻量 stat，不读文件内容、不启动助手；供异步发送与候选上报路径调用。 */
export function isSnapshotStale(runtime: PluginRuntime): boolean {
  if (runtime.snapshot === null) return true;
  if (Date.now() - runtime.snapshotAt >= runtime.limits.successTtlMs) return true;
  const mtime = currentRunPointerMtimeMs(runtime.configRef);
  return mtime !== null && mtime !== runtime.pointerMtimeMs;
}

/** 触发一次后台配置刷新；同一时刻最多一轮，失败后按退避等待，不阻塞调用方。
 *  force 用于「指针已变化」这类明确过期信号，可越过成功缓存期但仍受单飞约束。 */
export function requestRefresh(runtime: PluginRuntime, force = false): void {
  const now = Date.now();
  if (runtime.disposed || runtime.refreshing !== null) return;
  if (!force && now < runtime.nextAttemptAt) return;
  runtime.attempts += 1;
  runtime.refreshing = runRefresh(runtime).finally(/** 一轮结束后清空在途标记，允许下一轮。 */ () => {
    runtime.refreshing = null;
  });
}

/** 等待当前在途刷新结束；没有在途刷新时立即返回，供隔离测试与受控复验使用。 */
export function awaitRefresh(runtime: PluginRuntime): Promise<void> {
  return runtime.refreshing ?? Promise.resolve();
}

/** 执行一轮刷新并在结束后结算：成功缓存从完成时刻起算，失败清空快照并进入退避。 */
async function runRefresh(runtime: PluginRuntime): Promise<void> {
  let result: ConfigLoadResult;
  try {
    result = await loadCollectorConfigWithinDeadline(runtime.helperScript, runtime.configRef, new Date(),
      runtime.limits.scan);
  } catch {
    result = { ok: false, reason: "CONFIG_UNAVAILABLE" };
  }
  const now = Date.now();
  if (result.ok) {
    runtime.snapshot = result.config;
    runtime.snapshotAt = now;
    runtime.pointerMtimeMs = currentRunPointerMtimeMs(runtime.configRef);
    runtime.consecutiveFailures = 0;
    runtime.nextAttemptAt = now + runtime.limits.successTtlMs;
    runtime.lastSuccessAt = new Date(now).toISOString();
    noteHealth(runtime, { configState: "readable", sourceId: result.config.sourceId,
      confirmedSessions: result.config.confirmedSessions.length, lastError: runtime.lastError });
  } else {
    runtime.snapshot = null;
    runtime.failures += 1;
    runtime.consecutiveFailures += 1;
    runtime.lastError = result.reason;
    runtime.lastErrorAt = new Date(now).toISOString();
    runtime.nextAttemptAt = now + backoffMs(runtime);
    noteHealth(runtime, { configState: "unavailable", lastError: result.reason,
      lastErrorAt: runtime.lastErrorAt });
  }
  flushHealth(runtime);
}

/** 失败退避：按连续失败次数翻倍，并封顶在配置的上限内。 */
function backoffMs(runtime: PluginRuntime): number {
  const factor = Math.min(runtime.consecutiveFailures, 6);
  return Math.min(runtime.limits.maxFailureBackoffMs, runtime.limits.failureBackoffMs * 2 ** (factor - 1));
}

/** 限频写出健康记录：默认只在有变更且超过间隔时写；force 用于激活与关键状态变化。 */
export function flushHealth(runtime: PluginRuntime, force = false): void {
  const now = Date.now();
  if (runtime.disposed) return;
  if (!force && (!runtime.healthDirty || now - runtime.healthWrittenAt < runtime.limits.healthMinIntervalMs)) return;
  const payload = JSON.stringify({ ...runtime.health, ...snapshotFields(runtime),
    updatedAt: new Date(now).toISOString() }, null, 2);
  if (Buffer.byteLength(payload) > runtime.limits.healthMaxBytes) return;
  try {
    const file = healthFilePath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${payload}\n`, "utf8");
    runtime.healthWrittenAt = now;
    runtime.healthDirty = false;
  } catch {
    // 健康记录写不出不影响采集，也不因诊断失败改变发送行为。
  }
}

/** 当前快照的可核对字段：状态、来源、会话数与快照年龄；不含身份材料。 */
function snapshotFields(runtime: PluginRuntime): Record<string, unknown> {
  const config = currentConfig(runtime);
  return { configState: config === null ? "unavailable" : "readable", sourceId: config?.sourceId ?? null,
    confirmedSessions: config?.confirmedSessions.length ?? 0,
    snapshotAgeMs: runtime.snapshotAt === 0 ? null : Date.now() - runtime.snapshotAt,
    refreshing: runtime.refreshing !== null, refreshAttempts: runtime.attempts, refreshFailures: runtime.failures,
    nextAttemptInMs: Math.max(0, runtime.nextAttemptAt - Date.now()), counters: runtime.counters };
}

/** 插件卸载或宿主结束时的收尾：标记停用并停止后续刷新与写入，不等待队列清空。 */
export function disposeRuntime(runtime: PluginRuntime): void {
  runtime.disposed = true;
  runtime.snapshot = null;
}
