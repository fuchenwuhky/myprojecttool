/**
 * @file models.ts
 * @description 前端视图展示专用的领域模型定义。
 * 遵循展示与持久化解耦原则，页面直接消费此处定义的清晰结构。
 */

/** 项目信息展示模型 */
export interface ProjectViewModel {
  readonly id: string;
  readonly name: string;
  readonly localPath: string;
  readonly remoteBackup: string;
  readonly remoteInternal: string;
  readonly revision: number;
}

/** 本期步骤卡片展示模型 */
export interface StepViewModel {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly status: '已提交' | '进行中' | '未开始';
  readonly task: string;
  readonly target: string;
  readonly assignee: string;
  readonly isCurrent: boolean;
  readonly sourceLocation?: string | undefined;
  readonly dependsOn?: string | undefined;
  readonly taskType?: string | undefined;
}

/** 观测工作记录展示模型 */
export interface RecordViewModel {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly stageId: string | null;
  readonly stageLabel: string;
  readonly source: 'dsh' | 'manual' | 'system';
  readonly sourceLabel: string;
  readonly time: string;
  readonly kind: string;
  readonly verified: boolean;
  readonly occurredAt?: string | null;
  readonly collectedAt?: string;
  readonly sessionRef?: string;
  readonly runId?: string | null;
  readonly isManualStage?: boolean;
}

/** 成员分工角色展示模型 */
export interface RoleViewModel {
  readonly id: string;
  readonly roleId?: string;
  readonly name: string;
  readonly status: '启用中' | '待开工' | '已停用';
  readonly duty: string;
  readonly assignee: string;
  readonly workspace: string;
  readonly scope: string;
  readonly history: string;
  readonly revision?: number;
}

/** 工具来源能力矩阵 */
export interface SourceCapabilityViewModel {
  readonly eventIdentity: '未知' | '待验证' | '已验证可用' | '不支持';
  readonly stageRecognition: '未知' | '待验证' | '已验证可用' | '不支持';
  readonly backfill: '未知' | '待验证' | '已验证可用' | '不支持';
  readonly fieldSummary: '未知' | '待验证' | '已验证可用' | '不支持';
}

/** 工具来源展示模型 */
export interface SourceViewModel {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  readonly status: '正常可用' | '手动记录模式' | '未开放远程端口' | '已停用' | '不可用';
  readonly duty: string;
  readonly basis: string;
  readonly currentSession: string;
  readonly runtimeDir: string;
  readonly allowedRoot?: string | null;
  readonly enabled?: boolean;
  readonly revision?: number;
  readonly capabilities?: SourceCapabilityViewModel;
}
