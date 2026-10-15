/**
 * @file navigation.ts
 * @description 工作台页面导航、演示场景与全局交互状态类型定义。
 */

/** 工作台五大主业务页面标识 */
export type PageId = 'plan' | 'records' | 'setup' | 'roles' | 'sources';

/** 演示与自测场景枚举 */
export type ScenarioId =
  | 'normal'            // 正常演示状态
  | 'unconfigured'      // 首次未配置状态
  | 'empty'             // 记录为空状态
  | 'offline'           // 后台失联状态
  | 'saving'            // 正在保存/确认状态
  | 'conflict'          // 409 修订版本冲突状态
  | 'permission_denied';// 目录越界或无权限状态

/** 导航项配置模型 */
export interface NavItemConfig {
  readonly id: PageId;
  readonly title: string;
  readonly iconName: string;
  readonly badgeCount?: number;
}

/** 全局前端交互响应状态 */
export interface WorkspaceState {
  currentPage: PageId;
  currentScenario: ScenarioId;
  selectedRecordId: string | null;
  selectedRoleId: string | null;
  selectedPlanVersion: string;
  isPlanDocModalOpen: boolean;
  isRoleModalOpen: boolean;
  isRecordDrawerOpen: boolean;
  recordTab: 'all' | 'pending';
}
