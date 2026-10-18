/**
 * @file events.ts
 * @description 界面事件总线：绑定用户交互、表单提交与安全桥接调度。
 */
import type { AppPage, RecordTab } from "./state.js";
import { state, notifyState } from "./state.js";
import {
  chooseProjectDirectory,
  saveProject,
  readProjectSnapshot,
  getSystemStatus,
  listTasks,
  readPlan,
  listRoles,
  saveRole,
  listAssignments,
  readSources,
  listObservations
} from "./bridge.js";

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * 弹出短暂操作反馈提示。
 * @param msg 提示文本
 */
export function showToast(msg: string): void {
  state.toastMessage = msg;
  notifyState();
  if (toastTimer) clearTimeout(toastTimer);
  /** 倒计时后自动清除提示文本。 */
  function autoClear(): void {
    state.toastMessage = null;
    notifyState();
  }
  toastTimer = setTimeout(autoClear, 3000);
}

/**
 * 切换主导航页面。
 * @param page 目标页面
 */
export function switchPage(page: AppPage): void {
  state.page = page;
  notifyState();
}

/**
 * 处理选择文件夹原生授权。
 */
async function handlePickDirectory(): Promise<void> {
  const result = await chooseProjectDirectory("项目根目录授权");
  if (!result.ok) {
    state.setupNotice = "permission_denied";
    notifyState();
    return;
  }
  if (result.data.cancelled) {
    return;
  }
  if (result.data.grant) {
    state.directoryGrant = result.data.grant;
    state.selectedDirectoryPath = result.data.grant.normalizedPath;
    state.setupNotice = null;
    notifyState();
  }
}

/**
 * 保存项目设置与目录授权。
 */
async function handleSaveSetup(): Promise<void> {
  const nameInput = document.getElementById("proj-name") as HTMLInputElement | null;
  const remoteInput = document.getElementById("proj-remote") as HTMLInputElement | null;
  const name = nameInput?.value.trim() || "myprojecttool";
  const remoteUrl = remoteInput?.value.trim() || null;
  const grantId = state.directoryGrant?.id ?? state.project?.project.directoryGrantId;

  if (!grantId) {
    showToast("请先点击【选择文件夹】完成目录授权");
    return;
  }

  state.setupNotice = "saving";
  notifyState();

  const expectedRev = state.project?.project.revision;
  const result = await saveProject(
    { name, remoteKind: "personal", remoteUrl, directoryGrantId: grantId, cycleLabel: "第一周期" },
    expectedRev
  );

  if (result.ok) {
    state.setupNotice = null;
    showToast("项目设置已成功保存落库");
    await refreshProjectData();
    return;
  }

  if (result.error === "CONFLICT_VERSION" || result.error === "CONFLICT_REQUEST") {
    state.setupNotice = "conflict";
  } else if (result.error === "PERMISSION_DENIED" || result.error === "SCOPE_DENIED") {
    state.setupNotice = "permission_denied";
  } else {
    state.setupNotice = null;
    showToast(`保存失败：${result.message}`);
  }
  notifyState();
}

/**
 * 读取关联的计划文档与角色分工。
 * @param pId 项目标识
 */
async function loadPlanAndRoles(pId: string): Promise<void> {
  const [tasksRes, rolesRes, assignRes] = await Promise.all([
    listTasks(pId),
    listRoles(pId),
    listAssignments(pId)
  ]);
  if (tasksRes.ok && tasksRes.data.items[0]) {
    const planRes = await readPlan(tasksRes.data.items[0].id);
    if (planRes.ok) state.planRevision = planRes.data;
  }
  if (rolesRes.ok) state.roles = [...rolesRes.data.items];
  if (assignRes.ok) state.assignments = [...assignRes.data.items];
}

/**
 * 读取工具来源与观测记录数据。
 * @param pId 项目标识
 */
async function loadSourcesAndObservations(pId: string): Promise<void> {
  const [srcRes, obsRes] = await Promise.all([
    readSources(pId),
    listObservations(pId, 50)
  ]);
  if (srcRes.ok) {
    state.sources = [...srcRes.data.sources];
    state.discovery = srcRes.data.discovery;
  }
  if (obsRes.ok) state.observations = [...obsRes.data.items];
}

/**
 * 全量刷新后台数据快照。
 */
export async function refreshProjectData(): Promise<void> {
  try {
    const statusRes = await getSystemStatus();
    if (!statusRes.ok) {
      state.isOffline = true;
      notifyState();
      return;
    }
    state.systemStatus = statusRes.data;
    state.isOffline = false;

    const projRes = await readProjectSnapshot();
    if (!projRes.ok) {
      state.project = null;
      state.setupNotice = "unconfigured";
      notifyState();
      return;
    }
    state.project = projRes.data;
    state.selectedDirectoryPath = projRes.data.project.directoryGrantId ? "D:/myprojecttool" : "";
    state.setupNotice = null;

    const pId = projRes.data.project.id;
    await Promise.all([loadPlanAndRoles(pId), loadSourcesAndObservations(pId)]);
  } catch {
    state.isOffline = true;
  }
  notifyState();
}

