import type { CollectorContext } from "../observations/config.js";

/** 本次运行实际使用的采集上下文；由业务进程入口或隔离测试环境登记，接收端撤销时用它写不可用配置。
 *  没有登记时按没有采集上下文处理，只做数据库侧撤销，不匿名写文件。 */
let current: CollectorContext | null = null;

/** 登记本次运行的采集上下文；传 null 表示当前没有可用的采集上下文。 */
export function setActiveCollector(context: CollectorContext | null): void {
  current = context;
}

/** 读取本次运行的采集上下文；未登记时返回 null。 */
export function activeCollector(): CollectorContext | null {
  return current;
}
