/**
 * @file bridge-mock.ts
 * @description 纯内存模拟受限安全桥客户端实现，供离线交互与自动化测试运行。
 */
import type { DiagnosticBridgeClient, BridgeOperationResult, SystemStatusData, DirectoryChoiceData } from '../types/bridge.js';
import { MOCK_PROJECT } from './dataset.js';

export class MockDiagnosticBridgeClient implements DiagnosticBridgeClient {
  private projectData = { ...MOCK_PROJECT };
  private shouldFail = false;

  /** 配置模拟器是否返回系统失败 */
  public setShouldFail(fail: boolean): void {
    this.shouldFail = fail;
  }

  /**
   * 模拟查询当前后台服务状态与基础连接。
   * @returns 包含后台连接状态的模拟结果
   */
  public async getStatus(): Promise<BridgeOperationResult<SystemStatusData>> {
    if (this.shouldFail) {
      return {
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: '后台服务暂时连接不上' }
      };
    }
    return {
      success: true,
      data: {
        available: true,
        storageConnected: true,
        lastVerifiedTime: '2026-10-15 14:32:00',
        internalVersion: '0.1.0-internal.1'
      }
    };
  }

  /**
   * 模拟打开原生系统文件夹选择器窗口。
   * @param purpose 选择目录的目的或特殊模拟指令
   * @returns 用户选择的路径或取消状态
   */
  public async chooseProjectDirectory(purpose: string): Promise<BridgeOperationResult<DirectoryChoiceData>> {
    if (purpose === 'cancel') {
      return { success: true, data: { cancelled: true, directoryPath: null } };
    }
    return {
      success: true,
      data: { cancelled: false, directoryPath: 'D:\\myprojecttool' }
    };
  }

  /**
   * 模拟查询长时间异步操作的处理结果。
   * @param requestId 异步请求凭据标识
   * @returns 操作终态结果
   */
  public async getOperationResult(requestId: string): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: { requestId, status: 'COMPLETED' } };
  }

  /**
   * 模拟保存项目设置并支持乐观并发版本校验。
   * @param params 待更新的项目字段
   * @param expectedRevision 预期的当前版本号
   * @returns 更新后的项目数据或并发冲突错误
   */
  public async saveProject(params: Record<string, unknown>, expectedRevision?: number): Promise<BridgeOperationResult<unknown>> {
    if (expectedRevision !== undefined && expectedRevision !== this.projectData.revision) {
      return {
        success: false,
        error: { code: 'CONFLICT', message: '内容已被其他成员更新 (409 版本冲突)' }
      };
    }
    this.projectData = { ...this.projectData, ...params, revision: this.projectData.revision + 1 };
    return { success: true, data: this.projectData };
  }

  /**
   * 模拟读取当前项目的核心信息与授权路径。
   * @returns 当前项目的脱敏数据模型
   */
  public async readProject(): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: this.projectData };
  }

  /**
   * 模拟读取任务计划内容与历史修订快照。
   * @param taskId 目标任务代号
   * @param revisionId 目标版本号
   * @returns 对应版本的计划结构
   */
  public async readPlan(taskId: string, revisionId?: string): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: { taskId, revisionId: revisionId || 'v0.2' } };
  }

  /**
   * 模拟保存职责角色分配与承担者配置。
   * @param params 角色定义数据
   * @returns 保存成功的回执数据
   */
  public async saveRole(params: Record<string, unknown>): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: params };
  }

  /**
   * 模拟将采集到的运行会话绑定到项目指定任务。
   * @param params 绑定参数
   * @returns 绑定操作结果回执
   */
  public async bindRun(params: Record<string, unknown>): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: params };
  }
}
