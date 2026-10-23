/**
 * @file scheduler.ts
 * @description 自动采集定时器：服务就绪后延迟首跑，之后按固定间隔重复；
 *  定时器 unref，不阻塞进程退出；每次执行异常只吞掉，不中断服务。
 */
import { runAgentAutoScan } from "./autoscan.js";

/** 调度依赖：库与数据目录。 */
export interface SchedulerDeps {
  readonly database: Parameters<typeof runAgentAutoScan>[0];
  readonly dataDirectory: string;
}

/** 启动自动采集；返回定时器供测试清理。 */
export function startAgentAutoScan(deps: SchedulerDeps, intervalMs = 10 * 60 * 1000): NodeJS.Timeout {
  const run = /** 执行一次采集并吞掉异常。 */ () => {
    try {
      runAgentAutoScan(deps.database, deps.dataDirectory);
    } catch { /* 采集失败不影响服务 */ }
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  const first = setTimeout(run, 3000);
  first.unref();
  return timer;
}