/** 打开角色更名与职责编辑弹窗。 */
function handleEditRole(el: HTMLElement): void {
  const id = el.dataset.id ?? "";
  const name = el.dataset.name ?? "";
  const duty = el.dataset.duty ?? "";
  const revision = Number(el.dataset.rev ?? "1");
  state.editingRole = { id, name, duty, revision };
  state.roleError = null;
  state.activeDialog = "role-rename";
  notifyState();
}

/** 提交角色更名并向后台提交新修订版本。 */
async function handleSubmitRoleRename(): Promise<void> {
  const nameInput = document.getElementById("role-rename-name") as HTMLInputElement | null;
  const dutyInput = document.getElementById("role-rename-duty") as HTMLTextAreaElement | null;
  const name = nameInput?.value.trim() ?? "";
  const duty = dutyInput?.value.trim() ?? "";
  if (!name) {
    state.roleError = "角色名称不能为空";
    notifyState();
    return;
  }
  if (!state.project?.project.id || !state.editingRole) return;
  const pId = state.project.project.id;
  const role = state.editingRole;
  const res = await saveRole({ projectId: pId, roleId: role.id, name, description: duty, enabled: true }, role.revision);
  if (res.ok) {
    state.activeDialog = null;
    state.editingRole = null;
    state.roleError = null;
    showToast("角色更名成功，历史归属保持不变");
    await refreshProjectData();
    return;
  }
  if (res.error === "CONFLICT_VERSION") {
    state.roleError = "该角色已有更新版本，请刷新后重试";
  } else {
    state.roleError = `更名失败：${res.message}`;
  }
  notifyState();
}

/** 切换角色的启用或停用状态。 */
async function handleToggleRole(el: HTMLElement): Promise<void> {
  const roleId = el.dataset.id;
  const rev = Number(el.dataset.rev ?? "1");
  const currentEnabled = el.dataset.enabled === "true";
  let targetRole = null;
  for (const r of state.roles) {
    if (r.id === roleId) {
      targetRole = r;
      break;
    }
  }
  if (!targetRole || !state.project?.project.id) return;
  const pId = state.project.project.id;
  const res = await saveRole({ projectId: pId, roleId: targetRole.id, name: targetRole.name, description: targetRole.description, enabled: !currentEnabled }, rev);
  if (res.ok) {
    showToast(currentEnabled ? "角色已停用（历史归属保留）" : "角色已重新启用");
    await refreshProjectData();
  } else {
    showToast(`切换状态失败：${res.message}`);
  }
}

/**
 * 处理导航或对话框控制动作。
 * @param action 动作标识字符串
 * @returns 是否已在控制分支处理
 */
function handleUiControlAction(action: string): boolean {
  if (action === "nav-setup") { switchPage("setup"); return true; }
  if (action === "jump-records") { switchPage("records"); return true; }
  if (action === "open-plan-doc") { state.activeDialog = "plan"; notifyState(); return true; }
  if (action === "close-dialog") { state.activeDialog = null; state.editingRole = null; notifyState(); return true; }
  if (action === "cancel-setup") { state.setupNotice = null; notifyState(); return true; }
  return false;
}

/**
 * 分发页面各动作按钮的点击操作。
 * @param action 动作标识字符串
 * @param target 触发点击的目标元素
 */
function executeAction(action: string, target?: HTMLElement): void {
  if (handleUiControlAction(action)) return;
  switch (action) {
    case "pick-dir": void handlePickDirectory(); break;
    case "save-setup": void handleSaveSetup(); break;
    case "retry-connection": void refreshProjectData(); break;
    case "edit-role": if (target) handleEditRole(target); break;
    case "toggle-role": if (target) void handleToggleRole(target); break;
    case "submit-role-rename": void handleSubmitRoleRename(); break;
    default: break;
  }
}

/**
 * 绑定委托到整个 DOM 的全局点击事件。
 * @param e 点击事件
 */
function handleGlobalClick(e: MouseEvent): void {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-page], [data-action], [data-tab], [data-step]");
  if (!target) return;

  if (target.dataset.page) {
    switchPage(target.dataset.page as AppPage);
    return;
  }
  if (target.dataset.tab) {
    state.tab = target.dataset.tab as RecordTab;
    notifyState();
    return;
  }
  if (target.dataset.step) {
    const sId = target.dataset.step;
    state.expandedStepId = state.expandedStepId === sId ? null : sId;
    notifyState();
    return;
  }
  if (target.dataset.action) {
    executeAction(target.dataset.action, target);
  }
}

/**
 * 初始化并安装事件监听器。
 */
export function initEventListeners(): void {
  document.addEventListener("click", handleGlobalClick);
}
