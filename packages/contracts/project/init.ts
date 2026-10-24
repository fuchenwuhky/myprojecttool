/**
 * @file init.ts
 * @description 模板清单与初始化预演/执行的共同形状：来源、许可、版本、哈希与变量都在清单里，
 *  预演只读，执行必须拿同一业务输入与预演哈希重核。
 */

/** 内置模板的固定声明；许可只写已核状态，不把项目自写材料冒充外部许可。 */
export interface TemplateInfo {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly source: string;
  readonly sourceRef: string;
  readonly license: string;
  readonly licenseStatus: string;
  readonly scope: string;
  readonly confirmedBy: string | null;
  readonly confirmedAt: string | null;
  readonly confirmationScope: string;
  readonly variables: readonly TemplateVariableInfo[];
  readonly files: readonly TemplateFileInfo[];
}

/** 一个模板变量；默认值用于未提供时展开，单次字面替换，不递归。 */
export interface TemplateVariableInfo {
  readonly name: string;
  readonly required: boolean;
  readonly defaultValue: string;
}

/** 模板原件文件；哈希按未展开的模板内容计算，应用不会改写原件。 */
export interface TemplateFileInfo {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** 预演中每个文件的去向；冲突不覆盖，跳过指已有同内容文件。 */
export type InitFileAction = "create" | "skip" | "conflict";

/** 预演清单项；reason 用稳定短语，不回显文件正文。 */
export interface InitFileItem {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly action: InitFileAction;
  readonly reason: string | null;
}

/** 预演警告；例如协作约定源未配置，明确不复制而不是拿开发机文件名猜最新版。 */
export interface InitWarning {
  readonly code: string;
  readonly detail: string;
}

/** 最近一次初始化运行的摘要；用于查询半初始化与失败现场。 */
export interface InitRunSummary {
  readonly runId: string;
  readonly kind: string;
  readonly state: "running" | "succeeded" | "failed";
  readonly created: readonly string[];
  readonly skipped: readonly string[];
  readonly conflicts: readonly string[];
  readonly failurePath: string | null;
  readonly errorCode: string | null;
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

/** 一次初始化预演；执行时必须原样带回 previewHash、preparedAt 与 candidateProjectId。 */
export interface InitPreviewData {
  readonly kind: "project-init" | "project-existing";
  readonly projectId: string;
  readonly projectName: string;
  readonly rootPath: string;
  readonly preparedAt: string;
  readonly templateIds: readonly string[];
  readonly templateVersions: Readonly<Record<string, string>>;
  readonly variableNames: readonly string[];
  readonly agreement: boolean;
  readonly files: readonly InitFileItem[];
  readonly warnings: readonly InitWarning[];
  readonly totals: { readonly files: number; readonly bytes: number; readonly create: number; readonly skip: number; readonly conflict: number };
  readonly previewHash: string;
  readonly lastRun: InitRunSummary | null;
}

/** 执行结果；冲突不会被覆盖，失败时 runId 仍可查。 */
export interface InitExecuteData {
  readonly runId: string;
  readonly projectId: string;
  readonly kind: string;
  readonly created: readonly string[];
  readonly skipped: readonly string[];
  readonly conflicts: readonly string[];
  readonly warnings: readonly InitWarning[];
  readonly operationState: "succeeded";
}
