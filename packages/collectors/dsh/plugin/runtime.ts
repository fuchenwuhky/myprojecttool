import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readCurrentRunPointerStateAsync, readSourceRunPointerStateAsync, type CurrentRunPointer, type ProtectedConfig } from "../../windows/config-store.js";
import { loadCurrentConfig, type ConfigLoadResult, type ConfigScanLimits } from "../config/read.js";
import { clearRetry, scheduleRetryAt } from "./retry.js";
/** /** 运行时预算。间隔类（成功缓存、退避、诊断限频）按**单调时钟**衡量；
 *  配置自身的绝对到期时间仍按墙上时钟核验，二者不混用。 */
export interface RuntimeLimits {
  readonly successTtlMs: number;
  readonly failureBackoffMs: number;
  readonly maxFailureBackoffMs: number;
  readonly healthMinIntervalMs: number;
  readonly healthFailureBackoffMs: number;
  readonly healthMaxBytes: number;
  /** 失效检查（候选与发送前）的独立小额预算；不复用整轮预算，避免影响缓存与时钟语义。 */
  readonly staleCheckTimeoutMs: number;
  readonly scan: ConfigScanLimits;
}

/** 事件计数：只累计数量与稳定原因，不保存任何事件内容。 */
export interface EventCounters {
  seen: number;
  dropped: number;
  sent: number;
  failed: number;
  queued: number;
  byReason: Record<string, number>;
}

/** 插件运行时状态：内存快照、刷新记账、事件计数与后台诊断写入状态。 */
export interface PluginRuntime {
  readonly limits: RuntimeLimits;
  readonly helperScript: string;
  readonly configRef: string;
  /** 激活时带的来源编号；有了它就读该来源自己的配置槽位。测试与旧装可缺省。 */
  sourceId: string | null;
  /** 单调时钟（毫秒）；默认 performance.now，测试可注入以验证时钟调整行为。 */
  readonly clock: () => number;
  snapshot: ProtectedConfig | null;
  snapshotRun: string | null;
  snapshotPointerMtimeMs: number | null;
  snapshotAt: number;
  generation: number;
  refreshing: Promise<void> | null;
  controller: AbortController | null;
  attempts: number;
  failures: number;
  consecutiveFailures: number;
  nextAttemptAt: number;
  /** 有界重试定时器与最近刷新开始时刻：前者保证退避到点自动再试，后者限制强制刷新最小间隔。 */
  retryTimer: ReturnType<typeof setTimeout> | null;
  lastAttemptStartedAt: number;
  lastAttemptPointerKey: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  counters: EventCounters;
  health: Record<string, unknown>;
  healthDirty: boolean;
  healthTimer: ReturnType<typeof setTimeout> | null;
  healthWrittenAt: number;
  healthNextAttemptAt: number;
  /** 诊断写入是否在途：同一插件同时只允许一个写任务。 */
  healthWriting: boolean;
  /** 变更序号：每次事件或健康变化递增；写入只保存开始时的序号。 */
  healthSequence: number;
  healthSavedSequence: number;
  healthAttempts: number;
  healthFailures: number;
  healthOversized: boolean;
  /** 插件生命周期取消信号：卸载时统一中止配置刷新与在途 HTTP。 */
  readonly lifecycle: AbortController;
  /** 随卸载执行的收尾动作（如关闭队列）；重复卸载只执行一次。 */
  cleanups: (() => void)[];
  /** 插件内 I/O 次数；事件回调返回后必须不变，用于证明回调不做文件或进程操作。 */
  ioCalls: number;
  /** 写入前闸门：默认为空；测试可注入以扣住写入开始时机，不改变写入调用本身。 */
  writeGate: (() => Promise<void>) | null;
  /** 共享的在途指针读取：同一时刻只允许一个，后到的等待者共享其结果。 */
  pointerRead: Promise<CurrentRunPointer | null> | null;
  /** 实际发起的指针读取次数；用于断言候选检查不会线性堆积文件任务。 */
  pointerReadCount: number;
  /** 实际在途的指针读取数（底层操作未结束即计数）；用于断言资源上限。 */
  pointerReadsInFlight: number;
  /** 实际在途的助手任务数（底层进程未结束即计数）；用于断言内部读的资源上限。 */
  helpersInFlight: number;
  /** 共享的在途助手任务：同一时刻只允许一个。 */
  helperTask: Promise<ConfigLoadResult> | null;
  /** 读取闸门：默认为空；测试可注入以扣住底层读取的完成时机。 */
  readGate: (() => Promise<void>) | null;
  disposed: boolean;
}

