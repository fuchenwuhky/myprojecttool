/**
 * @file scheduler.ts
 * @description 后台消息扫描：服务就绪后延迟首跑，之后按固定间隔从已落盘事件派生消息；
 *  定时器 unref，单个项目失败不影响其他项目，也不中断服务。
 */
import type { ServiceDatabase } from "../storage/database.js";
import { deriveNotices } from "./notify.js";

/** 逐项目派生消息；每个项目一个事务，坏项目只跳过自己。 */
export function syncAllNotices(database: ServiceDatabase): number {
  const projects = database.all<{ id: string }>("SELECT id FROM project");
  let created = 0;
  for (const project of projects) {
    try {
      created += database.transact(/** 单个项目内派生，异常整体回滚。 */ () => deriveNotices(database, project.id));
    } catch { /* 该项目失败不影响其他项目，下次扫描重试 */ }
  }
  return created;
}

/** 启动后台消息扫描；返回定时器供测试清理。 */
export function startNoticeScan(database: ServiceDatabase, intervalMs = 60 * 1000): NodeJS.Timeout {
  const run = /** 执行一次扫描并吞掉异常。 */ () => {
    try {
      syncAllNotices(database);
    } catch { /* 扫描失败不影响服务，也不改消息本体 */ }
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  const first = setTimeout(run, 3000);
  first.unref();
  return timer;
}
