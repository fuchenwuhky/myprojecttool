/**
 * @file dashboard.ts
 * @description 工作台看板与快捷入口的跳转处理：只做页面切换与数据刷新，不承载业务写入。
 */
import type { AppPage, RecordTab } from "../state.js";

/** 跳转所需的外部能力，由调用方注入，避免模块间循环依赖。 */
export interface DashboardActionDeps {
  /** 切换页面。 */
  readonly switchPage: (page: AppPage) => void;
  /** 设置工作记录页签。 */
  readonly setTab: (tab: RecordTab) => void;
  /** 重新拉取项目数据。 */
  readonly refresh: () => void;
}

/** 处理工作台动作；命中返回 true，未命中返回 false 交给后续处理器。 */
export function handleDashboardAction(action: string, deps: DashboardActionDeps): boolean {
  if (action === "jump-records-pending") { deps.setTab("pending"); deps.switchPage("records"); deps.refresh(); return true; }
  if (action === "jump-records-today") { deps.setTab("all"); deps.switchPage("records"); deps.refresh(); return true; }
  if (action === "jump-plan") { deps.switchPage("plan"); return true; }
  if (action === "jump-setup") { deps.switchPage("setup"); return true; }
  if (action === "jump-roles") { deps.switchPage("roles"); return true; }
  if (action === "jump-sources") { deps.switchPage("sources"); return true; }
  if (action === "refresh-data") { deps.refresh(); return true; }
  return false;
}
