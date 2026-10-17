import { awaitRefresh, requestRefresh, type PluginRuntime } from "../../packages/collectors/dsh/plugin/runtime.js";
import type { ProtectedConfig } from "../../packages/collectors/windows/config-store.js";

/** 等待运行时就绪的选项：重试次数、注入时钟推进、真实退避等待上限与就绪判据。 */
export interface ReadyOptions {
  /** 允许的最大尝试次数，含首次；默认 3 次，不无限重试。 */
  readonly attempts?: number;
  /** 注入时钟推进器：冻结单调时钟的用例用它越过失败退避，避免真实等待。 */
  readonly advanceClock?: (ms: number) => void;
  /** 使用真实时钟时单次退避等待上限；默认 6 秒，防止用例被长时间挂住。 */
  readonly maxBackoffWaitMs?: number;
  /** 就绪判据：默认只要求快照非空；需要“已包含某会话”等条件时由调用方给出。 */
  readonly until?: (config: ProtectedConfig) => boolean;
  /** 是否越过成功缓存强制刷新；绑定或配置刚变化时必须为真。 */
  readonly force?: boolean;
}

/** 试一次刷新并判断是否就绪：强制刷新按选项传递，快照为空或未满足判据都返回假。 */
async function attemptReady(runtime: PluginRuntime, options: ReadyOptions): Promise<boolean> {
  requestRefresh(runtime, options.force === true ? { force: true } : undefined);
  await awaitRefresh(runtime);
  const config = runtime.snapshot;
  if (config === null) return false;
  return options.until === undefined || options.until(config);
}

/** 越过本轮失败退避：注入时钟时直接推进，真实时钟时按 nextAttemptAt 等待（有上限）。 */
async function waitPastBackoff(runtime: PluginRuntime, options: ReadyOptions): Promise<void> {
  const waitMs = Math.max(0, runtime.nextAttemptAt - runtime.clock());
  if (options.advanceClock) {
    options.advanceClock(waitMs + 1);
    return;
  }
  if (waitMs > 0) {
    await new Promise(/** 按失败退避让真实时钟自然越过 nextAttemptAt。 */ (resolve) =>
      setTimeout(resolve, Math.min(waitMs, options.maxBackoffWaitMs ?? 6000)));
  }
}

/** 等待运行时取得可用配置快照：助手在并行负载下可能启动失败，按有界次数重试并越过失败退避。
 *  成功且满足判据时静默返回；次数用尽抛出带 lastError 与计数的原因，不把环境失败伪装成通过，
 *  也不掩盖真实逻辑错误（快照始终为空或始终不满足判据都会失败）。 */
export async function waitForSnapshot(runtime: PluginRuntime, options: ReadyOptions = {}): Promise<void> {
  const attempts = options.attempts ?? 3;
  for (let index = 0; index < attempts; index += 1) {
    if (await attemptReady(runtime, options)) return;
    await waitPastBackoff(runtime, options);
  }
  throw new Error(`CONFIG_NOT_READY: lastError=${runtime.lastError ?? "none"} attempts=${runtime.attempts} ` +
    `failures=${runtime.failures} snapshot=${runtime.snapshot === null ? "null" : runtime.snapshot.sourceId}`);
}
