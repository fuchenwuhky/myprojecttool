/**
 * @file bridge-mock.ts
 * @description 纯内存模拟受限安全桥客户端实现，供离线交互与自动化测试运行。
 */
import type { DiagnosticBridgeClient, BridgeOperationResult, SystemStatusData, DirectoryChoiceData } from '../types/bridge.ts';
import { MOCK_PROJECT } from './dataset.ts';

export class MockDiagnosticBridgeClient implements DiagnosticBridgeClient {
  private projectData = { ...MOCK_PROJECT };
  private shouldFail = false;

  /** 配置模拟器是否返回系统失败 */
  public setShouldFail(fail: boolean): void {
    this.shouldFail = fail;
  }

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

  public async chooseProjectDirectory(purpose: string): Promise<BridgeOperationResult<DirectoryChoiceData>> {
    if (purpose === 'cancel') {
      return { success: true, data: { cancelled: true, directoryPath: null } };
    }
    return {
      success: true,
      data: { cancelled: false, directoryPath: 'D:\\myprojecttool' }
    };
  }

  public async getOperationResult(requestId: string): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: { requestId, status: 'COMPLETED' } };
  }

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

  public async readProject(): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: this.projectData };
  }

  public async readPlan(taskId: string, revisionId?: string): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: { taskId, revisionId: revisionId || 'v0.2' } };
  }

  public async saveRole(params: Record<string, unknown>): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: params };
  }

  public async bindRun(params: Record<string, unknown>): Promise<BridgeOperationResult<unknown>> {
    return { success: true, data: params };
  }
}
