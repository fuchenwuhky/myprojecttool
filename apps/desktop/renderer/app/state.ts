/**
 * @file state.ts
 * @description 客户端运行时状态模型与状态容器。
 */
import type { SystemStatus } from "../../../../packages/contracts/common/status.js";
import type { ProjectSnapshot, DirectoryGrant } from "../../../../packages/contracts/project/project.js";
import type { PlanRevision } from "../../../../packages/contracts/project/plan.js";
import type { Role, AssignmentView } from "../../../../packages/contracts/identity/identity.js";
import type { Source, DiscoveryState } from "../../../../packages/contracts/identity/source.js";
import type { ObservationSummary } from "../../../../packages/contracts/observation/observation.js";
import type { AuditRecord } from "../../../../packages/contracts/observation/audit.js";

export type AppPage = "dashboard" | "plan" | "records" | "setup" | "roles" | "sources";
export type RecordTab = "all" | "pending";
export type SetupNoticeType = "unconfigured" | "conflict" | "saving" | "permission_denied" | null;

/** 客户端运行时的完整状态结构 */
export interface AppState {
  page: AppPage;
  tab: RecordTab;
  systemStatus: SystemStatus | null;
  isOffline: boolean;
  project: ProjectSnapshot | null;
  directoryGrant: DirectoryGrant | null;
  selectedDirectoryPath: string;
  planRevision: PlanRevision | null;
  roles: Role[];
  assignments: AssignmentView[];
  sources: Source[];
  discovery: DiscoveryState | null;
  observations: ObservationSummary[];
  audits: AuditRecord[];
  setupNotice: SetupNoticeType;
  recordSearch: string;
  sourceFilter: string;
  stageFilter: string;
  activeDialog: string | null;
  activeRecordId: string | null;
  toastMessage: string | null;
  editingRole: { id: string; name: string; duty: string; revision: number } | null;
  roleError: string | null;
  expandedStepId: string | null;
  inFlightAction: string | null;
  lastRequestId: string | null;
  taskError: string | null;
  planRevisionError: string | null;
  addRoleError: string | null;
  assignError: string | null;
  bindError: string | null;
  assigningRole: Role | null;
  planRevisions: PlanRevision[];
  selectedPlanRevisionId: string | null;
  newTaskDraft: { name: string; taskType: string; scope: string; dependsOn: string } | null;
  newPlanRevDraft: { versionLabel: string; originNote: string; content: string } | null;
  assignDraft: { displayName: string; tool: string; model: string; environment: string; scope: string; grantedBasis: string; startsAt: string; endsAt: string } | null;
}

/** 初始空状态 */
export const state: AppState = {
  page: "dashboard",
  tab: "all",
  systemStatus: null,
  isOffline: false,
  project: null,
  directoryGrant: null,
  selectedDirectoryPath: "",
  planRevision: null,
  planRevisions: [],
  roles: [],
  assignments: [],
  sources: [],
  discovery: null,
  observations: [],
  audits: [],
  setupNotice: "unconfigured",
  recordSearch: "",
  sourceFilter: "all",
  stageFilter: "all",
  activeDialog: null,
  activeRecordId: null,
  toastMessage: null,
  editingRole: null,
  roleError: null,
  expandedStepId: null,
  inFlightAction: null,
  lastRequestId: null,
  taskError: null,
  planRevisionError: null,
  addRoleError: null,
  assignError: null,
  bindError: null,
  assigningRole: null,
  selectedPlanRevisionId: null,
  newTaskDraft: null,
  newPlanRevDraft: null,
  assignDraft: null
};

type StateListener = () => void;
const listeners = new Set<StateListener>();

/**
 * 订阅状态变更事件。
 * @param listener 变更回调函数
 * @returns 取消订阅函数
 */
export function subscribeState(listener: StateListener): () => void {
  listeners.add(listener);
  /** 取消当前状态订阅监听。 */
  function unsubscribe(): void {
    listeners.delete(listener);
  }
  return unsubscribe;
}

/**
 * 触发状态变更通知，重新渲染视图。
 */
export function notifyState(): void {
  for (const listener of listeners) {
    listener();
  }
}
