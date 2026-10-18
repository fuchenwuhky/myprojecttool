import type { CursorPage } from "../common/paging/cursor.js";
export const TASK_TYPES = ["feature", "fix", "research", "review", "document"] as const;
export type TaskType = typeof TASK_TYPES[number];

export const REMOTE_KINDS = ["personal", "none"] as const;
export type RemoteKind = typeof REMOTE_KINDS[number];

/** 可信原生目录选择器产生的授权引用；页面只能传递引用编号，不能自行构造路径。 */
export interface DirectoryGrant {
  readonly id: string;
  readonly purpose: string;
  readonly normalizedPath: string;
  readonly createdAt: string;
  readonly revokedAt: string | null;
}

/** 本机项目；企业仓库本期合法为空，名称与标签不代表已接通或已授权。 */
export interface Project {
  readonly id: string;
  readonly name: string;
  readonly remoteKind: RemoteKind;
  readonly remoteUrl: string | null;
  readonly enterpriseState: "not_applicable";
  readonly directoryGrantId: string;
  readonly createdAt: string;
  readonly revision: number;
}

/** 项目下的一个周期；本期只启用一个项目，但结构不写死单个编号。 */
export interface Cycle {
  readonly id: string;
  readonly projectId: string;
  readonly label: string;
  readonly ordinal: number;
  readonly createdAt: string;
}

/** 任务及其依赖；依赖只登记关系，不自动调度施工。 */
export interface Task {
  readonly id: string;
  readonly projectId: string;
  readonly cycleId: string;
  readonly name: string;
  readonly taskType: TaskType;
  readonly scope: string;
  readonly dependsOnTaskIds: readonly string[];
  readonly createdAt: string;
  readonly revision: number;
}

/** 保存项目后的权威结果：项目与周期；任务另行读取。 */
export interface ProjectCore {
  readonly project: Project;
  readonly cycles: readonly Cycle[];
}

/** 重开后读回的完整项目关系；不含任何工具会话或凭证。 */
export interface ProjectSnapshot {
  readonly project: Project;
  readonly cycles: readonly Cycle[];
  readonly tasks: readonly Task[];
}

export interface ProjectSaveInput {
  readonly name: string;
  readonly remoteKind: RemoteKind;
  readonly remoteUrl: string | null;
  readonly directoryGrantId: string;
  readonly cycleLabel: string;
}

export interface TaskSaveInput {
  readonly projectId: string;
  readonly cycleId: string;
  readonly name: string;
  readonly taskType: TaskType;
  readonly scope: string;
  readonly dependsOnTaskIds: readonly string[];
}

/** 任务列表的一页；用不透明游标翻页。 */
export type TaskPage = CursorPage<Task>;
