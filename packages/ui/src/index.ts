/**
 * @file index.ts
 * @description `@myprojecttool/ui` 核心导出入口
 */

// 1. 类型定义
export * from './types/bridge.js';
export * from './types/navigation.js';
export * from './types/models.js';
export * from './types/forms.js';

// 2. 基础组件与渲染工具
export * from './components/common.js';
export * from './components/icons.js';
export * from './components/notice.js';
export * from './components/dialog.js';

// 3. 业务视图组件
export * from './views/plan.js';
export * from './views/records.js';
export * from './views/setup.js';
export * from './views/roles.js';
export * from './views/sources.js';

// 4. 离线模拟与自测数据
export * from './mock/dataset.js';
export * from './mock/bridge-mock.js';
export * from './mock/scenarios.js';
