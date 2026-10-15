/**
 * @file forms.ts
 * @description 各页面表单输入数据结构与校验结果类型定义。
 */

/** 项目设置表单数据 */
export interface SetupFormData {
  projectName: string;
  localPath: string;
  remoteBackup: string;
}

/** 角色更名与职责修改表单数据 */
export interface RoleFormData {
  roleId: string;
  roleName: string;
  dutyDescription: string;
}

/** 工具会话关联步骤表单数据 */
export interface BindFormData {
  sessionId: string;
  targetStageId: string;
  targetRoleId: string;
}

/** 通用表单验证反馈结果 */
export interface FormValidationResult {
  readonly valid: boolean;
  readonly errors: Record<string, string>;
}
