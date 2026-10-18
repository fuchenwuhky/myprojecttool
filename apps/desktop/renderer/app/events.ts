/**
 * @file events.ts
 * @description 界面事件总线：绑定用户交互、表单提交与安全桥接调度。
 */
import type { AppPage, RecordTab } from "./state.js";
import { state, notifyState } from "./state.js";
import {
  chooseProjectDirectory, saveProject, saveTask, readProjectSnapshot, getSystemStatus,
  listTasks, readPlan, savePlanRevision, listRoles, saveRole,
  listAssignments, saveAssignment, endAssignment, readSources, listObservations, getOperationResult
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
 * 检查并标记在途操作，防止用户高频连击导致重复请求。
 * @param actionName 操作名称
 * @returns 是否允许继续执行
 */
function startInFlight(actionName: string): boolean {
  if (state.inFlightAction) {
    showToast("当前操作处理中，请勿重复点击");
    return false;
  }
  state.inFlightAction = actionName;
  notifyState();
  return true;
}

/** 结束在途操作状态。 */
function endInFlight(): void {
  state.inFlightAction = null;
  notifyState();
}

/** 读取输入元素的值，若为空则返回默认值。 */
function getInputValue(id: string, fallback = ""): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  const v = el?.value.trim();
  return v ? v : fallback;
}

/**
 * 切换主导航页面。
 * @param page 目标页面
 */
export function switchPage(page: AppPage): void {
  state.page = page;
  notifyState();
}

/** 处理选择文件夹原生授权。 */
async function handlePickDirectory(): Promise<void> {
  const result = await chooseProjectDirectory("项目根目录授权");
  if (!result.ok) { state.setupNotice = "permission_denied"; notifyState(); return; }
  if (result.data.cancelled) return;
  state.directoryGrant = result.data.grant;
  if (result.data.grant?.normalizedPath) {
    state.selectedDirectoryPath = result.data.grant.normalizedPath;
  }
  state.setupNotice = null;
  notifyState();
}

