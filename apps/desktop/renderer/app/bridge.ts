/**
 * @file bridge.ts
 * @description 封装对预加载桥接通道 window.myprojecttool 的受限调用。
 */
import type { OperationResult } from "../../../../packages/contracts/common/result.js";
import type { SystemStatus, StatusResult } from "../../../../packages/contracts/common/status.js";
import type { DirectoryChoiceResult } from "../../../../packages/contracts/bridge.js";
import type { ProjectSnapshot, ProjectCore, TaskPage, Task } from "../../../../packages/contracts/project/project.js";
import type { PlanRevision } from "../../../../packages/contracts/project/plan.js";
import type { RolePage, AssignmentPage, Role, AssignmentView } from "../../../../packages/contracts/identity/identity.js";
import type { SourceReadResult, Source } from "../../../../packages/contracts/identity/source.js";
import type { ObservationPage } from "../../../../packages/contracts/observation/observation.js";
import type { AuditPage } from "../../../../packages/contracts/observation/audit.js";
import type { RunView } from "../../../../packages/contracts/observation/run.js";

/**
 * 读取本地系统与数据库服务运行状态。
 * @returns 状态结果包
 */
export async function getSystemStatus(): Promise<StatusResult> {
  return window.myprojecttool.getStatus();
}

/**
 * 调用原生目录选择器授权项目根目录。
 * @param purpose 目录用途说明
 * @returns 目录授权结果
 */
export async function chooseProjectDirectory(purpose: string): Promise<OperationResult<DirectoryChoiceResult>> {
  return window.myprojecttool.chooseProjectDirectory({ purpose });
}

/**
 * 读取当前工作区项目核心快照。
 * @returns 项目快照结果
 */
export async function readProjectSnapshot(): Promise<OperationResult<ProjectSnapshot>> {
  return window.myprojecttool.readProject();
}

/**
 * 保存项目设置与授权目录。
 * @param params 保存参数
 * @param expectedRevision 预期并发版本
 * @returns 保存结果
 */
export async function saveProject(
  params: Record<string, unknown>,
  expectedRevision?: number
): Promise<OperationResult<ProjectCore>> {
  return window.myprojecttool.saveProject(params, expectedRevision);
}

/**
 * 保存任务及其依赖。
 * @param params 任务保存参数
 * @param expectedRevision 预期并发版本
 * @returns 任务结果
 */
export async function saveTask(
  params: Record<string, unknown>,
  expectedRevision?: number
): Promise<OperationResult<Task>> {
  return window.myprojecttool.saveTask(params, expectedRevision);
}

/**
 * 读取项目任务列表。
 * @param projectId 项目唯一标识
 * @returns 任务分页结果
 */
export async function listTasks(projectId: string): Promise<OperationResult<TaskPage>> {
  return window.myprojecttool.listTasks({ projectId });
}

/**
 * 读取指定任务的计划文档版本。
 * @param taskId 任务唯一标识
 * @param revisionId 可选计划版本号
 * @returns 计划版本
 */
export async function readPlan(taskId: string, revisionId?: string): Promise<OperationResult<PlanRevision>> {
  return window.myprojecttool.readPlan({ taskId, ...(revisionId !== undefined ? { revisionId } : {}) });
}

/**
 * 追加保存计划版本。
 * @param params 计划版本参数
 * @returns 保存后的计划版本
 */
export async function savePlanRevision(params: Record<string, unknown>): Promise<OperationResult<PlanRevision>> {
  return window.myprojecttool.savePlanRevision(params);
}

/**
 * 读取角色列表。
 * @param projectId 项目唯一标识
 * @returns 角色分页结果
 */
export async function listRoles(projectId: string): Promise<OperationResult<RolePage>> {
  return window.myprojecttool.listRoles({ projectId });
}

/**
 * 保存角色信息或更名。
 * @param params 角色参数
 * @param expectedRevision 预期版本
 * @returns 角色结果
 */
export async function saveRole(params: Record<string, unknown>, expectedRevision?: number): Promise<OperationResult<Role>> {
  return window.myprojecttool.saveRole(params, expectedRevision);
}

/**
 * 读取任职列表。
 * @param projectId 项目唯一标识
 * @returns 任职分页结果
 */
export async function listAssignments(projectId: string): Promise<OperationResult<AssignmentPage>> {
  return window.myprojecttool.listAssignments({ projectId });
}

/**
 * 建立新任职。
 * @param params 任职参数
 * @returns 新建任职视图
 */
export async function saveAssignment(params: Record<string, unknown>): Promise<OperationResult<AssignmentView>> {
  return window.myprojecttool.saveAssignment(params);
}

/**
 * 结束任职。
 * @param params 结束任职参数
 * @param expectedRevision 预期版本
 * @returns 结束操作结果
 */
export async function endAssignment(
  params: Record<string, unknown>,
  expectedRevision?: number
): Promise<OperationResult<unknown>> {
  return window.myprojecttool.endAssignment(params, expectedRevision);
}

/**
 * 读取来源与会话发现状态。
 * @param projectId 项目唯一标识
 * @returns 来源读取结果
 */
export async function readSources(projectId: string): Promise<OperationResult<SourceReadResult>> {
  return window.myprojecttool.readSources({ projectId });
}

/**
 * 启用或停用工具来源。
 * @param params 启用停用参数
 * @param expectedRevision 预期版本
 * @returns 来源结果
 */
export async function setSourceEnabled(params: Record<string, unknown>, expectedRevision?: number): Promise<OperationResult<Source>> {
  return window.myprojecttool.setSourceEnabled(params, expectedRevision);
}

/**
 * 读取观察记录列表。
 * @param projectId 项目唯一标识
 * @param limit 读取条数
 * @returns 观察记录分页
 */
export async function listObservations(projectId: string, limit = 50): Promise<OperationResult<ObservationPage>> {
  return window.myprojecttool.listObservations({ projectId, limit });
}

/**
 * 读取审计日志列表。
 * @param projectId 项目唯一标识
 * @param limit 读取条数
 * @returns 审计记录分页
 */
export async function listAudit(projectId: string, limit = 50): Promise<OperationResult<AuditPage>> {
  return window.myprojecttool.listAudit({ projectId, limit });
}

/**
 * 用原请求编号查询已保存的操作结果。
 * @param requestId 原请求编号
 * @returns 操作结果包
 */
export async function getOperationResult(requestId: string): Promise<OperationResult<unknown>> {
  return window.myprojecttool.getOperationResult({ requestId });
}

/**
 * 登记新工具来源。
 * @param params 来源注册参数
 * @returns 注册后的来源结果
 */
export async function registerSource(params: Record<string, unknown>): Promise<OperationResult<Source>> {
  return window.myprojecttool.registerSource(params);
}

/**
 * 将工具会话运行与业务阶段绑定。
 * @param params 运行绑定参数
 * @returns 绑定后的运行视图
 */
export async function bindRun(params: Record<string, unknown>): Promise<OperationResult<RunView>> {
  return window.myprojecttool.bindRun(params);
}

/**
 * 读取运行及其绑定记录。
 * @param params 查询参数
 * @returns 运行视图
 */
export async function readRun(params: { projectId: string; runId: string }): Promise<OperationResult<RunView>> {
  return window.myprojecttool.readRun(params);
}
