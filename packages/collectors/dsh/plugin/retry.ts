import type { PluginRuntime } from "./runtime.js";
import { requestRefresh } from "./runtime.js";

/** 取消尚未到点的重试；成功读到可用配置后不再需要退避重试。 */
export function clearRetry(runtime: PluginRuntime): void {
  if (runtime.retryTimer === null) return;
  clearTimeout(runtime.retryTimer);
  runtime.retryTimer = null;
}

/** 把一次重试安排到给定时刻：同一时刻最多一个定时器，已卸载或已有定时器时不动。
 *  到点后强制刷新一次；force 只越过成功缓存，仍受失败退避与最小间隔约束，
 *  因此退避封顶后仍会继续尝试，不会变成永久不再试。 */
export function scheduleRetryAt(runtime: PluginRuntime, at: number): void {
  if (runtime.disposed || runtime.retryTimer !== null) return;
  const delay = Math.max(1, Math.round(at - runtime.clock()));
  const timer = setTimeout(/** 到点清空自身并在无在途刷新时再试一次。 */ () => {
    runtime.retryTimer = null;
    if (runtime.disposed) return;
    if (runtime.refreshing !== null) {
      scheduleRetryAt(runtime, runtime.clock() + 200);
      return;
    }
    requestRefresh(runtime, { force: true });
  }, delay);
  // 重试定时器不得单独撑住进程退出：宿主长期存活，测试与命令行进程可正常结束。
  (timer as { unref?: () => void }).unref?.();
  runtime.retryTimer = timer;
}