/** 健康记录文件路径；只写本机应用目录，不含身份或正文。 */
export function healthFilePath(): string {
  return join(process.env.LOCALAPPDATA ?? ".", "myprojecttool", "C01", "plugin-health.json");
}

/** 建立运行时状态；初始快照为空，首次事件只触发后台刷新而不阻塞。 */
export function createRuntime(helperScript: string, configRef: string, limits: RuntimeLimits,
  clock: () => number = /** 默认使用单调时钟，不受系统时间调整影响。 */ () => performance.now()): PluginRuntime {
  return { limits, helperScript, configRef, sourceId: null, clock, snapshot: null, snapshotRun: null, snapshotPointerMtimeMs: null,
    snapshotAt: 0, generation: 0, refreshing: null, controller: null, attempts: 0, failures: 0,
    consecutiveFailures: 0, nextAttemptAt: 0, retryTimer: null, lastAttemptStartedAt: 0, lastAttemptPointerKey: null,
    lastSuccessAt: null, lastError: null,
    lastErrorAt: null, counters: { seen: 0, dropped: 0, sent: 0, failed: 0, queued: 0, byReason: {} }, health: {},
    healthDirty: false, healthTimer: null, healthWrittenAt: 0, healthNextAttemptAt: 0, healthAttempts: 0,
    healthWriting: false, healthSequence: 0, healthSavedSequence: 0, healthFailures: 0, healthOversized: false,
    lifecycle: new AbortController(), cleanups: [], ioCalls: 0, writeGate: null, pointerRead: null, pointerReadCount: 0, pointerReadsInFlight: 0, helpersInFlight: 0, helperTask: null, readGate: null,
    disposed: false };
}

/** 取当前可用配置：只用内存快照，且停用后立即失效；绝对到期按墙上时钟核验。 */
export function currentConfig(runtime: PluginRuntime): ProtectedConfig | null {
  if (runtime.disposed) return null;
  const config = runtime.snapshot;
  if (config === null) return null;
  return config.expiresAt <= new Date().toISOString() ? null : config;
}

/** 记一次事件处理结果；只改内存计数并安排后台限频写出，事件路径不做任何文件操作。 */
export function noteEvent(runtime: PluginRuntime, outcome: "sent" | "dropped" | "queued" | "failed",
  reason?: string): void {
  if (runtime.disposed) return;
  runtime.healthSequence += 1;
  runtime.counters.seen += 1;
  if (outcome === "sent") runtime.counters.sent += 1;
  if (outcome === "queued") runtime.counters.queued += 1;
  if (outcome === "failed") runtime.counters.failed += 1;
  if (outcome === "dropped" || outcome === "failed") {
    if (outcome === "dropped") runtime.counters.dropped += 1;
    const key = reason ?? "unknown";
    runtime.counters.byReason[key] = (runtime.counters.byReason[key] ?? 0) + 1;
  }
  runtime.healthDirty = true;
  scheduleHealthFlush(runtime);
}

/** 把一段诊断信息并入内存健康记录；实际落盘由限频的后台写出负责。 */
export function noteHealth(runtime: PluginRuntime, patch: Record<string, unknown>): void {
  if (runtime.disposed) return;
  runtime.health = { ...runtime.health, ...patch };
  runtime.healthDirty = true;
  runtime.healthSequence += 1;
}

/** 判断内存快照是否已失效：停用、无快照、超过成功缓存期，或当前运行指针缺失／损坏／已变化。
 *  只做一次轻量 stat 与指针读取，供异步发送与候选上报路径调用，不在事件回调里使用。 */
export async function isSnapshotStale(runtime: PluginRuntime): Promise<boolean> {
  if (runtime.disposed || runtime.snapshot === null) return true;
  if (runtime.clock() - runtime.snapshotAt >= runtime.limits.successTtlMs) return true;
  const wait = await sharedPointerRead(runtime, runtime.clock() + runtime.limits.staleCheckTimeoutMs);
  if (wait.expired) return true;
  const pointer = wait.value;
  if (pointer === null) return true;
  return pointer.run !== runtime.snapshotRun || pointer.mtimeMs !== runtime.snapshotPointerMtimeMs;
}

/** 计入一次插件内 I/O；事件回调返回后该计数必须不变。 */
export function noteIo(runtime: PluginRuntime): void {
  runtime.ioCalls += 1;
}

