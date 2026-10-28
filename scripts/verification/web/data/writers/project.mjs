/**
 * 通过真实服务合同登记项目、角色与来源：与页面同一个 dispatch 入口、同一份能力清单，
 * 造数不绕过授权，也不直接写这几张表，便于复核时按页面读到的结果对照。
 */

import { must } from "../../../r5/service-runtime.mjs";

/** 六个角色；名字与描述为合成测试数据，不指代真实人员或真实任职。 */
const ROLES = Object.freeze([
  { name: "计划与验收", description: "合成测试数据：计划、验收与集成" },
  { name: "后端施工", description: "合成测试数据：服务与存储实现" },
  { name: "前端施工", description: "合成测试数据：页面与样式" },
  { name: "独立复核", description: "合成测试数据：按交接独立复跑" },
  { name: "UI 设计", description: "合成测试数据：版式与视觉" },
  { name: "项目负责人", description: "合成测试数据：批准与范围" }
]);

/** 三个采集来源；allowedRoot 只指向合成测试项目根，与已授权目录一致。 */
const SOURCES = Object.freeze([
  { toolName: "Qoder 桌面智能体", toolVersion: "0.4.11", entryKind: "desktop-agent" },
  { toolName: "dsh 命令行", toolVersion: "2026.10", entryKind: "cli" },
  { toolName: "浏览器联调壳", toolVersion: "c02-web-test/1", entryKind: "browser-harness" }
]);

/** 登记项目并取首个周期编号；项目名带“合成测试”字样，界面上可直接分辨数据性质。 */
export function registerProject(service, name, rootPath) {
  const registered = must(service.deps, "project.register", { name, rootPath });
  const read = must(service.deps, "project.read", {});
  const cycle = read.cycles[0];
  return { projectId: registered.project.id, cycleId: cycle.id, projectName: registered.project.name,
    createdAt: registered.project.createdAt };
}

/** 逐个保存角色；遇到同名旧角色不复用，一律新建，返回编号与名称。 */
export function seedRoles(service, projectId) {
  return ROLES.map(/** 保存一个角色。 */ (role) => {
    const saved = must(service.deps, "role.save", { projectId, name: role.name, description: role.description,
      enabled: true });
    return { id: saved.id, name: saved.name };
  });
}

/** 登记采集来源；注册不等于接通，能力位由服务按初始状态给出。 */
export function seedSources(service, projectId, allowedRoot) {
  return SOURCES.map(/** 登记一个来源。 */ (source) => {
    const saved = must(service.deps, "source.register", { projectId, toolName: source.toolName,
      toolVersion: source.toolVersion, entryKind: source.entryKind, allowedRoot });
    return { id: saved.id, toolName: saved.toolName };
  });
}
