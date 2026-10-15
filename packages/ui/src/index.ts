/**
 * @file index.ts
 * @description `@myprojecttool/ui` 核心导出入口
 */

// 1. 类型定义
export * from './types/bridge.ts';
export * from './types/navigation.ts';
export * from './types/models.ts';
export * from './types/forms.ts';

// 2. 基础组件与渲染工具
export * from './components/common.ts';
export * from './components/icons.ts';
export * from './components/notice.ts';
export * from './components/dialog.ts';

// 3. 业务视图组件
export * from './views/plan.ts';
export * from './views/records.ts';
export * from './views/setup.ts';
export * from './views/roles.ts';
export * from './views/sources.ts';

// 4. 离线模拟与自测数据
export * from './mock/dataset.ts';
export * from './mock/bridge-mock.ts';
export * from './mock/scenarios.ts';