/** 读一次当前运行指针（异步，不占用宿主线程），并计入 I/O 观测与**实际在途计数**；
 *  可注入读取闸门用于在底层操作未结束时观察等待者是否已退出。 */
async function readPointer(runtime: PluginRuntime): Promise<CurrentRunPointer | null> {
  noteIo(runtime);
  runtime.pointerReadCount += 1;
  runtime.pointerReadsInFlight += 1;
  try {
    if (runtime.readGate !== null) await runtime.readGate();
    if (runtime.sourceId !== null) {
      const slot = await readSourceRunPointerStateAsync(runtime.configRef, runtime.sourceId);
      if (slot !== null) return slot;
    }
    return await readCurrentRunPointerStateAsync(runtime.configRef);
  } finally {
    runtime.pointerReadsInFlight -= 1;
  }
}

/** 登记一个随插件卸载执行的收尾动作；重复卸载只执行一次。 */
export function registerCleanup(runtime: PluginRuntime, cleanup: () => void): void {
  runtime.cleanups.push(cleanup);
}

/** 触发一次后台配置刷新：同一时刻最多一轮；force 只越过成功缓存、绝不越过失败退避。
 *  退避或限频期间一律把下一次尝试落到定时器上，保证刷新不会因为没有新事件而停住。 */
export function requestRefresh(runtime: PluginRuntime,
  options?: { readonly force?: boolean; readonly throttle?: boolean }): void {
  if (runtime.disposed) return;
  if (runtime.refreshing !== null) { scheduleRetryAt(runtime, runtime.clock() + 200); return; }
  const now = runtime.clock();
  if (now < runtime.nextAttemptAt) { scheduleRetryAt(runtime, runtime.nextAttemptAt); return; }
  // 只有「未确认会话事件」这类高频触发才按最小间隔限频；其它 force（配置刚被重写、重试定时器）
  // 仍可立即刷新，保持 force 的既有语义。
  if (options?.throttle === true) {
    const earliest = runtime.lastAttemptStartedAt === 0 ? 0
      : runtime.lastAttemptStartedAt + runtime.limits.failureBackoffMs;
    if (now < earliest) { scheduleRetryAt(runtime, earliest); return; }
  }
  const fresh = runtime.snapshot !== null && now - runtime.snapshotAt < runtime.limits.successTtlMs;
  if (fresh && options?.force !== true) return;
  runtime.lastAttemptStartedAt = now;
  runtime.attempts += 1;
  runtime.generation += 1;
  const generation = runtime.generation;
  const controller = new AbortController();
  runtime.controller = controller;
  runtime.refreshing = runRefresh(runtime, generation, controller).finally(
    /** 一轮结束后清空在途标记，允许下一轮。 */ () => {
      runtime.refreshing = null;
      runtime.controller = null;
    });
}

/** 等待当前在途刷新结束；没有在途刷新时立即返回，供隔离测试与受控复验使用。 */
export function awaitRefresh(runtime: PluginRuntime): Promise<void> {
  return runtime.refreshing ?? Promise.resolve();
}

/** 一轮读取的产物：初读与末读的指针状态、助手读取结果；三者受同一截止点约束。 */
interface RoundRead {
  readonly before: CurrentRunPointer | null;
  readonly after: CurrentRunPointer | null;
  readonly result: ConfigLoadResult;
}

/** 执行整轮读取（初读→助手→末读），每步只消费同一截止点的剩余预算；
 *  任一步到点即结算并返回 null，本轮失效同样返回 null，调用方必须停止后续步骤。 */
async function readRound(runtime: PluginRuntime, generation: number, deadlineMs: number,
  controller: AbortController): Promise<RoundRead | null> {
  let settled = false;
  const settleOnce = /** 每轮只结算一次：迟到完成不得重复记账、不得延长退避。 */ (): void => {
    if (settled) return;
    settled = true;
    settleExpiredRound(runtime, generation);
  };
  const beforeWait = await sharedPointerRead(runtime, deadlineMs);
  if (beforeWait.expired) {
    settleOnce();
    return null;
  }
  if (isRoundDiscarded(runtime, generation)) return null;
  const helperTask = readWithHelper(runtime, generation, deadlineMs, controller);
  const helperWait = await awaitWithDeadline(runtime, helperTask, deadlineMs);
  if (helperWait.expired) {
    settleOnce();
    return null;
  }
  if (helperWait.value === null) return null;
  const afterWait = await sharedPointerRead(runtime, deadlineMs);
  if (afterWait.expired) {
    settleOnce();
    return null;
  }
  // B05：末读之后、写回结果之前再校验一次代次与生命周期；卸载后不写回、不投递。
  if (isRoundDiscarded(runtime, generation)) return null;
  return { before: beforeWait.value, after: afterWait.value, result: helperWait.value };
}