/** 保存工作区项目设置与周期配置。 */
async function handleSaveSetup(): Promise<void> {
  if (!startInFlight("保存设置")) return;
  try {
    state.setupNotice = "saving";
    notifyState();
    const remoteUrl = getInputValue("remote-url") || null;
    const res = await saveProject({
      name: getInputValue("proj-name", "myprojecttool"),
      remoteKind: remoteUrl ? "personal" : "none",
      remoteUrl,
      directoryGrantId: state.directoryGrant?.id || state.project?.project.directoryGrantId || "",
      cycleLabel: getInputValue("cycle-label", "C01")
    }, state.project?.project.revision);

    if (res.ok) {
      showToast("项目设置已成功保存");
      state.setupNotice = null;
      await refreshProjectData();
    } else {
      state.setupNotice = res.error === "CONFLICT_VERSION" ? "conflict" : null;
      if (res.error !== "CONFLICT_VERSION") showToast(`保存失败：${res.message}`);
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 同步首个任务的计划版本。 */
async function syncFirstTaskPlan(tasks: ReadonlyArray<{ id: string }>): Promise<void> {
  const firstTask = tasks[0];
  if (!firstTask) return;
  const planRes = await readPlan(firstTask.id);
  if (planRes.ok) state.planRevision = planRes.data;
}

/** 批量装载实体结果列表。 */
function populateEntityLists(rolesRes: any, assignRes: any, srcRes: any, obsRes: any): void {
  if (rolesRes.ok) state.roles = [...rolesRes.data.items];
  if (assignRes.ok) state.assignments = [...assignRes.data.items];
  if (srcRes.ok) state.sources = [...srcRes.data.sources];
  if (obsRes.ok) state.observations = [...obsRes.data.items];
}

/** 从主进程与后台服务全量拉取刷新数据。 */
export async function refreshProjectData(): Promise<void> {
  const statusRes = await getSystemStatus();
  state.systemStatus = statusRes.ok ? statusRes.data : null;
  state.isOffline = !statusRes.ok;
  if (state.isOffline) { notifyState(); return; }

  const projRes = await readProjectSnapshot();
  if (projRes.ok && projRes.data) {
    state.project = projRes.data;
    if (state.setupNotice === "unconfigured") state.setupNotice = null;
  }

  if (state.project?.project.id) {
    const pId = state.project.project.id;
    const [tasksRes, rolesRes, assignRes, srcRes, obsRes] = await Promise.all([
      listTasks(pId), listRoles(pId), listAssignments(pId), readSources(pId), listObservations(pId, 50)
    ]);
    populateEntityLists(rolesRes, assignRes, srcRes, obsRes);
    if (tasksRes.ok) await syncFirstTaskPlan(tasksRes.data.items);
  }
  notifyState();
}

/** 进入角色更名对话框。 */
function handleEditRole(el: HTMLElement): void {
  state.editingRole = {
    id: el.dataset.id ?? "",
    name: el.dataset.name ?? "",
    duty: el.dataset.duty ?? "",
    revision: Number(el.dataset.rev ?? "1")
  };
  state.roleError = null;
  state.activeDialog = "role-rename";
  notifyState();
}

/** 提交角色更名并向后台提交新修订版本。 */
async function handleSubmitRoleRename(): Promise<void> {
  if (!startInFlight("角色更名")) return;
  try {
    const name = getInputValue("role-name-input");
    const duty = getInputValue("role-duty-input");
    if (!name) { state.roleError = "角色名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id || !state.editingRole) return;
    const res = await saveRole({
      projectId: state.project.project.id,
      roleId: state.editingRole.id,
      name,
      description: duty,
      enabled: true
    }, state.editingRole.revision);
    if (res.ok) {
      state.activeDialog = null;
      state.editingRole = null;
      state.roleError = null;
      showToast("角色更名成功，历史归属保持不变");
      await refreshProjectData();
      return;
    }
    state.roleError = res.error === "CONFLICT_VERSION" ? "该角色已有更新版本，请刷新后重试" : `更名失败：${res.message}`;
    notifyState();
  } finally {
    endInFlight();
  }
}

/** 切换角色的启用或停用状态。 */
async function handleToggleRole(el: HTMLElement): Promise<void> {
  if (!startInFlight("切换角色状态")) return;
  try {
    const roleId = el.dataset.id;
    const rev = Number(el.dataset.rev ?? "1");
    const currentEnabled = el.dataset.enabled === "true";
    let targetRole = null;
    for (const r of state.roles) {
      if (r.id === roleId) { targetRole = r; break; }
    }
    if (!targetRole || !state.project?.project.id) return;
    const res = await saveRole({
      projectId: state.project.project.id,
      roleId: targetRole.id,
      name: targetRole.name,
      description: targetRole.description,
      enabled: !currentEnabled
    }, rev);
    if (res.ok) {
      showToast(currentEnabled ? "角色已停用（历史归属保留）" : "角色已重新启用");
      await refreshProjectData();
    } else {
      showToast(`切换状态失败：${res.message}`);
    }
  } finally {
    endInFlight();
  }
}

/** 格式化任务保存失败原因。 */
function formatTaskError(res: { error: string; message: string }): string {
  const msg = res.message.toLowerCase();
  if (res.error === "INVALID_INPUT" && (msg.includes("cycle") || msg.includes("depend"))) {
    return "保存失败：不能将自身设为前置依赖，且不能形成循环依赖";
  }
  return `保存任务失败：${res.message}`;
}

/** 处理登记新任务。 */
async function handleSubmitAddTask(): Promise<void> {
  if (!startInFlight("登记任务")) return;
  try {
    const name = getInputValue("task-name-input");
    const taskType = (getInputValue("task-type-select") as any) || "feature";
    const scope = getInputValue("task-scope-input");
    const dependsOn = getInputValue("task-depends-select");
    state.newTaskDraft = { name, taskType, scope, dependsOn };
    if (!name) { state.taskError = "任务名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id) return;
    const cId = state.project.cycles[0]?.id ?? "CYCLE-01";
    const res = await saveTask({
      projectId: state.project.project.id,
      cycleId: cId,
      name,
      taskType,
      scope,
      dependsOnTaskIds: dependsOn ? [dependsOn] : []
    });
    if (res.ok) {
      state.activeDialog = null;
      state.taskError = null;
      state.newTaskDraft = null;
      showToast("任务登记成功，依赖关系已确立");
      await refreshProjectData();
    } else {
      state.taskError = formatTaskError(res);
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理提交计划新修订。 */
async function handleSubmitPlanRev(): Promise<void> {
  if (!startInFlight("提交计划修订")) return;
  try {
    const versionLabel = getInputValue("new-plan-ver", "v0.2");
    const originNote = getInputValue("new-plan-note");
    const content = (document.getElementById("new-plan-content") as HTMLTextAreaElement | null)?.value ?? "";
    state.newPlanRevDraft = { versionLabel, originNote, content };
    const bytes = new TextEncoder().encode(content).length;
    if (bytes > 2 * 1024 * 1024) {
      state.planRevisionError = `计划文本大小 (${bytes} 字节) 超过 2 MiB 上限，已被拒绝`;
      notifyState();
      return;
    }
    const taskId = state.project?.tasks[0]?.id ?? "TASK-01";
    const parentRevisionId = state.planRevision?.id ?? null;
    const stages = state.planRevision?.stages ?? [];
    const res = await savePlanRevision({ taskId, documentId: "DOC-PLAN", versionLabel, originNote, content, parentRevisionId, stages });
    if (res.ok) {
      state.activeDialog = null;
      state.planRevisionError = null;
      state.newPlanRevDraft = null;
      showToast("计划新修订已保存，历史版本保持只读");
      await refreshProjectData();
    } else {
      state.planRevisionError = `保存修订失败：${res.message}`;
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理新增角色提交。 */
async function handleSubmitAddRole(): Promise<void> {
  if (!startInFlight("新增角色")) return;
  try {
    const name = getInputValue("add-role-name");
    const duty = getInputValue("add-role-duty");
    if (!name) { state.addRoleError = "角色名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id) return;
    const res = await saveRole({ projectId: state.project.project.id, name, description: duty, enabled: true });
    if (res.ok) {
      state.activeDialog = null;
      state.addRoleError = null;
      showToast("角色新增成功，已分配唯一持久编号");
      await refreshProjectData();
    } else {
      state.addRoleError = `新增角色失败：${res.message}`;
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 打开角色任职建立弹窗。 */
function handleOpenAssignRole(el: HTMLElement): void {
  const roleId = el.dataset.id;
  let targetRole = null;
  for (const r of state.roles) {
    if (r.id === roleId) { targetRole = r; break; }
  }
  if (!targetRole) return;
  state.assigningRole = targetRole;
  state.activeDialog = "assignRole";
  state.assignError = null;
  notifyState();
}

/** 处理建立新任职。 */
async function handleSubmitSaveAssignment(): Promise<void> {
  if (!startInFlight("建立任职")) return;
  try {
    if (!state.project?.project.id || !state.assigningRole) return;
    const res = await saveAssignment({
      projectId: state.project.project.id,
      taskId: state.project.tasks[0]?.id ?? "TASK-01",
      roleId: state.assigningRole.id,
      actor: {
        id: null,
        displayName: getInputValue("assign-actor-name", "新执行者"),
        tool: getInputValue("assign-tool", "dsh"),
        model: getInputValue("assign-model", "none"),
        environment: getInputValue("assign-env", "本地环境")
      },
      scope: getInputValue("assign-scope", "全项目范围"),
      grantedBasis: getInputValue("assign-basis", "DEC-20261011-001"),
      startsAt: new Date().toISOString(),
      endsAt: null,
      predecessorId: null
    });
    if (res.ok) {
      state.activeDialog = null;
      state.assignError = null;
      showToast("任职建立成功，执行者已绑定");
      await refreshProjectData();
    } else {
      state.assignError = `建立任职失败：${res.message}`;
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理结束当前任职。 */
async function handleSubmitEndAssignment(el: HTMLElement): Promise<void> {
  if (!startInFlight("结束任职")) return;
  try {
    const assignmentId = el.dataset.assignId;
    if (!assignmentId) return;
    const res = await endAssignment({
      assignmentId,
      endedAt: new Date().toISOString(),
      reason: "任期结束或正常轮换"
    }, Number(el.dataset.assignRev ?? "1"));
    if (res.ok) {
      state.activeDialog = null;
      showToast("任职已结束，历史归属保持不变");
      await refreshProjectData();
    } else {
      state.assignError = `结束任职失败：${res.message}`;
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理未知操作结果查询。 */
async function handleQueryOperationResult(): Promise<void> {
  if (!state.lastRequestId) {
    showToast("当前无待查询的请求编号");
    return;
  }
  const res = await getOperationResult(state.lastRequestId);
  showToast(res.ok ? "操作已确认完成" : `查询结果：${res.message}`);
  if (res.ok) await refreshProjectData();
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
  if (action === "open-new-plan-rev") { state.activeDialog = "newPlanRev"; state.planRevisionError = null; notifyState(); return true; }
  if (action === "open-add-task") { state.activeDialog = "addTask"; state.taskError = null; notifyState(); return true; }
  if (action === "open-add-role") { state.activeDialog = "addRole"; state.addRoleError = null; notifyState(); return true; }
  if (action === "cancel-setup") { state.setupNotice = null; notifyState(); return true; }
  if (action === "close-dialog") {
    state.activeDialog = null;
    state.editingRole = null;
    state.assigningRole = null;
    notifyState();
    return true;
  }
  return false;
}

/** 分发系统级操作。 */
function executeSystemAction(action: string): boolean {
  if (action === "pick-dir") { void handlePickDirectory(); return true; }
  if (action === "save-setup") { void handleSaveSetup(); return true; }
  if (action === "retry-connection") { void refreshProjectData(); return true; }
  if (action === "query-operation-result") { void handleQueryOperationResult(); return true; }
  return false;
}

/** 分发角色相关操作。 */
function executeRoleAction(action: string, target?: HTMLElement): boolean {
  if (action === "edit-role") { if (target) handleEditRole(target); return true; }
  if (action === "toggle-role") { if (target) void handleToggleRole(target); return true; }
  if (action === "assign-role") { if (target) handleOpenAssignRole(target); return true; }
  if (action === "submit-role-rename") { void handleSubmitRoleRename(); return true; }
  if (action === "submit-add-role") { void handleSubmitAddRole(); return true; }
  return false;
}

/** 分发计划与任务相关操作。 */
function executePlanTaskAction(action: string, target?: HTMLElement): boolean {
  if (action === "submit-add-task") { void handleSubmitAddTask(); return true; }
  if (action === "submit-plan-revision") { void handleSubmitPlanRev(); return true; }
  if (action === "submit-save-assignment") { void handleSubmitSaveAssignment(); return true; }
  if (action === "submit-end-assignment") { if (target) void handleSubmitEndAssignment(target); return true; }
  return false;
}

/**
 * 分发页面各动作按钮的点击操作。
 * @param action 动作标识字符串
 * @param target 触发点击的目标元素
 */
function executeAction(action: string, target?: HTMLElement): void {
  if (handleUiControlAction(action) || executeSystemAction(action)) return;
  if (executeRoleAction(action, target)) return;
  executePlanTaskAction(action, target);
}

/** 绑定委托到整个 DOM 的全局点击事件。 */
function handleGlobalClick(e: MouseEvent): void {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-page], [data-action], [data-tab], [data-step]");
  if (!target) return;
  if (target.dataset.page) { switchPage(target.dataset.page as AppPage); return; }
  if (target.dataset.tab) { state.tab = target.dataset.tab as RecordTab; notifyState(); return; }
  if (target.dataset.step) {
    state.expandedStepId = state.expandedStepId === target.dataset.step ? null : target.dataset.step;
    notifyState();
    return;
  }
  if (target.dataset.action) executeAction(target.dataset.action, target);
}

/** 初始化并安装事件监听器。 */
export function initEventListeners(): void {
  document.addEventListener("click", handleGlobalClick);
}
