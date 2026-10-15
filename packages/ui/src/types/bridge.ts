/**
 * @file bridge.ts
 * @description 宿主进程暴露给前端渲染层的受限安全桥接接口定义。
 * 对应 C01 总体计划与共同约定 ALL-A01/A04，所有输入输出均经过严格校验。
 */

/** 基础操作结果包 */
export interface BridgeOperationResult<T = unknown> {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: {
    readonly code: string;
    readonly message: string;
    readonly details?: Record<string, unknown>;
  };
}

/** 系统运行与数据持久化状态 */
export interface SystemStatusData {
  readonly available: boolean;
  readonly storageConnected: boolean;
  readonly lastVerifiedTime?: string;
  readonly internalVersion: string;
}

/** 目录授权选择返回结果 */
export interface DirectoryChoiceData {
  readonly cancelled: boolean;
  readonly directoryPath: string | null;
}

/** 渲染层可见的安全受限桥接通道 */
export interface DiagnosticBridgeClient {
  /** 获取系统服务与数据库当前可用状态 */
  getStatus(): Promise<BridgeOperationResult<SystemStatusData>>;

  /** 触发系统原生目录选择器，获取允许访问的项目根目录 */
  chooseProjectDirectory(purpose: string): Promise<BridgeOperationResult<DirectoryChoiceData>>;

  /** 按唯一请求编号查询异步操作落库结果 */
  getOperationResult(requestId: string): Promise<BridgeOperationResult<unknown>>;

  /** 保存项目基本信息与授权目录 */
  saveProject(params: Record<string, unknown>, expectedRevision?: number): Promise<BridgeOperationResult<unknown>>;

  /** 读取项目当前核心快照数据 */
  readProject(): Promise<BridgeOperationResult<unknown>>;

  /** 读取指定任务的计划文档及其版本列表 */
  readPlan(taskId: string, revisionId?: string): Promise<BridgeOperationResult<unknown>>;

  /** 保存角色定义或更名信息 */
  saveRole(params: Record<string, unknown>, expectedRevision?: number): Promise<BridgeOperationResult<unknown>>;

  /** 关联或调整工具会话所属的工作步骤 */
  bindRun(params: Record<string, unknown>): Promise<BridgeOperationResult<unknown>>;
}