/** 把一轮读取结果写入运行时状态：运行稳定且配置可用才更新快照，否则清空并进入退避。 */
function applyRound(runtime: PluginRuntime, read: RoundRead): void {
  const stable = read.before !== null && read.after !== null && read.before.run === read.after.run
    && read.before.mtimeMs === read.after.mtimeMs;
  const now = runtime.clock();
  if (read.result.ok && stable) {
    runtime.snapshot = read.result.config;
    runtime.snapshotRun = read.after === null ? null : read.after.run;
    runtime.snapshotPointerMtimeMs = read.after === null ? null : read.after.mtimeMs;
    runtime.snapshotAt = now;
    runtime.consecutiveFailures = 0;
    runtime.nextAttemptAt = 0;
    runtime.lastSuccessAt = new Date().toISOString();
    // 成功读到可用配置后清掉过期的失败原因，健康文件不得继续显示旧的 IDENTITY_MISSING。
    runtime.lastError = null;
    runtime.lastErrorAt = null;
    clearRetry(runtime);
    noteHealth(runtime, { configState: "readable", sourceId: read.result.config.sourceId,
      confirmedSessions: read.result.config.confirmedSessions.length, lastError: null, lastErrorAt: null });
  } else {
    runtime.snapshot = null;
    runtime.snapshotRun = null;
    runtime.snapshotPointerMtimeMs = null;
    runtime.failures += 1;
    runtime.consecutiveFailures += 1;
    runtime.lastError = read.result.ok ? "CONFIG_CHANGED_DURING_READ" : read.result.reason;
    runtime.lastErrorAt = new Date().toISOString();
    runtime.nextAttemptAt = now + backoffMs(runtime);
    noteHealth(runtime, { configState: "unavailable", lastError: runtime.lastError,
      lastErrorAt: runtime.lastErrorAt });
    // 失败后把下一次尝试落到定时器上：即使没有新事件，也会在退避到点后再试。
    scheduleRetryAt(runtime, runtime.nextAttemptAt);
  }
  scheduleHealthFlush(runtime);
}

/** 执行一轮刷新：读取前后核对同一运行与配置版本，旧轮次或已停用一律丢弃，不写回、不用于投递。 */
async function runRefresh(runtime: PluginRuntime, generation: number, controller: AbortController): Promise<void> {
  const deadlineMs = runtime.clock() + runtime.limits.scan.roundDeadlineMs;
  const read = await readRound(runtime, generation, deadlineMs, controller);
  // 写回之前再校验一次：已卸载或已有更新轮次时不得应用本轮结果。
  if (read === null || isRoundDiscarded(runtime, generation)) return;
  applyRound(runtime, read);
}
/** 判断本轮刷新是否已失效：卸载或已有更新轮次时，任何异步完成点都不得写状态或启动下一步。 */
function isRoundDiscarded(runtime: PluginRuntime, generation: number): boolean {
  return runtime.disposed || generation !== runtime.generation;
}

/** 执行助手读取并在完成点统一校验；同一时刻只允许一个在途助手任务，后到者共享其结果，
 *  因此连续多轮超时不会留下多个未完成任务（D07：内部读并入有界资源管理）。 */
async function readWithHelper(runtime: PluginRuntime, generation: number, deadlineMs: number,
  controller: AbortController): Promise<ConfigLoadResult> {
  if (runtime.helperTask === null) {
    noteIo(runtime);
    runtime.helpersInFlight += 1;
    runtime.helperTask = loadCurrentConfig(runtime.helperScript, runtime.configRef, new Date(),
      { limits: runtime.limits.scan, signal: AbortSignal.any([controller.signal, runtime.lifecycle.signal]), deadlineMs,
        ...(runtime.sourceId === null ? {} : { sourceId: runtime.sourceId }) })
      .finally(/** 助手任务真正结束后释放槽位与在途计数。 */ () => {
        runtime.helpersInFlight -= 1;
        runtime.helperTask = null;
      });
  }
  return runtime.helperTask;
}

/** 每个等待点统一校验：已失效或已过整轮截止点即结算并返回真，调用方据此停止后续步骤。 */
function settleIfExpired(runtime: PluginRuntime, generation: number, deadlineMs: number): boolean {
  if (isRoundDiscarded(runtime, generation)) return true;
  if (runtime.clock() < deadlineMs) return false;
  settleExpiredRound(runtime, generation);
  return true;
}

/** 整轮超时结算：清空快照、进入退避并标记失效原因，不写成功状态。 */
function settleExpiredRound(runtime: PluginRuntime, generation: number): void {
  if (isRoundDiscarded(runtime, generation)) return;
  const now = runtime.clock();
  runtime.snapshot = null;
  runtime.snapshotRun = null;
  runtime.snapshotPointerMtimeMs = null;
  runtime.failures += 1;
  runtime.consecutiveFailures += 1;
  runtime.lastError = "ROUND_DEADLINE_EXCEEDED";
  runtime.lastErrorAt = new Date().toISOString();
  runtime.nextAttemptAt = now + backoffMs(runtime);
  noteHealth(runtime, { configState: "unavailable", lastError: runtime.lastError });
  // 整轮超时同样安排下一次有界尝试，避免只有新事件才会再刷新。
  scheduleRetryAt(runtime, runtime.nextAttemptAt);
}

/** 失败退避：按连续失败次数翻倍并封顶；计时用单调时钟。 */
function backoffMs(runtime: PluginRuntime): number {
  const factor = Math.min(runtime.consecutiveFailures, 6);
  return Math.min(runtime.limits.maxFailureBackoffMs, runtime.limits.failureBackoffMs * 2 ** (factor - 1));
}

/** 安排一次后台健康写出：同一时刻最多一个定时器，成功与失败都按间隔限频。 */
export function scheduleHealthFlush(runtime: PluginRuntime): void {
  if (runtime.disposed || runtime.healthWriting || runtime.healthTimer !== null || !runtime.healthDirty) return;
  const now = runtime.clock();
  const earliest = Math.max(runtime.healthWrittenAt + runtime.limits.healthMinIntervalMs,
    runtime.healthNextAttemptAt);
  runtime.healthTimer = setTimeout(/** 到点后清空定时器并执行一次受限写出。 */ () => {
    runtime.healthTimer = null;
    void flushHealthNow(runtime);
  }, Math.max(0, earliest - now));
}

/** 执行一次健康写出：成功与失败都记录尝试时间，失败进入退避；任何异常都不向调用方抛出。 */
async function flushHealthNow(runtime: PluginRuntime): Promise<void> {
  if (runtime.disposed || runtime.healthWriting) return;
  runtime.healthWriting = true;
  const sequence = runtime.healthSequence;
  const now = runtime.clock();
  runtime.healthWrittenAt = now;
  runtime.healthAttempts += 1;
  const payload = JSON.stringify({ ...runtime.health, ...snapshotFields(runtime),
    updatedAt: new Date().toISOString() }, null, 2);
  if (Buffer.byteLength(payload) > runtime.limits.healthMaxBytes) {
    runtime.healthOversized = true;
    runtime.healthDirty = false;
    runtime.healthWriting = false;
    return;
  }
  try {
    const file = healthFilePath();
    noteIo(runtime);
    await mkdir(dirname(file), { recursive: true });
    // 闸门（可注入）后统一校验一次：卸载即不启动新步骤，也不记账。
    if (!(await readyToWrite(runtime))) {
      runtime.healthWriting = false;
      return;
    }
    await writeFile(file, `${payload}\n`, "utf8");
    // L02-late：写入完成点核对生命周期；已卸载实例只收尾，不记账、不重排任务。
    if (runtime.disposed) {
      runtime.healthWriting = false;
      return;
    }
    runtime.healthSavedSequence = sequence;
    runtime.healthNextAttemptAt = 0;
    // 写入期间有新变化时保留待写状态，避免旧结果覆盖新计数。
    if (runtime.healthSequence === sequence) runtime.healthDirty = false;
  } catch {
    // L02-late：失败完成点同样核对生命周期，卸载后的迟到失败不改记账。
    if (runtime.disposed) {
      runtime.healthWriting = false;
      return;
    }
    runtime.healthFailures += 1;
    runtime.healthNextAttemptAt = now + runtime.limits.healthFailureBackoffMs;
  }
  runtime.healthWriting = false;
  if (runtime.healthDirty) scheduleHealthFlush(runtime);
}

/** 当前快照的可核对字段：状态、来源、会话数、刷新与诊断计数；不含身份材料。 */
function snapshotFields(runtime: PluginRuntime): Record<string, unknown> {
  const config = currentConfig(runtime);
  return { configState: config === null ? "unavailable" : "readable", sourceId: config?.sourceId ?? null,
    confirmedSessions: config?.confirmedSessions.length ?? 0,
    snapshotAgeMs: runtime.snapshotAt === 0 ? null : Math.round(runtime.clock() - runtime.snapshotAt),
    refreshing: runtime.refreshing !== null, refreshAttempts: runtime.attempts, refreshFailures: runtime.failures,
    nextAttemptInMs: Math.max(0, Math.round(runtime.nextAttemptAt - runtime.clock())),
    healthAttempts: runtime.healthAttempts, healthFailures: runtime.healthFailures,
    healthOversized: runtime.healthOversized, counters: runtime.counters };
}

/** 停用或卸载：递增代次使在途刷新结果失效、取消本插件自己的助手与定时器、清空快照；
 *  重复调用无副作用，不等待队列排空，也不终止宿主。 */
export function disposeRuntime(runtime: PluginRuntime): void {
  runtime.disposed = true;
  runtime.generation += 1;
  runtime.lifecycle.abort();
  runtime.controller?.abort();
  runtime.controller = null;
  for (const cleanup of runtime.cleanups.splice(0)) cleanup();
  clearRetry(runtime);
  if (runtime.healthTimer !== null) {
    clearTimeout(runtime.healthTimer);
    runtime.healthTimer = null;
  }
  runtime.snapshot = null;
  runtime.snapshotRun = null;
  runtime.snapshotPointerMtimeMs = null;
  runtime.healthDirty = false;
}
/** 一次/** 一次受截止点约束的等待结果：expired 表示到点已结束调用者等待。 */
type DeadlineWait<T> = { readonly expired: true } | { readonly expired: false; readonly value: T };

/** 在整轮截止点前等待给定任务；到点即返回 expired，调用方据此结算并停止后续步骤。
 *  底层文件操作可能仍在运行，其结果由代次校验隔离，不得据此写回状态。 */
async function awaitWithDeadline<T>(runtime: PluginRuntime, task: Promise<T>,
  deadlineMs: number): Promise<DeadlineWait<T>> {
  const remaining = deadlineMs - runtime.clock();
  if (remaining <= 0) return { expired: true };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;
  const expiry = new Promise<DeadlineWait<T>>(/** 到点即结束调用者等待。 */ (resolve) => {
    timer = setTimeout(/** 到点即让等待结束。 */ () => resolve({ expired: true }), remaining);
  });
  try {
    const finished = task.then(/** 正常完成时包装为未过期结果。 */ (value) => ({ expired: false as const, value }));
    // D09：取消（卸载）立即结束调用者等待，不依赖底层文件操作返回。
    const cancelled = new Promise<DeadlineWait<T>>(/** 生命周期取消时立刻结算等待。 */ (resolve) => {
      if (runtime.lifecycle.signal.aborted) {
        resolve({ expired: true });
        return;
      }
      onAbort = /** 取消即结算。 */ () => resolve({ expired: true });
      runtime.lifecycle.signal.addEventListener("abort", onAbort);
    });
    return await Promise.race([finished, expiry, cancelled]);
  } finally {
    if (timer !== null) clearTimeout(timer);
    // D10：等待结束即移除监听，避免已完成等待的取消监听持续累积。
    if (onAbort !== null) runtime.lifecycle.signal.removeEventListener("abort", onAbort);
  }
}

/** 取一份当前指针状态：同一时刻只允许一个在途读取，后到者共享同一结果；
 *  到点即返回 expired，调用方按「已失效」处理（L03-b：候选与发送前检查共用同一份读取）。 */
async function sharedPointerRead(runtime: PluginRuntime,
  deadlineMs: number): Promise<DeadlineWait<CurrentRunPointer | null>> {
  if (runtime.pointerRead === null) {
    runtime.pointerRead = readPointer(runtime).finally(/** 读取结束后清空共享槽位，允许下一轮。 */ () => {
      runtime.pointerRead = null;
    });
  }
  return awaitWithDeadline(runtime, runtime.pointerRead, deadlineMs);
}

/** 写入前的统一准入：先过可注入闸门，再核对生命周期；返回假表示不得写入。 */
async function readyToWrite(runtime: PluginRuntime): Promise<boolean> {
  if (runtime.writeGate !== null) await runtime.writeGate();
  return !runtime.disposed;
}